import { defineConfig, devices } from "@playwright/test";

// En CI, les scénarios sont joués sur la preview (BASE_URL) : le site construit, servi tel quel.
// Sur le poste, sur le serveur de développement.
const baseURL = process.env.BASE_URL;
const local = !baseURL;

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  use: {
    baseURL: baseURL ?? "http://localhost:3100",
    video: "on",
    locale: "fr-FR",
    timezoneId: "Europe/Paris",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: local
    ? {
        command: "npx next dev --port 3100",
        url: "http://localhost:3100",
        reuseExistingServer: true,
        timeout: 120_000,
      }
    : undefined,
});
