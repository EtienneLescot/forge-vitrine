// La vérification auprès du prestataire, toutes les 5 minutes et au démarrage (ADR 0001, décision 8) :
// elle relit les événements depuis son dernier repère, avec un chevauchement, et les applique par le
// chemin des avis, qui ignore ceux déjà traités. Un avis perdu est ainsi rattrapé en 5 minutes au plus.
// Une seule instance à la fois, par un bail en base qui expire de lui-même (ADR 0002).
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { baux } from "@/db/schema";
import { prendreBail } from "@/reservation/tache-de-fond";
import { alerter } from "./alertes";
import { appliquerEvenement, TYPES_SUIVIS, type Horloges } from "./avis";
import { PrestataireIndisponible, type Prestataire } from "./prestataire";
import {
  relancerRemboursements,
  signalerRemboursementsEnAttente,
} from "./remboursement";

export const VERIFICATION = "verification-du-prestataire";
export const PERIODE_VERIFICATION_MS = 5 * 60_000;
const DUREE_DU_BAIL_MS = 3 * PERIODE_VERIFICATION_MS;
/** Relire un peu avant le repère : deux événements de la même seconde, un léger décalage d'horloge. */
const CHEVAUCHEMENT_S = 10 * 60;
/** Au premier passage, les 3 derniers jours : la durée des réessais des avis chez le prestataire. */
const PREMIER_PASSAGE_S = 3 * 86_400;

export const ISSUES = {
  ok: "ok",
  erreur: "erreur",
  prestataire: "prestataire en erreur",
} as const;

export type PassageDeVerification =
  | { readonly tenu: false }
  | {
      readonly tenu: true;
      readonly issue: (typeof ISSUES)[keyof typeof ISSUES];
      readonly evenements: number;
      readonly ecarts: number;
    };

/** Le prestataire en erreur : l'alerte part au deuxième passage de suite, une fois par heure au plus. */
async function noterUneErreur(
  db: Db,
  erreur: unknown,
  erreursDeSuite: number,
  horloges: Horloges,
): Promise<PassageDeVerification> {
  const duPrestataire = erreur instanceof PrestataireIndisponible;
  const issue = duPrestataire ? ISSUES.prestataire : ISSUES.erreur;
  const suite = duPrestataire ? erreursDeSuite + 1 : 0;
  await db
    .update(baux)
    .set({ dernierPassage: horloges.reel, issue, erreursDeSuite: suite })
    .where(eq(baux.nom, VERIFICATION));
  const heure = horloges.reel.toISOString().slice(0, 13);
  if (duPrestataire && suite >= 2) {
    await alerter(db, {
      type: "prestataire-en-erreur",
      cle: heure,
      instant: horloges.metier,
    });
  }
  if (duPrestataire && (erreur.statut === 401 || erreur.statut === 403)) {
    await alerter(db, {
      type: "refus-du-prestataire",
      cle: heure,
      instant: horloges.metier,
    });
  }
  console.error(`Tâche de fond « ${VERIFICATION} » : ${issue}.`);
  return { tenu: true, issue, evenements: 0, ecarts: 0 };
}

/** Un passage de la vérification ; sans le bail, il ne fait rien. */
export async function passerVerification(
  db: Db,
  titulaire: string,
  horloges: Horloges,
  prestataire: Prestataire,
): Promise<PassageDeVerification> {
  if (
    !(await prendreBail(
      db,
      titulaire,
      horloges.reel,
      VERIFICATION,
      DUREE_DU_BAIL_MS,
    ))
  )
    return { tenu: false };
  const [bail] = await db
    .select({ repere: baux.repere, erreursDeSuite: baux.erreursDeSuite })
    .from(baux)
    .where(eq(baux.nom, VERIFICATION));
  try {
    const depuis = bail?.repere
      ? Math.floor(bail.repere.getTime() / 1000) - CHEVAUCHEMENT_S
      : Math.floor(horloges.reel.getTime() / 1000) - PREMIER_PASSAGE_S;
    const evenements = (await prestataire.evenements(depuis, TYPES_SUIVIS))
      .slice()
      .sort((a, b) => a.creeLe - b.creeLe || a.id.localeCompare(b.id));
    let ecarts = 0;
    for (const evenement of evenements) {
      const effet = await appliquerEvenement(
        db,
        prestataire,
        evenement,
        "verification",
        horloges.metier,
      );
      if (effet !== null) ecarts++;
    }
    await relancerRemboursements(db, prestataire, horloges.metier);
    await signalerRemboursementsEnAttente(db, horloges.metier);
    const dernier = evenements.at(-1)?.creeLe;
    const repere =
      dernier !== undefined &&
      (!bail?.repere || dernier * 1000 > bail.repere.getTime())
        ? new Date(dernier * 1000)
        : (bail?.repere ?? null);
    await db
      .update(baux)
      .set({
        dernierPassage: horloges.reel,
        issue: ISSUES.ok,
        erreursDeSuite: 0,
        repere,
      })
      .where(eq(baux.nom, VERIFICATION));
    return {
      tenu: true,
      issue: ISSUES.ok,
      evenements: evenements.length,
      ecarts,
    };
  } catch (erreur) {
    return noterUneErreur(db, erreur, bail?.erreursDeSuite ?? 0, horloges);
  }
}

const CLE = Symbol.for("bicyclerie-mirabelle.verification");
const global = globalThis as { [CLE]?: () => Promise<unknown> };

/** Fait passer la vérification tout de suite ; sans effet si elle ne tourne pas. */
export async function verifierMaintenant(): Promise<boolean> {
  const tourner = global[CLE];
  if (!tourner) return false;
  await tourner();
  return true;
}

/** Démarre la vérification dans le processus de l'application, au démarrage puis toutes les 5 minutes. */
export function demarrerVerification(
  db: () => Db,
  horloge: () => Date,
  prestataire: () => Prestataire | null,
): ReturnType<typeof setInterval> {
  const titulaire = randomUUID();
  const tourner = async () => {
    const p = prestataire();
    if (!p) return;
    await passerVerification(
      db(),
      titulaire,
      { metier: horloge(), reel: new Date() },
      p,
    ).catch(() =>
      console.error(`Tâche de fond « ${VERIFICATION} » : le passage a échoué.`),
    );
  };
  global[CLE] = tourner;
  void tourner();
  const minuterie = setInterval(tourner, PERIODE_VERIFICATION_MS);
  minuterie.unref();
  return minuterie;
}
