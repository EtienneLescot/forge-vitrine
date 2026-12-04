import { getDb } from "@/db/client";
import { traiterDemandeDeRetenue } from "@/reservation/demande-de-retenue";
import { maintenant } from "@/reservation/horloge";
import {
  limiteDesRetenues,
  proxysDeConfiance,
} from "@/reservation/limite-de-debit";

export async function POST(requete: Request) {
  return traiterDemandeDeRetenue(requete, {
    db: getDb(),
    maintenant: maintenant(),
    limite: limiteDesRetenues(),
    proxysDeConfiance: proxysDeConfiance(),
  });
}
