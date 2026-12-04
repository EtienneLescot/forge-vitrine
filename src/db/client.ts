import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import * as schema from "./schema";

/** Les variables d'environnement lues, sans exiger les autres. */
type Variables = Readonly<Record<string, string | undefined>>;

/** Une base Drizzle, quel que soit le pilote : PostgreSQL en ligne, PGlite dans les tests. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Une seule connexion par processus, même si le module est chargé plusieurs fois (serveur de développement).
const CLE = Symbol.for("bicyclerie-mirabelle.db");
const global = globalThis as { [CLE]?: Db };

/** 10 connexions par défaut ; une seule devant le serveur PGlite du poste, qui sert une requête à la fois. */
export function tailleDuPool(env: Variables = process.env): number {
  const n = Number.parseInt(env.DATABASE_POOL_MAX ?? "", 10);
  return Number.isInteger(n) && n >= 1 && n <= 50 ? n : 10;
}

export function getDb(): Db {
  const existante = global[CLE];
  if (existante) return existante;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL n'est pas définie.");
  }
  const pool = new Pool({ connectionString, max: tailleDuPool() });
  // Une connexion inactive coupée par la base ne doit pas arrêter le processus.
  pool.on("error", () =>
    console.error("Base : une connexion inactive a été coupée."),
  );
  const db = drizzle(pool, { schema });
  global[CLE] = db;
  return db;
}
