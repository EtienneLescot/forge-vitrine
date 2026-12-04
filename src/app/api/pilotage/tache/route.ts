import { piloterTache } from "@/reservation/pilotage";

export async function POST() {
  return piloterTache();
}
