// Le point d'entrée des avis du prestataire de paiement. Le corps est lu brut : la signature porte
// sur lui, octet pour octet. Il n'est ni gardé ni journalisé.
import { getDb } from "@/db/client";
import { recevoirAvis, TAILLE_MAX } from "@/paiement/avis";
import { prestataireDuServeur } from "@/paiement/prestataire";
import { maintenant } from "@/reservation/horloge";

export async function POST(requete: Request) {
  // Annoncé trop gros, il n'est pas lu : un avis du prestataire pèse quelques kilo-octets.
  if (Number(requete.headers.get("content-length") ?? 0) > TAILLE_MAX)
    return Response.json({ erreur: "avis refusé" }, { status: 413 });
  const corps = await requete.text();
  return recevoirAvis(
    getDb(),
    prestataireDuServeur()?.prestataire ?? null,
    corps,
    requete.headers.get("stripe-signature"),
    { metier: maintenant(), reel: new Date() },
  );
}
