// Le temps de l'atelier : les dates et les heures de Paris, et leur écriture en français.
// Les instants sont absolus (UTC) ; les jours et les heures du calendrier se lisent dans le fuseau
// Europe/Paris, changement d'heure compris. Aucune bibliothèque : les données de fuseau de Node (ICU).

export const FUSEAU = "Europe/Paris";

/** Une date du calendrier de Paris ; `mois` va de 1 à 12. */
export type DateLocale = {
  readonly annee: number;
  readonly mois: number;
  readonly jour: number;
};

/** Une heure de Paris, en heures et minutes. */
export type HeureLocale = { readonly heure: number; readonly minute: number };

const LECTEUR = new Intl.DateTimeFormat("en-GB", {
  timeZone: FUSEAU,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** La date et l'heure qu'affichent les horloges de Paris à cet instant. */
export function heureDeParis(instant: Date): DateLocale & HeureLocale {
  const parties: Record<string, number> = {};
  for (const { type, value } of LECTEUR.formatToParts(instant)) {
    if (type !== "literal") parties[type] = Number(value);
  }
  return {
    annee: parties.year,
    mois: parties.month,
    jour: parties.day,
    heure: parties.hour,
    minute: parties.minute,
  };
}

/** L'écart entre l'heure de Paris et l'heure UTC à cet instant, en millisecondes (1 h ou 2 h). */
function decalage(instantMs: number): number {
  const p = heureDeParis(new Date(instantMs));
  const mur = Date.UTC(p.annee, p.mois - 1, p.jour, p.heure, p.minute);
  return mur - Math.floor(instantMs / 60_000) * 60_000;
}

/**
 * L'instant où les horloges de Paris affichent cette date et cette heure. Les créneaux de l'atelier
 * ne tombent jamais dans l'heure sautée ou répétée de la nuit du changement d'heure.
 */
export function instantDeParis(date: DateLocale, heure: HeureLocale): Date {
  const mur = Date.UTC(
    date.annee,
    date.mois - 1,
    date.jour,
    heure.heure,
    heure.minute,
  );
  const estimation = mur - decalage(mur);
  return new Date(mur - decalage(estimation));
}

export function dateDeParis(instant: Date): DateLocale {
  const { annee, mois, jour } = heureDeParis(instant);
  return { annee, mois, jour };
}

const enJoursUtc = (d: DateLocale) => Date.UTC(d.annee, d.mois - 1, d.jour);

/** La date du calendrier, n jours plus tard (ou plus tôt) : des jours de calendrier, pas des tranches de 24 h. */
export function ajouterJours(date: DateLocale, n: number): DateLocale {
  const d = new Date(Date.UTC(date.annee, date.mois - 1, date.jour + n));
  return {
    annee: d.getUTCFullYear(),
    mois: d.getUTCMonth() + 1,
    jour: d.getUTCDate(),
  };
}

/** Le nombre de jours de b à a : négatif si a est avant b, nul si c'est le même jour. */
export function comparerDates(a: DateLocale, b: DateLocale): number {
  return Math.round((enJoursUtc(a) - enJoursUtc(b)) / 86_400_000);
}

/** Le jour de la semaine : 0 pour dimanche, 1 pour lundi… 6 pour samedi. */
export function jourDeLaSemaine(date: DateLocale): number {
  return new Date(enJoursUtc(date)).getUTCDay();
}

export function lundiDeLaSemaine(date: DateLocale): DateLocale {
  return ajouterJours(date, -((jourDeLaSemaine(date) + 6) % 7));
}

/** « 2027-03-08 » : la forme d'une date dans une adresse. */
export function ecrireDateIso(date: DateLocale): string {
  const deux = (n: number) => String(n).padStart(2, "0");
  return `${date.annee}-${deux(date.mois)}-${deux(date.jour)}`;
}

/** Lit « 2027-03-08 » ; refuse toute autre forme et les dates qui n'existent pas. */
export function lireDateIso(texte: string): DateLocale | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texte);
  if (!m) return null;
  const date = { annee: Number(m[1]), mois: Number(m[2]), jour: Number(m[3]) };
  const reelle = ajouterJours(date, 0);
  const existe =
    reelle.annee === date.annee &&
    reelle.mois === date.mois &&
    reelle.jour === date.jour;
  return existe ? date : null;
}

// L'écriture en français

const JOURS = [
  "dimanche",
  "lundi",
  "mardi",
  "mercredi",
  "jeudi",
  "vendredi",
  "samedi",
] as const;
const MOIS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
] as const;

export function nomDuJour(date: DateLocale): string {
  return JOURS[jourDeLaSemaine(date)];
}

/** « 1er » pour le premier du mois, le nombre sinon. */
function numeroDuJour(jour: number): string {
  return jour === 1 ? "1er" : String(jour);
}

/** « 11 mars », « 1er avril ». */
export function ecrireJourEtMois(date: DateLocale): string {
  return `${numeroDuJour(date.jour)} ${MOIS[date.mois - 1]}`;
}

/** « jeudi 11 mars 2027 », ou « jeudi 11 mars » sans l'année. */
export function ecrireDate(date: DateLocale, avecAnnee = true): string {
  const sansAnnee = `${nomDuJour(date)} ${ecrireJourEtMois(date)}`;
  return avecAnnee ? `${sansAnnee} ${date.annee}` : sansAnnee;
}

/** « 14 h 30 », « 9 h ». */
export function ecrireHeure(heure: HeureLocale): string {
  return heure.minute === 0
    ? `${heure.heure} h`
    : `${heure.heure} h ${String(heure.minute).padStart(2, "0")}`;
}

/** L'heure de Paris d'un instant, écrite « 13 h 22 ». */
export function ecrireHeureDe(instant: Date): string {
  return ecrireHeure(heureDeParis(instant));
}

/** « Semaine du 9 au 13 mars 2027 », « du 30 mars au 3 avril 2027 », « du 28 décembre 2027 au 1er janvier 2028 ». */
export function ecrireSemaine(debut: DateLocale, fin: DateLocale): string {
  if (debut.annee !== fin.annee) {
    return `Semaine du ${ecrireJourEtMois(debut)} ${debut.annee} au ${ecrireJourEtMois(fin)} ${fin.annee}`;
  }
  const premier =
    debut.mois === fin.mois
      ? numeroDuJour(debut.jour)
      : ecrireJourEtMois(debut);
  return `Semaine du ${premier} au ${ecrireJourEtMois(fin)} ${fin.annee}`;
}
