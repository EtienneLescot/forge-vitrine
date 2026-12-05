// L'annulation par le client, au moins 24 h avant le créneau (ADR 0002, « La page de confirmation et le
// lien d'annulation » et « Le temps » ; modèle de menaces M13, M15 à M17). Voir ne change rien ;
// annuler est une seule transition conditionnelle, puis la demande de remboursement des paiements
// tardifs, qui relit avant de créer et porte une clé d'idempotence (ADR 0001, décisions 6 et 7).
import { and, desc, eq, gt, gte } from "drizzle-orm";
import type { Db } from "@/db/client";
import { MOTIFS_DE_REMBOURSEMENT, reservations } from "@/db/schema";
import {
  annulableEnLigne,
  limiteAnnulation,
  VINGT_QUATRE_HEURES_MS,
} from "@/reservation/calendrier";
import {
  empreinte,
  jetonDuNavigateur,
  lireCorps,
  origineDuSite,
} from "@/reservation/demande-de-retenue";
import {
  decrireCreneau,
  type DescriptionDeCreneau,
} from "@/reservation/description";
import {
  adresseDuClient,
  FENETRE_MS,
  LimiteDeDebit,
} from "@/reservation/limite-de-debit";
import {
  comparerDates,
  dateDeParis,
  ecrireDate,
  ecrireHeureDe,
} from "@/reservation/temps";
import { estUneReference } from "./paiement";
import type { Prestataire } from "./prestataire";
import { demanderRemboursement } from "./remboursement";
import {
  ecrireLeJourEtLHeure,
  nonConfirmeeDuNavigateur,
  referenceCourte,
  type AnnulationAffichee,
} from "./vues";

/** Une réservation confirmée qu'on peut annuler, ou dont l'annulation en ligne est passée. */
export type ReservationAAnnuler = {
  readonly prenom: string;
  readonly creneau: DescriptionDeCreneau;
  readonly referenceCourte: string;
  /** « mercredi 10 mars 2027, 10 h 15 » : l'heure du serveur, la seule qui fait foi. */
  readonly ilEst: string;
  /** « aujourd'hui, 14 h 30 » : la fin de l'annulation en ligne, 24 h avant le créneau. */
  readonly jusqua: string;
  /** La référence opaque, rendue seulement au navigateur de la réservation, qui la renvoie pour annuler. */
  readonly reference?: string;
};

export type VueDAnnulation =
  | { readonly statut: "inconnue" }
  | {
      readonly statut: "annulable" | "trop-tard";
      readonly reservation: ReservationAAnnuler;
    }
  | { readonly statut: "annulee"; readonly annulation: AnnulationAffichee };

/** Ce qui désigne la réservation : le jeton du lien, ou le cookie du navigateur de la réservation. */
export type Designation =
  | { readonly jeton: string }
  | { readonly cookieHache: string; readonly reference?: string };

type ParLeCookie = Extract<Designation, { cookieHache: string }>;

const INCONNUE: VueDAnnulation = { statut: "inconnue" };

const parLeCookie = (d: Designation): d is ParLeCookie => "cookieHache" in d;

/** Ce qui doit encore désigner la réservation au moment d'annuler : le même jeton, ou le même cookie. */
const memeDesignation = (d: Designation) =>
  "jeton" in d
    ? eq(reservations.jetonAnnulationHache, empreinte(d.jeton))
    : eq(reservations.cookieHache, d.cookieHache);

/** « aujourd'hui, 14 h 30 », « demain, 9 h 30 », « hier, 16 h 30 », « mardi 16 mars, 14 h 30 ». */
function ecrireLimite(limite: Date, maintenant: Date): string {
  const date = dateDeParis(limite);
  const ecart = comparerDates(date, dateDeParis(maintenant));
  const relatifs: Record<number, string> = {
    [-1]: "hier",
    0: "aujourd'hui",
    1: "demain",
  };
  return `${relatifs[ecart] ?? ecrireDate(date, false)}, ${ecrireHeureDe(limite)}`;
}

/**
 * La réservation confirmée à venir que désigne le lien ou le cookie ; null sinon, quelle qu'en soit la
 * raison (jeton inventé, usé, échu, réservation déjà annulée). Le jeton n'est jamais comparé : seule
 * son empreinte SHA-256 est cherchée, et qui essaie des jetons ne maîtrise pas les octets de
 * l'empreinte (M15).
 */
async function reservationDesignee(db: Db, d: Designation, maintenant: Date) {
  const reference =
    parLeCookie(d) && d.reference
      ? eq(reservations.id, d.reference)
      : undefined;
  const [r] = await db
    .select({
      id: reservations.id,
      prenom: reservations.prenom,
      creneau: reservations.creneau,
    })
    .from(reservations)
    .where(
      and(
        memeDesignation(d),
        reference,
        eq(reservations.etat, "confirmee"),
        gt(reservations.creneau, maintenant),
      ),
    )
    .orderBy(desc(reservations.acomptePayeLe))
    .limit(1);
  return r?.prenom ? { ...r, prenom: r.prenom } : null;
}

function aAnnuler(
  r: { id: string; prenom: string; creneau: Date },
  maintenant: Date,
  avecReference: boolean,
): ReservationAAnnuler {
  return {
    prenom: r.prenom,
    creneau: decrireCreneau(r.creneau, maintenant),
    referenceCourte: referenceCourte(r.id),
    ilEst: `${ecrireDate(dateDeParis(maintenant))}, ${ecrireHeureDe(maintenant)}`,
    jusqua: ecrireLimite(limiteAnnulation(r.creneau), maintenant),
    ...(avecReference && { reference: r.id }),
  };
}

/** Ce que montre l'ouverture du lien ou de la page : rien ne change en base. */
export async function voirAnnulation(
  db: Db,
  d: Designation,
  maintenant: Date,
): Promise<VueDAnnulation> {
  const r = await reservationDesignee(db, d, maintenant);
  if (r) {
    return {
      statut: annulableEnLigne(r.creneau, maintenant)
        ? "annulable"
        : "trop-tard",
      reservation: aAnnuler(r, maintenant, parLeCookie(d)),
    };
  }
  // Le navigateur de la réservation retrouve son annulation ; un jeton, jamais (même page qu'inventé).
  if (parLeCookie(d)) {
    const derniere = await nonConfirmeeDuNavigateur(
      db,
      d.cookieHache,
      maintenant,
    );
    if (derniere?.type === "annulee")
      return { statut: "annulee", annulation: derniere.annulation };
  }
  return INCONNUE;
}

const ETATS_AFFICHES: Record<string, AnnulationAffichee["remboursement"]> = {
  remboursée: "effectue",
  "remboursement en échec": "echec",
};

/**
 * Annule sur le geste explicite du client. Une seule transition conditionnelle, qui exige encore la
 * réservation confirmée, le même jeton ou le même cookie, et 24 h au moins avant le créneau : deux
 * demandes simultanées, une seule la trouve (M16). Le jeton meurt dans la même mise à jour. Puis la
 * gagnante, seule, demande le remboursement ; si le prestataire ne répond pas, l'annulation tient et
 * la vérification relance la demande.
 */
export async function annuler(
  db: Db,
  prestataire: Prestataire,
  d: Designation,
  maintenant: Date,
): Promise<VueDAnnulation> {
  if (parLeCookie(d) && !d.reference) return INCONNUE;
  const r = await reservationDesignee(db, d, maintenant);
  if (!r) return INCONNUE;
  if (!annulableEnLigne(r.creneau, maintenant))
    return { statut: "trop-tard", reservation: aAnnuler(r, maintenant, false) };
  const annulees = await db
    .update(reservations)
    .set({
      etat: "remboursement_en_cours",
      etatDepuis: maintenant,
      motifRemboursement: MOTIFS_DE_REMBOURSEMENT.annulationClient,
      jetonAnnulationHache: null,
    })
    .where(
      and(
        eq(reservations.id, r.id),
        eq(reservations.etat, "confirmee"),
        memeDesignation(d),
        gte(
          reservations.creneau,
          new Date(maintenant.getTime() + VINGT_QUATRE_HEURES_MS),
        ),
      ),
    )
    .returning({ id: reservations.id });
  if (annulees.length === 0) return INCONNUE;
  let issue = "remboursement demandé";
  try {
    issue = await demanderRemboursement(db, prestataire, r.id, maintenant);
  } catch (erreur) {
    // Seulement le code : l'issue est inconnue, la vérification relira avant de redemander.
    const code = (erreur as { code?: string }).code ?? "inconnu";
    console.error(
      `Annulation de ${r.id} : remboursement à relancer par la vérification (code ${code}).`,
    );
  }
  return {
    statut: "annulee",
    annulation: {
      creneau: decrireCreneau(r.creneau, maintenant),
      annuleeLe: ecrireLeJourEtLHeure(maintenant),
      remboursement: ETATS_AFFICHES[issue] ?? "demande",
    },
  };
}

/** 60 demandes d'annulation par adresse et par fenêtre de 15 minutes, par instance (M15). */
export const LIMITE_ANNULATIONS_PAR_ADRESSE = 60;

const CLE = Symbol.for("bicyclerie-mirabelle.limite-des-annulations");
const global = globalThis as { [CLE]?: LimiteDeDebit };

export function limiteDesAnnulations(): LimiteDeDebit {
  global[CLE] ??= new LimiteDeDebit(LIMITE_ANNULATIONS_PAR_ADRESSE, FENETRE_MS);
  return global[CLE];
}

export type CorpsDAnnulation =
  | VueDAnnulation
  | {
      readonly statut:
        | "origine-refusee"
        | "trop-de-demandes"
        | "demande-invalide"
        | "indisponible";
    };

export type DependancesDAnnulation = {
  readonly db: Db;
  readonly prestataire: Prestataire | null;
  readonly maintenant: Date;
  readonly limite: LimiteDeDebit;
  readonly proxysDeConfiance: number;
};

const repondre = (status: number, corps: CorpsDAnnulation) =>
  Response.json(corps, { status, headers: { "Cache-Control": "no-store" } });

const repondreVue = (vue: VueDAnnulation) =>
  repondre(vue.statut === "inconnue" ? 404 : 200, vue);

/**
 * Ce qui désigne la réservation dans la demande : le jeton s'il est donné, quelle que soit sa forme
 * (un jeton mal formé n'est qu'un jeton inconnu) ; sinon le cookie de réservation. Undefined : la
 * demande est mal formée ; null : rien ne désigne de réservation.
 */
function designer(
  corps: Record<string, unknown>,
  entetes: Headers,
): Designation | null | undefined {
  if (corps.jeton !== undefined)
    return typeof corps.jeton === "string" ? { jeton: corps.jeton } : undefined;
  const cookie = jetonDuNavigateur(entetes);
  if (!cookie) return null;
  if (corps.reference === undefined) return { cookieHache: empreinte(cookie) };
  return estUneReference(corps.reference)
    ? { cookieHache: empreinte(cookie), reference: corps.reference }
    : null;
}

/**
 * `POST /api/annulation`, en JSON : `{ "geste": "voir" | "annuler", "jeton"?, "reference"? }`. Dans
 * l'ordre : origine (falsification de requête), débit par adresse, forme, puis le geste. Un jeton
 * inconnu, usé ou échu reçoit la même réponse `404` (M15).
 */
export async function traiterDemandeDAnnulation(
  requete: Request,
  {
    db,
    prestataire,
    maintenant,
    limite,
    proxysDeConfiance,
  }: DependancesDAnnulation,
): Promise<Response> {
  if (!origineDuSite(requete.headers))
    return repondre(403, { statut: "origine-refusee" });
  if (
    !limite.accepter(
      adresseDuClient(requete.headers, proxysDeConfiance),
      Date.now(),
    )
  )
    return repondre(429, { statut: "trop-de-demandes" });
  const corps = await lireCorps(requete);
  const geste = corps?.geste;
  const designation = corps && designer(corps, requete.headers);
  if (
    !corps ||
    designation === undefined ||
    (geste !== "voir" && geste !== "annuler")
  )
    return repondre(400, { statut: "demande-invalide" });
  if (designation === null) return repondreVue(INCONNUE);
  try {
    if (geste === "voir")
      return repondreVue(await voirAnnulation(db, designation, maintenant));
    if (!prestataire) return repondre(503, { statut: "indisponible" });
    return repondreVue(await annuler(db, prestataire, designation, maintenant));
  } catch (erreur) {
    const code =
      (erreur as { cause?: { code?: string } }).cause?.code ?? "inconnu";
    console.error(`Annulation : la base n'a pas pu répondre (code ${code}).`);
    return repondre(503, { statut: "indisponible" });
  }
}
