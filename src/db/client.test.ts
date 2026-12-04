import { afterEach, describe, expect, it, vi } from "vitest";

describe("connexion à la base", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    delete (globalThis as Record<symbol, unknown>)[
      Symbol.for("bicyclerie-mirabelle.db")
    ];
  });

  it("refuse de démarrer sans DATABASE_URL", async () => {
    vi.stubEnv("DATABASE_URL", "");
    const { getDb } = await import("./client");
    expect(() => getDb()).toThrow("DATABASE_URL n'est pas définie.");
  });

  it("réutilise la même connexion d'un appel à l'autre", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://u:p@localhost:5432/db");
    const { getDb } = await import("./client");
    expect(getDb()).toBe(getDb());
  });

  it("prend 10 connexions par défaut, ou le nombre demandé entre 1 et 50", async () => {
    const { tailleDuPool } = await import("./client");
    expect(tailleDuPool({})).toBe(10);
    expect(tailleDuPool({ DATABASE_POOL_MAX: "1" })).toBe(1);
    expect(tailleDuPool({ DATABASE_POOL_MAX: "0" })).toBe(10);
    expect(tailleDuPool({ DATABASE_POOL_MAX: "500" })).toBe(10);
  });
});
