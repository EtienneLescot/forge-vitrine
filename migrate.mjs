// Applique les migrations de ./drizzle, dans l'ordre, une seule fois chacune. Lancé à chaque mise en
// service, dans l'image de production (`docker run <image> node migrate.mjs`), avant l'application.
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL n'est pas définie.");
  process.exit(1);
}
const dossier = fileURLToPath(new URL("./drizzle", import.meta.url));
const pool = new pg.Pool({ connectionString, max: 1 });
try {
  await migrate(drizzle(pool), { migrationsFolder: dossier });
  console.log("Migrations appliquées.");
} finally {
  await pool.end();
}
