import type { Metadata } from "next";
import { Icone } from "@/composants/icones";
import { Coquille } from "@/composants/parcours/coquille";
import { TELEPHONE_ATELIER } from "@/reservation/offre";
import { SITE } from "@/site";

export const metadata: Metadata = {
  title: `Annuler ma réservation : ${SITE.nom}`,
  referrer: "no-referrer",
};

// La page du lien d'annulation. Le jeton reste dans le fragment de l'adresse : il n'est jamais
// envoyé au serveur. L'annulation en ligne elle-même arrive avec l'intention suivante.
export default function Annuler() {
  return (
    <Coquille titre="Annuler ma réservation">
      <div className="conteneur grille-centree">
        <section className="carte resultat" aria-labelledby="titre-annuler">
          <div className="resultat-icone" aria-hidden="true">
            <Icone nom="info" />
          </div>
          <h2 id="titre-annuler">L&apos;annulation en ligne arrive bientôt</h2>
          <p className="intro">
            Gardez ce lien&nbsp;: il servira à annuler en ligne. D&apos;ici là,
            pour annuler votre réservation, appelez l&apos;atelier au{" "}
            {TELEPHONE_ATELIER}.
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
