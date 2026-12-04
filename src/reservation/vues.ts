// Ce que chaque page de la réservation affiche, calculé par le serveur à son horloge.
import type { Db } from "@/db/client";
import {
  derniereSemaine,
  estProposable,
  premiereSemaine,
  semaine,
  type JourDeLaSemaine,
} from "./calendrier";
import { empreinte } from "./demande-de-retenue";
import { decrireCreneau, type DescriptionDeCreneau } from "./description";
import { lireCreneau } from "./creneau-lu";
import { creneauxPris, retenuesDuNavigateur } from "./retenue";
import {
  ajouterJours,
  comparerDates,
  ecrireDateIso,
  ecrireHeureDe,
  ecrireSemaine,
  instantDeParis,
  jourDeLaSemaine,
  lireDateIso,
  type DateLocale,
} from "./temps";

const MINUIT = { heure: 0, minute: 0 };

export function lienDuCalendrier(lundi: DateLocale, creneau?: Date): string {
  const semaine = `/reserver?semaine=${ecrireDateIso(lundi)}`;
  return creneau
    ? `${semaine}&creneau=${encodeURIComponent(creneau.toISOString())}`
    : semaine;
}

export function lienDesCoordonnees(creneau: string): string {
  return `/reserver/coordonnees?creneau=${encodeURIComponent(creneau)}`;
}

export type VueDuCalendrier = {
  titre: string;
  lundi: DateLocale;
  jours: JourDeLaSemaine[];
  choisi: DescriptionDeCreneau | null;
  precedente: string | null;
  suivante: string | null;
};

/** La semaine demandée si elle est dans la fenêtre de réservation, sinon la première qui propose un créneau. */
export async function vueDuCalendrier(
  db: Db,
  demande: { semaine?: unknown; creneau?: unknown },
  maintenant: Date,
): Promise<VueDuCalendrier> {
  const premiere = premiereSemaine(maintenant);
  const derniere = derniereSemaine(maintenant);
  const voulue =
    typeof demande.semaine === "string" ? lireDateIso(demande.semaine) : null;
  const lundi =
    voulue &&
    jourDeLaSemaine(voulue) === 1 &&
    comparerDates(voulue, premiere) >= 0 &&
    comparerDates(voulue, derniere) <= 0
      ? voulue
      : premiere;
  const pris = await creneauxPris(
    db,
    instantDeParis(ajouterJours(lundi, 1), MINUIT),
    instantDeParis(ajouterJours(lundi, 7), MINUIT),
    maintenant,
  );
  const jours = semaine(lundi, maintenant, pris);
  const choix = lireCreneau(demande.creneau);
  const libre = jours.some((j) =>
    j.creneaux.some(
      (c) => c.etat === "libre" && c.debut.getTime() === choix?.getTime(),
    ),
  );
  return {
    titre: ecrireSemaine(jours[0].date, jours[4].date),
    lundi,
    jours,
    choisi: choix && libre ? decrireCreneau(choix, maintenant) : null,
    precedente:
      comparerDates(lundi, premiere) > 0
        ? lienDuCalendrier(ajouterJours(lundi, -7))
        : null,
    suivante:
      comparerDates(lundi, derniere) < 0
        ? lienDuCalendrier(ajouterJours(lundi, 7))
        : null,
  };
}

/** Le créneau de la page des coordonnées, s'il est encore proposé et libre. */
export async function vueDesCoordonnees(
  db: Db,
  creneau: unknown,
  maintenant: Date,
): Promise<DescriptionDeCreneau | null> {
  const debut = lireCreneau(creneau);
  if (!debut || !estProposable(debut, maintenant)) return null;
  const pris = await creneauxPris(
    db,
    debut,
    new Date(debut.getTime() + 1),
    maintenant,
  );
  return pris.has(debut.getTime()) ? null : decrireCreneau(debut, maintenant);
}

export type RetenueAffichee = {
  prenom: string;
  creneau: DescriptionDeCreneau;
  jusqua: string;
  enCours: boolean;
  confirmee: boolean;
};

export type VueDeLaRetenue = RetenueAffichee & {
  /** Les autres retenues faites depuis ce navigateur, de la plus récente à la plus ancienne. */
  autres: RetenueAffichee[];
};

/** Les retenues du navigateur qui porte ce cookie, la plus récente en tête ; null sans cookie ou pour un cookie inconnu. */
export async function vueDeLaRetenue(
  db: Db,
  jeton: string | undefined,
  maintenant: Date,
): Promise<VueDeLaRetenue | null> {
  if (!jeton || jeton.length > 100) return null;
  const retenues = await retenuesDuNavigateur(db, empreinte(jeton), maintenant);
  const [derniere, ...autres] = retenues.map((r) => ({
    prenom: r.prenom,
    creneau: decrireCreneau(r.creneau, maintenant),
    jusqua: ecrireHeureDe(r.jusqua),
    enCours: r.enCours,
    confirmee: r.confirmee,
  }));
  return derniere ? { ...derniere, autres } : null;
}
