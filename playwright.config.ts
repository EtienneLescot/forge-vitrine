import { defineConfig, devices } from "@playwright/test";
import { VIDEO } from "forge-kit/lib/demo.mjs";

// En CI, les scénarios sont joués sur la preview (BASE_URL) : l'image de production, sa base
// PostgreSQL éphémère et l'horloge pilotable de la démonstration. Sur le poste, sur la même sortie
// autonome que l'image, disposée comme dans l'image, branchée à une base PGlite en mémoire.
const baseURL = process.env.BASE_URL;
const local = !baseURL;
const PORT_APPLICATION = 3140;
const PORT_BASE = 5440;

export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  use: {
    baseURL: baseURL ?? `http://localhost:${PORT_APPLICATION}`,
    video: VIDEO,
    screenshot: "on",
    locale: "fr-FR",
    timezoneId: "Europe/Paris",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: local
    ? [
        {
          command: "npm run db:local",
          port: PORT_BASE,
          reuseExistingServer: false,
        },
        {
          command:
            "npm run build && cp -R .next/static .next/standalone/.next/ && node migrate.mjs && node .next/standalone/server.js",
          url: `http://localhost:${PORT_APPLICATION}/api/sante`,
          reuseExistingServer: false,
          timeout: 180_000,
          env: {
            PORT: String(PORT_APPLICATION),
            DATABASE_URL: `postgres://postgres:postgres@localhost:${PORT_BASE}/postgres?sslmode=disable`,
            // Le serveur PGlite ne sert qu'une requête à la fois, toutes connexions confondues.
            DATABASE_POOL_MAX: "1",
            HORLOGE_PILOTABLE: "oui",
          },
        },
      ]
    : undefined,
});
