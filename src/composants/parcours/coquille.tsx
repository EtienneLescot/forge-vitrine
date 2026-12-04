import Link from "next/link";
import type { ReactNode } from "react";
import {
  COORDONNEES,
  adresseSurUneLigne,
  insecable,
  lienTelephone,
} from "@/contenu/atelier";
import { EnTete } from "../en-tete";
import { Icone } from "../icones";
import "../parcours.css";

const NAVIGATION = [
  { href: "/#prestations", libelle: "Prestations et tarifs" },
  { href: "/#horaires", libelle: "Horaires" },
  { href: "/reserver", libelle: "Réserver une révision", courant: true },
];

const ETAPES = ["Créneau", "Coordonnées", "Paiement", "Confirmation"] as const;

function classeDEtape(rang: number, courante: number): string {
  if (rang < courante) return "etape etape-faite";
  return rang === courante ? "etape etape-courante" : "etape";
}

/** Les quatre étapes de la réservation ; `courante` va de 1 à 4. */
export function Etapes({ courante }: { courante: number }) {
  return (
    <ol className="etapes" aria-label="Étapes de la réservation">
      {ETAPES.map((nom, i) => {
        const rang = i + 1;
        const faite = rang < courante;
        const classe = classeDEtape(rang, courante);
        return (
          <li
            key={nom}
            className={classe}
            aria-current={rang === courante ? "step" : undefined}
          >
            <span className="etape-num">
              {faite ? <Icone nom="ok" /> : rang}
            </span>
            <span className="etape-texte">
              {nom}
              {faite && <span className="visuellement-cache"> : fait</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Le cadre des pages de la réservation : en-tête, bandeau titré, contenu, pied de page. Sans titre,
 * pas de bandeau : la page porte son propre titre, et les étapes ouvrent le contenu (confirmation).
 */
export function Coquille({
  titre,
  intro,
  etape,
  children,
}: {
  titre?: string;
  intro?: ReactNode;
  etape?: number;
  children: ReactNode;
}) {
  return (
    <div className="parcours">
      <a className="lien-evitement" href="#contenu">
        Aller au contenu
      </a>
      <EnTete liens={NAVIGATION} />
      {titre && (
        <section className="bandeau" aria-labelledby="titre-page">
          <div className="conteneur">
            <p className="fil">
              <Link href="/" prefetch={false}>
                Accueil
              </Link>{" "}
              › Réserver une révision
            </p>
            <h1 id="titre-page">{titre}</h1>
            {intro && <p className="intro">{intro}</p>}
            {etape && <Etapes courante={etape} />}
          </div>
        </section>
      )}
      <main className="page" id="contenu">
        {!titre && etape && (
          <div className="conteneur etapes-seules">
            <Etapes courante={etape} />
          </div>
        )}
        {children}
      </main>
      <footer className="pied-parcours">
        <div className="conteneur">
          <p>
            {adresseSurUneLigne(COORDONNEES)} ·{" "}
            <a href={lienTelephone(COORDONNEES.telephone)}>
              {insecable(COORDONNEES.telephone)}
            </a>{" "}
            · <a href="/reserver/ma-reservation">Ma réservation</a> ·{" "}
            <a href="/conditions-generales">Conditions générales</a> ·{" "}
            <a href="/donnees-personnelles">Données personnelles</a>
          </p>
          <p className="fiction">
            <Icone nom="info" />
            Site de démonstration&nbsp;: la Bicyclerie Mirabelle est un atelier
            fictif.
          </p>
        </div>
      </footer>
    </div>
  );
}
