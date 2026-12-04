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

type Bilan = {
  evenements: number;
  ecarts: number;
  /** Le premier élément qui a échoué : le passage continue sans lui, et le suivant le reprend. */
  erreur: unknown;
  /** L'instant du plus ancien événement en échec : le repère n'avance pas au-delà. */
  premierEchec: number | null;
};

/** Le passage a échoué en partie ou en entier : l'alerte part au deuxième passage de suite. */
async function noterUneErreur(
  db: Db,
  bilan: Bilan,
  erreursDeSuite: number,
  horloges: Horloges,
): Promise<PassageDeVerification> {
  const { erreur } = bilan;
  const duPrestataire = erreur instanceof PrestataireIndisponible;
  const issue = duPrestataire ? ISSUES.prestataire : ISSUES.erreur;
  const suite = erreursDeSuite + 1;
  await db
    .update(baux)
    .set({ dernierPassage: horloges.reel, issue, erreursDeSuite: suite })
    .where(eq(baux.nom, VERIFICATION));
  const heure = horloges.reel.toISOString().slice(0, 13);
  if (suite >= 2) {
    await alerter(db, {
      type: duPrestataire ? "prestataire-en-erreur" : "verification-en-erreur",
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
  return {
    tenu: true,
    issue,
    evenements: bilan.evenements,
    ecarts: bilan.ecarts,
  };
}

/**
 * Applique les événements relus, du plus ancien au plus récent. Un événement qui échoue n'arrête pas
 * les autres : il est noté, et le repère ne le dépasse pas, pour que le passage suivant le reprenne.
 */
async function appliquerLesEvenements(
  db: Db,
  prestataire: Prestataire,
  depuis: number,
  horloges: Horloges,
): Promise<Bilan & { dernier: number | null }> {
  const evenements = (await prestataire.evenements(depuis, TYPES_SUIVIS))
    .slice()
    .sort((a, b) => a.creeLe - b.creeLe || a.id.localeCompare(b.id));
  const bilan: Bilan = {
    evenements: evenements.length,
    ecarts: 0,
    erreur: null,
    premierEchec: null,
  };
  for (const evenement of evenements) {
    try {
      const effet = await appliquerEvenement(
        db,
        prestataire,
        evenement,
        "verification",
        horloges.metier,
      );
      if (effet !== null) bilan.ecarts++;
    } catch (erreur) {
      bilan.erreur ??= erreur;
      bilan.premierEchec ??= evenement.creeLe;
    }
  }
  return { ...bilan, dernier: evenements.at(-1)?.creeLe ?? null };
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
  const depuis = bail?.repere
    ? Math.floor(bail.repere.getTime() / 1000) - CHEVAUCHEMENT_S
    : Math.floor(horloges.reel.getTime() / 1000) - PREMIER_PASSAGE_S;
  let bilan: Bilan & { dernier: number | null };
  try {
    bilan = await appliquerLesEvenements(db, prestataire, depuis, horloges);
  } catch (erreur) {
    // La liste des événements elle-même n'a pas pu être lue.
    bilan = {
      evenements: 0,
      ecarts: 0,
      erreur,
      premierEchec: null,
      dernier: null,
    };
  }
  try {
    await relancerRemboursements(db, prestataire, horloges.metier);
  } catch (erreur) {
    bilan.erreur ??= erreur;
  }
  await signalerRemboursementsEnAttente(db, horloges.metier);
  const jusqua = bilan.premierEchec ?? bilan.dernier;
  if (
    jusqua !== null &&
    (!bail?.repere ||
      bilan.premierEchec !== null ||
      jusqua * 1000 > bail.repere.getTime())
  ) {
    await db
      .update(baux)
      .set({ repere: new Date(jusqua * 1000) })
      .where(eq(baux.nom, VERIFICATION));
  }
  if (bilan.erreur !== null)
    return noterUneErreur(db, bilan, bail?.erreursDeSuite ?? 0, horloges);
  await db
    .update(baux)
    .set({ dernierPassage: horloges.reel, issue: ISSUES.ok, erreursDeSuite: 0 })
    .where(eq(baux.nom, VERIFICATION));
  return {
    tenu: true,
    issue: ISSUES.ok,
    evenements: bilan.evenements,
    ecarts: bilan.ecarts,
  };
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
