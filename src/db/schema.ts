// Le schéma de la base. Chaque intention qui ajoute des données l'étend, puis génère sa migration
// avec `npm run db:generate`. Les garanties qui doivent tenir sous la concurrence sont ici, dans la
// base : unicité d'un créneau actif, états qui n'avancent que dans un sens, journal qu'on ne modifie
// pas (déclencheurs dans drizzle/0001_garanties.sql).
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Les états d'une réservation connus de cette version (ADR 0002) ; ils n'avancent que dans un sens,
 * ce que le déclencheur `reservations_transition_permise` vérifie (drizzle/0005_garanties_de_l_argent.sql).
 */
export const ETATS = [
  "retenue",
  "confirmee",
  "expiree",
  "remboursement_en_cours",
  "remboursee",
  "remboursement_echec",
  "remboursement_non_demande",
  "contestee",
] as const;
export type Etat = (typeof ETATS)[number];

/** Les états où l'acompte a été encaissé : un paiement de 20,00 € en euros y est enregistré. */
export const ETATS_ENCAISSES = [
  "confirmee",
  "remboursement_en_cours",
  "remboursee",
  "remboursement_echec",
  "remboursement_non_demande",
  "contestee",
] as const satisfies readonly Etat[];

/** Pourquoi un acompte est remboursé ; le journal le reprend. */
export const MOTIFS_DE_REMBOURSEMENT = {
  paiementTardif: "paiement tardif",
  annulationClient: "annulation par le client",
} as const;

const instant = (nom: string) => timestamp(nom, { withTimezone: true });

/**
 * Une réservation d'un créneau d'une heure. Les coordonnées sont effacées à échéance (la ligne
 * reste, pour la cohérence du journal) : elles sont donc facultatives, mais toutes ou aucune.
 */
export const reservations = pgTable(
  "reservations",
  {
    /** La référence opaque de la réservation, la seule envoyée au prestataire de paiement. */
    id: uuid("id").primaryKey().defaultRandom(),
    creneau: instant("creneau").notNull(),
    etat: text("etat", { enum: ETATS }).notNull(),
    /** L'instant du dernier changement d'état, à l'horloge du serveur ; le journal le reprend. */
    etatDepuis: instant("etat_depuis").notNull(),
    retenueJusqua: instant("retenue_jusqua").notNull(),
    prenom: text("prenom"),
    nom: text("nom"),
    /** Normalisé : en minuscules. */
    email: text("email"),
    /** Normalisé : au format international (+33…). */
    telephone: text("telephone"),
    /** L'empreinte SHA-256 du cookie de réservation, commune aux retenues d'un même navigateur ; le cookie lui-même n'est jamais gardé. */
    cookieHache: text("cookie_hache"),
    conditionsVersion: text("conditions_version").notNull(),
    conditionsAccepteesLe: instant("conditions_acceptees_le").notNull(),
    accordMoinsDe24h: boolean("accord_moins_de_24h").notNull().default(false),
    creeLe: instant("cree_le").notNull(),
    coordonneesEffaceesLe: instant("coordonnees_effacees_le"),
    /** L'identifiant de la session de paiement ouverte chez le prestataire au départ vers le paiement. */
    sessionPaiement: text("session_paiement"),
    /** L'instant où la session est fermée chez le prestataire ; nul tant qu'elle peut encore être payée. */
    sessionFermeeLe: instant("session_fermee_le"),
    /** Le paiement chez le prestataire (payment_intent), écrit à la confirmation. */
    paiement: text("paiement"),
    /** L'acompte encaissé, en centimes, et sa devise, relus chez le prestataire à la confirmation. */
    acompteCentimes: integer("acompte_centimes"),
    acompteDevise: text("acompte_devise"),
    acomptePayeLe: instant("acompte_paye_le"),
    /** Pourquoi la retenue a pris fin sans paiement ; le journal le reprend. */
    motifExpiration: text("motif_expiration"),
    /** L'empreinte SHA-256 du jeton d'annulation ; le jeton lui-même n'est montré qu'une fois. */
    jetonAnnulationHache: text("jeton_annulation_hache"),
    /** La réservation occupe-t-elle son créneau ? Calculé par la base à chaque changement d'état. */
    tientLeCreneau: boolean("tient_le_creneau").notNull().default(true),
    /** Pourquoi l'acompte est remboursé : « paiement tardif », « annulation par le client ». */
    motifRemboursement: text("motif_remboursement"),
    /** Le remboursement demandé par le site chez le prestataire (re_…). */
    remboursement: text("remboursement"),
    /** Le rang de la demande : la clé d'idempotence change après une issue inconnue (ADR 0001, décision 7). */
    remboursementEssai: integer("remboursement_essai").notNull().default(0),
    remboursementDemandeLe: instant("remboursement_demande_le"),
    /** Le code d'échec du remboursement donné par le prestataire ; jamais une donnée du client. */
    remboursementEchecMotif: text("remboursement_echec_motif"),
    /** Un remboursement que le site n'a pas demandé (tableau de bord du prestataire), et son montant. */
    remboursementNonDemande: text("remboursement_non_demande"),
    remboursementNonDemandeCentimes: integer(
      "remboursement_non_demande_centimes",
    ),
    /** La contestation du paiement chez le prestataire (dp_…) et son code de motif. */
    contestation: text("contestation"),
    contestationMotif: text("contestation_motif"),
  },
  (t) => [
    check(
      "etat_connu",
      sql`${t.etat} in ('retenue', 'confirmee', 'expiree', 'remboursement_en_cours', 'remboursee', 'remboursement_echec', 'remboursement_non_demande', 'contestee')`,
    ),
    check(
      "coordonnees_toutes_ou_effacees",
      sql`(${t.prenom} is not null and ${t.nom} is not null and ${t.email} is not null and ${t.telephone} is not null and ${t.coordonneesEffaceesLe} is null)
        or (${t.prenom} is null and ${t.nom} is null and ${t.email} is null and ${t.telephone} is null and ${t.coordonneesEffaceesLe} is not null)`,
    ),
    check("retenue_coherente", sql`${t.retenueJusqua} > ${t.creeLe}`),
    // Une réservation confirmée l'est par un paiement de 20,00 € en euros, relu chez le prestataire.
    check(
      "confirmee_payee",
      sql`${t.etat} <> 'confirmee' or (${t.sessionPaiement} is not null and ${t.paiement} is not null and ${t.acompteCentimes} = 2000 and ${t.acompteDevise} = 'eur' and ${t.acomptePayeLe} is not null)`,
    ),
    // Un acompte encaissé l'a été par un paiement de 20,00 € en euros, relu chez le prestataire.
    check(
      "encaissee_payee",
      sql`${t.etat} not in ('remboursement_en_cours', 'remboursee', 'remboursement_echec', 'remboursement_non_demande', 'contestee') or (${t.paiement} is not null and ${t.acompteCentimes} = 2000 and ${t.acompteDevise} = 'eur')`,
    ),
    uniqueIndex("reservations_par_session")
      .on(t.sessionPaiement)
      .where(sql`session_paiement is not null`),
    // Un créneau, une réservation active : la seconde est refusée par la base, même à la même seconde.
    uniqueIndex("reservations_un_creneau_actif")
      .on(t.creneau)
      .where(sql`etat in ('retenue', 'confirmee')`),
    // L'arbitre de la retenue depuis #16 : il compte aussi un remboursement non demandé et une
    // contestation qui garde son créneau. L'index précédent reste pour la version précédente.
    uniqueIndex("reservations_un_creneau_tenu")
      .on(t.creneau)
      .where(sql`tient_le_creneau`),
    index("reservations_par_paiement")
      .on(t.paiement)
      .where(sql`paiement is not null`),
    index("reservations_retenues_par_echeance")
      .on(t.retenueJusqua)
      .where(sql`etat = 'retenue'`),
    index("reservations_par_cookie").on(t.cookieHache),
    index("reservations_par_email").on(t.email),
    index("reservations_par_telephone").on(t.telephone),
  ],
);

/**
 * Le journal des opérations : ajouté par la base à chaque retenue et à chaque changement d'état,
 * jamais modifié ni effacé. Sa liste de champs est fermée (ADR 0002) : aucune coordonnée.
 */
export const journalOperations = pgTable(
  "journal_operations",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    type: text("type").notNull(),
    /** En centimes ; nul quand l'opération ne déplace pas d'argent. */
    montant: integer("montant"),
    devise: text("devise"),
    instant: instant("instant").notNull(),
    reservation: uuid("reservation").notNull(),
    referencesPrestataire: text("references_prestataire").array(),
    motif: text("motif"),
  },
  (t) => [
    index("journal_par_reservation").on(t.reservation),
    check(
      "montant_et_devise",
      sql`(${t.montant} is null) = (${t.devise} is null)`,
    ),
  ],
);

/** Les baux des tâches de fond : une seule instance à la fois, et l'heure de leur dernier passage. */
export const baux = pgTable("baux", {
  nom: text("nom").primaryKey(),
  titulaire: text("titulaire").notNull(),
  jusqua: instant("jusqua").notNull(),
  dernierPassage: instant("dernier_passage"),
  issue: text("issue"),
  /** La vérification : l'instant, chez le prestataire, du dernier événement lu. */
  repere: instant("repere"),
  /** La vérification : ses passages de suite où le prestataire a répondu en erreur. */
  erreursDeSuite: integer("erreurs_de_suite").notNull().default(0),
});

/**
 * Le registre des avis du prestataire déjà traités : un avis, un effet (ADR 0002). Jamais le corps de
 * l'avis : son identifiant, son type, son effet dans un vocabulaire fermé. Il ne se modifie pas.
 */
export const avisTraites = pgTable(
  "avis_traites",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    /** L'instant de l'événement chez le prestataire. */
    creeLe: instant("cree_le").notNull(),
    traiteLe: instant("traite_le").notNull(),
    /** « avis » : livré au point d'entrée ; « verification » : rattrapé par la vérification. */
    source: text("source", { enum: ["avis", "verification"] }).notNull(),
    reservation: uuid("reservation"),
    effet: text("effet").notNull(),
  },
  (t) => [index("avis_par_type_et_instant").on(t.type, t.traiteLe)],
);

/**
 * Les alertes, avec leur destinataire et leur geste (ADR 0003). Une clé d'unicité : rejouée, une
 * alerte n'est enregistrée qu'une fois. Aucune donnée personnelle : des références seulement.
 */
export const alertes = pgTable(
  "alertes",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    cle: text("cle").notNull(),
    type: text("type").notNull(),
    destinataires: text("destinataires").array().notNull(),
    geste: text("geste").notNull(),
    instant: instant("instant").notNull(),
    reservation: uuid("reservation"),
    referencesPrestataire: text("references_prestataire").array(),
  },
  (t) => [
    uniqueIndex("alertes_par_cle").on(t.cle),
    index("alertes_par_instant").on(t.instant),
  ],
);
