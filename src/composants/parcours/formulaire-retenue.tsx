"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import type { Champ, ErreursDeChamps } from "@/reservation/coordonnees";
import {
  quandCommence,
  type DescriptionDeCreneau,
} from "@/reservation/description";
import {
  demanderRetenue,
  lireFormulaire,
  messagesDeRefus,
  type Issue,
} from "@/reservation/formulaire";
import { Icone } from "../icones";
import { Recapitulatif } from "./recapitulatif";

type Alerte = Exclude<Issue, { type: "paiement" } | { type: "champs" }>;

const LIBELLES: Record<Champ, string> = {
  prenom: "prénom",
  nom: "nom",
  email: "e-mail",
  telephone: "téléphone",
  conditions: "conditions",
  accordMoinsDe24h: "accord pour un rendez-vous à moins de 24 h",
};
const ORDRE: Champ[] = [
  "prenom",
  "nom",
  "email",
  "telephone",
  "conditions",
  "accordMoinsDe24h",
];

const majuscule = (texte: string) =>
  texte.charAt(0).toUpperCase() + texte.slice(1);

export function lienPourChanger(creneau: DescriptionDeCreneau): string {
  return `/reserver?semaine=${creneau.semaine}&creneau=${encodeURIComponent(creneau.debut)}`;
}

function Erreur({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p className="erreur" id={id}>
      <Icone nom="info" />
      {message}
    </p>
  );
}

function ChampTexte({
  id,
  libelle,
  type = "text",
  autoComplete,
  inputMode,
  aide,
  erreur,
}: {
  id: Champ;
  libelle: string;
  type?: string;
  autoComplete: string;
  inputMode?: "tel" | "email";
  aide?: ReactNode;
  erreur?: string;
}) {
  const decrit = [aide ? `aide-${id}` : null, erreur ? `erreur-${id}` : null]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="champ">
      <label htmlFor={id}>{libelle}</label>
      <input
        id={id}
        name={id}
        type={type}
        autoComplete={autoComplete}
        inputMode={inputMode}
        required
        aria-invalid={erreur ? "true" : undefined}
        aria-describedby={decrit || undefined}
      />
      {aide && (
        <p className="aide" id={`aide-${id}`}>
          {aide}
        </p>
      )}
      <Erreur id={`erreur-${id}`} message={erreur} />
    </div>
  );
}

/** Les conditions d'annulation du créneau choisi, avant le paiement. */
export function ConditionsDAnnulation({
  creneau,
  telephone,
}: {
  creneau: DescriptionDeCreneau;
  telephone: string;
}) {
  return (
    <>
      {creneau.moinsDe24h && (
        <div className="encadre avertissement" id="avertissement-24h">
          <Icone nom="horloge" />
          <p>
            <strong>Ce rendez-vous a lieu dans moins de 24&nbsp;h</strong>
            Il est {creneau.heureActuelle} et votre créneau commence{" "}
            {quandCommence(creneau)}&nbsp;: l&apos;acompte de 20&nbsp;€ ne
            pourra pas être remboursé en ligne. En cas d&apos;empêchement,
            appelez l&apos;atelier.
          </p>
        </div>
      )}
      <ul className="conditions">
        {creneau.moinsDe24h ? (
          <li>
            <span className="pastille" aria-hidden="true">
              <Icone nom="tel" />
            </span>
            <p>
              <strong>Pas d&apos;annulation en ligne</strong>
              Le rendez-vous a lieu dans moins de 24&nbsp;h&nbsp;: pour tout
              empêchement, appelez l&apos;atelier au {telephone}.
            </p>
          </li>
        ) : (
          <>
            <li>
              <span className="pastille" aria-hidden="true">
                <Icone nom="retour" />
              </span>
              <p>
                <strong>Jusqu&apos;au {creneau.limiteAnnulation}</strong>
                Vous annulez en ligne, avec le lien reçu à la
                confirmation&nbsp;: l&apos;acompte de 20&nbsp;€ vous est
                remboursé en totalité.
              </p>
            </li>
            <li>
              <span className="pastille" aria-hidden="true">
                <Icone nom="tel" />
              </span>
              <p>
                <strong>Moins de 24&nbsp;h avant le rendez-vous</strong>
                L&apos;annulation en ligne n&apos;est plus possible&nbsp;:
                appelez l&apos;atelier au {telephone}.
              </p>
            </li>
          </>
        )}
        <li>
          <span className="pastille" aria-hidden="true">
            <Icone nom="info" />
          </span>
          <p>
            <strong>À l&apos;atelier</strong>
            Les 20&nbsp;€ sont déduits du prix de la révision&nbsp;: il reste
            39&nbsp;€ à régler. Les pièces à changer figurent sur le devis,
            toujours gratuit.
          </p>
        </li>
      </ul>
    </>
  );
}

function Case({
  id,
  erreur,
  children,
}: {
  id: "conditions" | "accordMoinsDe24h";
  erreur?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="case">
        <input
          type="checkbox"
          id={id}
          name={id}
          required
          aria-invalid={erreur ? "true" : undefined}
          aria-describedby={erreur ? `erreur-${id}` : undefined}
        />
        <label htmlFor={id}>{children}</label>
      </div>
      <Erreur id={`erreur-${id}`} message={erreur} />
    </div>
  );
}

/** L'alerte d'un refus : le créneau est pris (avec les créneaux libres les plus proches), ou un autre motif. */
export function AlerteDeRefus({
  alerte,
  telephone,
  choisir,
}: {
  alerte: Alerte;
  telephone: string;
  choisir: (creneau: DescriptionDeCreneau) => void;
}) {
  if (alerte.type === "message") {
    return (
      <div className="alerte" role="alert">
        <strong>{alerte.titre}</strong>
        <p>{alerte.texte}</p>
      </div>
    );
  }
  return (
    <div className="alerte" role="alert">
      <strong>{alerte.titre}</strong>
      {alerte.proches.length > 0 ? (
        <>
          <p>{messagesDeRefus(telephone).choisir}</p>
          <ul aria-label="Créneaux libres les plus proches">
            {alerte.proches.map((p) => (
              <li key={p.debut}>
                <button
                  type="button"
                  className="proche"
                  onClick={() => choisir(p)}
                >
                  {majuscule(p.dateCourte)} à {p.heure}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>
          Aucun créneau n&apos;est libre dans les 30 prochains jours&nbsp;:
          appelez l&apos;atelier au {telephone}.
        </p>
      )}
    </div>
  );
}

/** La page des coordonnées : le formulaire, les conditions, et le récapitulatif qui suit le créneau choisi. */
export function FormulaireRetenue({
  creneau: initial,
  conditionsVersion,
  telephone,
}: {
  creneau: DescriptionDeCreneau;
  conditionsVersion: string;
  telephone: string;
}) {
  const [creneau, setCreneau] = useState(initial);
  const [erreurs, setErreurs] = useState<ErreursDeChamps>({});
  const [alerte, setAlerte] = useState<Alerte | null>(null);
  const [annonce, setAnnonce] = useState("");
  const enCours = useRef(false);
  const formulaire = useRef<HTMLFormElement>(null);

  // Après un refus de champs, le focus va au premier champ à corriger.
  useEffect(() => {
    const premier = ORDRE.find((c) => erreurs[c]);
    if (premier)
      formulaire.current
        ?.querySelector<HTMLInputElement>(`#${premier}`)
        ?.focus();
  }, [erreurs]);

  async function envoyer(evenement: FormEvent<HTMLFormElement>) {
    evenement.preventDefault();
    if (enCours.current) return;
    enCours.current = true;
    const corps = lireFormulaire(
      new FormData(evenement.currentTarget),
      creneau.debut,
      conditionsVersion,
    );
    const issue = await demanderRetenue(fetch, corps, telephone);
    if (issue.type === "paiement") {
      // Vers la page de paiement du prestataire ; le formulaire reste bloqué pendant le départ.
      window.location.assign(issue.url);
      return;
    }
    enCours.current = false;
    if (issue.type === "champs") {
      // Le créneau a pu passer sous les 24 h depuis l'ouverture : la page suit ce que dit le serveur.
      if (issue.creneau?.debut === creneau.debut) setCreneau(issue.creneau);
      setAlerte(null);
      setErreurs(issue.erreurs);
      return;
    }
    setErreurs({});
    setAlerte(issue);
  }

  function choisir(nouveau: DescriptionDeCreneau) {
    setCreneau(nouveau);
    setAlerte(null);
    setErreurs({});
    setAnnonce(`Créneau choisi : ${nouveau.dateCourte} à ${nouveau.heure}.`);
    window.history.replaceState(
      null,
      "",
      `/reserver/coordonnees?creneau=${encodeURIComponent(nouveau.debut)}`,
    );
  }

  const aCorriger = ORDRE.filter((c) => erreurs[c]).map((c) => LIBELLES[c]);

  return (
    <div className="conteneur grille">
      <form
        ref={formulaire}
        noValidate
        onSubmit={envoyer}
        aria-label="Vos coordonnées et les conditions"
      >
        <section className="carte" aria-labelledby="titre-coordonnees">
          <h2 id="titre-coordonnees">Qui dépose le vélo&nbsp;?</h2>
          <p className="sous-titre">Tous les champs sont obligatoires.</p>
          <div role="alert">
            {aCorriger.length > 0 && (
              <p className="erreur">
                <Icone nom="info" />À corriger&nbsp;: {aCorriger.join(", ")}.
              </p>
            )}
          </div>
          <div className="champs">
            <ChampTexte
              id="prenom"
              libelle="Prénom"
              autoComplete="given-name"
              erreur={erreurs.prenom}
            />
            <ChampTexte
              id="nom"
              libelle="Nom"
              autoComplete="family-name"
              erreur={erreurs.nom}
            />
            <ChampTexte
              id="email"
              libelle="E-mail"
              type="email"
              inputMode="email"
              autoComplete="email"
              erreur={erreurs.email}
            />
            <ChampTexte
              id="telephone"
              libelle="Téléphone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              aide="Pour vous prévenir en cas d'imprévu à l'atelier."
              erreur={erreurs.telephone}
            />
          </div>
          <p className="mention">
            Vos coordonnées servent à gérer votre réservation (exécution du
            contrat). Elles sont gardées jusqu&apos;au rendez-vous, puis 13 mois
            en archive pour répondre à une éventuelle contestation, puis
            effacées&nbsp;; si vous ne payez pas, elles sont effacées 24&nbsp;h
            après la fin de la retenue. Un cookie strictement nécessaire garde
            votre réservation sur ce navigateur jusqu&apos;au rendez-vous. Le
            paiement est traité par notre prestataire, Stripe, qui vous
            demandera votre e-mail et agit aussi comme responsable de traitement
            pour la lutte contre la fraude. Vos droits, les durées détaillées et
            notre contact&nbsp;:{" "}
            <a href="/donnees-personnelles" target="_blank" rel="noopener">
              Données personnelles
            </a>
            .
          </p>
        </section>

        <section className="carte" aria-labelledby="titre-conditions">
          <h2 id="titre-conditions">Conditions d&apos;annulation</h2>
          <p className="sous-titre">À lire avant de payer.</p>
          <ConditionsDAnnulation creneau={creneau} telephone={telephone} />
          <Case id="conditions" erreur={erreurs.conditions}>
            J&apos;accepte les{" "}
            <a href="/conditions-generales" target="_blank" rel="noopener">
              conditions générales
            </a>
            , qui décrivent aussi le droit de rétractation, et les conditions
            d&apos;annulation ci-dessus.
          </Case>
          {creneau.moinsDe24h && (
            <Case
              id="accordMoinsDe24h"
              erreur={erreurs.accordMoinsDe24h}
              key={creneau.debut}
            >
              J&apos;ai compris que l&apos;acompte de ce rendez-vous, qui a lieu
              dans moins de 24&nbsp;h, ne sera pas remboursé en ligne.
            </Case>
          )}
          {alerte && (
            <AlerteDeRefus
              alerte={alerte}
              telephone={telephone}
              choisir={choisir}
            />
          )}
          <p className="visuellement-cache" aria-live="polite">
            {annonce}
          </p>
          <div className="actions-bas">
            <a className="lien-retour" href={lienPourChanger(creneau)}>
              ← Changer de créneau
            </a>
            <button type="submit" className="bouton bouton-principal">
              <Icone nom="cadenas" />
              Payer l&apos;acompte de 20&nbsp;€
            </button>
          </div>
          <p className="note">
            <Icone nom="horloge" />
            Le créneau vous est réservé 15 minutes, le temps de payer.
          </p>
          <p className="note">
            <Icone nom="bouclier" />
            Paiement sécurisé sur la page de notre prestataire. L&apos;atelier
            ne voit jamais votre numéro de carte.
          </p>
        </section>
      </form>
      <Recapitulatif creneau={creneau} />
    </div>
  );
}
