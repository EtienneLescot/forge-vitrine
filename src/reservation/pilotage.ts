// Le pilotage de la démonstration : figer l'horloge à l'instant d'un scénario, et repartir d'une
// réservation vide entre deux scénarios. Seulement quand HORLOGE_PILOTABLE=oui (preview) ; sinon,
// ces points d'entrée n'existent pas (404). Le journal des opérations, lui, ne s'efface jamais.
import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { horlogePilotable, reglerHorloge } from "./horloge";
import { limiteDesRetenues } from "./limite-de-debit";
import { passerMaintenant } from "./tache-de-fond";

const introuvable = () => new Response(null, { status: 404 });

/** `POST /api/pilotage/horloge` avec `{ "instant": "2027-03-09T13:00:00+01:00" }`, ou `null` pour l'heure réelle. */
export async function piloterHorloge(requete: Request): Promise<Response> {
  if (!horlogePilotable()) return introuvable();
  const corps = (await requete.json().catch(() => null)) as {
    instant?: unknown;
  } | null;
  const instant = corps?.instant;
  if (instant === null) {
    reglerHorloge(null);
    return Response.json({ instant: null });
  }
  const date = typeof instant === "string" ? new Date(instant) : null;
  if (!date || Number.isNaN(date.getTime())) {
    return Response.json({ erreur: "instant illisible" }, { status: 400 });
  }
  reglerHorloge(date);
  return Response.json({ instant: date.toISOString() });
}

/** `POST /api/pilotage/reinitialiser` : plus aucune réservation, limites de débit remises à zéro. */
export async function reinitialiser(db: Db): Promise<Response> {
  if (!horlogePilotable()) return introuvable();
  await db.execute(sql`delete from reservations`);
  limiteDesRetenues().reinitialiser();
  return new Response(null, { status: 204 });
}

/** `POST /api/pilotage/tache` : la tâche de fond passe tout de suite, comme le passage de la minute. */
export async function piloterTache(): Promise<Response> {
  if (!horlogePilotable()) return introuvable();
  const passee = await passerMaintenant();
  return new Response(null, { status: passee ? 204 : 409 });
}
