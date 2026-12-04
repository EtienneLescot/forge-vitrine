import type { Metadata } from "next";
import { Coquille } from "@/composants/parcours/coquille";
import {
  ACOMPTE,
  CONDITIONS,
  PRIX_REVISION,
  RESTE_A_REGLER,
  TELEPHONE_ATELIER,
} from "@/reservation/offre";
import { SITE } from "@/site";

export const metadata: Metadata = {
  title: `Conditions générales : ${SITE.nom}`,
};

export default function ConditionsGenerales() {
  return (
    <Coquille
      titre="Conditions générales"
      intro={`Réservation d'une révision en ligne, ${CONDITIONS.libelle}.`}
    >
      <div className="conteneur grille-centree">
        <article className="carte texte">
          <p>
            <strong>Site de démonstration.</strong> La Bicyclerie Mirabelle est
            un atelier fictif&nbsp;: ces conditions illustrent le parcours et
            n&apos;engagent personne. Elles seraient à faire valider par un
            juriste avant toute mise en service réelle.
          </p>
          <h2>La prestation</h2>
          <p>
            La révision complète coûte {PRIX_REVISION}&nbsp;€ TTC. Le client
            réserve un créneau d&apos;une heure pour déposer son vélo&nbsp;; un
            créneau correspond à un vélo.
          </p>
          <h2>L&apos;acompte</h2>
          <p>
            Un acompte de {ACOMPTE}&nbsp;€ TTC, payé en ligne, confirme la
            réservation. Il est déduit du prix de la révision&nbsp;: il reste{" "}
            {RESTE_A_REGLER}&nbsp;€ à régler à l&apos;atelier. Pendant le
            paiement, le créneau est retenu 15 minutes pour le client, puis
            libéré s&apos;il n&apos;est pas payé.
          </p>
          <h2>L&apos;annulation</h2>
          <p>
            Jusqu&apos;à 24&nbsp;h avant le créneau, le client annule en ligne
            et l&apos;acompte lui est remboursé en totalité. À moins de
            24&nbsp;h, l&apos;annulation en ligne n&apos;est plus
            possible&nbsp;: le client appelle l&apos;atelier au{" "}
            {TELEPHONE_ATELIER}.
          </p>
          <h2>Le droit de rétractation</h2>
          <p>
            Le client dispose du droit de rétractation prévu par le code de la
            consommation pour les contrats conclus à distance, dans les
            conditions et avec les exceptions qu&apos;il fixe.
          </p>
        </article>
      </div>
    </Coquille>
  );
}
