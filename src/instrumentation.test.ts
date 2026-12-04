import { afterEach, describe, expect, it, vi } from "vitest";

const demarrer = vi.fn();
const verifier = vi.fn();
vi.mock("./reservation/tache-de-fond", () => ({
  demarrerTacheDeFond: demarrer,
}));
vi.mock("./paiement/verification", () => ({
  demarrerVerification: verifier,
}));

const BASE = "postgres://u:p@localhost:5432/db";

describe("le démarrage du serveur", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    demarrer.mockClear();
    verifier.mockClear();
  });

  it("démarre les deux tâches de fond dans le processus Node de l'application, avec le prestataire", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("DATABASE_URL", BASE);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PAIEMENT_CLE_API", "cle-simulee-demonstration");
    vi.stubEnv("PAIEMENT_API_URL", "http://localhost:4010");
    vi.stubEnv("SITE_URL", "http://localhost:3000");
    vi.stubEnv("PAIEMENT_SECRET_AVIS", "secret-avis-demonstration");
    const { register } = await import("./instrumentation");
    await register();
    expect(demarrer).toHaveBeenCalledTimes(1);
    expect(verifier).toHaveBeenCalledTimes(1);
    const prestataire = demarrer.mock.calls[0][2] as () => unknown;
    expect(prestataire()).not.toBeNull();
  });

  it("ne la démarre ni sans base, ni hors du processus Node (construction, edge)", async () => {
    const { register } = await import("./instrumentation");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("DATABASE_URL", "");
    await register();
    vi.stubEnv("NEXT_RUNTIME", "edge");
    vi.stubEnv("DATABASE_URL", BASE);
    await register();
    expect(demarrer).not.toHaveBeenCalled();
  });

  it("[exploitation/refuser-de-demarrer-sur-un-mauvais-branchement] refuse de démarrer avec une clé de démonstration face à l'API réelle, sans afficher la clé", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("DATABASE_URL", BASE);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PAIEMENT_CLE_API", "cle-simulee-demonstration");
    vi.stubEnv("PAIEMENT_API_URL", "");
    vi.stubEnv("SITE_URL", "https://atelier.example");
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});
    const sortie = vi.spyOn(process, "exit").mockImplementation((() => {
      throw new Error("arrêt");
    }) as never);
    const { register } = await import("./instrumentation");
    await expect(register()).rejects.toThrow("arrêt");
    expect(sortie).toHaveBeenCalledWith(1);
    const message = journal.mock.calls.flat().join("\n");
    expect(message).toMatch(/branchement refusé/);
    expect(message).not.toContain("cle-simulee-demonstration");
    expect(demarrer).not.toHaveBeenCalled();
  });
});
