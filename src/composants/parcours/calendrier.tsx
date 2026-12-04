import Link from "next/link";
import type { JourDeLaSemaine } from "@/reservation/calendrier";
import {
  ecrireDate,
  ecrireHeureDe,
  ecrireJourEtMois,
  nomDuJour,
} from "@/reservation/temps";
import { Icone } from "../icones";

const majuscule = (texte: string) =>
  texte.charAt(0).toUpperCase() + texte.slice(1);

export type NavigationDeSemaine = {
  readonly precedente: string | null;
  readonly suivante: string | null;
};

function BoutonDeSemaine({
  href,
  libelle,
  icone,
}: {
  href: string | null;
  libelle: string;
  icone: "gauche" | "droite";
}) {
  if (!href) {
    return (
      <span
        className="rond"
        role="link"
        aria-disabled="true"
        aria-label={libelle}
      >
        <Icone nom={icone} />
      </span>
    );
  }
  return (
    <Link
      className="rond"
      href={href}
      aria-label={libelle}
      scroll={false}
      prefetch={false}
    >
      <Icone nom={icone} />
    </Link>
  );
}

/** Le calendrier d'une semaine, du mardi au samedi : chaque créneau proposé est un lien qui le choisit. */
export function Calendrier({
  titre,
  jours,
  choisi,
  navigation,
  lienDuCreneau,
}: {
  titre: string;
  jours: readonly JourDeLaSemaine[];
  choisi: number | null;
  navigation: NavigationDeSemaine;
  lienDuCreneau: (debut: Date) => string;
}) {
  return (
    <section className="carte" aria-labelledby="titre-calendrier">
      <div className="semaine">
        <h2 className="semaine-titre" id="titre-calendrier">
          {titre}
        </h2>
        <div className="semaine-nav">
          <BoutonDeSemaine
            href={navigation.precedente}
            libelle="Semaine précédente"
            icone="gauche"
          />
          <BoutonDeSemaine
            href={navigation.suivante}
            libelle="Semaine suivante"
            icone="droite"
          />
        </div>
      </div>
      <div className="jours">
        {jours.map((jour) => {
          const date = ecrireDate(jour.date, false);
          return (
            <div
              className="jour"
              key={date}
              role="group"
              aria-label={majuscule(date)}
            >
              <h3>
                {majuscule(nomDuJour(jour.date))}
                <small>{ecrireJourEtMois(jour.date)}</small>
              </h3>
              {jour.ferme ? (
                <p className="jour-ferme">
                  {jour.ferme.motif === "ferie" ? (
                    <>
                      <strong>Fermé</strong>
                      {jour.ferme.nom}, jour férié
                    </>
                  ) : (
                    <>
                      <strong>Pas encore ouvert</strong>
                      Réservable 30 jours à l&apos;avance
                    </>
                  )}
                </p>
              ) : (
                <ul className="creneaux">
                  {jour.creneaux.map(({ debut, etat }) => {
                    const heure = ecrireHeureDe(debut);
                    const cle = debut.getTime();
                    if (etat === "libre") {
                      const estChoisi = choisi === cle;
                      return (
                        <li key={cle}>
                          <Link
                            className={
                              estChoisi ? "creneau creneau-choisi" : "creneau"
                            }
                            href={lienDuCreneau(debut)}
                            aria-current={estChoisi ? "true" : undefined}
                            scroll={false}
                            prefetch={false}
                          >
                            <span className="visuellement-cache">
                              {majuscule(date)} à{" "}
                            </span>
                            {heure}
                            {estChoisi && (
                              <span className="visuellement-cache">
                                , votre choix
                              </span>
                            )}
                          </Link>
                        </li>
                      );
                    }
                    return etat === "pris" ? (
                      <li key={cle}>
                        <span className="creneau creneau-pris">
                          {heure}
                          <span className="visuellement-cache">
                            , déjà réservé
                          </span>
                        </span>
                      </li>
                    ) : (
                      <li key={cle}>
                        <span className="creneau creneau-trop-tard">
                          <span aria-hidden="true">—</span>
                          <span className="visuellement-cache">
                            {heure}, plus réservable
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      <ul className="legende" aria-label="Légende">
        <li>
          <i className="puce" aria-hidden="true" />
          Libre
        </li>
        <li>
          <i className="puce puce-choisi" aria-hidden="true" />
          Votre choix
        </li>
        <li>
          <i className="puce puce-indispo" aria-hidden="true" />
          Réservé, ou à moins de 2 h
        </li>
      </ul>
      <ul className="regles">
        <li>
          <Icone nom="horloge" />
          <p>
            Réservable au plus tard 2 h avant, et jusqu&apos;à 30 jours à
            l&apos;avance.
          </p>
        </li>
        <li>
          <Icone nom="calendrier" />
          <p>Fermé le dimanche, le lundi et les jours fériés.</p>
        </li>
        <li>
          <Icone nom="info" />
          <p>
            Un vélo par créneau. Plusieurs vélos&nbsp;? Réservez plusieurs
            créneaux.
          </p>
        </li>
      </ul>
    </section>
  );
}
