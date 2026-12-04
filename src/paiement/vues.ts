// Ce que la page de confirmation et « Ma réservation » affichent, au seul navigateur de la réservation.
import { and, desc, eq, gt, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  journalOperations,
  MOTIFS_DE_REMBOURSEMENT,
  reservations,
} from "@/db/schema";
import { empreinte } from "@/reservation/demande-de-retenue";
import {
  decrireCreneau,
  type DescriptionDeCreneau,
} from "@/reservation/description";
import {
  dateDeParis,
  ecrireDate,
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

/** « le mercredi 10 mars 2027 à 10 h 16 » */
export function ecrireLeJourEtLHeure(instant: Date): string {
  return `le ${ecrireDate(dateDeParis(instant))} à ${ecrireHeureDe(instant)}`;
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
  if (issue.statut === "sans-effet") return { type: "ailleurs" };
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

/** Où en est le remboursement de l'acompte : demandé (en cours), effectué, ou en échec. */
export type EtatDuRemboursement = "demande" | "effectue" | "echec";

/** Une réservation annulée par son client, et son remboursement. */
export type AnnulationAffichee = {
  readonly creneau: DescriptionDeCreneau;
  /** « le mercredi 10 mars 2027 à 10 h 16 » : l'heure du serveur à l'annulation. */
  readonly annuleeLe: string;
  readonly remboursement: EtatDuRemboursement;
};

/** Ce qu'est devenue une réservation payée qui n'est pas confirmée : le client lit pourquoi. */
export type ReservationNonConfirmee =
  | {
      /** Payée après la fin de sa retenue, sur un créneau repris : l'acompte est rendu d'office. */
      readonly type: "paiement-tardif";
      readonly remboursement: EtatDuRemboursement;
      readonly prenom: string;
      readonly creneau: DescriptionDeCreneau;
      /** « 13 h 22 » */
      readonly finDeRetenue: string;
      /** « le 9 mars 2027 à 13 h 24 » */
      readonly payeLe: string;
    }
  | {
      /** Annulée par son client, au moins 24 h avant : l'acompte est remboursé. */
      readonly type: "annulee";
      readonly annulation: AnnulationAffichee;
    }
  | {
      /** Un remboursement non demandé ou une contestation : l'atelier décide. */
      readonly type: "en-verification";
      readonly prenom: string;
      readonly creneau: DescriptionDeCreneau;
    };

export type VueDeMaReservation = {
  /** La réservation confirmée à venir, avec son lien d'annulation s'il n'a encore jamais été montré. */
  readonly confirmee: {
    readonly reservation: ReservationAffichee;
    readonly lienAnnulation: string | null;
  } | null;
  /** L'adresse de la session de paiement encore ouverte de la retenue en cours, pour reprendre le paiement. */
  readonly reprendre: string | null;
  /** La dernière réservation payée de ce navigateur qui n'est pas confirmée, et pourquoi. */
  readonly nonConfirmee?: ReservationNonConfirmee | null;
};

export const REMBOURSEMENTS = {
  remboursement_en_cours: "demande",
  remboursee: "effectue",
  remboursement_echec: "echec",
} as const satisfies Record<string, EtatDuRemboursement>;

const estRemboursee = (etat: string): etat is keyof typeof REMBOURSEMENTS =>
  etat in REMBOURSEMENTS;

/** L'heure de l'annulation, lue au journal des opérations : c'est la pièce qui fait foi. */
async function heureDeLAnnulation(db: Db, reference: string): Promise<Date> {
  const [ligne] = await db
    .select({ instant: journalOperations.instant })
    .from(journalOperations)
    .where(
      and(
        eq(journalOperations.reservation, reference),
        eq(journalOperations.type, "annulation"),
      ),
    )
    .limit(1);
  return ligne.instant;
}

/** La dernière réservation payée de ce navigateur qui n'a pas abouti à une confirmation à venir. */
export async function nonConfirmeeDuNavigateur(
  db: Db,
  cookieHache: string,
  maintenant: Date,
): Promise<ReservationNonConfirmee | null> {
  const [l] = await db
    .select({
      id: reservations.id,
      etat: reservations.etat,
      motif: reservations.motifRemboursement,
      prenom: reservations.prenom,
      creneau: reservations.creneau,
      retenueJusqua: reservations.retenueJusqua,
      acomptePayeLe: reservations.acomptePayeLe,
    })
    .from(reservations)
    .where(
      and(
        eq(reservations.cookieHache, cookieHache),
        inArray(reservations.etat, [
          "remboursement_en_cours",
          "remboursee",
          "remboursement_echec",
          "remboursement_non_demande",
          "contestee",
        ]),
      ),
    )
    .orderBy(desc(reservations.acomptePayeLe))
    .limit(1);
  if (!l?.prenom) return null;
  const creneau = decrireCreneau(l.creneau, maintenant);
  if (
    l.motif === MOTIFS_DE_REMBOURSEMENT.annulationClient &&
    estRemboursee(l.etat)
  ) {
    return {
      type: "annulee",
      annulation: {
        creneau,
        annuleeLe: ecrireLeJourEtLHeure(await heureDeLAnnulation(db, l.id)),
        remboursement: REMBOURSEMENTS[l.etat],
      },
    };
  }
  if (
    l.motif === MOTIFS_DE_REMBOURSEMENT.paiementTardif &&
    estRemboursee(l.etat) &&
    l.acomptePayeLe
  ) {
    return {
      type: "paiement-tardif",
      remboursement: REMBOURSEMENTS[l.etat],
      prenom: l.prenom,
      creneau,
      finDeRetenue: ecrireHeureDe(l.retenueJusqua),
      payeLe: ecrireLeJour(l.acomptePayeLe),
    };
  }
  if (l.etat === "remboursement_non_demande" || l.etat === "contestee")
    return { type: "en-verification", prenom: l.prenom, creneau };
  return null;
}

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
  if (!affichee) {
    const nonConfirmee = await nonConfirmeeDuNavigateur(
      db,
      cookieHache,
      maintenant,
    );
    return {
      confirmee: null,
      reprendre,
      ...(nonConfirmee && { nonConfirmee }),
    };
  }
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
