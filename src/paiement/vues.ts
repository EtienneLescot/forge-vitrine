// Ce que la page de confirmation et « Ma réservation » affichent, au seul navigateur de la réservation.
import { and, desc, eq, gt } from "drizzle-orm";
import type { Db } from "@/db/client";
import { reservations } from "@/db/schema";
import { empreinte } from "@/reservation/demande-de-retenue";
import {
  decrireCreneau,
  type DescriptionDeCreneau,
} from "@/reservation/description";
import {
  dateDeParis,
  ecrireHeureDe,
  ecrireJourEtMois,
} from "@/reservation/temps";
import {
  confirmerAuRetour,
  emettreJetonDAnnulation,
  paiementEnCoursDuNavigateur,
} from "./paiement";
import type { Prestataire } from "./prestataire";

export type ReservationAffichee = {
  readonly prenom: string;
  readonly creneau: DescriptionDeCreneau;
  /** « R-7Q4K-2M » : la référence lisible, tirée de la référence opaque. */
  readonly referenceCourte: string;
  /** « le 9 mars 2027 à 13 h 07 » */
  readonly payeLe: string;
};

const BASE32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** La référence lisible d'une réservation : 30 bits de sa référence opaque, en base 32 de Crockford. */
export function referenceCourte(reference: string): string {
  let n = Number.parseInt(reference.replaceAll("-", "").slice(0, 8), 16) >>> 2;
  let texte = "";
  for (let i = 0; i < 6; i++) {
    texte = BASE32[n % 32] + texte;
    n = Math.floor(n / 32);
  }
  return `R-${texte.slice(0, 4)}-${texte.slice(4)}`;
}

function ecrireLeJour(instant: Date): string {
  const date = dateDeParis(instant);
  return `le ${ecrireJourEtMois(date)} ${date.annee} à ${ecrireHeureDe(instant)}`;
}

const CHAMPS = {
  id: reservations.id,
  prenom: reservations.prenom,
  creneau: reservations.creneau,
  cookieHache: reservations.cookieHache,
  acomptePayeLe: reservations.acomptePayeLe,
  jetonAnnulationHache: reservations.jetonAnnulationHache,
};

type Ligne = {
  id: string;
  prenom: string | null;
  creneau: Date;
  acomptePayeLe: Date | null;
};

function afficher(l: Ligne, maintenant: Date): ReservationAffichee | null {
  if (!l.prenom || !l.acomptePayeLe) return null;
  return {
    prenom: l.prenom,
    creneau: decrireCreneau(l.creneau, maintenant),
    referenceCourte: referenceCourte(l.id),
    payeLe: ecrireLeJour(l.acomptePayeLe),
  };
}

export type VueDeLaConfirmation =
  | { readonly type: "en-attente" }
  | { readonly type: "trop-tard" }
  | { readonly type: "ailleurs" }
  | {
      readonly type: "confirmee";
      readonly reservation: ReservationAffichee;
      /** Le lien d'annulation, montré cette fois seulement ; null s'il l'a déjà été, ou à moins de 24 h. */
      readonly lienAnnulation: string | null;
    };

/**
 * La page de retour du prestataire : confirme si le prestataire le dit, puis n'affiche la réservation
 * et le lien d'annulation qu'au navigateur qui porte son cookie ; ailleurs, rien de personnel.
 */
export async function vueDeLaConfirmation(
  db: Db,
  branche: { prestataire: Prestataire; siteUrl: string } | null,
  demande: { sessionId: unknown; jetonCookie: string | undefined },
  maintenant: Date,
): Promise<VueDeLaConfirmation> {
  const issue = await confirmerAuRetour(
    db,
    branche?.prestataire ?? null,
    demande.sessionId,
    maintenant,
  );
  if (issue.statut === "trop-tard") return { type: "trop-tard" };
  if (issue.statut !== "confirmee") return { type: "en-attente" };
  const [ligne] = await db
    .select(CHAMPS)
    .from(reservations)
    .where(eq(reservations.id, issue.reference));
  const cookieHache =
    demande.jetonCookie && demande.jetonCookie.length <= 100
      ? empreinte(demande.jetonCookie)
      : null;
  const affichee = ligne && afficher(ligne, maintenant);
  if (!affichee || !cookieHache || ligne.cookieHache !== cookieHache)
    return { type: "ailleurs" };
  const jeton =
    branche && !affichee.creneau.moinsDe24h
      ? await emettreJetonDAnnulation(db, ligne.id, cookieHache)
      : null;
  return {
    type: "confirmee",
    reservation: affichee,
    lienAnnulation: jeton ? `${branche?.siteUrl}/annuler#${jeton}` : null,
  };
}

export type VueDeMaReservation = {
  /** La réservation confirmée à venir, avec son lien d'annulation s'il n'a encore jamais été montré. */
  readonly confirmee: {
    readonly reservation: ReservationAffichee;
    readonly lienAnnulation: string | null;
  } | null;
  /** L'adresse de la session de paiement encore ouverte de la retenue en cours, pour reprendre le paiement. */
  readonly reprendre: string | null;
};

/**
 * « Ma réservation » : relit d'abord chez le prestataire le paiement de la retenue en cours (payé
 * puis onglet fermé : confirmé ; abandonné par « Précédent » : reprenable), puis rend la réservation
 * confirmée à venir. Un lien d'annulation jamais montré l'est ici, une seule fois.
 */
export async function vueDeMaReservation(
  db: Db,
  branche: { prestataire: Prestataire; siteUrl: string } | null,
  jeton: string | undefined,
  maintenant: Date,
): Promise<VueDeMaReservation> {
  if (!jeton || jeton.length > 100) return { confirmee: null, reprendre: null };
  const cookieHache = empreinte(jeton);
  const enCours = await paiementEnCoursDuNavigateur(
    db,
    branche?.prestataire ?? null,
    cookieHache,
    maintenant,
  );
  const [ligne] = await db
    .select(CHAMPS)
    .from(reservations)
    .where(
      and(
        eq(reservations.cookieHache, cookieHache),
        eq(reservations.etat, "confirmee"),
        gt(reservations.creneau, maintenant),
      ),
    )
    .orderBy(desc(reservations.acomptePayeLe))
    .limit(1);
  const affichee = ligne ? afficher(ligne, maintenant) : null;
  const reprendre = enCours?.statut === "ouverte" ? enCours.url : null;
  if (!affichee) return { confirmee: null, reprendre };
  const nouveau =
    branche && !affichee.creneau.moinsDe24h
      ? await emettreJetonDAnnulation(db, ligne.id, cookieHache)
      : null;
  return {
    confirmee: {
      reservation: affichee,
      lienAnnulation: nouveau ? `${branche?.siteUrl}/annuler#${nouveau}` : null,
    },
    reprendre,
  };
}
