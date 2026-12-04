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

/** Les états d'une réservation connus de cette version ; les intentions suivantes en ajoutent. */
export const ETATS = ["retenue", "confirmee", "expiree"] as const;
export type Etat = (typeof ETATS)[number];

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
  },
  (t) => [
    check("etat_connu", sql`${t.etat} in ('retenue', 'confirmee', 'expiree')`),
    check(
      "coordonnees_toutes_ou_effacees",
      sql`(${t.prenom} is not null and ${t.nom} is not null and ${t.email} is not null and ${t.telephone} is not null and ${t.coordonneesEffaceesLe} is null)
        or (${t.prenom} is null and ${t.nom} is null and ${t.email} is null and ${t.telephone} is null and ${t.coordonneesEffaceesLe} is not null)`,
    ),
    check("retenue_coherente", sql`${t.retenueJusqua} > ${t.creeLe}`),
    // Un créneau, une réservation active : la seconde est refusée par la base, même à la même seconde.
    uniqueIndex("reservations_un_creneau_actif")
      .on(t.creneau)
      .where(sql`etat in ('retenue', 'confirmee')`),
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
});
