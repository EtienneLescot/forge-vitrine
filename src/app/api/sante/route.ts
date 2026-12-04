import { connection } from "next/server";
import { getDb } from "@/db/client";
import { verifierSante } from "@/db/sante";
import { horlogePilotable } from "@/reservation/horloge";

export async function GET() {
  await connection();
  const etat = await verifierSante(getDb(), new Date(), horlogePilotable());
  return Response.json(etat, {
    status: etat.statut === "ok" ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
