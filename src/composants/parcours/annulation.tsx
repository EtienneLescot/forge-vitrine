// Ce que montre la page d'annulation, selon la réponse du serveur : la réservation à annuler
// (maquette 5), l'annulation enregistrée (maquette 5b), le refus à moins de 24 h (maquette 6), ou une
// page générique qui ne dit rien d'une réservation. Aucun de ces textes ne dit que l'acompte est perdu.
import {
  COORDONNEES,
  HORAIRES,
  horairesEnUneLigne,
  insecable,
  lienTelephone,
} from "@/contenu/atelier";
import type {
  ReservationAAnnuler,
  VueDAnnulation,
} from "@/paiement/annulation";
import { ACOMPTE } from "@/reservation/offre";
import { Icone } from "../icones";
import { ReservationAnnulee } from "./non-confirmee";

/** Ce que la page affiche : la réponse du serveur, ou l'attente de cette réponse. */
export type Affichage =
  | VueDAnnulation
  | { readonly statut: "chargement" }
  | { readonly statut: "indisponible" }
  | { readonly statut: "incertaine" };

const TELEPHONE = insecable(COORDONNEES.telephone);

const majuscule = (texte: string) =>
  texte.charAt(0).toUpperCase() + texte.slice(1);

function Details({ reservation: r }: { reservation: ReservationAAnnuler }) {
  return (
    <dl className="details">
      <div className="detail">
        <dt>Rendez-vous</dt>
        <dd>
          <span className="grand">
            {majuscule(r.creneau.dateCourte)}, {r.creneau.heure}
          </span>
          <br />
          Révision complète, un vélo
        </dd>
      </div>
      <div className="detail">
        <dt>Réservé par</dt>
        <dd>
          {r.prenom}
          <br />
          <span className="discret">Référence {r.referenceCourte}</span>
        </dd>
      </div>
    </dl>
  );
}

/** Maquette 5 : la réservation, le remboursement promis, et le seul geste qui annule. */
function AAnnuler({
  reservation: r,
  annuler,
  envoi,
}: {
  reservation: ReservationAAnnuler;
  annuler: () => void;
  envoi: boolean;
}) {
  const parLeLien = !r.reference;
  const rassurer = `Ouvrir ${parLeLien ? "ce lien" : "cette page"} n'annule rien : l'annulation ne part qu'avec le bouton ci-dessus.`;
  return (
    <section className="carte annulation" aria-labelledby="titre-annulation">
      <h1 id="titre-annulation">Annuler ma réservation</h1>
      <p className="sous-titre">Il est {r.ilEst}.</p>
      <Details reservation={r} />
      <div className="encadre encadre-vert">
        <Icone nom="retour" />
        <p>
          <strong>Annulation gratuite jusqu&apos;à {r.jusqua}</strong>
          Votre acompte de {ACOMPTE}&nbsp;€ vous sera remboursé en totalité, sur
          la carte utilisée pour payer&nbsp;; le crédit apparaît sous 5 à 10
          jours ouvrés, selon votre banque.
        </p>
      </div>
      <div className="boutons boutons-gauche">
        <button
          type="button"
          className="bouton bouton-principal"
          onClick={annuler}
          disabled={envoi}
        >
          Annuler et être remboursé de {ACOMPTE}&nbsp;€
        </button>
        <a
          className="bouton bouton-contour-vert"
          href={parLeLien ? "/" : "/reserver/ma-reservation"}
        >
          Garder ma réservation
        </a>
      </div>
      <p className="note" role="status">
        <Icone nom="info" />
        {envoi ? "Annulation en cours d'envoi…" : rassurer}
      </p>
    </section>
  );
}

/** Le bouton qui appelle l'atelier, sur un téléphone ; ailleurs, le numéro se lit. */
function AppelerLAtelier() {
  return (
    <a
      className="bouton bouton-principal"
      href={lienTelephone(COORDONNEES.telephone)}
    >
      <Icone nom="tel" />
      Appeler l&apos;atelier au {TELEPHONE}
    </a>
  );
}

/** Maquette 6 : à moins de 24 h, pourquoi, et l'atelier à appeler. Jamais « acompte perdu ». */
function Refusee({ reservation: r }: { reservation: ReservationAAnnuler }) {
  const quand = r.creneau.relatif
    ? `${r.creneau.relatif}, ${r.creneau.dateCourte}`
    : `le ${r.creneau.dateCourte}`;
  return (
    <section
      className="carte resultat refus"
      aria-labelledby="titre-annulation"
    >
      <div className="resultat-icone" aria-hidden="true">
        <Icone nom="horloge" />
      </div>
      <h1 id="titre-annulation">
        L&apos;annulation en ligne n&apos;est plus possible
      </h1>
      <p className="intro">
        Votre rendez-vous a lieu {quand} à {r.creneau.heure}&nbsp;: il reste
        moins de 24&nbsp;h.
      </p>
      <p className="note note-heure">Il est {r.ilEst}.</p>
      <Details reservation={r} />
      <div className="encadre">
        <Icone nom="info" />
        <p>
          <strong>Pourquoi&nbsp;?</strong>
          L&apos;annulation en ligne, avec remboursement de l&apos;acompte, est
          ouverte jusqu&apos;à 24&nbsp;h avant le rendez-vous, soit jusqu&apos;à{" "}
          {r.jusqua}. Si vous ne pouvez pas venir, prévenez-nous&nbsp;: nous
          verrons ensemble ce qui est possible, et le créneau pourra servir à un
          autre cycliste.
        </p>
      </div>
      <div className="boutons">
        <AppelerLAtelier />
      </div>
      <p className="note note-heure">{horairesEnUneLigne(HORAIRES)}.</p>
    </section>
  );
}

/** Un lien inventé, usé ou échu : la même page, qui ne dit rien d'une réservation (M15). */
function NonValable() {
  return (
    <section className="carte resultat" aria-labelledby="titre-annulation">
      <div className="resultat-icone" aria-hidden="true">
        <Icone nom="info" />
      </div>
      <h1 id="titre-annulation">
        Ce lien d&apos;annulation n&apos;est pas valable
      </h1>
      <p className="intro">
        Il est peut-être incomplet, il a déjà servi, ou le rendez-vous a
        commencé. Sur le navigateur de votre réservation, retrouvez-la dans « Ma
        réservation »&nbsp;; sinon, appelez l&apos;atelier au {TELEPHONE}.
      </p>
      <div className="boutons">
        <a
          className="bouton bouton-contour-vert"
          href="/reserver/ma-reservation"
        >
          Ma réservation
        </a>
        <AppelerLAtelier />
      </div>
    </section>
  );
}

function Message({ titre, texte }: { titre: string; texte: string }) {
  return (
    <section className="carte resultat" aria-labelledby="titre-annulation">
      <div className="resultat-icone" aria-hidden="true">
        <Icone nom="horloge" />
      </div>
      <h1 id="titre-annulation">{titre}</h1>
      <p className="intro">{texte}</p>
    </section>
  );
}

/** La page d'annulation, dans l'état que la réponse du serveur donne. */
export function AffichageDAnnulation({
  vue,
  annuler,
  envoi = false,
}: {
  vue: Affichage;
  annuler: () => void;
  envoi?: boolean;
}) {
  switch (vue.statut) {
    case "annulable":
      return (
        <AAnnuler
          reservation={vue.reservation}
          annuler={annuler}
          envoi={envoi}
        />
      );
    case "trop-tard":
      return <Refusee reservation={vue.reservation} />;
    case "annulee":
      return <ReservationAnnulee annulation={vue.annulation} />;
    case "inconnue":
      return <NonValable />;
    case "indisponible":
      return (
        <Message
          titre="L'annulation en ligne est momentanément indisponible"
          texte={`Réessayez dans quelques minutes, ou appelez l'atelier au ${TELEPHONE}.`}
        />
      );
    case "incertaine":
      return (
        <Message
          titre="Nous ne savons pas si votre annulation est partie"
          texte={`La connexion a été coupée avant la réponse. Sur le navigateur de votre réservation, « Ma réservation » l'indique ; sinon, appelez l'atelier au ${TELEPHONE}. Rien ne sera remboursé deux fois.`}
        />
      );
    case "chargement":
      return (
        <Message
          titre="Lecture de votre réservation…"
          texte={`Si rien ne s'affiche, appelez l'atelier au ${TELEPHONE}.`}
        />
      );
  }
}
