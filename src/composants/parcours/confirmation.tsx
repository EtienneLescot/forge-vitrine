import { COORDONNEES, formaterMontant, insecable } from "@/contenu/atelier";
import type { ReservationAffichee } from "@/paiement/vues";
import { ACOMPTE, RESTE_A_REGLER } from "@/reservation/offre";
import { Icone } from "../icones";
import { BoutonImprimer, LienDAnnulation } from "./actions-confirmation";

const majuscule = (texte: string) =>
  texte.charAt(0).toUpperCase() + texte.slice(1);

/** La carte de la réservation confirmée : le rendez-vous, l'adresse, l'acompte, le reste, la référence. */
export function ReservationConfirmee({
  reservation,
}: {
  reservation: ReservationAffichee;
}) {
  const { creneau } = reservation;
  return (
    <section className="carte resultat" aria-labelledby="titre-confirmee">
      <div className="resultat-icone resultat-icone-ok" aria-hidden="true">
        <Icone nom="ok" />
      </div>
      <h1 id="titre-confirmee">Votre révision est réservée</h1>
      <p className="intro">
        Merci {reservation.prenom}&nbsp;! Nous vous attendons{" "}
        {creneau.date.toLowerCase()} à {creneau.heure}.
      </p>
      <dl className="details">
        <div className="detail">
          <dt>Rendez-vous</dt>
          <dd>
            <span className="grand">
              {majuscule(creneau.dateCourte)}, {creneau.heure}
            </span>
            <br />
            Révision complète, un vélo
          </dd>
        </div>
        <div className="detail">
          <dt>Adresse</dt>
          <dd>
            {COORDONNEES.rue}, {COORDONNEES.codePostal} {COORDONNEES.ville}
            <br />
            <span className="discret">
              Des arceaux vous attendent devant l&apos;atelier.
            </span>
          </dd>
        </div>
        <div className="detail">
          <dt>Acompte payé</dt>
          <dd>
            {formaterMontant(ACOMPTE)}, {reservation.payeLe}
          </dd>
        </div>
        <div className="detail">
          <dt>Reste à régler à l&apos;atelier</dt>
          <dd>
            {formaterMontant(RESTE_A_REGLER)}, pièces éventuelles en sus sur
            devis
          </dd>
        </div>
        <div className="detail">
          <dt>Référence</dt>
          <dd>{reservation.referenceCourte}</dd>
        </div>
        <div className="detail">
          <dt>Contact</dt>
          <dd>{insecable(COORDONNEES.telephone)}</dd>
        </div>
      </dl>
    </section>
  );
}

/**
 * La carte du lien d'annulation, montré une seule fois, avec l'impression et « Ma réservation ».
 * `lien` est null quand il a déjà été montré, ou quand le rendez-vous a lieu dans moins de 24 h.
 */
export function CarteDuLien({
  reservation,
  lien,
  surMaReservation = false,
}: {
  reservation: ReservationAffichee;
  lien: string | null;
  surMaReservation?: boolean;
}) {
  const { creneau } = reservation;
  const telephone = insecable(COORDONNEES.telephone);
  return (
    <section className="carte" aria-labelledby="titre-lien">
      {creneau.moinsDe24h ? (
        <>
          <h2 id="titre-lien">En cas d&apos;empêchement</h2>
          <p className="sous-titre">
            Le rendez-vous a lieu dans moins de 24&nbsp;h&nbsp;: appelez
            l&apos;atelier au {telephone}.
          </p>
        </>
      ) : (
        <>
          <h2 id="titre-lien">
            {lien
              ? "Gardez votre lien d'annulation"
              : "Annuler votre réservation"}
          </h2>
          <p className="sous-titre">
            Annulation gratuite, acompte remboursé, jusqu&apos;au{" "}
            <strong>{creneau.limiteAnnulation}</strong>.{" "}
            {lien
              ? "Ce lien est personnel : ne le partagez pas. Il ne vous sera montré qu'une fois."
              : "Votre lien d'annulation vous a été montré une seule fois. Vous pouvez aussi appeler l'atelier au " +
                telephone +
                "."}
          </p>
          {lien && <LienDAnnulation lien={lien} />}
          {surMaReservation && (
            <div className="boutons boutons-gauche">
              <a className="bouton bouton-contour-vert" href="/annuler">
                <Icone nom="retour" />
                Annuler ma réservation
              </a>
            </div>
          )}
        </>
      )}
      <div className="boutons boutons-gauche">
        <BoutonImprimer />
        {!surMaReservation && (
          <a
            className="bouton bouton-contour-vert bouton-compact"
            href="/reserver/ma-reservation"
          >
            <Icone nom="calendrier" />
            Ma réservation sur cet appareil
          </a>
        )}
      </div>
      <p className="note">
        <Icone nom="info" />
        Vous retrouvez cette page sur ce navigateur depuis « Ma réservation »,
        jusqu&apos;au rendez-vous. Sur un autre appareil, appelez
        l&apos;atelier.
      </p>
    </section>
  );
}
