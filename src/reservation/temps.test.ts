import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  ajouterJours,
  comparerDates,
  dateDeParis,
  ecrireDate,
  ecrireDateIso,
  ecrireHeure,
  ecrireHeureDe,
  ecrireSemaine,
  heureDeParis,
  instantDeParis,
  jourDeLaSemaine,
  lireDateIso,
  lundiDeLaSemaine,
} from "./temps";

// Une date quelconque entre 2026 et 2035, en jours depuis le 1er janvier 2026.
const uneDate = fc
  .integer({ min: 0, max: 3650 })
  .map((n) => ajouterJours({ annee: 2026, mois: 1, jour: 1 }, n));
// Une heure de journée, loin de la nuit du changement d'heure.
const uneHeure = fc.record({
  heure: fc.integer({ min: 6, max: 23 }),
  minute: fc.integer({ min: 0, max: 59 }),
});

describe("le temps de Paris", () => {
  it("convertit une heure de Paris en instant, en hiver comme en été", () => {
    expect(
      instantDeParis(
        { annee: 2027, mois: 3, jour: 11 },
        { heure: 14, minute: 30 },
      ).toISOString(),
    ).toBe("2027-03-11T13:30:00.000Z");
    expect(
      instantDeParis(
        { annee: 2027, mois: 7, jour: 13 },
        { heure: 9, minute: 30 },
      ).toISOString(),
    ).toBe("2027-07-13T07:30:00.000Z");
  });

  it("change de décalage la nuit du 28 mars 2027 et celle du 31 octobre 2027", () => {
    const samedi = instantDeParis(
      { annee: 2027, mois: 3, jour: 27 },
      { heure: 9, minute: 0 },
    );
    const mardi = instantDeParis(
      { annee: 2027, mois: 3, jour: 30 },
      { heure: 9, minute: 30 },
    );
    expect(samedi.toISOString()).toBe("2027-03-27T08:00:00.000Z");
    expect(mardi.toISOString()).toBe("2027-03-30T07:30:00.000Z");
    const avant = instantDeParis(
      { annee: 2027, mois: 10, jour: 30 },
      { heure: 9, minute: 0 },
    );
    const apres = instantDeParis(
      { annee: 2027, mois: 11, jour: 2 },
      { heure: 9, minute: 30 },
    );
    expect(avant.toISOString()).toBe("2027-10-30T07:00:00.000Z");
    expect(apres.toISOString()).toBe("2027-11-02T08:30:00.000Z");
  });

  it("propriété : l'heure de Paris d'un instant converti redonne la date et l'heure de départ", () => {
    fc.assert(
      fc.property(uneDate, uneHeure, (date, heure) => {
        const instant = instantDeParis(date, heure);
        expect(heureDeParis(instant)).toEqual({ ...date, ...heure });
      }),
    );
  });

  it("propriété : Paris est à UTC+1 ou UTC+2, jamais autre chose", () => {
    fc.assert(
      fc.property(uneDate, uneHeure, (date, heure) => {
        const instant = instantDeParis(date, heure);
        const mur = Date.UTC(
          date.annee,
          date.mois - 1,
          date.jour,
          heure.heure,
          heure.minute,
        );
        expect([3_600_000, 7_200_000]).toContain(mur - instant.getTime());
      }),
    );
  });

  it("propriété : ajouter des jours avance d'autant de jours de la semaine, et revient en arrière", () => {
    fc.assert(
      fc.property(uneDate, fc.integer({ min: -400, max: 400 }), (date, n) => {
        const plus = ajouterJours(date, n);
        expect(ajouterJours(plus, -n)).toEqual(date);
        expect(jourDeLaSemaine(plus)).toBe(
          (((jourDeLaSemaine(date) + n) % 7) + 7) % 7,
        );
      }),
    );
  });

  it("propriété : le lundi de la semaine est un lundi, au plus six jours avant", () => {
    fc.assert(
      fc.property(uneDate, (date) => {
        const lundi = lundiDeLaSemaine(date);
        expect(jourDeLaSemaine(lundi)).toBe(1);
        const ecart =
          (Date.UTC(date.annee, date.mois - 1, date.jour) -
            Date.UTC(lundi.annee, lundi.mois - 1, lundi.jour)) /
          86_400_000;
        expect(ecart).toBeGreaterThanOrEqual(0);
        expect(ecart).toBeLessThanOrEqual(6);
      }),
    );
  });

  it("compte les jours entre deux dates, à travers le changement d'heure", () => {
    expect(
      comparerDates(
        { annee: 2027, mois: 3, jour: 30 },
        { annee: 2027, mois: 3, jour: 27 },
      ),
    ).toBe(3);
    expect(
      comparerDates(
        { annee: 2027, mois: 3, jour: 27 },
        { annee: 2027, mois: 3, jour: 30 },
      ),
    ).toBe(-3);
  });

  it("lit la date de Paris d'un instant, même tard le soir en UTC", () => {
    expect(dateDeParis(new Date("2027-03-08T23:30:00Z"))).toEqual({
      annee: 2027,
      mois: 3,
      jour: 9,
    });
  });

  it("lit et écrit une date d'adresse, et refuse une date qui n'existe pas", () => {
    expect(lireDateIso("2027-03-08")).toEqual({
      annee: 2027,
      mois: 3,
      jour: 8,
    });
    expect(ecrireDateIso({ annee: 2027, mois: 3, jour: 8 })).toBe("2027-03-08");
    expect(lireDateIso("2027-02-30")).toBeNull();
    expect(lireDateIso("8 mars")).toBeNull();
  });

  it("écrit les dates, les heures et les semaines en français", () => {
    expect(ecrireDate({ annee: 2027, mois: 3, jour: 11 })).toBe(
      "jeudi 11 mars 2027",
    );
    expect(ecrireDate({ annee: 2027, mois: 4, jour: 1 }, false)).toBe(
      "jeudi 1er avril",
    );
    expect(ecrireHeure({ heure: 14, minute: 30 })).toBe("14 h 30");
    expect(ecrireHeure({ heure: 9, minute: 0 })).toBe("9 h");
    expect(ecrireHeure({ heure: 13, minute: 5 })).toBe("13 h 05");
    expect(ecrireHeureDe(new Date("2027-03-09T12:22:00Z"))).toBe("13 h 22");
    expect(
      ecrireSemaine(
        { annee: 2027, mois: 3, jour: 9 },
        { annee: 2027, mois: 3, jour: 13 },
      ),
    ).toBe("Semaine du 9 au 13 mars 2027");
    expect(
      ecrireSemaine(
        { annee: 2027, mois: 3, jour: 30 },
        { annee: 2027, mois: 4, jour: 3 },
      ),
    ).toBe("Semaine du 30 mars au 3 avril 2027");
    expect(
      ecrireSemaine(
        { annee: 2027, mois: 12, jour: 28 },
        { annee: 2028, mois: 1, jour: 1 },
      ),
    ).toBe("Semaine du 28 décembre 2027 au 1er janvier 2028");
  });
});
