import type { ReactNode } from "react";
import { formaterMontant } from "@/contenu/atelier";
import type { DescriptionDeCreneau } from "@/reservation/description";
import { ACOMPTE, PRIX_REVISION, RESTE_A_REGLER } from "@/reservation/offre";
import { Icone } from "../icones";

/** Le créneau choisi, en tête du récapitulatif. */
export function CreneauChoisi({ creneau }: { creneau: DescriptionDeCreneau }) {
  return (
    <div className="recap-creneau">
      <Icone nom="calendrier" />
      <div>
        <strong>{creneau.date}</strong>
        <span>
          {creneau.heures} · {creneau.relatif ?? "un vélo"}
        </span>
      </div>
    </div>
  );
}

/** Le récapitulatif : le créneau, la révision à 59 €, ce qui reste à régler à l'atelier et l'acompte en ligne. */
export function Recapitulatif({
  creneau,
  action,
}: {
  creneau: DescriptionDeCreneau | null;
  action?: ReactNode;
}) {
  return (
    <aside className="carte recap" aria-labelledby="titre-recap">
      <h2 id="titre-recap">Récapitulatif</h2>
      {creneau ? (
        <CreneauChoisi creneau={creneau} />
      ) : (
        <p className="vide">Choisissez un créneau dans le calendrier.</p>
      )}
      <ul className="lignes">
        <li>
          <span>Révision complète</span>
          <span className="montant">{formaterMontant(PRIX_REVISION)}</span>
        </li>
        <li>
          <span>Reste à régler à l&apos;atelier</span>
          <span className="montant">{formaterMontant(RESTE_A_REGLER)}</span>
        </li>
        <li className="total">
          <span>Acompte à payer en ligne</span>
          <span className="montant">{formaterMontant(ACOMPTE)}</span>
        </li>
      </ul>
      {action}
      {!creneau?.moinsDe24h && (
        <div className="encadre encadre-vert">
          <Icone nom="retour" />
          <p>
            <strong>Annulation gratuite jusqu&apos;à 24 h avant</strong>
            L&apos;acompte vous est alors remboursé en totalité.
          </p>
        </div>
      )}
    </aside>
  );
}
