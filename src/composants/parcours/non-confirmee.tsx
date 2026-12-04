import type {
  AnnulationAffichee,
  ReservationNonConfirmee,
} from "@/paiement/vues";
import { ACOMPTE, TELEPHONE_ATELIER } from "@/reservation/offre";
import { Icone } from "../icones";

type Etape = { readonly fait: boolean; readonly texte: string };

function Chronologie({ etapes }: { etapes: readonly Etape[] }) {
  return (
    <ul className="chronologie">
      {etapes.map((e) => (
        <li key={e.texte}>
          <span
            className={e.fait ? "point" : "point point-attente"}
            aria-hidden="true"
          >
            <Icone nom={e.fait ? "ok" : "horloge"} />
          </span>
          {e.texte}
        </li>
      ))}
    </ul>
  );
}

/** Le paiement tardif : le créneau repris, le remboursement demandé puis effectué, ou son échec. */
function PaiementTardif({
  reservation: r,
}: {
  reservation: Extract<ReservationNonConfirmee, { type: "paiement-tardif" }>;
}) {
  const creneau = `${r.creneau.date.toLowerCase()} à ${r.creneau.heure}`;
  const etapes: Etape[] = [
    {
      fait: true,
      texte: `Paiement de ${ACOMPTE} € reçu ${r.payeLe}, après la fin de votre retenue à ${r.finDeRetenue}`,
    },
    {
      fait: true,
      texte: `Créneau du ${creneau} réservé entre-temps par un autre client`,
    },
  ];
  if (r.remboursement === "echec") {
    etapes.push({
      fait: false,
      texte: `Le remboursement automatique n'a pas abouti : l'atelier vous rembourse par un autre moyen`,
    });
  } else {
    etapes.push(
      r.remboursement === "effectue"
        ? {
            fait: true,
            texte: `Remboursement de ${ACOMPTE} € effectué par notre prestataire`,
          }
        : {
            fait: true,
            texte: `Remboursement de ${ACOMPTE} € demandé à notre prestataire`,
          },
      {
        fait: false,
        texte:
          "Crédit sur votre relevé sous 5 à 10 jours ouvrés, selon votre banque",
      },
    );
  }
  return (
    <section className="carte resultat" aria-labelledby="titre-non-confirmee">
      <div className="resultat-icone" aria-hidden="true">
        <Icone nom="horloge" />
      </div>
      <h1 id="titre-non-confirmee">
        Le créneau a été repris, votre acompte vous est rendu
      </h1>
      <p className="intro">
        {r.prenom}, votre paiement est arrivé après la fin de votre retenue, et
        le {creneau} a été réservé entre-temps par un autre client. Votre
        acompte de {ACOMPTE}&nbsp;€ vous est remboursé automatiquement.
      </p>
      <Chronologie etapes={etapes} />
      <p className="note-centree">
        Pour toute question, appelez l&apos;atelier au {TELEPHONE_ATELIER}.
      </p>
      <div className="boutons">
        <a className="bouton bouton-principal" href="/reserver">
          Réserver un autre créneau
        </a>
      </div>
    </section>
  );
}

/** Maquette 5b : la réservation annulée par son client, et où en est son remboursement. */
export function ReservationAnnulee({
  annulation: a,
}: {
  annulation: AnnulationAffichee;
}) {
  const echec = a.remboursement === "echec";
  const etapes: Etape[] = [
    { fait: true, texte: `Annulation enregistrée ${a.annuleeLe}` },
  ];
  if (echec) {
    etapes.push({
      fait: false,
      texte:
        "Le remboursement automatique n'a pas abouti : l'atelier vous rembourse par un autre moyen",
    });
  } else {
    etapes.push(
      {
        fait: true,
        texte:
          a.remboursement === "effectue"
            ? `Remboursement de ${ACOMPTE} € effectué par notre prestataire`
            : `Remboursement de ${ACOMPTE} € demandé à notre prestataire : en cours`,
      },
      {
        fait: false,
        texte:
          "Crédit sur votre relevé sous 5 à 10 jours ouvrés, selon votre banque",
      },
    );
  }
  return (
    <section className="carte resultat" aria-labelledby="titre-annulee">
      <div className="resultat-icone resultat-icone-ok" aria-hidden="true">
        <Icone nom="ok" />
      </div>
      <h1 id="titre-annulee">Réservation annulée</h1>
      <p className="intro">
        Votre créneau du {a.creneau.dateCourte} à {a.creneau.heure} est libéré
        {echec ? "." : ", et votre acompte vous est remboursé."}
      </p>
      <Chronologie etapes={etapes} />
      {echec && (
        <p className="note-centree">
          Pour toute question, appelez l&apos;atelier au {TELEPHONE_ATELIER}.
        </p>
      )}
      <div className="boutons">
        <a className="bouton bouton-principal" href="/reserver">
          Réserver un autre créneau
        </a>
      </div>
    </section>
  );
}

/** Ce qu'est devenue une réservation payée qui n'est pas confirmée, expliqué au client. */
export function ReservationNonConfirmeeAffichee({
  reservation,
}: {
  reservation: ReservationNonConfirmee;
}) {
  if (reservation.type === "paiement-tardif")
    return <PaiementTardif reservation={reservation} />;
  if (reservation.type === "annulee")
    return <ReservationAnnulee annulation={reservation.annulation} />;
  return (
    <section className="carte resultat" aria-labelledby="titre-non-confirmee">
      <div className="resultat-icone" aria-hidden="true">
        <Icone nom="info" />
      </div>
      <h1 id="titre-non-confirmee">
        Votre réservation est en cours de vérification
      </h1>
      <p className="intro">
        {reservation.prenom}, votre réservation du{" "}
        {reservation.creneau.date.toLowerCase()} à {reservation.creneau.heure}{" "}
        demande une vérification de l&apos;atelier. Appelez l&apos;atelier au{" "}
        {TELEPHONE_ATELIER}.
      </p>
    </section>
  );
}
