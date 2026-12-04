// La tâche de fond de la réservation, chaque minute et au démarrage : fermer chez le prestataire les
// sessions de paiement des retenues échues, passer les retenues échues à l'état expiré, puis effacer
// les coordonnées des retenues jamais payées 24 h après leur expiration.
// Une seule instance à la fois, par un bail en base qui expire de lui-même si l'instance se fige.
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { baux } from "@/db/schema";
import { fermerSessionsEchues } from "@/paiement/paiement";
import type { Prestataire } from "@/paiement/prestataire";
import { effacerCoordonneesEchues, expirerRetenuesEchues } from "./retenue";

export const TACHE = "entretien-des-reservations";
export const PERIODE_MS = 60_000;
const DUREE_DU_BAIL_MS = 3 * PERIODE_MS;

/**
 * Prend ou renouvelle le bail d'une tâche ; vrai si cette instance le tient. Les baux suivent
 * l'horloge réelle ; un bail que son titulaire ne renouvelle plus se reprend à son échéance.
 */
export async function prendreBail(
  db: Db,
  titulaire: string,
  reel: Date,
  nom: string = TACHE,
  dureeMs: number = DUREE_DU_BAIL_MS,
): Promise<boolean> {
  const jusqua = new Date(reel.getTime() + dureeMs);
  const tenus = await db
    .insert(baux)
    .values({ nom, titulaire, jusqua })
    .onConflictDoUpdate({
      target: baux.nom,
      set: { titulaire, jusqua },
      setWhere: sql`${baux.jusqua} <= ${reel.toISOString()} or ${baux.titulaire} = ${titulaire}`,
    })
    .returning({ titulaire: baux.titulaire });
  return tenus.length === 1;
}

export type Passage =
  | { tenu: false }
  | { tenu: true; sessions: number; expirees: number; effacees: number };

/** Un passage de la tâche. `metier` : l'horloge des règles ; `reel` : l'horloge des baux et de la supervision. */
export async function passer(
  db: Db,
  titulaire: string,
  horloges: { metier: Date; reel: Date },
  prestataire: Prestataire | null = null,
): Promise<Passage> {
  if (!(await prendreBail(db, titulaire, horloges.reel)))
    return { tenu: false };
  const noter = (issue: string) =>
    db
      .update(baux)
      .set({ dernierPassage: horloges.reel, issue })
      .where(eq(baux.nom, TACHE));
  try {
    // Les sessions d'abord : une session payée au dernier moment confirme, au lieu d'expirer.
    const sessions = prestataire
      ? await fermerSessionsEchues(db, prestataire, horloges.metier)
      : 0;
    const expirees = await expirerRetenuesEchues(db, horloges.metier);
    const effacees = await effacerCoordonneesEchues(db, horloges.metier);
    await noter("ok");
    return { tenu: true, sessions, expirees, effacees };
  } catch (erreur) {
    await noter("erreur");
    throw erreur;
  }
}

const CLE = Symbol.for("bicyclerie-mirabelle.tache-de-fond");
const global = globalThis as { [CLE]?: () => Promise<unknown> };

/** Fait passer la tâche tout de suite, comme le passage de la minute ; sans effet si elle ne tourne pas. */
export async function passerMaintenant(): Promise<boolean> {
  const tourner = global[CLE];
  if (!tourner) return false;
  await tourner();
  return true;
}

/** Démarre la tâche dans le processus de l'application ; une erreur est journalisée, sans détail. */
export function demarrerTacheDeFond(
  db: () => Db,
  horloge: () => Date,
  prestataire: () => Prestataire | null = () => null,
): ReturnType<typeof setInterval> {
  const titulaire = randomUUID();
  const tourner = () =>
    passer(
      db(),
      titulaire,
      { metier: horloge(), reel: new Date() },
      prestataire(),
    ).catch(() =>
      console.error(`Tâche de fond « ${TACHE} » : le passage a échoué.`),
    );
  global[CLE] = tourner;
  void tourner();
  const minuterie = setInterval(tourner, PERIODE_MS);
  minuterie.unref();
  return minuterie;
}
