import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  creneauxDuJour,
  creneauxProposables,
  DELAI_MINIMAL_MS,
  derniereSemaine,
  estProposable,
  estUnCreneau,
  ferie,
  joursFeries,
  limiteAnnulation,
  moinsDe24h,
  paques,
  plusProches,
  premiereSemaine,
  semaine,
  VINGT_QUATRE_HEURES_MS,
} from "./calendrier";
import {
  ajouterJours,
  comparerDates,
  dateDeParis,
  ecrireHeureDe,
  heureDeParis,
  instantDeParis,
  jourDeLaSemaine,
  type DateLocale,
} from "./temps";

const paris = (texte: string) => new Date(texte);
const heures = (creneaux: Date[]) => creneaux.map(ecrireHeureDe);
const RIEN = new Set<number>();

// Des instants quelconques entre 2026 et 2035.
const unInstant = fc
  .integer({ min: Date.UTC(2026, 0, 1), max: Date.UTC(2035, 11, 31) })
  .map((ms) => new Date(ms));
const uneDate = fc
  .integer({ min: 0, max: 3650 })
  .map((n) => ajouterJours({ annee: 2026, mois: 1, jour: 1 }, n));

describe("les horaires d'ouverture", () => {
  it("propose 9 créneaux du mardi au vendredi, de 9 h 30 à 17 h 30, et 8 le samedi, de 9 h à 16 h", () => {
    expect(heures(creneauxDuJour({ annee: 2027, mois: 3, jour: 11 }))).toEqual([
      "9 h 30",
      "10 h 30",
      "11 h 30",
      "12 h 30",
      "13 h 30",
      "14 h 30",
      "15 h 30",
      "16 h 30",
      "17 h 30",
    ]);
    expect(heures(creneauxDuJour({ annee: 2027, mois: 3, jour: 13 }))).toEqual([
      "9 h",
      "10 h",
      "11 h",
      "12 h",
      "13 h",
      "14 h",
      "15 h",
      "16 h",
    ]);
  });

  it("ne propose rien le dimanche ni le lundi", () => {
    expect(creneauxDuJour({ annee: 2027, mois: 3, jour: 14 })).toEqual([]);
    expect(creneauxDuJour({ annee: 2027, mois: 3, jour: 15 })).toEqual([]);
  });

  it("propriété : chaque jour a 9 créneaux du mardi au vendredi, 8 le samedi, aucun sinon ni les jours fériés", () => {
    fc.assert(
      fc.property(uneDate, (date) => {
        const attendu = ferie(date)
          ? 0
          : [0, 0, 9, 9, 9, 9, 8][jourDeLaSemaine(date)];
        expect(creneauxDuJour(date)).toHaveLength(attendu);
      }),
    );
  });

  it("propriété : les créneaux d'un jour durent une heure, se suivent d'heure en heure et restent ce jour-là", () => {
    fc.assert(
      fc.property(uneDate, (date) => {
        const creneaux = creneauxDuJour(date);
        creneaux.forEach((c, i) => {
          expect(dateDeParis(c)).toEqual(date);
          expect(estUnCreneau(c)).toBe(true);
          if (i > 0)
            expect(c.getTime() - creneaux[i - 1].getTime()).toBe(3_600_000);
        });
      }),
    );
  });

  it("propriété : un instant qui n'est pas le début d'un créneau n'est pas un créneau", () => {
    fc.assert(
      fc.property(unInstant, (instant) => {
        const { minute } = heureDeParis(instant);
        if (minute !== 0 && minute !== 30)
          expect(estUnCreneau(instant)).toBe(false);
        expect(estUnCreneau(new Date(instant.getTime() + 1))).toBe(
          creneauxDuJour(dateDeParis(instant)).some(
            (c) => c.getTime() === instant.getTime() + 1,
          ),
        );
      }),
    );
  });
});

describe("les jours fériés", () => {
  it("calcule Pâques", () => {
    expect(paques(2025)).toEqual({ annee: 2025, mois: 4, jour: 20 });
    expect(paques(2026)).toEqual({ annee: 2026, mois: 4, jour: 5 });
    expect(paques(2027)).toEqual({ annee: 2027, mois: 3, jour: 28 });
    expect(paques(2028)).toEqual({ annee: 2028, mois: 4, jour: 16 });
  });

  it("propriété : Pâques est un dimanche, entre le 22 mars et le 25 avril", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1900, max: 2200 }), (annee) => {
        const p = paques(annee);
        expect(jourDeLaSemaine(p)).toBe(0);
        expect(
          comparerDates(p, { annee, mois: 3, jour: 22 }),
        ).toBeGreaterThanOrEqual(0);
        expect(
          comparerDates(p, { annee, mois: 4, jour: 25 }),
        ).toBeLessThanOrEqual(0);
      }),
    );
  });

  it("connaît les onze jours fériés de 2027, dont le jeudi de l'Ascension et le samedi 8 mai", () => {
    expect(joursFeries(2027).size).toBe(11);
    expect(ferie({ annee: 2027, mois: 5, jour: 6 })).toBe("Ascension");
    expect(ferie({ annee: 2027, mois: 5, jour: 8 })).toBe("Victoire 1945");
    expect(ferie({ annee: 2027, mois: 5, jour: 17 })).toBe(
      "Lundi de Pentecôte",
    );
    expect(ferie({ annee: 2027, mois: 5, jour: 7 })).toBeNull();
  });
});

describe("la fenêtre de réservation", () => {
  it("[reservation/ne-pas-reserver-a-moins-de-2-h] à 13 h 30, 14 h 30 n'est pas proposé, 15 h 30 l'est, à 2 h pile", () => {
    const maintenant = paris("2027-03-09T13:30:00+01:00");
    expect(estProposable(paris("2027-03-09T14:30:00+01:00"), maintenant)).toBe(
      false,
    );
    expect(estProposable(paris("2027-03-09T15:30:00+01:00"), maintenant)).toBe(
      true,
    );
    // 1 h 59 avant : non.
    expect(
      estProposable(
        paris("2027-03-09T15:30:00+01:00"),
        paris("2027-03-09T13:31:00+01:00"),
      ),
    ).toBe(false);
  });

  it("[reservation/reserver-jusqu-a-30-jours-a-l-avance] le 9 mars, le jeudi 8 avril est le dernier jour proposé", () => {
    const maintenant = paris("2027-03-09T13:00:00+01:00");
    expect(estProposable(paris("2027-04-08T17:30:00+02:00"), maintenant)).toBe(
      true,
    );
    expect(estProposable(paris("2027-04-09T09:30:00+02:00"), maintenant)).toBe(
      false,
    );
    const jours = semaine({ annee: 2027, mois: 4, jour: 5 }, maintenant, RIEN);
    expect(jours.map((j) => j.ferme?.motif ?? j.creneaux.length)).toEqual([
      9,
      9,
      9,
      "hors-fenetre",
      "hors-fenetre",
    ]);
  });

  it("[reservation/ferme-les-jours-feries] la semaine du 4 au 8 mai 2027 ferme le jeudi 6 et le samedi 8", () => {
    const jours = semaine(
      { annee: 2027, mois: 5, jour: 3 },
      paris("2027-04-27T10:00:00+02:00"),
      RIEN,
    );
    expect(jours.map((j) => j.date.jour)).toEqual([4, 5, 6, 7, 8]);
    expect(jours[2].ferme).toEqual({ motif: "ferie", nom: "Ascension" });
    expect(jours[4].ferme).toEqual({ motif: "ferie", nom: "Victoire 1945" });
    for (const i of [0, 1, 3]) {
      expect(jours[i].creneaux.filter((c) => c.etat === "libre")).toHaveLength(
        9,
      );
    }
  });

  it("[reservation/voir-les-creneaux-libres-de-la-semaine] le mardi 9 mars à 13 h, la page s'ouvre sur la semaine du 9 au 13 mars", () => {
    const maintenant = paris("2027-03-09T13:00:00+01:00");
    expect(premiereSemaine(maintenant)).toEqual({
      annee: 2027,
      mois: 3,
      jour: 8,
    });
    const jours = semaine({ annee: 2027, mois: 3, jour: 8 }, maintenant, RIEN);
    expect(jours.map((j) => jourDeLaSemaine(j.date))).toEqual([2, 3, 4, 5, 6]);
    expect(
      jours[0].creneaux
        .filter((c) => c.etat === "libre")
        .map((c) => ecrireHeureDe(c.debut)),
    ).toEqual(["15 h 30", "16 h 30", "17 h 30"]);
  });

  it("s'ouvre sur la semaine suivante le samedi soir, et s'arrête à la semaine du 30e jour", () => {
    const samediSoir = paris("2027-03-13T18:00:00+01:00");
    expect(premiereSemaine(samediSoir)).toEqual({
      annee: 2027,
      mois: 3,
      jour: 15,
    });
    expect(derniereSemaine(samediSoir)).toEqual({
      annee: 2027,
      mois: 4,
      jour: 12,
    });
  });

  it("marque un créneau réservé ou retenu comme pris", () => {
    const maintenant = paris("2027-03-09T13:00:00+01:00");
    const jeudi = paris("2027-03-11T14:30:00+01:00");
    const jours = semaine(
      { annee: 2027, mois: 3, jour: 8 },
      maintenant,
      new Set([jeudi.getTime()]),
    );
    expect(
      jours[2].creneaux.find((c) => c.debut.getTime() === jeudi.getTime())
        ?.etat,
    ).toBe("pris");
  });

  it("propriété : un créneau est proposé si et seulement s'il est à 2 h au moins et dans les 30 jours", () => {
    fc.assert(
      fc.property(
        unInstant,
        fc.integer({ min: -2, max: 33 }),
        (maintenant, n) => {
          const date = ajouterJours(dateDeParis(maintenant), n);
          for (const debut of creneauxDuJour(date)) {
            const attendu =
              debut.getTime() - maintenant.getTime() >= DELAI_MINIMAL_MS &&
              n <= 30;
            expect(estProposable(debut, maintenant)).toBe(attendu);
          }
        },
      ),
    );
  });

  it("propriété : les créneaux proposables sont dans l'ordre, tous proposables, et aucun n'est oublié", () => {
    fc.assert(
      fc.property(unInstant, (maintenant) => {
        const tous = creneauxProposables(maintenant);
        tous.forEach((c, i) => {
          expect(estProposable(c, maintenant)).toBe(true);
          if (i > 0) expect(c.getTime()).toBeGreaterThan(tous[i - 1].getTime());
        });
        const demain = ajouterJours(dateDeParis(maintenant), 1);
        for (const c of creneauxDuJour(demain)) expect(tous).toContainEqual(c);
      }),
      { numRuns: 50 },
    );
  });
});

describe("la règle des 24 h", () => {
  it("[reservation/prevenir-pour-un-creneau-a-moins-de-24-h] 16 h 30 le jour même est à moins de 24 h ; 24 h pile ne l'est pas", () => {
    const maintenant = paris("2027-03-09T13:05:00+01:00");
    expect(moinsDe24h(paris("2027-03-09T16:30:00+01:00"), maintenant)).toBe(
      true,
    );
    expect(moinsDe24h(paris("2027-03-10T13:05:00+01:00"), maintenant)).toBe(
      false,
    );
    expect(moinsDe24h(paris("2027-03-10T13:04:00+01:00"), maintenant)).toBe(
      true,
    );
  });

  it("compte 86 400 secondes à travers le changement d'heure", () => {
    // Samedi 27 mars 2027, 10 h (UTC+1), puis dimanche 28 mars, 11 h (UTC+2) : 24 h pile.
    expect(
      moinsDe24h(
        paris("2027-03-28T11:00:00+02:00"),
        paris("2027-03-27T10:00:00+01:00"),
      ),
    ).toBe(false);
    expect(
      limiteAnnulation(paris("2027-03-30T09:30:00+02:00")).toISOString(),
    ).toBe("2027-03-29T07:30:00.000Z");
  });

  it("propriété : moins de 24 h, c'est moins de 86 400 secondes entre les deux instants", () => {
    fc.assert(
      fc.property(
        unInstant,
        fc.integer({ min: -3 * 86_400_000, max: 3 * 86_400_000 }),
        (maintenant, ecart) => {
          const debut = new Date(maintenant.getTime() + ecart);
          expect(moinsDe24h(debut, maintenant)).toBe(
            ecart < VINGT_QUATRE_HEURES_MS,
          );
          expect(limiteAnnulation(debut).getTime()).toBe(
            debut.getTime() - VINGT_QUATRE_HEURES_MS,
          );
        },
      ),
    );
  });
});

describe("la semaine du changement d'heure", () => {
  it("place les créneaux du samedi 27 mars à UTC+1 et ceux du mardi 30 mars à UTC+2", () => {
    const maintenant = paris("2027-03-20T10:00:00+01:00");
    const avant = semaine({ annee: 2027, mois: 3, jour: 22 }, maintenant, RIEN);
    const apres = semaine({ annee: 2027, mois: 3, jour: 29 }, maintenant, RIEN);
    expect(avant[4].creneaux[0].debut.toISOString()).toBe(
      "2027-03-27T08:00:00.000Z",
    );
    expect(apres[0].creneaux[0].debut.toISOString()).toBe(
      "2027-03-30T07:30:00.000Z",
    );
    expect(apres[0].creneaux.map((c) => ecrireHeureDe(c.debut))[0]).toBe(
      "9 h 30",
    );
  });

  it("compte les 30 jours en dates de Paris à travers le changement d'heure", () => {
    // Le samedi 13 mars 2027 à 23 h 30 : le 30e jour est le lundi 12 avril, donc le dernier créneau est le samedi 10 avril.
    const maintenant = paris("2027-03-13T23:30:00+01:00");
    const derniers = creneauxProposables(maintenant).slice(-1);
    expect(derniers[0].toISOString()).toBe("2027-04-10T14:00:00.000Z");
  });
});

describe("les créneaux libres les plus proches", () => {
  const maintenant = paris("2027-03-09T13:00:00+01:00");
  const samediMidi = paris("2027-03-13T12:00:00+01:00");

  it("[reservation/deux-clients-sur-le-meme-creneau-a-la-meme-seconde] propose le samedi 13 mars à 13 h quand midi est pris", () => {
    const proches = plusProches(
      samediMidi,
      maintenant,
      new Set([samediMidi.getTime()]),
    );
    expect(proches.map((c) => c.toISOString())).toEqual([
      "2027-03-13T10:00:00.000Z",
      "2027-03-13T12:00:00.000Z",
      "2027-03-13T09:00:00.000Z",
    ]);
    expect(proches.map(ecrireHeureDe)).toContain("13 h");
  });

  it("propriété : aucun créneau libre n'est plus proche que les créneaux proposés", () => {
    const tous = creneauxProposables(maintenant);
    fc.assert(
      fc.property(
        fc.constantFrom(...tous),
        fc.subarray(tous, { maxLength: 40 }),
        (demande, reserves) => {
          const pris = new Set(reserves.map((c) => c.getTime()));
          const proches = plusProches(demande, maintenant, pris);
          const distance = (c: Date) =>
            Math.abs(c.getTime() - demande.getTime());
          for (const c of proches) {
            expect(pris.has(c.getTime())).toBe(false);
            expect(c.getTime()).not.toBe(demande.getTime());
          }
          const pire = Math.max(...proches.map(distance));
          const choisis = new Set(proches.map((c) => c.getTime()));
          const oublies = tous.filter(
            (c) =>
              !pris.has(c.getTime()) &&
              c.getTime() !== demande.getTime() &&
              !choisis.has(c.getTime()),
          );
          for (const c of oublies)
            expect(distance(c)).toBeGreaterThanOrEqual(pire);
        },
      ),
      { numRuns: 100 },
    );
  });
});

/** Une date lisible dans les messages d'échec. */
const lisible = (d: DateLocale) => `${d.jour}/${d.mois}/${d.annee}`;

it("garde l'heure de Paris des créneaux de toute l'année 2027", () => {
  let date: DateLocale = { annee: 2027, mois: 1, jour: 1 };
  while (date.annee === 2027) {
    for (const c of creneauxDuJour(date)) {
      const { heure, minute } = heureDeParis(c);
      expect(heure * 60 + minute, lisible(date)).toBeGreaterThanOrEqual(9 * 60);
      expect(heure * 60 + minute, lisible(date)).toBeLessThanOrEqual(
        17 * 60 + 30,
      );
      expect(instantDeParis(date, { heure, minute })).toEqual(c);
    }
    date = ajouterJours(date, 1);
  }
});
