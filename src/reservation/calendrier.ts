// Le calendrier des révisions : les créneaux d'une heure pendant les horaires d'ouverture, les jours
// fériés, et la fenêtre de réservation de 2 h à 30 jours. Logique pure : l'instant présent est
// toujours donné par l'appelant, c'est l'horloge du serveur.
import {
  ajouterJours,
  comparerDates,
  dateDeParis,
  instantDeParis,
  jourDeLaSemaine,
  lundiDeLaSemaine,
  type DateLocale,
  type HeureLocale,
} from "./temps";

const HEURE = 3_600_000;
export const DUREE_CRENEAU_MS = HEURE;
/** Un créneau se réserve au plus tard 2 h avant son début, 2 h pile comprises. */
export const DELAI_MINIMAL_MS = 2 * HEURE;
/** Le dernier jour réservable est le 30e jour après aujourd'hui, ce jour compris. */
export const HORIZON_JOURS = 30;
/** 24 h, c'est 86 400 secondes, changement d'heure ou pas. */
export const VINGT_QUATRE_HEURES_MS = 24 * HEURE;
export const DUREE_RETENUE_MS = 15 * 60_000;

/** Les débuts de créneau par jour de la semaine (0 = dimanche) : fermé le dimanche et le lundi. */
const OUVERTURES: Readonly<Record<number, readonly HeureLocale[]>> = {
  2: debutsDeCreneau({ heure: 9, minute: 30 }, { heure: 17, minute: 30 }),
  3: debutsDeCreneau({ heure: 9, minute: 30 }, { heure: 17, minute: 30 }),
  4: debutsDeCreneau({ heure: 9, minute: 30 }, { heure: 17, minute: 30 }),
  5: debutsDeCreneau({ heure: 9, minute: 30 }, { heure: 17, minute: 30 }),
  6: debutsDeCreneau({ heure: 9, minute: 0 }, { heure: 16, minute: 0 }),
};

function debutsDeCreneau(premier: HeureLocale, dernier: HeureLocale) {
  const out: HeureLocale[] = [];
  for (let h = premier.heure; h <= dernier.heure; h++) {
    out.push({ heure: h, minute: premier.minute });
  }
  return out;
}

/** Le dimanche de Pâques (algorithme grégorien anonyme, dit de Meeus, Jones et Butcher). */
export function paques(annee: number): DateLocale {
  const a = annee % 19;
  const b = Math.floor(annee / 100);
  const c = annee % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31);
  const jour = ((h + l - 7 * m + 114) % 31) + 1;
  return { annee, mois, jour };
}

const FERIES = new Map<number, ReadonlyMap<string, string>>();

/** Les onze jours fériés légaux de métropole (hors Alsace-Moselle : l'atelier est à Nancy). */
export function joursFeries(annee: number): ReadonlyMap<string, string> {
  const connus = FERIES.get(annee);
  if (connus) return connus;
  const p = paques(annee);
  const feries: [DateLocale, string][] = [
    [{ annee, mois: 1, jour: 1 }, "Jour de l'an"],
    [ajouterJours(p, 1), "Lundi de Pâques"],
    [{ annee, mois: 5, jour: 1 }, "Fête du Travail"],
    [{ annee, mois: 5, jour: 8 }, "Victoire 1945"],
    [ajouterJours(p, 39), "Ascension"],
    [ajouterJours(p, 50), "Lundi de Pentecôte"],
    [{ annee, mois: 7, jour: 14 }, "Fête nationale"],
    [{ annee, mois: 8, jour: 15 }, "Assomption"],
    [{ annee, mois: 11, jour: 1 }, "Toussaint"],
    [{ annee, mois: 11, jour: 11 }, "Armistice 1918"],
    [{ annee, mois: 12, jour: 25 }, "Noël"],
  ];
  const parDate = new Map(feries.map(([d, nom]) => [cle(d), nom]));
  FERIES.set(annee, parDate);
  return parDate;
}

const cle = (d: DateLocale) => `${d.annee}-${d.mois}-${d.jour}`;

/** Le nom du jour férié, ou null. */
export function ferie(date: DateLocale): string | null {
  return joursFeries(date.annee).get(cle(date)) ?? null;
}

/** Les débuts des créneaux d'un jour, en instants : aucun le dimanche, le lundi ni un jour férié. */
export function creneauxDuJour(date: DateLocale): Date[] {
  if (ferie(date)) return [];
  return (OUVERTURES[jourDeLaSemaine(date)] ?? []).map((h) =>
    instantDeParis(date, h),
  );
}

/** L'instant est-il le début d'un créneau d'ouverture ? */
export function estUnCreneau(debut: Date): boolean {
  const t = debut.getTime();
  return creneauxDuJour(dateDeParis(debut)).some((c) => c.getTime() === t);
}

export function dernierJourReservable(maintenant: Date): DateLocale {
  return ajouterJours(dateDeParis(maintenant), HORIZON_JOURS);
}

/** Assez tôt : au moins 2 h avant le début, 2 h pile comprises. */
export function assezTot(debut: Date, maintenant: Date): boolean {
  return debut.getTime() - maintenant.getTime() >= DELAI_MINIMAL_MS;
}

export function dansLHorizon(date: DateLocale, maintenant: Date): boolean {
  return comparerDates(date, dernierJourReservable(maintenant)) <= 0;
}

/** Un créneau proposable à cet instant : un vrai créneau, à 2 h au moins, dans les 30 jours. */
export function estProposable(debut: Date, maintenant: Date): boolean {
  return (
    estUnCreneau(debut) &&
    assezTot(debut, maintenant) &&
    dansLHorizon(dateDeParis(debut), maintenant)
  );
}

/** Moins de 24 h entre maintenant et le début du créneau, en durée absolue. */
export function moinsDe24h(debut: Date, maintenant: Date): boolean {
  return debut.getTime() - maintenant.getTime() < VINGT_QUATRE_HEURES_MS;
}

/**
 * L'annulation en ligne est-elle encore ouverte ? Au moins 24 h, 24 h pile comprises, entre
 * maintenant et le début du créneau, en durée absolue : la négation exacte de `moinsDe24h`.
 */
export function annulableEnLigne(debut: Date, maintenant: Date): boolean {
  return !moinsDe24h(debut, maintenant);
}

/** L'instant limite de l'annulation en ligne : 24 h avant le créneau. */
export function limiteAnnulation(debut: Date): Date {
  return new Date(debut.getTime() - VINGT_QUATRE_HEURES_MS);
}

/** Tous les créneaux proposables à cet instant, dans l'ordre, réservés ou non. */
export function creneauxProposables(maintenant: Date): Date[] {
  const aujourdhui = dateDeParis(maintenant);
  const out: Date[] = [];
  for (let n = 0; n <= HORIZON_JOURS; n++) {
    for (const debut of creneauxDuJour(ajouterJours(aujourdhui, n))) {
      if (assezTot(debut, maintenant)) out.push(debut);
    }
  }
  return out;
}

/** Le lundi de la semaine qui propose le premier créneau : la page s'ouvre sur elle. */
export function premiereSemaine(maintenant: Date): DateLocale {
  const premier = creneauxProposables(maintenant)[0];
  return lundiDeLaSemaine(dateDeParis(premier ?? maintenant));
}

/** Le lundi de la dernière semaine qui contient un jour réservable. */
export function derniereSemaine(maintenant: Date): DateLocale {
  return lundiDeLaSemaine(dernierJourReservable(maintenant));
}

export type EtatCreneau = "libre" | "pris" | "trop-tard";

export type CreneauDuJour = {
  readonly debut: Date;
  readonly etat: EtatCreneau;
};

export type JourDeLaSemaine = {
  readonly date: DateLocale;
  /** Pourquoi le jour ne propose rien : férié, ou au-delà des 30 jours. */
  readonly ferme:
    | { readonly motif: "ferie"; readonly nom: string }
    | {
        readonly motif: "hors-fenetre";
      }
    | null;
  readonly creneaux: readonly CreneauDuJour[];
};

/**
 * Les jours d'ouverture d'une semaine, du mardi au samedi, avec l'état de chaque créneau.
 * `pris` : les débuts (en millisecondes) des créneaux réservés ou retenus par un client.
 */
export function semaine(
  lundi: DateLocale,
  maintenant: Date,
  pris: ReadonlySet<number>,
): JourDeLaSemaine[] {
  const jours: JourDeLaSemaine[] = [];
  for (let n = 1; n <= 5; n++) {
    const date = ajouterJours(lundi, n);
    const nomFerie = ferie(date);
    if (nomFerie) {
      jours.push({
        date,
        ferme: { motif: "ferie", nom: nomFerie },
        creneaux: [],
      });
    } else if (!dansLHorizon(date, maintenant)) {
      jours.push({ date, ferme: { motif: "hors-fenetre" }, creneaux: [] });
    } else {
      const creneaux = creneauxDuJour(date).map((debut) => ({
        debut,
        etat: etatDuCreneau(debut, maintenant, pris),
      }));
      jours.push({ date, ferme: null, creneaux });
    }
  }
  return jours;
}

function etatDuCreneau(
  debut: Date,
  maintenant: Date,
  pris: ReadonlySet<number>,
): EtatCreneau {
  if (!assezTot(debut, maintenant)) return "trop-tard";
  return pris.has(debut.getTime()) ? "pris" : "libre";
}

/**
 * Les créneaux libres les plus proches du créneau demandé, du plus proche au plus lointain ;
 * à égalité, le plus tôt d'abord.
 */
export function plusProches(
  demande: Date,
  maintenant: Date,
  pris: ReadonlySet<number>,
  nombre = 3,
): Date[] {
  const cible = demande.getTime();
  return creneauxProposables(maintenant)
    .filter((c) => c.getTime() !== cible && !pris.has(c.getTime()))
    .sort(
      (a, b) =>
        Math.abs(a.getTime() - cible) - Math.abs(b.getTime() - cible) ||
        a.getTime() - b.getTime(),
    )
    .slice(0, nombre);
}
