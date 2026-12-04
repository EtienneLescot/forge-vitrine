import { sql } from "drizzle-orm";
import { PERIODE_VERIFICATION_MS, VERIFICATION } from "@/paiement/verification";
import { PERIODE_MS, TACHE } from "@/reservation/tache-de-fond";
import type { Db } from "./client";
import { baux } from "./schema";

export type EtatTache = {
  dernierPassage: string | null;
  issue: string | null;
  /** Plus de deux périodes sans passage : signalé, sans faire échouer le contrôle. */
  enRetard: boolean;
};

export type EtatSante =
  | {
      statut: "ok";
      /** L'entretien des réservations, chaque minute. */
      tache: EtatTache;
      /** La vérification auprès du prestataire, toutes les 5 minutes. */
      verification: EtatTache;
      demonstration: boolean;
    }
  | { statut: "degrade"; raison: string };

type Bail = { nom: string; dernierPassage: Date | null; issue: string | null };

function etatDe(
  bail: Bail | undefined,
  periodeMs: number,
  reel: Date,
): EtatTache {
  const dernier = bail?.dernierPassage ?? null;
  return {
    dernierPassage: dernier?.toISOString() ?? null,
    issue: bail?.issue ?? null,
    enRetard: !dernier || reel.getTime() - dernier.getTime() > 2 * periodeMs,
  };
}

/**
 * Vérifie que l'application joint sa base et que le schéma y est ; rend l'état des tâches de fond. Un
 * retard ou un prestataire en erreur est signalé, mais ne fait jamais échouer le contrôle.
 */
export async function verifierSante(
  db: Db,
  reel: Date,
  demonstration: boolean,
): Promise<EtatSante> {
  try {
    await db.execute(sql`select 1 from reservations limit 1`);
    const lignes: Bail[] = await db
      .select({
        nom: baux.nom,
        dernierPassage: baux.dernierPassage,
        issue: baux.issue,
      })
      .from(baux);
    const bail = (nom: string) => lignes.find((l) => l.nom === nom);
    return {
      statut: "ok",
      tache: etatDe(bail(TACHE), PERIODE_MS, reel),
      verification: etatDe(bail(VERIFICATION), PERIODE_VERIFICATION_MS, reel),
      demonstration,
    };
  } catch {
    return { statut: "degrade", raison: "base injoignable" };
  }
}
