import { defineConfig, devices } from "@playwright/test";
import { VIDEO } from "forge-kit/lib/demo.mjs";

// En CI, les scénarios sont joués sur la preview (BASE_URL) : l'image de production, sa base
// PostgreSQL éphémère, le prestataire de paiement simulé et l'horloge pilotable de la démonstration.
// Sur le poste, sur la même sortie autonome que l'image, disposée comme dans l'image, branchée à une
// base PGlite en mémoire et au simulateur, avec les mêmes valeurs de démonstration que la preview.
const baseURL = process.env.BASE_URL;
const local = !baseURL;
const PORT_APPLICATION = 3140;
const PORT_BASE = 5440;
// Sur le poste, un port à part, pour ne pas croiser un autre service local ; les scénarios le lisent.
const PORT_PRESTATAIRE = 4410;
const PRESTATAIRE = `http://localhost:${PORT_PRESTATAIRE}`;
// La même valeur de démonstration que la preview : elle ne ressemble à aucun secret réel.
const SECRET_AVIS = "secret-avis-demonstration";
if (local) process.env.PSP_SIMULE_URL_PUBLIQUE = PRESTATAIRE;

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
          command: "node outils/psp-simule/serveur.mjs",
          url: `${PRESTATAIRE}/sante`,
          reuseExistingServer: false,
          env: {
            PSP_SIMULE_PORT: String(PORT_PRESTATAIRE),
            PSP_SIMULE_URL_PUBLIQUE: PRESTATAIRE,
            PSP_SIMULE_CONTROLES: "1",
            PSP_WEBHOOK_URL: `http://localhost:${PORT_APPLICATION}/api/paiement/avis`,
            PSP_SECRET_WEBHOOK: SECRET_AVIS,
          },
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
            PAIEMENT_CLE_API: "cle-simulee-demonstration",
            PAIEMENT_SECRET_AVIS: SECRET_AVIS,
            PAIEMENT_API_URL: PRESTATAIRE,
            SITE_URL: `http://localhost:${PORT_APPLICATION}`,
          },
        },
      ]
    : undefined,
});
