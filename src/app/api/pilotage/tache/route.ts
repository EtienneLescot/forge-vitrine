import { piloterTache } from "@/reservation/pilotage";

export async function POST(requete: Request) {
  return piloterTache(requete);
}
