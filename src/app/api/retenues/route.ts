import { getDb } from "@/db/client";
import { ouvrirSessionDePaiement } from "@/paiement/paiement";
import { prestataireDuServeur } from "@/paiement/prestataire";
import { traiterDemandeDeRetenue } from "@/reservation/demande-de-retenue";
import { maintenant } from "@/reservation/horloge";
import {
  limiteDesRetenues,
  proxysDeConfiance,
} from "@/reservation/limite-de-debit";

export async function POST(requete: Request) {
  const db = getDb();
  const instant = maintenant();
  return traiterDemandeDeRetenue(requete, {
    db,
    maintenant: instant,
    limite: limiteDesRetenues(),
    proxysDeConfiance: proxysDeConfiance(),
    partirPayer: (retenue) =>
      ouvrirSessionDePaiement(db, prestataireDuServeur(), retenue, {
        maintenant: instant,
        reel: new Date(),
      }),
  });
}
