import type { Metadata } from "next";
import { Coquille } from "@/composants/parcours/coquille";
import { PageDAnnulation } from "@/composants/parcours/page-d-annulation";
import { TELEPHONE_ATELIER } from "@/reservation/offre";
import { SITE } from "@/site";

export const metadata: Metadata = {
  title: `Annuler ma réservation : ${SITE.nom}`,
  referrer: "no-referrer",
};

// La page du lien d'annulation. Le jeton reste dans le fragment de l'adresse : le serveur rend une
// page sans aucune donnée, puis le navigateur lit le jeton et demande quoi afficher, par POST.
// Ouvrir la page n'annule rien ; sans script (aperçu de messagerie), rien n'est même demandé.
export default function Annuler() {
  return (
    <Coquille>
      <div className="conteneur grille-centree">
        <PageDAnnulation />
        <noscript>
          <p className="note-centree">
            L&apos;annulation en ligne demande JavaScript. Vous pouvez aussi
            appeler l&apos;atelier au {TELEPHONE_ATELIER}.
          </p>
        </noscript>
      </div>
    </Coquille>
  );
}
