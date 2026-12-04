import { getDb } from "@/db/client";
import { reinitialiser } from "@/reservation/pilotage";

export async function POST() {
  return reinitialiser(getDb());
}
