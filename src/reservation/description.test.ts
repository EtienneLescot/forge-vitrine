import { describe, expect, it } from "vitest";
import { decrireCreneau, quandCommence } from "./description";

describe("la description d'un créneau", () => {
  it("[reservation/lire-le-recapitulatif-et-les-conditions-d-annulation] donne la date, les heures et la limite d'annulation en ligne", () => {
    const c = decrireCreneau(
      new Date("2027-03-11T14:30:00+01:00"),
      new Date("2027-03-09T13:00:00+01:00"),
    );
    expect(c).toEqual({
      debut: "2027-03-11T13:30:00.000Z",
      date: "Jeudi 11 mars 2027",
      dateCourte: "jeudi 11 mars",
      heure: "14 h 30",
      heures: "14 h 30 – 15 h 30",
      relatif: null,
      moinsDe24h: false,
      limiteAnnulation: "mercredi 10 mars 2027 à 14 h 30",
      heureActuelle: "13 h",
      semaine: "2027-03-08",
    });
    expect(quandCommence(c)).toBe("le jeudi 11 mars à 14 h 30");
  });

  it("[reservation/prevenir-pour-un-creneau-a-moins-de-24-h] dit « aujourd'hui » et « moins de 24 h » pour 16 h 30 le jour même", () => {
    const c = decrireCreneau(
      new Date("2027-03-09T16:30:00+01:00"),
      new Date("2027-03-09T13:05:00+01:00"),
    );
    expect([c.relatif, c.moinsDe24h, c.heureActuelle]).toEqual([
      "aujourd'hui",
      true,
      "13 h 05",
    ]);
    expect(quandCommence(c)).toBe("aujourd'hui à 16 h 30");
  });

  it("dit « demain » pour le lendemain", () => {
    const c = decrireCreneau(
      new Date("2027-03-10T09:30:00+01:00"),
      new Date("2027-03-09T13:05:00+01:00"),
    );
    expect(quandCommence(c)).toBe("demain à 9 h 30");
  });
});
