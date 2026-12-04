// Les avis du prestataire : authentifiés (signature sur le corps brut, horodatage de moins de 5
// minutes), traités une seule fois (registre sous contrainte d'unicité), et jamais crus sur parole :
// l'objet concerné est relu chez le prestataire avant toute décision (ADR 0001, décisions 3 et 4).
// La vérification applique les événements qu'elle relit par le même chemin.
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { avisTraites, ETATS_ENCAISSES, reservations } from "@/db/schema";
import { alerter } from "./alertes";
import { confirmerParLaSession, type IssueDeConfirmation } from "./paiement";
import { AvisRefuse, type EvenementLu, type Prestataire } from "./prestataire";
import { rapprocherRemboursements, type Rapprochement } from "./remboursement";

/** Les événements que l'application suit ; les autres sont inscrits au registre, sans effet. */
export const TYPES_SUIVIS = [
  "checkout.session.completed",
  "refund.created",
  "refund.updated",
  "refund.failed",
  "charge.dispute.created",
] as const;

export type Horloges = { readonly metier: Date; readonly reel: Date };

const EFFETS_DE_CONFIRMATION: Record<IssueDeConfirmation["statut"], string> = {
  confirmee: "confirmée",
  "en-attente": "sans effet : session non payée",
  "trop-tard": "paiement tardif : remboursement demandé",
  inattendue: "montant inattendu : rien n'est confirmé",
  "sans-effet": "sans effet : la réservation a déjà avancé",
  inconnue: "paiement sans réservation",
};

async function traiterPaiement(
  db: Db,
  prestataire: Prestataire,
  evenement: EvenementLu,
  maintenant: Date,
): Promise<Rapprochement> {
  const sessionId = evenement.objet ?? "";
  const issue = await confirmerParLaSession(
    db,
    prestataire,
    sessionId,
    maintenant,
  );
  if (issue.statut === "inconnue") {
    await alerter(db, {
      type: "ecart",
      cle: `paiement-sans-reservation:${sessionId}`,
      instant: maintenant,
      references: [sessionId],
    });
    return { effet: EFFETS_DE_CONFIRMATION.inconnue, reservation: null };
  }
  return {
    effet: EFFETS_DE_CONFIRMATION[issue.statut],
    reservation: issue.reference,
  };
}

/** Une contestation, relue chez le prestataire : « contestée » depuis tout état encaissé, et l'alerte à Claire. */
async function traiterContestation(
  db: Db,
  prestataire: Prestataire,
  evenement: EvenementLu,
  maintenant: Date,
): Promise<Rapprochement> {
  const relu = await prestataire.evenement(evenement.id);
  const [r] = relu.paiement
    ? await db
        .select({ id: reservations.id })
        .from(reservations)
        .where(eq(reservations.paiement, relu.paiement))
    : [];
  const contestation = relu.objet ?? evenement.id;
  await alerter(db, {
    type: "contestation",
    cle: contestation,
    instant: maintenant,
    reservation: r?.id ?? null,
    references: [contestation, ...(relu.paiement ? [relu.paiement] : [])],
  });
  if (!r) return { effet: "contestation sans réservation", reservation: null };
  const passees = await db
    .update(reservations)
    .set({
      etat: "contestee",
      etatDepuis: maintenant,
      contestation,
      contestationMotif: relu.motif,
    })
    .where(
      and(
        eq(reservations.id, r.id),
        inArray(
          reservations.etat,
          ETATS_ENCAISSES.filter((e) => e !== "contestee"),
        ),
      ),
    )
    .returning({ id: reservations.id });
  return {
    effet: passees.length === 1 ? "contestée" : "sans effet : déjà contestée",
    reservation: r.id,
  };
}

function traiter(
  db: Db,
  prestataire: Prestataire,
  evenement: EvenementLu,
  maintenant: Date,
): Promise<Rapprochement> {
  switch (evenement.type) {
    case "checkout.session.completed":
      return traiterPaiement(db, prestataire, evenement, maintenant);
    case "refund.created":
    case "refund.updated":
    case "refund.failed":
      return rapprocherRemboursements(
        db,
        prestataire,
        evenement.paiement,
        maintenant,
      );
    case "charge.dispute.created":
      return traiterContestation(db, prestataire, evenement, maintenant);
    default:
      return Promise.resolve({ effet: "non suivi", reservation: null });
  }
}

/**
 * Applique un événement authentifié (avis) ou relu (vérification), une seule fois. Déjà au registre, il
 * n'a aucun effet. Inscrit seulement après son traitement : un traitement interrompu sera repris. Rend
 * l'effet, ou null s'il était déjà traité. Un événement que seule la vérification apporte est un écart.
 */
export async function appliquerEvenement(
  db: Db,
  prestataire: Prestataire,
  evenement: EvenementLu,
  source: "avis" | "verification",
  maintenant: Date,
): Promise<string | null> {
  const [deja] = await db
    .select({ id: avisTraites.id })
    .from(avisTraites)
    .where(eq(avisTraites.id, evenement.id));
  if (deja) return null;
  const { effet, reservation } = await traiter(
    db,
    prestataire,
    evenement,
    maintenant,
  );
  const inscrit = await db
    .insert(avisTraites)
    .values({
      id: evenement.id,
      type: evenement.type,
      creeLe: new Date(evenement.creeLe * 1000),
      traiteLe: maintenant,
      source,
      reservation,
      effet,
    })
    .onConflictDoNothing({ target: avisTraites.id })
    .returning({ id: avisTraites.id });
  if (inscrit.length === 0) return null;
  if (source === "verification") {
    await alerter(db, {
      type: "ecart",
      cle: evenement.id,
      instant: maintenant,
      reservation,
      references: [evenement.id],
    });
  }
  return effet;
}

const UNE_HEURE_MS = 3_600_000;
const SEUIL_DE_REFUS = 3;
/** Les instants des derniers refus, jamais plus que le seuil n'en demande : la mémoire reste bornée. */
const refus: number[] = [];
/** L'heure déjà alertée : une rafale de faux avis n'écrit dans la base qu'une fois par heure. */
let heureAlertee: string | null = null;

/** Compte un avis refusé ; au-delà de 3 en une heure, une alerte, une fois par heure au plus. */
async function compterUnRefus(db: Db, horloges: Horloges): Promise<void> {
  const reel = horloges.reel.getTime();
  refus.push(reel);
  while (refus.length > SEUIL_DE_REFUS + 1) refus.shift();
  while (refus.length > 0 && refus[0] <= reel - UNE_HEURE_MS) refus.shift();
  const heure = horloges.reel.toISOString().slice(0, 13);
  if (refus.length <= SEUIL_DE_REFUS || heureAlertee === heure) return;
  heureAlertee = heure;
  await alerter(db, {
    type: "avis-refuses",
    cle: heure,
    instant: horloges.metier,
  });
}

/** Oublie les refus comptés (tests). */
export function oublierLesRefus(): void {
  refus.length = 0;
  heureAlertee = null;
}

/** Combien de refus le compteur garde en mémoire (tests). */
export const refusEnMemoire = () => refus.length;

/** Un avis du prestataire pèse quelques kilo-octets : au-delà, il est refusé sans être lu. */
export const TAILLE_MAX = 256 * 1024;

/**
 * `POST /api/paiement/avis` : authentifie l'avis, puis l'applique. `400` pour un avis faux, absent ou
 * trop ancien, sans rien lire ni écrire d'autre ; `503` sans secret des avis ; `500` si le traitement
 * s'interrompt, pour que le prestataire réessaie. Le corps n'est jamais gardé ni journalisé.
 */
export async function recevoirAvis(
  db: Db,
  prestataire: Prestataire | null,
  corps: string,
  signature: string | null,
  horloges: Horloges,
): Promise<Response> {
  if (!prestataire)
    return Response.json({ erreur: "avis non configurés" }, { status: 503 });
  let evenement: EvenementLu;
  try {
    if (corps.length > TAILLE_MAX) throw new AvisRefuse("signature");
    evenement = prestataire.authentifier(corps, signature);
  } catch (erreur) {
    if ((erreur as AvisRefuse).raison === "non-configure")
      return Response.json({ erreur: "avis non configurés" }, { status: 503 });
    console.error(
      "Avis du prestataire refusé : signature fausse, absente ou trop ancienne.",
    );
    await compterUnRefus(db, horloges);
    return Response.json({ erreur: "avis refusé" }, { status: 400 });
  }
  try {
    await appliquerEvenement(
      db,
      prestataire,
      evenement,
      "avis",
      horloges.metier,
    );
  } catch {
    console.error(
      `Avis ${evenement.id} (${evenement.type}) : traitement interrompu, il sera repris.`,
    );
    return Response.json({ erreur: "traitement interrompu" }, { status: 500 });
  }
  return Response.json({ recu: true });
}
