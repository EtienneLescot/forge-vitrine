// Un créneau tel que le client le lit : sa date, ses heures, et ce que la règle des 24 h en dit.
// Calculé par le serveur, à son horloge, puis affiché tel quel par la page.
import { limiteAnnulation, moinsDe24h } from "./calendrier";
import {
  comparerDates,
  dateDeParis,
  ecrireDate,
  ecrireDateIso,
  ecrireHeureDe,
  lundiDeLaSemaine,
} from "./temps";

export type DescriptionDeCreneau = {
  /** L'instant du début, en ISO : la forme du créneau dans une adresse et une demande. */
  readonly debut: string;
  /** « Jeudi 11 mars 2027 » */
  readonly date: string;
  /** « jeudi 11 mars » */
  readonly dateCourte: string;
  /** « 14 h 30 » */
  readonly heure: string;
  /** « 14 h 30 – 15 h 30 » */
  readonly heures: string;
  readonly relatif: "aujourd'hui" | "demain" | null;
  readonly moinsDe24h: boolean;
  /** « mercredi 10 mars 2027 à 14 h 30 » : la fin de l'annulation en ligne. */
  readonly limiteAnnulation: string;
  /** L'heure du serveur au moment du calcul, « 13 h 05 ». */
  readonly heureActuelle: string;
  /** Le lundi de la semaine du créneau, « 2027-03-08 ». */
  readonly semaine: string;
};

const majuscule = (texte: string) =>
  texte.charAt(0).toUpperCase() + texte.slice(1);

export function decrireCreneau(
  debut: Date,
  maintenant: Date,
): DescriptionDeCreneau {
  const date = dateDeParis(debut);
  const ecart = comparerDates(date, dateDeParis(maintenant));
  const limite = limiteAnnulation(debut);
  const relatifs = { 0: "aujourd'hui", 1: "demain" } as const;
  return {
    debut: debut.toISOString(),
    date: majuscule(ecrireDate(date)),
    dateCourte: ecrireDate(date, false),
    heure: ecrireHeureDe(debut),
    heures: `${ecrireHeureDe(debut)} – ${ecrireHeureDe(new Date(debut.getTime() + 3_600_000))}`,
    relatif: ecart === 0 || ecart === 1 ? relatifs[ecart] : null,
    moinsDe24h: moinsDe24h(debut, maintenant),
    limiteAnnulation: `${ecrireDate(dateDeParis(limite))} à ${ecrireHeureDe(limite)}`,
    heureActuelle: ecrireHeureDe(maintenant),
    semaine: ecrireDateIso(lundiDeLaSemaine(date)),
  };
}

/** « aujourd'hui à 16 h 30 », « demain à 10 h 30 », « le jeudi 11 mars à 14 h 30 ». */
export function quandCommence(c: DescriptionDeCreneau): string {
  return c.relatif
    ? `${c.relatif} à ${c.heure}`
    : `le ${c.dateCourte} à ${c.heure}`;
}
