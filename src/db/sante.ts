import { eq, sql } from "drizzle-orm";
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
  | { statut: "ok"; tache: EtatTache; demonstration: boolean }
  | { statut: "degrade"; raison: string };

/** Vérifie que l'application joint sa base et que le schéma y est ; rend l'état de la tâche de fond. */
export async function verifierSante(
  db: Db,
  reel: Date,
  demonstration: boolean,
): Promise<EtatSante> {
  try {
    await db.execute(sql`select 1 from reservations limit 1`);
    const [bail] = await db
      .select({ dernierPassage: baux.dernierPassage, issue: baux.issue })
      .from(baux)
      .where(eq(baux.nom, TACHE));
    const dernier = bail?.dernierPassage ?? null;
    return {
      statut: "ok",
      tache: {
        dernierPassage: dernier?.toISOString() ?? null,
        issue: bail?.issue ?? null,
        enRetard:
          !dernier || reel.getTime() - dernier.getTime() > 2 * PERIODE_MS,
      },
      demonstration,
    };
  } catch {
    return { statut: "degrade", raison: "base injoignable" };
  }
}
