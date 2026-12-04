import { piloterHorloge } from "@/reservation/pilotage";

export async function POST(requete: Request) {
  return piloterHorloge(requete);
}
