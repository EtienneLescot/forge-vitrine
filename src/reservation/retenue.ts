// La retenue d'un créneau, en une transaction. Les garanties qui doivent tenir sous la concurrence
// sont confiées à la base : l'index unique partiel arbitre entre deux demandes du même créneau, et
// des verrous de transaction font passer l'une après l'autre les demandes d'une même personne.
import { and, desc, eq, gt, gte, lt, lte, max, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { reservations } from "@/db/schema";
import {
  dernierJourReservable,
  DUREE_RETENUE_MS,
  estProposable,
  moinsDe24h,
  plusProches,
  VINGT_QUATRE_HEURES_MS,
} from "./calendrier";
import type { Coordonnees } from "./coordonnees";
import { ajouterJours, instantDeParis } from "./temps";

/** Au plus 2 retenues en cours par e-mail, et autant par téléphone. */
export const LIMITE_RETENUES = 2;
/** Au plus 3 réservations à venir par e-mail, et autant par téléphone, retenues comprises. */
export const LIMITE_A_VENIR = 3;

export type DemandeDeRetenue = {
  readonly creneau: Date;
  readonly coordonnees: Coordonnees;
  readonly accordMoinsDe24h: boolean;
  readonly conditionsVersion: string;
  /** L'empreinte du cookie de réservation qui sera posé sur le navigateur. */
  readonly cookieHache: string;
};

export type IssueDeRetenue =
  | {
      readonly statut: "retenue";
      readonly reference: string;
      readonly jusqua: Date;
    }
  | { readonly statut: "creneau-pris"; readonly proches: Date[] }
  | { readonly statut: "creneau-indisponible"; readonly proches: Date[] }
  | { readonly statut: "accord-requis" }
  | { readonly statut: "limite-atteinte" };

/**
 * Une réservation occupe son créneau quand elle le tient (confirmée, remboursement non demandé,
 * contestée après une confirmation), ou qu'elle est retenue et pas encore échue.
 */
const occupe = (maintenant: Date) =>
  and(
    eq(reservations.tientLeCreneau, true),
    or(
      ne(reservations.etat, "retenue"),
      gt(reservations.retenueJusqua, maintenant),
    ),
  );

/** Les débuts (en millisecondes) des créneaux occupés entre deux instants. */
export async function creneauxPris(
  db: Db,
  debut: Date,
  fin: Date,
  maintenant: Date,
): Promise<Set<number>> {
  const lignes = await db
    .select({ creneau: reservations.creneau })
    .from(reservations)
    .where(
      and(
        gte(reservations.creneau, debut),
        lt(reservations.creneau, fin),
        occupe(maintenant),
      ),
    );
  return new Set(lignes.map((l) => l.creneau.getTime()));
}

/** Les créneaux libres les plus proches de celui demandé, dans la fenêtre de réservation. */
export async function creneauxLesPlusProches(
  db: Db,
  demande: Date,
  maintenant: Date,
): Promise<Date[]> {
  const fin = instantDeParis(
    ajouterJours(dernierJourReservable(maintenant), 1),
    {
      heure: 0,
      minute: 0,
    },
  );
  const pris = await creneauxPris(db, maintenant, fin, maintenant);
  return plusProches(demande, maintenant, pris);
}

const REPRISES = 3;

/** Les codes d'un conflit de transaction que PostgreSQL demande de rejouer : interblocage, sérialisation. */
function estARejouer(erreur: unknown): boolean {
  const code = (e: unknown) => (e as { code?: string } | null)?.code;
  const c = code(erreur) ?? code((erreur as { cause?: unknown } | null)?.cause);
  return c === "40P01" || c === "40001";
}

export async function avecReprise<T>(travail: () => Promise<T>): Promise<T> {
  for (let essai = 1; ; essai++) {
    try {
      return await travail();
    } catch (erreur) {
      if (essai >= REPRISES || !estARejouer(erreur)) throw erreur;
    }
  }
}

type IssueDeTransaction =
  | { statut: "retenue"; reference: string }
  | { statut: "creneau-pris" }
  | { statut: "limite-atteinte" };

/**
 * Retient le créneau 15 minutes pour ce client, ou dit pourquoi c'est impossible.
 * `maintenant` est l'horloge du serveur ; l'heure du navigateur n'entre jamais ici.
 */
export async function retenir(
  db: Db,
  demande: DemandeDeRetenue,
  maintenant: Date,
): Promise<IssueDeRetenue> {
  const { creneau, coordonnees } = demande;
  if (!estProposable(creneau, maintenant)) {
    return {
      statut: "creneau-indisponible",
      proches: await creneauxLesPlusProches(db, creneau, maintenant),
    };
  }
  const aMoinsDe24h = moinsDe24h(creneau, maintenant);
  if (aMoinsDe24h && !demande.accordMoinsDe24h)
    return { statut: "accord-requis" };
  const jusqua = new Date(maintenant.getTime() + DUREE_RETENUE_MS);

  const issue = await avecReprise(() =>
    db.transaction(async (tx): Promise<IssueDeTransaction> => {
      // Les demandes d'une même personne passent l'une après l'autre. Toujours l'e-mail, puis le
      // téléphone : deux transactions ne s'attendent jamais l'une l'autre en cercle.
      for (const cle of [
        "email:" + coordonnees.email,
        "telephone:" + coordonnees.telephone,
      ]) {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${cle}, 0))`,
        );
      }

      // Une retenue échue sur ce créneau passe à l'état expiré, avant la tentative.
      await tx
        .update(reservations)
        .set({
          etat: "expiree",
          etatDepuis: sql`${reservations.retenueJusqua}`,
        })
        .where(
          and(
            eq(reservations.creneau, creneau),
            eq(reservations.etat, "retenue"),
            lte(reservations.retenueJusqua, maintenant),
          ),
        );

      const [compte] = await tx
        .select({
          retenuesEmail:
            sql<number>`count(*) filter (where ${reservations.email} = ${coordonnees.email} and ${reservations.etat} = 'retenue')`.mapWith(
              Number,
            ),
          retenuesTelephone:
            sql<number>`count(*) filter (where ${reservations.telephone} = ${coordonnees.telephone} and ${reservations.etat} = 'retenue')`.mapWith(
              Number,
            ),
          aVenirEmail:
            sql<number>`count(*) filter (where ${reservations.email} = ${coordonnees.email})`.mapWith(
              Number,
            ),
          aVenirTelephone:
            sql<number>`count(*) filter (where ${reservations.telephone} = ${coordonnees.telephone})`.mapWith(
              Number,
            ),
        })
        .from(reservations)
        .where(
          and(
            or(
              eq(reservations.email, coordonnees.email),
              eq(reservations.telephone, coordonnees.telephone),
            ),
            or(
              and(
                eq(reservations.etat, "retenue"),
                gt(reservations.retenueJusqua, maintenant),
              ),
              and(
                eq(reservations.etat, "confirmee"),
                gt(reservations.creneau, maintenant),
              ),
            ),
          ),
        );
      if (
        compte.retenuesEmail >= LIMITE_RETENUES ||
        compte.retenuesTelephone >= LIMITE_RETENUES ||
        compte.aVenirEmail >= LIMITE_A_VENIR ||
        compte.aVenirTelephone >= LIMITE_A_VENIR
      ) {
        return { statut: "limite-atteinte" };
      }

      // L'index unique partiel arbitre : si une autre transaction tient déjà le créneau, rien n'est inséré.
      const inseree = await tx
        .insert(reservations)
        .values({
          creneau,
          etat: "retenue",
          etatDepuis: maintenant,
          retenueJusqua: jusqua,
          ...coordonnees,
          cookieHache: demande.cookieHache,
          conditionsVersion: demande.conditionsVersion,
          conditionsAccepteesLe: maintenant,
          accordMoinsDe24h: aMoinsDe24h,
          creeLe: maintenant,
        })
        .onConflictDoNothing({
          target: reservations.creneau,
          where: sql`tient_le_creneau`,
        })
        .returning({ id: reservations.id });
      return inseree.length === 1
        ? { statut: "retenue", reference: inseree[0].id }
        : { statut: "creneau-pris" };
    }),
  );

  if (issue.statut === "retenue") return { ...issue, jusqua };
  if (issue.statut === "creneau-pris") {
    return {
      statut: "creneau-pris",
      proches: await creneauxLesPlusProches(db, creneau, maintenant),
    };
  }
  return issue;
}

/** Ce que la page de la retenue montre au navigateur qui l'a faite. */
export type RetenueDuNavigateur = {
  readonly prenom: string;
  readonly creneau: Date;
  readonly jusqua: Date;
  readonly enCours: boolean;
  readonly confirmee: boolean;
};

/**
 * Les retenues rattachées à ce cookie, de la plus récente à la plus ancienne ; aucune pour un cookie
 * inconnu, ni pour une retenue dont les coordonnées sont déjà effacées.
 */
export async function retenuesDuNavigateur(
  db: Db,
  cookieHache: string,
  maintenant: Date,
): Promise<RetenueDuNavigateur[]> {
  const lignes = await db
    .select({
      prenom: reservations.prenom,
      creneau: reservations.creneau,
      jusqua: reservations.retenueJusqua,
      etat: reservations.etat,
    })
    .from(reservations)
    .where(eq(reservations.cookieHache, cookieHache))
    .orderBy(desc(reservations.creeLe), desc(reservations.creneau))
    .limit(10);
  return lignes.flatMap((l) =>
    l.prenom
      ? [
          {
            prenom: l.prenom,
            creneau: l.creneau,
            jusqua: l.jusqua,
            enCours:
              l.etat === "retenue" && l.jusqua.getTime() > maintenant.getTime(),
            confirmee: l.etat === "confirmee",
          },
        ]
      : [],
  );
}

/** Le dernier créneau rattaché à ce cookie : le cookie vit jusqu'à lui. */
export async function dernierCreneauDuNavigateur(
  db: Db,
  cookieHache: string,
): Promise<Date | null> {
  const [ligne] = await db
    .select({ creneau: max(reservations.creneau) })
    .from(reservations)
    .where(eq(reservations.cookieHache, cookieHache));
  return ligne?.creneau ?? null;
}

/** Passe à l'état expiré les retenues échues ; rend leur nombre. Idempotent. */
export async function expirerRetenuesEchues(
  db: Db,
  maintenant: Date,
): Promise<number> {
  const lignes = await db
    .update(reservations)
    .set({ etat: "expiree", etatDepuis: sql`${reservations.retenueJusqua}` })
    .where(
      and(
        eq(reservations.etat, "retenue"),
        lte(reservations.retenueJusqua, maintenant),
      ),
    )
    .returning({ id: reservations.id });
  return lignes.length;
}

/**
 * Efface les coordonnées des retenues jamais payées, 24 h après leur expiration, une fois passée la
 * fenêtre où un paiement tardif peut encore arriver (D2). La ligne reste, sans donnée personnelle.
 */
export async function effacerCoordonneesEchues(
  db: Db,
  maintenant: Date,
): Promise<number> {
  const limite = new Date(maintenant.getTime() - VINGT_QUATRE_HEURES_MS);
  const lignes = await db
    .update(reservations)
    .set({
      prenom: null,
      nom: null,
      email: null,
      telephone: null,
      cookieHache: null,
      coordonneesEffaceesLe: maintenant,
    })
    .where(
      and(
        eq(reservations.etat, "expiree"),
        lte(reservations.retenueJusqua, limite),
        sql`${reservations.coordonneesEffaceesLe} is null`,
      ),
    )
    .returning({ id: reservations.id });
  return lignes.length;
}
