// Les remboursements : demander une seule fois celui d'un paiement tardif, puis rapprocher la liste
// relue chez le prestataire de l'état de la réservation (ADR 0001, décisions 6 et 7 ; ADR 0002).
// Chaque changement d'état est une mise à jour conditionnelle : rejoué, il ne fait rien de plus.
import { and, eq, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import type { Db } from "@/db/client";
import { alertes, reservations } from "@/db/schema";
import { alerter } from "./alertes";
import {
  PrestataireIndisponible,
  type Prestataire,
  type RemboursementLu,
} from "./prestataire";

const SEPT_JOURS_MS = 7 * 86_400_000;

/** La clé d'idempotence d'un remboursement : dérivée de la réservation, et de l'essai après une issue inconnue. */
export const cleDeRemboursement = (reference: string, essai: number) =>
  `remboursement-${reference}-${essai}`;

export type Rapprochement = {
  readonly effet: string;
  readonly reservation: string | null;
};

const CHAMPS = {
  id: reservations.id,
  etat: reservations.etat,
  paiement: reservations.paiement,
  acompteCentimes: reservations.acompteCentimes,
  remboursement: reservations.remboursement,
  remboursementEssai: reservations.remboursementEssai,
};

/**
 * Le remboursement déjà fait chez le prestataire qu'on peut adopter : seulement s'il rend l'acompte
 * entier. Le journal et « Ma réservation » disent alors vrai en annonçant 20 €.
 */
const adoptable = (liste: RemboursementLu[], acompte: number | null) =>
  liste.find((x) => x.montant === acompte);

/** Un remboursement partiel existe déjà : rien n'est remboursé en double, l'opérateur décide. */
async function signalerUnRemboursementPartiel(
  db: Db,
  reference: string,
  paiement: string,
  liste: RemboursementLu[],
  maintenant: Date,
): Promise<void> {
  await alerter(db, {
    type: "ecart",
    cle: `remboursement-partiel:${paiement}`,
    instant: maintenant,
    reservation: reference,
    references: [paiement, ...liste.map((x) => x.id)],
  });
}

/** Enregistre le remboursement du site, s'il ne l'est pas encore ; le journal en garde la demande. */
async function enregistrer(
  db: Db,
  reference: string,
  remboursement: RemboursementLu,
  maintenant: Date,
): Promise<void> {
  await db
    .update(reservations)
    .set({
      remboursement: remboursement.id,
      remboursementDemandeLe: maintenant,
    })
    .where(
      and(
        eq(reservations.id, reference),
        eq(reservations.etat, "remboursement_en_cours"),
        isNull(reservations.remboursement),
      ),
    );
}

/** Applique l'issue du remboursement du site : remboursée, ou en échec avec une alerte. */
async function appliquerIssue(
  db: Db,
  reference: string,
  remboursement: RemboursementLu,
  maintenant: Date,
): Promise<string> {
  if (remboursement.statut === "pending") return "remboursement en attente";
  const reussi = remboursement.statut === "succeeded";
  const passees = await db
    .update(reservations)
    .set(
      reussi
        ? { etat: "remboursee", etatDepuis: maintenant }
        : {
            etat: "remboursement_echec",
            etatDepuis: maintenant,
            remboursementEchecMotif:
              remboursement.motifEchec ?? remboursement.statut,
          },
    )
    .where(
      and(
        eq(reservations.id, reference),
        eq(reservations.remboursement, remboursement.id),
        inArray(
          reservations.etat,
          reussi
            ? ["remboursement_en_cours"]
            : ["remboursement_en_cours", "remboursee"],
        ),
      ),
    )
    .returning({ id: reservations.id });
  if (passees.length === 0) return "sans effet";
  if (reussi) return "remboursée";
  await alerter(db, {
    type: "remboursement-en-echec",
    cle: remboursement.id,
    instant: maintenant,
    reservation: reference,
    references: [remboursement.id],
  });
  return "remboursement en échec";
}

/**
 * Demande le remboursement intégral d'une réservation « remboursement en cours » qui n'en a pas encore.
 * Relit d'abord les remboursements du paiement : s'il en existe un, il est adopté, jamais doublé (un
 * échec n'est pas relancé). Sinon, le crée avec la clé de la réservation : deux demandes simultanées
 * n'en créent qu'un. Une issue inconnue change la clé du prochain essai, qui relira la liste d'abord.
 */
export async function demanderRemboursement(
  db: Db,
  prestataire: Prestataire,
  reference: string,
  maintenant: Date,
): Promise<string> {
  const [r] = await db
    .select(CHAMPS)
    .from(reservations)
    .where(eq(reservations.id, reference));
  if (r?.etat !== "remboursement_en_cours" || r.remboursement || !r.paiement)
    return "sans effet";
  const liste = await prestataire.remboursements(r.paiement);
  let remboursement = adoptable(liste, r.acompteCentimes);
  if (!remboursement && liste.length > 0) {
    await signalerUnRemboursementPartiel(
      db,
      r.id,
      r.paiement,
      liste,
      maintenant,
    );
    return "remboursement partiel : alerte";
  }
  if (!remboursement) {
    try {
      remboursement = await prestataire.rembourser(
        r.paiement,
        r.acompteCentimes ?? 0,
        cleDeRemboursement(reference, r.remboursementEssai),
        reference,
      );
    } catch (erreur) {
      if (erreur instanceof PrestataireIndisponible && erreur.issueInconnue) {
        await db
          .update(reservations)
          .set({ remboursementEssai: r.remboursementEssai + 1 })
          .where(
            and(
              eq(reservations.id, reference),
              eq(reservations.remboursementEssai, r.remboursementEssai),
              isNull(reservations.remboursement),
            ),
          );
      }
      throw erreur;
    }
  }
  await enregistrer(db, reference, remboursement, maintenant);
  const issue = await appliquerIssue(db, reference, remboursement, maintenant);
  return issue === "sans effet" ? "remboursement demandé" : issue;
}

/** Un remboursement que le site n'a pas demandé, sur une réservation confirmée : le créneau reste réservé. */
async function signalerNonDemande(
  db: Db,
  reference: string,
  remboursement: RemboursementLu,
  maintenant: Date,
): Promise<string> {
  const passees = await db
    .update(reservations)
    .set({
      etat: "remboursement_non_demande",
      etatDepuis: maintenant,
      remboursementNonDemande: remboursement.id,
      remboursementNonDemandeCentimes: remboursement.montant,
    })
    .where(
      and(eq(reservations.id, reference), eq(reservations.etat, "confirmee")),
    )
    .returning({ id: reservations.id });
  await alerter(db, {
    type: "remboursement-non-demande",
    cle: remboursement.id,
    instant: maintenant,
    reservation: reference,
    references: [remboursement.id],
  });
  return passees.length === 1 ? "remboursement non demandé" : "sans effet";
}

/**
 * Rapproche les remboursements d'un paiement, relus chez le prestataire, de sa réservation : l'issue
 * du remboursement du site, ou un remboursement que le site n'a pas demandé.
 */
export async function rapprocherRemboursements(
  db: Db,
  prestataire: Prestataire,
  paiement: string | null,
  maintenant: Date,
): Promise<Rapprochement> {
  const [r] = paiement
    ? await db
        .select(CHAMPS)
        .from(reservations)
        .where(eq(reservations.paiement, paiement))
    : [];
  if (!r || !paiement) {
    if (paiement) {
      await alerter(db, {
        type: "ecart",
        cle: `remboursement-sans-reservation:${paiement}`,
        instant: maintenant,
        references: [paiement],
      });
    }
    return { effet: "remboursement sans réservation", reservation: null };
  }
  const liste = await prestataire.remboursements(paiement);
  const enAvoir = (effet: string) => ({ effet, reservation: r.id });
  if (r.etat === "confirmee") {
    return enAvoir(
      liste[0]
        ? await signalerNonDemande(db, r.id, liste[0], maintenant)
        : "sans effet",
    );
  }
  if (r.etat === "remboursement_en_cours" && !r.remboursement) {
    const entier = adoptable(liste, r.acompteCentimes);
    if (!entier) {
      if (liste.length > 0)
        await signalerUnRemboursementPartiel(
          db,
          r.id,
          paiement,
          liste,
          maintenant,
        );
      return enAvoir("sans effet");
    }
    await enregistrer(db, r.id, entier, maintenant);
    return enAvoir(await appliquerIssue(db, r.id, entier, maintenant));
  }
  const notre = liste.find((x) => x.id === r.remboursement);
  if (!notre) return enAvoir("sans effet");
  return enAvoir(await appliquerIssue(db, r.id, notre, maintenant));
}

/**
 * Un remboursement dont l'avis est arrivé avant celui du paiement n'a trouvé aucune réservation :
 * une alerte « écart » en garde la trace. Quand ce paiement confirme enfin sa réservation, ses
 * remboursements sont rapprochés : un remboursement non demandé n'échappe pas à Claire.
 */
export async function rattraperUnRemboursementVuAvant(
  db: Db,
  prestataire: Prestataire,
  paiement: string | null,
  maintenant: Date,
): Promise<void> {
  if (!paiement) return;
  const [vu] = await db
    .select({ id: alertes.id })
    .from(alertes)
    .where(eq(alertes.cle, `ecart:remboursement-sans-reservation:${paiement}`));
  if (vu) await rapprocherRemboursements(db, prestataire, paiement, maintenant);
}

/** La vérification relance les remboursements restés à demander (prestataire injoignable, issue inconnue). */
export async function relancerRemboursements(
  db: Db,
  prestataire: Prestataire,
  maintenant: Date,
): Promise<number> {
  let premiereErreur: unknown = null;
  const aDemander = await db
    .select({ id: reservations.id })
    .from(reservations)
    .where(
      and(
        eq(reservations.etat, "remboursement_en_cours"),
        isNull(reservations.remboursement),
      ),
    )
    .limit(20);
  // Une demande qui échoue n'arrête pas les autres ; la première erreur remonte ensuite.
  for (const { id } of aDemander) {
    try {
      await demanderRemboursement(db, prestataire, id, maintenant);
    } catch (erreur) {
      premiereErreur ??= erreur;
    }
  }
  if (premiereErreur !== null) throw premiereErreur;
  return aDemander.length;
}

/** Un remboursement en attente depuis plus de 7 jours lève une alerte, une fois. */
export async function signalerRemboursementsEnAttente(
  db: Db,
  maintenant: Date,
): Promise<number> {
  const enAttente = await db
    .select({ id: reservations.id, remboursement: reservations.remboursement })
    .from(reservations)
    .where(
      and(
        eq(reservations.etat, "remboursement_en_cours"),
        isNotNull(reservations.remboursement),
        lte(
          reservations.remboursementDemandeLe,
          new Date(maintenant.getTime() - SEPT_JOURS_MS),
        ),
      ),
    );
  let nouvelles = 0;
  for (const { id, remboursement } of enAttente) {
    if (
      await alerter(db, {
        type: "remboursement-en-attente",
        cle: remboursement ?? id,
        instant: maintenant,
        reservation: id,
        references: remboursement ? [remboursement] : [],
      })
    )
      nouvelles++;
  }
  return nouvelles;
}
