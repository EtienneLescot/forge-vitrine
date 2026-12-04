import { connection } from "next/server";
import { getDb } from "@/db/client";
import { piloterAlertes } from "@/reservation/pilotage";

export async function GET() {
  await connection();
  return piloterAlertes(getDb());
}
