import type { Metadata } from "next";
import { Coquille } from "@/composants/parcours/coquille";
import { COORDONNEES, lienEmail } from "@/contenu/atelier";
import { SITE } from "@/site";

export const metadata: Metadata = {
  title: `Données personnelles : ${SITE.nom}`,
};

const TRAITEMENTS = [
  [
    "Gérer la réservation",
    "Prénom, nom, e-mail, téléphone, créneau",
    "Exécution du contrat",
    "Jusqu'au rendez-vous ; pour une retenue jamais payée, effacement 24 h après la fin de la retenue",
  ],
  [
    "Se défendre en cas de contestation",
    "Les mêmes, pour les réservations payées",
    "Intérêt légitime de l'atelier",
    "13 mois après le rendez-vous, puis effacement",
  ],
  [
    "Tenir la comptabilité",
    "Journal des opérations, sans coordonnées",
    "Obligation légale",
    "10 ans",
  ],
  [
    "Retrouver sa réservation sur son navigateur",
    "Cookie de réservation, gardé sous forme d'empreinte",
    "Exécution du contrat",
    "Jusqu'au rendez-vous",
  ],
  [
    "Lutter contre les abus",
    "Adresse IP hachée, compteurs par e-mail et téléphone",
    "Intérêt légitime de l'atelier",
    "Le temps de la fenêtre de limitation, 24 h au plus",
  ],
] as const;

export default function DonneesPersonnelles() {
  return (
    <Coquille
      titre="Données personnelles"
      intro="Ce que l'atelier garde quand vous réservez, pourquoi, et combien de temps."
    >
      <div className="conteneur grille-centree">
        <article className="carte texte">
          <p>
            L&apos;atelier ne demande que votre prénom, votre nom, votre e-mail
            et votre téléphone. Il n&apos;envoie à son prestataire de paiement
            que le montant et une référence de réservation, sans vos
            coordonnées.
          </p>
          <h2>Finalités, bases légales et durées</h2>
          <ul>
            {TRAITEMENTS.map(([finalite, donnees, base, duree]) => (
              <li key={finalite}>
                <strong>{finalite}</strong>&nbsp;: {donnees}. Base légale&nbsp;:{" "}
                {base}. Durée&nbsp;: {duree}.
              </li>
            ))}
          </ul>
          <h2>Le cookie de réservation</h2>
          <p>
            Quand vous partez payer, un cookie aléatoire est posé sur votre
            navigateur&nbsp;: il permet d&apos;y retrouver votre réservation, et
            à vous seul. Il est strictement nécessaire au service demandé et ne
            sert à aucune mesure d&apos;audience. Aucun autre cookie n&apos;est
            déposé.
          </p>
          <h2>Le paiement</h2>
          <p>
            Le paiement est traité par notre prestataire, Stripe, qui vous
            demande lui-même votre e-mail et le nom du titulaire de la carte. Il
            agit aussi comme responsable de traitement pour la lutte contre la
            fraude&nbsp;:{" "}
            <a href="https://stripe.com/fr/privacy" rel="noopener noreferrer">
              politique de confidentialité de Stripe
            </a>
            .
          </p>
          <h2>Vos droits</h2>
          <p>
            Vous pouvez demander l&apos;accès à vos données, leur rectification
            ou leur effacement, et vous opposer à un traitement fondé sur
            l&apos;intérêt légitime, en écrivant à{" "}
            <a href={lienEmail(COORDONNEES.email)}>{COORDONNEES.email}</a>. Vous
            pouvez aussi adresser une réclamation à la CNIL.
          </p>
        </article>
      </div>
    </Coquille>
  );
}
