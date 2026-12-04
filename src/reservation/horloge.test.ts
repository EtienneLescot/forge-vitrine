import { afterEach, describe, expect, it, vi } from "vitest";
import { horlogePilotable, maintenant, reglerHorloge } from "./horloge";
import { piloterHorloge, reinitialiser } from "./pilotage";
import { baseDeTest } from "@/db/test-db";
import { reservations } from "@/db/schema";
import { retenir } from "./retenue";

const requete = (corps: unknown) =>
  new Request("http://localhost/api/pilotage/horloge", {
    method: "POST",
    body: JSON.stringify(corps),
  });

describe("l'horloge du serveur", () => {
  afterEach(() => {
    if (horlogePilotable()) reglerHorloge(null);
    vi.unstubAllEnvs();
  });

  it("suit l'heure réelle, et ne se règle pas hors démonstration", async () => {
    vi.stubEnv("HORLOGE_PILOTABLE", "");
    const avant = Date.now();
    expect(maintenant().getTime()).toBeGreaterThanOrEqual(avant);
    expect(() => reglerHorloge(new Date())).toThrow(
      "L'horloge n'est pas pilotable ici.",
    );
    expect(
      (await piloterHorloge(requete({ instant: "2027-03-09T13:00:00+01:00" })))
        .status,
    ).toBe(404);
    expect((await reinitialiser(await baseDeTest())).status).toBe(404);
  });

  it("se fige à l'instant d'un scénario en démonstration, puis revient à l'heure réelle", async () => {
    vi.stubEnv("HORLOGE_PILOTABLE", "oui");
    const reponse = await piloterHorloge(
      requete({ instant: "2027-03-09T13:00:00+01:00" }),
    );
    expect(await reponse.json()).toEqual({
      instant: "2027-03-09T12:00:00.000Z",
    });
    expect(maintenant().toISOString()).toBe("2027-03-09T12:00:00.000Z");
    expect((await piloterHorloge(requete({ instant: "demain" }))).status).toBe(
      400,
    );
    expect((await piloterHorloge(requete({}))).status).toBe(400);
    await piloterHorloge(requete({ instant: null }));
    expect(Math.abs(maintenant().getTime() - Date.now())).toBeLessThan(1000);
  });

  it("remet la réservation à zéro en démonstration", async () => {
    vi.stubEnv("HORLOGE_PILOTABLE", "oui");
    const db = await baseDeTest();
    await retenir(
      db,
      {
        creneau: new Date("2027-03-11T13:30:00.000Z"),
        coordonnees: {
          prenom: "Camille",
          nom: "Roux",
          email: "camille.roux@example.com",
          telephone: "+33639981234",
        },
        accordMoinsDe24h: false,
        conditionsVersion: "2026-12-04",
        cookieHache: "empreinte",
      },
      new Date("2027-03-09T13:07:00+01:00"),
    );
    expect((await reinitialiser(db)).status).toBe(204);
    expect(await db.select().from(reservations)).toHaveLength(0);
  });
});
