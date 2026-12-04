import Link from "next/link";
import { EnTete } from "@/composants/en-tete";
import { Icone } from "@/composants/icones";
import {
  adresseSurUneLigne,
  capitaliser,
  COORDONNEES,
  designerJours,
  formaterPlage,
  formaterPrix,
  HORAIRES,
  insecable,
  lienEmail,
  lienTelephone,
  PRESTATIONS,
  regrouperHoraires,
  type Jour,
} from "@/contenu/atelier";
import { SITE } from "@/site";

const NAVIGATION = [
  { href: "#prestations", libelle: "Prestations et tarifs" },
  { href: "#horaires", libelle: "Horaires" },
  { href: "#contact", libelle: "Venir à l'atelier" },
  { href: "/reserver", libelle: "Réserver une révision" },
];

const TELEPHONE = insecable(COORDONNEES.telephone);
const APPELER = lienTelephone(COORDONNEES.telephone);
const ECRIRE = lienEmail(COORDONNEES.email);
const GROUPES = regrouperHoraires(HORAIRES);

function Velo() {
  return (
    <svg
      viewBox="0 0 240 150"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <g className="velo-roue" strokeWidth={5}>
        <circle cx="56" cy="100" r="38" />
        <circle cx="186" cy="100" r="38" />
      </g>
      <g className="velo-roue" strokeWidth={1.6} opacity={0.55}>
        <path d="M56 62v76M18 100h76M29 73l54 54M83 73l-54 54" />
        <path d="M186 62v76M148 100h76M159 73l54 54M213 73l-54 54" />
      </g>
      <g className="velo-cadre" strokeWidth={6}>
        <path d="M56 100 L116 100 L101 52 Z" />
        <path d="M101 52 L166 52 L116 100" />
        <path d="M166 52 L186 100" />
        <path d="M162 40 L170 62" />
      </g>
      <g className="velo-detail" strokeWidth={5}>
        <path d="M101 52 L97 38" />
        <path d="M84 36 Q97 31 110 36" />
        <path d="M162 40 L158 30 Q168 26 178 31" />
      </g>
      <g className="velo-detail" strokeWidth={4}>
        <circle cx="116" cy="100" r="7" />
        <path d="M116 100 L126 114 M120 114 L132 114" />
      </g>
      <circle cx="56" cy="100" r="4" className="velo-detail" strokeWidth={3} />
      <circle cx="186" cy="100" r="4" className="velo-detail" strokeWidth={3} />
    </svg>
  );
}

/** L'adresse sur deux lignes ; l'espace après le saut de ligne garde un texte lisible d'un seul tenant. */
function AdresseSurDeuxLignes() {
  return (
    <>
      {COORDONNEES.rue}
      <br /> {COORDONNEES.codePostal} {COORDONNEES.ville}
    </>
  );
}

function Accroche() {
  return (
    <section className="accroche" aria-labelledby="titre-accroche">
      <div className="conteneur">
        <div>
          <p className="surtitre">Atelier de quartier · Nancy</p>
          <h1 id="titre-accroche">
            Votre vélo réparé, souvent dans la journée.
          </h1>
          <p className="intro">
            Crevaison, freins, dérailleur ou révision complète&nbsp;: on remet
            en route tous les vélos, électriques compris, à deux coups de pédale
            de chez vous.
          </p>
          <div className="actions">
            <a className="bouton bouton-principal" href={APPELER}>
              <Icone nom="tel" />
              Appeler le {TELEPHONE}
            </a>
            <a className="bouton bouton-contour" href="#contact">
              <Icone nom="lieu" />
              Venir à l&apos;atelier
            </a>
          </div>
          <ul className="garanties">
            <li>
              <Icone nom="ok" />
              Devis gratuit
            </li>
            <li>
              <Icone nom="ok" />
              Sans rendez-vous
            </li>
            <li>
              <Icone nom="ok" />
              Vélos électriques bienvenus
            </li>
          </ul>
        </div>
        <div className="illustration" aria-hidden="true">
          <Velo />
        </div>
      </div>
    </section>
  );
}

/** « Mar. au ven. » à l'écran ; un lecteur d'écran lit « Du mardi au vendredi », sans abréviation. */
function JoursAbreges({ jours }: { jours: Jour[] }) {
  const abrege = designerJours(jours, "abrege");
  if (jours.length === 1) return abrege;
  return (
    <>
      <span aria-hidden="true">{abrege}</span>
      <span className="visuellement-cache">
        {capitaliser(designerJours(jours, "article"))}
      </span>
    </>
  );
}

function InfosPratiques() {
  return (
    <section className="pratique" aria-label="Infos pratiques">
      <div className="conteneur">
        <div className="pratique-carte">
          <div className="pratique-bloc">
            <span className="pratique-pastille" aria-hidden="true">
              <Icone nom="horloge" />
            </span>
            <div>
              <p className="pratique-titre">Horaires</p>
              <p className="pratique-valeur">
                {GROUPES.map(({ jours, plage }) =>
                  plage ? (
                    <span key={jours[0]} className="ligne">
                      <JoursAbreges jours={jours} />
                      &nbsp;:{" "}
                      <span className="insecable">{formaterPlage(plage)}</span>
                    </span>
                  ) : (
                    <span key={jours[0]} className="ligne discret">
                      Fermé {designerJours(jours, "simple")}
                    </span>
                  ),
                )}
              </p>
            </div>
          </div>
          <div className="pratique-bloc">
            <span className="pratique-pastille" aria-hidden="true">
              <Icone nom="lieu" />
            </span>
            <div>
              <p className="pratique-titre">Adresse</p>
              <p className="pratique-valeur">
                <a href="#contact">
                  <AdresseSurDeuxLignes />
                </a>
              </p>
            </div>
          </div>
          <div className="pratique-bloc">
            <span className="pratique-pastille" aria-hidden="true">
              <Icone nom="tel" />
            </span>
            <div>
              <p className="pratique-titre">Téléphone</p>
              <p className="pratique-valeur">
                <a className="tel" href={APPELER}>
                  {TELEPHONE}
                </a>
                <br />
                <span className="discret">Conseil et devis gratuits</span>
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Prestations() {
  return (
    <section
      className="section"
      id="prestations"
      aria-labelledby="titre-prestations"
    >
      <div className="conteneur">
        <div className="section-entete">
          <h2 id="titre-prestations">Nos prestations et tarifs</h2>
          <p>
            Des prix clairs, annoncés avant de commencer. Le devis est gratuit,
            et la plupart des réparations sont faites dans la journée.
          </p>
        </div>
        <ul className="prestations">
          {PRESTATIONS.map(({ nom, description, prix, etiquette }) => {
            const { prefixe, montant } = formaterPrix(prix);
            return (
              <li className="prestation" key={nom}>
                <div className="prestation-haut">
                  <h3>{nom}</h3>
                  <span className="prix">
                    {prefixe && <small>{prefixe} </small>}
                    {montant}
                  </span>
                </div>
                <p>{description}</p>
                {etiquette && <span className="etiquette">{etiquette}</span>}
                {nom === "Révision complète" && (
                  <Link
                    className="bouton bouton-vert bouton-compact reserver"
                    href="/reserver"
                    prefetch={false}
                  >
                    <Icone nom="calendrier" />
                    Réserver une révision
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
        <p className="note-tarifs">
          <Icone nom="info" />
          Tarifs TTC, main-d&apos;œuvre comprise. Les pièces à remplacer sont
          chiffrées sur le devis, toujours gratuit.
        </p>
      </div>
    </section>
  );
}

function Venir() {
  return (
    <section
      className="section section-teintee"
      id="contact"
      aria-label="Horaires et adresse"
    >
      <div className="conteneur venir">
        <div className="carte" id="horaires">
          <h2>Horaires d&apos;ouverture</h2>
          <table className="horaires">
            <caption className="visuellement-cache">
              Horaires d&apos;ouverture de l&apos;atelier, jour par jour
            </caption>
            <tbody>
              {HORAIRES.map(({ jour, plage }) => (
                <tr key={jour} className={plage ? undefined : "ferme"}>
                  <th scope="row">{capitaliser(jour)}</th>
                  <td>{formaterPlage(plage)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="horaires-note">
            Sans rendez-vous&nbsp;: déposez votre vélo aux heures
            d&apos;ouverture.
          </p>
        </div>
        <div className="carte carte-contact">
          <h2>Venir à l&apos;atelier</h2>
          <ul className="coordonnees">
            <li>
              <span className="pratique-pastille" aria-hidden="true">
                <Icone nom="lieu" />
              </span>
              <div>
                <address className="adresse">
                  <AdresseSurDeuxLignes />
                </address>
                <span className="discret">
                  Des arceaux vous attendent devant l&apos;atelier.
                </span>
              </div>
            </li>
            <li>
              <span className="pratique-pastille" aria-hidden="true">
                <Icone nom="tel" />
              </span>
              <div>
                <strong>Téléphone</strong>
                <a href={APPELER}>{TELEPHONE}</a>
              </div>
            </li>
            <li>
              <span className="pratique-pastille" aria-hidden="true">
                <Icone nom="mail" />
              </span>
              <div>
                <strong>E-mail</strong>
                <a href={ECRIRE}>{COORDONNEES.email}</a>
              </div>
            </li>
          </ul>
          <p className="bon-a-savoir">
            <Icone nom="horloge" />
            <span>
              <strong>Bon à savoir&nbsp;:</strong> déposez votre vélo le matin,
              il est souvent prêt le soir même.
            </span>
          </p>
          <div className="actions">
            <a className="bouton bouton-vert" href={APPELER}>
              <Icone nom="tel" />
              Appeler l&apos;atelier
            </a>
            <a className="bouton bouton-contour-vert" href={ECRIRE}>
              <Icone nom="mail" />
              Écrire un e-mail
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

function Pied() {
  return (
    <footer className="pied">
      <div className="conteneur">
        <div className="pied-grille">
          <div>
            <span className="marque-nom">
              {SITE.nom}
              <small>Réparation et entretien de vélos, devis gratuit</small>
            </span>
          </div>
          <div>
            <h2>L&apos;atelier</h2>
            <p>{adresseSurUneLigne(COORDONNEES)}</p>
            <p>
              <a href={APPELER}>{TELEPHONE}</a>
            </p>
            <p>
              <a href={ECRIRE}>{COORDONNEES.email}</a>
            </p>
            <p>
              <a href="/reserver/ma-reservation">Ma réservation</a>
            </p>
          </div>
          <div>
            <h2>Horaires</h2>
            {GROUPES.map(({ jours, plage }) => (
              <p key={jours[0]}>
                {plage
                  ? `${capitaliser(designerJours(jours, "article"))}, ${formaterPlage(plage)}`
                  : `Fermé ${designerJours(jours, "article")}`}
              </p>
            ))}
          </div>
        </div>
        <div className="pied-bas">
          <p>© 2026 {SITE.nom}</p>
          <p className="fiction">
            <Icone nom="info" />
            Site de démonstration&nbsp;: la Bicyclerie Mirabelle est un atelier
            fictif.
          </p>
        </div>
      </div>
    </footer>
  );
}

export default function Accueil() {
  return (
    <>
      <a className="lien-evitement" href="#contenu">
        Aller au contenu
      </a>
      <EnTete liens={NAVIGATION} />
      <main id="contenu">
        <Accroche />
        <InfosPratiques />
        <Prestations />
        <Venir />
      </main>
      <Pied />
    </>
  );
}
