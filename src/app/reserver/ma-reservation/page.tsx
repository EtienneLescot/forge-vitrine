import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Icone } from "@/composants/icones";
import {
  CarteDuLien,
  ReservationConfirmee,
} from "@/composants/parcours/confirmation";
import { Coquille } from "@/composants/parcours/coquille";
import { ReservationNonConfirmeeAffichee } from "@/composants/parcours/non-confirmee";
import { CreneauChoisi } from "@/composants/parcours/recapitulatif";
import { getDb } from "@/db/client";
import { prestataireDuServeur } from "@/paiement/prestataire";
import { vueDeMaReservation } from "@/paiement/vues";
import { COOKIE_RESERVATION } from "@/reservation/demande-de-retenue";
import { maintenant } from "@/reservation/horloge";
import { ACOMPTE, TELEPHONE_ATELIER } from "@/reservation/offre";
import { vueDeLaRetenue, type RetenueAffichee } from "@/reservation/vues";
import { SITE } from "@/site";

export const metadata: Metadata = {
  title: `Ma réservation : ${SITE.nom}`,
  referrer: "no-referrer",
};

function etatDeLaRetenue(r: RetenueAffichee): string {
  if (r.confirmee) return "réservé";
  return r.enCours ? `retenu jusqu'à ${r.jusqua}` : "retenue terminée";
}

/** « Ma réservation » : la réservation confirmée à venir de ce navigateur, sinon ses retenues. */
export default async function MaReservation() {
  const jeton = (await cookies()).get(COOKIE_RESERVATION)?.value;
  const db = getDb();
  const instant = maintenant();
  const { confirmee, reprendre, nonConfirmee } = await vueDeMaReservation(
    db,
    prestataireDuServeur(),
    jeton,
    instant,
  );
  if (confirmee) {
    return (
      <Coquille>
        <div className="conteneur grille-centree">
          <ReservationConfirmee reservation={confirmee.reservation} />
          <CarteDuLien
            reservation={confirmee.reservation}
            lien={confirmee.lienAnnulation}
            surMaReservation
          />
        </div>
      </Coquille>
    );
  }
  const vue = await vueDeLaRetenue(db, jeton, instant);
  if (nonConfirmee && !vue?.enCours) {
    return (
      <Coquille>
        <div className="conteneur grille-centree">
          <ReservationNonConfirmeeAffichee reservation={nonConfirmee} />
        </div>
      </Coquille>
    );
  }

  if (!vue) {
    return (
      <Coquille titre="Ma réservation">
        <div className="conteneur grille-centree">
          <section className="carte resultat" aria-labelledby="titre-retenue">
            <div className="resultat-icone" aria-hidden="true">
              <Icone nom="info" />
            </div>
            <h2 id="titre-retenue">
              Aucune réservation en cours sur ce navigateur
            </h2>
            <p className="intro">
              Une réservation ne s&apos;affiche que sur le navigateur qui
              l&apos;a faite. Pour toute question, appelez l&apos;atelier au{" "}
              {TELEPHONE_ATELIER}.
            </p>
            <div className="boutons">
              <a className="bouton bouton-principal" href="/reserver">
                Réserver une révision
              </a>
            </div>
          </section>
        </div>
      </Coquille>
    );
  }

  return (
    <Coquille
      titre={
        vue.enCours ? "Votre créneau est retenu" : "Votre retenue a pris fin"
      }
      etape={3}
    >
      <div className="conteneur grille-centree">
        <section className="carte resultat" aria-labelledby="titre-retenue">
          <div className="resultat-icone" aria-hidden="true">
            <Icone nom="horloge" />
          </div>
          {vue.enCours ? (
            <>
              <h2 id="titre-retenue">Retenu jusqu&apos;à {vue.jusqua}</h2>
              <p className="intro">
                {vue.prenom}, ce créneau vous est réservé jusqu&apos;à{" "}
                {vue.jusqua}, le temps de payer l&apos;acompte de {ACOMPTE}
                &nbsp;€. Personne d&apos;autre ne peut le prendre d&apos;ici là.
              </p>
            </>
          ) : (
            <>
              <h2 id="titre-retenue">La retenue a pris fin à {vue.jusqua}</h2>
              <p className="intro">
                {vue.prenom}, l&apos;acompte n&apos;a pas été payé à
                temps&nbsp;: le créneau est de nouveau proposé à tous.
              </p>
            </>
          )}
          <dl className="details">
            <div className="detail">
              <dt>Créneau</dt>
              <dd>
                <CreneauChoisi creneau={vue.creneau} />
              </dd>
            </div>
            <div className="detail">
              <dt>Fin de la retenue</dt>
              <dd className="grand">{vue.jusqua}</dd>
            </div>
          </dl>
          <p className="intro">
            {vue.enCours
              ? `Terminez le paiement sur la page de notre prestataire avant ${vue.jusqua} : passé ce délai, sans paiement, le créneau est de nouveau proposé à tous.`
              : "Pour réserver, choisissez de nouveau un créneau."}{" "}
            Pour toute question, appelez l&apos;atelier au {TELEPHONE_ATELIER}.
          </p>
          <div className="boutons">
            {vue.enCours && reprendre && (
              <a className="bouton bouton-principal" href={reprendre}>
                <Icone nom="cadenas" />
                Reprendre le paiement
              </a>
            )}
            <a className="bouton bouton-contour-vert" href="/reserver">
              Voir les créneaux
            </a>
          </div>
        </section>
        {vue.autres.length > 0 && (
          <section className="carte" aria-labelledby="titre-autres">
            <h2 id="titre-autres">Vos autres créneaux sur ce navigateur</h2>
            <ul className="lignes">
              {vue.autres.map((r) => (
                <li key={r.creneau.debut}>
                  <span>
                    {r.creneau.date}, {r.creneau.heures}
                  </span>
                  <span className="montant">{etatDeLaRetenue(r)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Coquille>
  );
}
