import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Calendrier } from "@/composants/parcours/calendrier";
import { Coquille } from "@/composants/parcours/coquille";
import { Recapitulatif } from "@/composants/parcours/recapitulatif";
import { getDb } from "@/db/client";
import { maintenant } from "@/reservation/horloge";
import {
  lienDesCoordonnees,
  lienDuCalendrier,
  vueDuCalendrier,
} from "@/reservation/vues";
import { SITE } from "@/site";

export const metadata: Metadata = {
  title: `Réserver une révision : ${SITE.nom}`,
  description:
    "Choisissez un créneau d'une heure pour la révision complète de votre vélo.",
};

export default async function Reserver({
  searchParams,
}: PageProps<"/reserver">) {
  await connection();
  const parametres = await searchParams;
  const vue = await vueDuCalendrier(getDb(), parametres, maintenant());
  return (
    <Coquille
      titre="Réservez votre révision complète"
      intro="Choisissez un créneau d'une heure : vous déposez votre vélo à l'heure dite, et vous le récupérez révisé. Un acompte de 20 €, déduit du prix, confirme la réservation."
      etape={1}
    >
      <div className="conteneur grille">
        <Calendrier
          titre={vue.titre}
          jours={vue.jours}
          choisi={vue.choisi ? new Date(vue.choisi.debut).getTime() : null}
          navigation={{ precedente: vue.precedente, suivante: vue.suivante }}
          lienDuCreneau={(debut) => lienDuCalendrier(vue.lundi, debut)}
        />
        <Recapitulatif
          creneau={vue.choisi}
          action={
            vue.choisi && (
              <Link
                className="bouton bouton-principal bouton-large"
                href={lienDesCoordonnees(vue.choisi.debut)}
                prefetch={false}
              >
                Continuer
              </Link>
            )
          }
        />
      </div>
    </Coquille>
  );
}
