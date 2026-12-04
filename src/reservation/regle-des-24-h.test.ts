// La règle des 24 h de l'annulation en ligne (ADR 0002, « Le temps » ; modèle de menaces M13) :
// 24 h, c'est 86 400 secondes, changement d'heure ou pas, à l'horloge du serveur. Les créneaux se
// calculent à l'heure de Paris ; l'heure limite affichée est celle de Paris, 24 h avant.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  annulableEnLigne,
  creneauxDuJour,
  limiteAnnulation,
  VINGT_QUATRE_HEURES_MS,
} from "./calendrier";
import { decrireCreneau } from "./description";
import { ajouterJours, type DateLocale } from "./temps";

const JEUDI_14H30 = new Date("2027-03-11T14:30:00+01:00");
const SECONDE = 1000;

/** L'heure de Paris d'un instant, écrite par Intl indépendamment du code testé : « samedi 27 mars 2027 à 11 h ». */
function ecrireSelonIntl(instant: Date): string {
  const parties = Object.fromEntries(
    new Intl.DateTimeFormat("fr-FR", {
      timeZone: "Europe/Paris",
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "numeric",
      minute: "numeric",
      hourCycle: "h23",
    })
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  const jour = parties.day === "1" ? "1er" : parties.day;
  const minute = parties.minute === "00" ? "" : ` ${parties.minute}`;
  return `${parties.weekday} ${jour} ${parties.month} ${parties.year} à ${Number(parties.hour)} h${minute}`;
}

describe("la règle des 24 h", () => {
  it("[annulation/annuler-a-24-h-pile] [annulation/refuser-l-annulation-a-moins-de-24-h] pour le jeudi 11 mars à 14 h 30 : 24 h pile acceptée, 23 h 59 min 59 s refusée, une milliseconde de moins refusée", () => {
    const veille = (heure: string) => new Date(`2027-03-10T${heure}+01:00`);
    expect(annulableEnLigne(JEUDI_14H30, veille("10:15:00"))).toBe(true);
    expect(annulableEnLigne(JEUDI_14H30, veille("14:30:00"))).toBe(true);
    expect(annulableEnLigne(JEUDI_14H30, veille("14:30:01"))).toBe(false);
    expect(
      annulableEnLigne(JEUDI_14H30, new Date(veille("14:30:00").getTime() + 1)),
    ).toBe(false);
    expect(annulableEnLigne(JEUDI_14H30, veille("16:40:00"))).toBe(false);
    expect(
      decrireCreneau(JEUDI_14H30, veille("10:15:00")).limiteAnnulation,
    ).toBe("mercredi 10 mars 2027 à 14 h 30");
  });

  it("[annulation/annuler-a-24-h-pile] sur tous les créneaux de 2027, changements d'heure compris : acceptée jusqu'à 24 h pile avant, refusée ensuite, à la milliseconde", () => {
    const premierJanvier: DateLocale = { annee: 2027, mois: 1, jour: 1 };
    const creneau = fc
      .integer({ min: 0, max: 364 })
      .map((n) => creneauxDuJour(ajouterJours(premierJanvier, n)))
      .filter((creneaux) => creneaux.length > 0)
      .chain((creneaux) => fc.constantFrom(...creneaux));
    const ecart = fc.integer({ min: -3 * 3_600_000, max: 3 * 3_600_000 });
    fc.assert(
      fc.property(creneau, ecart, (debut, delta) => {
        const maintenant = new Date(
          debut.getTime() - VINGT_QUATRE_HEURES_MS + delta,
        );
        expect(annulableEnLigne(debut, maintenant)).toBe(delta <= 0);
      }),
      { numRuns: 2000 },
    );
  });

  it("[annulation/refuser-l-annulation-a-moins-de-24-h] autour des changements d'heure du 28 mars et du 31 octobre 2027 : la limite est toujours 86 400 secondes avant, et l'heure de Paris affichée est la bonne", () => {
    const autourDe = (debut: string, fin: string) =>
      fc
        .integer({
          min: Date.parse(debut) / SECONDE,
          max: Date.parse(fin) / SECONDE,
        })
        .map((s) => new Date(s * SECONDE));
    const instant = fc.oneof(
      autourDe("2027-03-26T00:00:00Z", "2027-03-30T00:00:00Z"),
      autourDe("2027-10-29T00:00:00Z", "2027-11-02T00:00:00Z"),
    );
    fc.assert(
      fc.property(instant, (debut) => {
        const limite = limiteAnnulation(debut);
        expect(debut.getTime() - limite.getTime()).toBe(86_400 * SECONDE);
        expect(annulableEnLigne(debut, limite)).toBe(true);
        expect(annulableEnLigne(debut, new Date(limite.getTime() + 1))).toBe(
          false,
        );
        expect(decrireCreneau(debut, limite).limiteAnnulation).toBe(
          ecrireSelonIntl(limite),
        );
      }),
      { numRuns: 2000 },
    );
    // Un rendez-vous à 12 h le dimanche du passage à l'heure d'été : 24 h avant, il était 11 h.
    expect(
      decrireCreneau(
        new Date("2027-03-28T10:00:00Z"),
        new Date("2027-03-27T08:00:00Z"),
      ).limiteAnnulation,
    ).toBe("samedi 27 mars 2027 à 11 h");
    // Et au retour à l'heure d'hiver, 24 h avant 12 h, il était 13 h.
    expect(
      decrireCreneau(
        new Date("2027-10-31T11:00:00Z"),
        new Date("2027-10-30T08:00:00Z"),
      ).limiteAnnulation,
    ).toBe("samedi 30 octobre 2027 à 13 h");
  });
});
