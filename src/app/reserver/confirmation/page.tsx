import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Icone } from "@/composants/icones";
import {
  CarteDuLien,
  ReservationConfirmee,
} from "@/composants/parcours/confirmation";
import { Coquille } from "@/composants/parcours/coquille";
import { getDb } from "@/db/client";
import { prestataireDuServeur } from "@/paiement/prestataire";
import { vueDeLaConfirmation } from "@/paiement/vues";
import { COOKIE_RESERVATION } from "@/reservation/demande-de-retenue";
import { maintenant } from "@/reservation/horloge";
import { TELEPHONE_ATELIER } from "@/reservation/offre";
import { SITE } from "@/site";

export const metadata: Metadata = {
  title: `Confirmation : ${SITE.nom}`,
  referrer: "no-referrer",
};

/** Le retour du prestataire : la session est relue chez lui ; l'adresse n'est qu'un indice. */
export default async function Confirmation({
  searchParams,
}: PageProps<"/reserver/confirmation">) {
  await connection();
  const { session_id } = await searchParams;
  const vue = await vueDeLaConfirmation(
    getDb(),
    prestataireDuServeur(),
    {
      sessionId: session_id,
      jetonCookie: (await cookies()).get(COOKIE_RESERVATION)?.value,
    },
    maintenant(),
  );

  if (vue.type === "confirmee") {
    return (
      <Coquille etape={4}>
        <div className="conteneur grille-centree">
          <ReservationConfirmee reservation={vue.reservation} />
          <CarteDuLien
            reservation={vue.reservation}
            lien={vue.lienAnnulation}
          />
        </div>
      </Coquille>
    );
  }

  if (vue.type === "trop-tard") {
    return (
      <Coquille titre="Paiement arrivé trop tard">
        <div className="conteneur grille-centree">
          <section className="carte resultat" aria-labelledby="titre-retour">
            <div className="resultat-icone" aria-hidden="true">
              <Icone nom="horloge" />
            </div>
            <h2 id="titre-retour">Votre paiement est arrivé trop tard</h2>
            <p className="intro">
              Il est arrivé après la fin de votre retenue, et le créneau a été
              réservé entre-temps&nbsp;: la réservation n&apos;est pas
              confirmée. Votre acompte vous est remboursé automatiquement. Pour
              toute question, appelez l&apos;atelier au {TELEPHONE_ATELIER}.
            </p>
            <div className="boutons">
              <a
                className="bouton bouton-contour-vert"
                href="/reserver/ma-reservation"
              >
                Ma réservation
              </a>
            </div>
          </section>
        </div>
      </Coquille>
    );
  }

  const enAttente = vue.type === "en-attente";
  return (
    <Coquille
      titre={
        enAttente ? "Paiement en cours de confirmation" : "Votre réservation"
      }
      etape={enAttente ? 3 : undefined}
    >
      <div className="conteneur grille-centree">
        <section className="carte resultat" aria-labelledby="titre-retour">
          <div className="resultat-icone" aria-hidden="true">
            <Icone nom={enAttente ? "horloge" : "info"} />
          </div>
          {enAttente ? (
            <>
              <h2 id="titre-retour">Paiement en cours de confirmation</h2>
              <p className="intro">
                Notre prestataire de paiement ne nous a pas encore confirmé ce
                paiement&nbsp;: la réservation n&apos;est pas confirmée pour
                l&apos;instant. Rechargez cette page dans un moment, ou appelez
                l&apos;atelier au {TELEPHONE_ATELIER}.
              </p>
            </>
          ) : (
            <>
              <h2 id="titre-retour">
                Cette réservation ne s&apos;affiche pas ici
              </h2>
              <p className="intro">
                Une réservation ne s&apos;affiche que sur le navigateur qui
                l&apos;a faite. Pour toute question, appelez l&apos;atelier au{" "}
                {TELEPHONE_ATELIER}.
              </p>
            </>
          )}
          <div className="boutons">
            <a
              className="bouton bouton-contour-vert"
              href="/reserver/ma-reservation"
            >
              Ma réservation
            </a>
          </div>
        </section>
      </div>
    </Coquille>
  );
}
