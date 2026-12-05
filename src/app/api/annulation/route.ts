import { getDb } from "@/db/client";
import {
  limiteDesAnnulations,
  traiterDemandeDAnnulation,
} from "@/paiement/annulation";
import { prestataireDuServeur } from "@/paiement/prestataire";
import { maintenant } from "@/reservation/horloge";
import { proxysDeConfiance } from "@/reservation/limite-de-debit";

export async function POST(requete: Request) {
  return traiterDemandeDAnnulation(requete, {
    db: getDb(),
    prestataire: prestataireDuServeur()?.prestataire ?? null,
    maintenant: maintenant(),
    limite: limiteDesAnnulations(),
    proxysDeConfiance: proxysDeConfiance(),
  });
}
