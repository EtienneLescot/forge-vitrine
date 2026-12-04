// Le paiement de l'acompte : ouvrir la session au départ vers le paiement, confirmer sur la seule
// parole du prestataire, fermer la session quand la retenue prend fin. Chaque changement d'état est
// une mise à jour conditionnelle : rejouée, elle ne fait rien de plus (ADR 0001 et 0002).
import { createHash, randomBytes } from "node:crypto";
import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";
import type { Db } from "@/db/client";
import { reservations } from "@/db/schema";
import { decrireCreneau } from "@/reservation/description";
import { ecrireHeureDe } from "@/reservation/temps";
import type {
  Prestataire,
  ParametresDeSession,
  SessionLue,
} from "./prestataire";

/** L'acompte, fixé par le serveur, jamais lu depuis le navigateur (M4). */
export const ACOMPTE_CENTIMES = 2000;
export const DEVISE = "eur";
/** Stripe refuse une session qui expire moins de 30 minutes après sa création ; une minute de marge. */
export const EXPIRATION_SESSION_S = 31 * 60;

export const MOTIFS = {
  indisponible: "paiement en ligne indisponible",
  retour: "retour sans payer",
} as const;

/** Une retenue qui part payer. */
export type RetenueAPayer = {
  readonly reference: string;
  readonly creneau: Date;
  readonly jusqua: Date;
};

export const cleIdempotence = (reference: string) => `retenue-${reference}`;

const FORME_SESSION = /^cs_\w{1,250}$/;
const FORME_REFERENCE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const estUneReference = (texte: unknown): texte is string =>
  typeof texte === "string" && FORME_REFERENCE.test(texte);

/**
 * Les paramètres de la session Checkout : 20,00 € en euros, la référence opaque de la réservation, les
 * adresses de retour construites depuis SITE_URL seulement (M9), l'expiration la plus courte permise,
 * à l'horloge réelle, celle du prestataire. Le libellé nomme le créneau et la fin de la retenue.
 */
export function parametresDeSession(
  retenue: RetenueAPayer,
  siteUrl: string,
  reel: Date,
): ParametresDeSession {
  const { reference } = retenue;
  const creneau = decrireCreneau(retenue.creneau, retenue.creneau);
  return {
    mode: "payment",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: DEVISE,
          unit_amount: ACOMPTE_CENTIMES,
          product_data: {
            name: `Acompte de réservation · Révision complète, ${creneau.date.toLowerCase()} à ${creneau.heure} · créneau retenu jusqu'à ${ecrireHeureDe(retenue.jusqua)}`,
          },
        },
      },
    ],
    success_url: `${siteUrl}/reserver/confirmation?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${siteUrl}/reserver/paiement/retour?reference=${reference}`,
    client_reference_id: reference,
    metadata: { reservation: reference },
    payment_intent_data: { metadata: { reservation: reference } },
    expires_at: Math.floor(reel.getTime() / 1000) + EXPIRATION_SESSION_S,
    locale: "fr",
    submit_type: "book",
  };
}

/** Termine une retenue sans paiement, avec son motif ; sans effet si elle n'est plus retenue. */
async function terminerRetenue(
  db: Db,
  reference: string,
  maintenant: Date,
  motif: string | null,
): Promise<void> {
  await db
    .update(reservations)
    .set({
      etat: "expiree",
      etatDepuis: sql`least(${maintenant.toISOString()}::timestamptz, ${reservations.retenueJusqua})`,
      motifExpiration: motif,
    })
    .where(
      and(eq(reservations.id, reference), eq(reservations.etat, "retenue")),
    );
}

export type IssueDOuverture =
  | { readonly statut: "ouverte"; readonly url: string }
  | { readonly statut: "indisponible" };

/**
 * Ouvre la session de paiement d'une retenue et l'enregistre. Si le prestataire ne répond pas, la
 * retenue est libérée aussitôt : aucune adresse de paiement n'a quitté le serveur (M8).
 */
export async function ouvrirSessionDePaiement(
  db: Db,
  branche: { prestataire: Prestataire; siteUrl: string } | null,
  retenue: RetenueAPayer,
  horloges: { maintenant: Date; reel: Date },
): Promise<IssueDOuverture> {
  let session: SessionLue;
  try {
    if (!branche) throw new Error("paiement non configuré");
    session = await branche.prestataire.ouvrir(
      parametresDeSession(retenue, branche.siteUrl, horloges.reel),
      cleIdempotence(retenue.reference),
    );
    if (!session.url) throw new Error("session sans adresse");
  } catch (erreur) {
    const code =
      (erreur as { code?: string }).code ?? (erreur as Error).message;
    console.error(
      `Paiement : la session de la réservation ${retenue.reference} n'a pas pu être ouverte (${code}) ; créneau libéré.`,
    );
    await terminerRetenue(
      db,
      retenue.reference,
      horloges.maintenant,
      MOTIFS.indisponible,
    );
    return { statut: "indisponible" };
  }
  const enregistree = await db
    .update(reservations)
    .set({ sessionPaiement: session.id })
    .where(
      and(
        eq(reservations.id, retenue.reference),
        eq(reservations.etat, "retenue"),
        isNull(reservations.sessionPaiement),
      ),
    )
    .returning({ id: reservations.id });
  if (enregistree.length === 0) return { statut: "indisponible" };
  return { statut: "ouverte", url: session.url };
}

export type IssueDeConfirmation =
  | { readonly statut: "confirmee"; readonly reference: string }
  | { readonly statut: "en-attente"; readonly reference: string }
  /** Payée après la fin de la retenue, sur un créneau repris : jamais confirmée. */
  | { readonly statut: "trop-tard"; readonly reference: string }
  | { readonly statut: "inconnue" };

type Reservation = { id: string; etat: string };

/** La session est-elle payée, de 20,00 €, en euros, pour cette réservation ? */
function payeePourElle(session: SessionLue, reference: string): boolean {
  return (
    session.statut === "complete" &&
    session.payee &&
    session.montant === ACOMPTE_CENTIMES &&
    session.devise === DEVISE &&
    session.reference === reference &&
    session.referenceMetadonnee === reference &&
    session.paiement !== null
  );
}

const estUnConflitDUnicite = (erreur: unknown) => {
  const code = (e: unknown) => (e as { code?: string } | null)?.code;
  return (
    code(erreur) === "23505" ||
    code((erreur as { cause?: unknown } | null)?.cause) === "23505"
  );
};

/**
 * Confirme la réservation si la session relue chez le prestataire est payée comme il faut. Une seule
 * mise à jour conditionnelle : rejouée, même en même temps, elle ne confirme qu'une fois.
 */
async function confirmerSiPayee(
  db: Db,
  reservation: Reservation,
  session: SessionLue,
  maintenant: Date,
): Promise<IssueDeConfirmation> {
  const reference = reservation.id;
  if (session.statut !== "complete" || !session.payee) {
    return { statut: "en-attente", reference };
  }
  if (!payeePourElle(session, reference)) {
    console.error(
      `Paiement : alerte, la session ${session.id} est payée mais ne correspond pas à la réservation ${reference} (montant, devise ou référence) ; rien n'est confirmé.`,
    );
    return { statut: "en-attente", reference };
  }
  let confirmees: { id: string }[];
  try {
    confirmees = await db
      .update(reservations)
      .set({
        etat: "confirmee",
        etatDepuis: maintenant,
        paiement: session.paiement,
        acompteCentimes: session.montant,
        acompteDevise: session.devise,
        acomptePayeLe: maintenant,
        sessionFermeeLe: maintenant,
      })
      .where(
        and(
          eq(reservations.id, reference),
          eq(reservations.sessionPaiement, session.id),
          inArray(reservations.etat, ["retenue", "expiree"]),
        ),
      )
      .returning({ id: reservations.id });
  } catch (erreur) {
    if (!estUnConflitDUnicite(erreur)) throw erreur;
    // Payée après la fin de la retenue, sur un créneau repris : le remboursement vient avec #16.
    console.error(
      `Paiement : alerte, la session ${session.id} est payée mais le créneau de la réservation ${reference} a été repris ; remboursement à faire.`,
    );
    return { statut: "trop-tard", reference };
  }
  if (confirmees.length === 1) return { statut: "confirmee", reference };
  const [actuelle] = await db
    .select({ etat: reservations.etat })
    .from(reservations)
    .where(eq(reservations.id, reference));
  return actuelle?.etat === "confirmee"
    ? { statut: "confirmee", reference }
    : { statut: "en-attente", reference };
}

/**
 * Au retour du client : retrouve la réservation par la session de l'adresse, qui n'est qu'un indice,
 * relit la session chez le prestataire, et confirme seulement s'il le dit (M5).
 */
export async function confirmerAuRetour(
  db: Db,
  prestataire: Prestataire | null,
  sessionId: unknown,
  maintenant: Date,
): Promise<IssueDeConfirmation> {
  if (typeof sessionId !== "string" || !FORME_SESSION.test(sessionId))
    return { statut: "inconnue" };
  const [reservation] = await db
    .select({ id: reservations.id, etat: reservations.etat })
    .from(reservations)
    .where(eq(reservations.sessionPaiement, sessionId));
  if (!reservation) return { statut: "inconnue" };
  if (reservation.etat === "confirmee")
    return { statut: "confirmee", reference: reservation.id };
  if (!prestataire) return { statut: "en-attente", reference: reservation.id };
  let session: SessionLue;
  try {
    session = await prestataire.lire(sessionId);
  } catch {
    return { statut: "en-attente", reference: reservation.id };
  }
  return confirmerSiPayee(db, reservation, session, maintenant);
}

export type IssueDeFermeture =
  "fermee" | "confirmee" | "payee-non-confirmee" | "injoignable";

/**
 * Ferme la session chez le prestataire, puis termine la retenue. Payée entre-temps, la session est
 * traitée comme au retour du client. Le prestataire injoignable, la retenue se termine quand même et
 * la session reste à fermer : la tâche de fond réessaiera.
 */
export async function fermerSession(
  db: Db,
  prestataire: Prestataire,
  reservation: { id: string; etat: string; sessionPaiement: string },
  maintenant: Date,
  motif: string | null,
): Promise<IssueDeFermeture> {
  let session: SessionLue;
  try {
    session = await prestataire.expirer(reservation.sessionPaiement);
  } catch {
    await terminerRetenue(db, reservation.id, maintenant, motif);
    return "injoignable";
  }
  if (session.statut === "complete") {
    const issue = await confirmerSiPayee(db, reservation, session, maintenant);
    if (issue.statut === "confirmee") return "confirmee";
  }
  await db
    .update(reservations)
    .set({ sessionFermeeLe: maintenant })
    .where(
      and(
        eq(reservations.id, reservation.id),
        isNull(reservations.sessionFermeeLe),
      ),
    );
  await terminerRetenue(db, reservation.id, maintenant, motif);
  return session.statut === "complete" ? "payee-non-confirmee" : "fermee";
}

/**
 * La tâche de fond : ferme chez le prestataire les sessions des retenues échues, puis les termine.
 * Rend le nombre de sessions traitées. Idempotente.
 */
export async function fermerSessionsEchues(
  db: Db,
  prestataire: Prestataire,
  maintenant: Date,
): Promise<number> {
  const aFermer = await db
    .select({
      id: reservations.id,
      etat: reservations.etat,
      sessionPaiement: reservations.sessionPaiement,
    })
    .from(reservations)
    .where(
      and(
        isNotNull(reservations.sessionPaiement),
        isNull(reservations.sessionFermeeLe),
        or(
          eq(reservations.etat, "expiree"),
          and(
            eq(reservations.etat, "retenue"),
            lte(reservations.retenueJusqua, maintenant),
          ),
        ),
      ),
    )
    // Les plus récentes d'abord : une session que le prestataire ne ferme jamais ne bloque pas les autres.
    .orderBy(desc(reservations.retenueJusqua))
    .limit(50);
  for (const r of aFermer) {
    await fermerSession(
      db,
      prestataire,
      { id: r.id, etat: r.etat, sessionPaiement: r.sessionPaiement ?? "" },
      maintenant,
      null,
    );
  }
  return aFermer.length;
}

export type PaiementEnCours =
  | { readonly statut: "confirmee" }
  | { readonly statut: "ouverte"; readonly url: string };

/**
 * Le paiement de la retenue en cours de ce navigateur, relu chez le prestataire : confirmé s'il est
 * payé (le client a fermé l'onglet avant d'être ramené), ou l'adresse de la session encore ouverte,
 * pour reprendre le paiement (bouton « Précédent », onglet fermé). Null sans retenue en cours.
 */
export async function paiementEnCoursDuNavigateur(
  db: Db,
  prestataire: Prestataire | null,
  cookieHache: string,
  maintenant: Date,
): Promise<PaiementEnCours | null> {
  const [r] = await db
    .select({
      id: reservations.id,
      etat: reservations.etat,
      sessionPaiement: reservations.sessionPaiement,
    })
    .from(reservations)
    .where(
      and(
        eq(reservations.cookieHache, cookieHache),
        eq(reservations.etat, "retenue"),
        gt(reservations.retenueJusqua, maintenant),
        isNotNull(reservations.sessionPaiement),
      ),
    )
    .orderBy(desc(reservations.creeLe))
    .limit(1);
  if (!r?.sessionPaiement || !prestataire) return null;
  let session: SessionLue;
  try {
    session = await prestataire.lire(r.sessionPaiement);
  } catch {
    return null;
  }
  if (session.statut === "complete") {
    const issue = await confirmerSiPayee(db, r, session, maintenant);
    return issue.statut === "confirmee" ? { statut: "confirmee" } : null;
  }
  return session.statut === "open" && session.url
    ? { statut: "ouverte", url: session.url }
    : null;
}

export type IssueDuRetour =
  | { readonly statut: "liberee"; readonly creneau: Date }
  | { readonly statut: "confirmee"; readonly sessionId: string }
  | { readonly statut: "ignore" };

/**
 * Le client revient du prestataire sans payer. Seulement pour le navigateur qui porte le cookie de
 * cette réservation : la session est fermée, puis la retenue se termine.
 */
export async function revenirSansPayer(
  db: Db,
  prestataire: Prestataire | null,
  reference: unknown,
  cookieHache: string | null,
  maintenant: Date,
): Promise<IssueDuRetour> {
  if (!estUneReference(reference) || !cookieHache) return { statut: "ignore" };
  const [r] = await db
    .select({
      id: reservations.id,
      etat: reservations.etat,
      creneau: reservations.creneau,
      sessionPaiement: reservations.sessionPaiement,
    })
    .from(reservations)
    .where(
      and(
        eq(reservations.id, reference),
        eq(reservations.cookieHache, cookieHache),
      ),
    );
  if (!r) return { statut: "ignore" };
  if (r.etat === "confirmee" && r.sessionPaiement)
    return { statut: "confirmee", sessionId: r.sessionPaiement };
  if (r.sessionPaiement && prestataire) {
    const issue = await fermerSession(
      db,
      prestataire,
      { id: r.id, etat: r.etat, sessionPaiement: r.sessionPaiement },
      maintenant,
      MOTIFS.retour,
    );
    if (issue === "confirmee")
      return { statut: "confirmee", sessionId: r.sessionPaiement };
  } else {
    await terminerRetenue(db, r.id, maintenant, MOTIFS.retour);
  }
  return { statut: "liberee", creneau: r.creneau };
}

/**
 * Émet le jeton d'annulation d'une réservation confirmée, une seule fois, au navigateur qui l'a faite :
 * 256 bits d'aléa, dont seule l'empreinte est gardée. Rend le jeton, ou null s'il a déjà été émis.
 */
export async function emettreJetonDAnnulation(
  db: Db,
  reference: string,
  cookieHache: string,
): Promise<string | null> {
  const jeton = randomBytes(32).toString("base64url");
  const emis = await db
    .update(reservations)
    .set({
      jetonAnnulationHache: createHash("sha256").update(jeton).digest("hex"),
    })
    .where(
      and(
        eq(reservations.id, reference),
        eq(reservations.etat, "confirmee"),
        eq(reservations.cookieHache, cookieHache),
        isNull(reservations.jetonAnnulationHache),
      ),
    )
    .returning({ id: reservations.id });
  return emis.length === 1 ? jeton : null;
}
