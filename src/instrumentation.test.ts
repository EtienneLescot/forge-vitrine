import { afterEach, describe, expect, it, vi } from "vitest";

const demarrer = vi.fn();
vi.mock("./reservation/tache-de-fond", () => ({
  demarrerTacheDeFond: demarrer,
}));

describe("le démarrage du serveur", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    demarrer.mockClear();
  });

  it("démarre la tâche de fond dans le processus Node de l'application", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("DATABASE_URL", "postgres://u:p@localhost:5432/db");
    const { register } = await import("./instrumentation");
    await register();
    expect(demarrer).toHaveBeenCalledTimes(1);
  });

  it("ne la démarre ni sans base, ni hors du processus Node (construction, edge)", async () => {
    const { register } = await import("./instrumentation");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("DATABASE_URL", "");
    await register();
    vi.stubEnv("NEXT_RUNTIME", "edge");
    vi.stubEnv("DATABASE_URL", "postgres://u:p@localhost:5432/db");
    await register();
    expect(demarrer).not.toHaveBeenCalled();
  });
});
