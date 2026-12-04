import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from "./client";
import * as schema from "./schema";

/**
 * Une base PostgreSQL en mémoire (PGlite), migrée, pour les tests unitaires. PGlite exécute une
 * transaction à la fois : des demandes lancées ensemble y passent l'une après l'autre, dans un ordre
 * quelconque. La concurrence réelle, plusieurs transactions à la fois, est jouée en E2E contre le
 * PostgreSQL de la preview.
 */
export async function baseDeTest(): Promise<Db> {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return db as unknown as Db;
}
