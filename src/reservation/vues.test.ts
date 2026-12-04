import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { baseDeTest } from "@/db/test-db";
import { empreinte } from "./demande-de-retenue";
import { retenir } from "./retenue";
import {
  lienDesCoordonnees,
  lienDuCalendrier,
  vueDeLaRetenue,
  vueDesCoordonnees,
  vueDuCalendrier,
} from "./vues";

const A_13H = new Date("2027-03-09T13:00:00+01:00");
const JEUDI = "2027-03-11T13:30:00.000Z";

describe("ce que les pages affichent", () => {
  let db: Db;
  beforeEach(async () => {
    db = await baseDeTest();
  });

  async function retenirJeudi(jeton = "jeton-de-camille") {
    await retenir(
      db,
      {
        creneau: new Date(JEUDI),
        coordonnees: {
          prenom: "Camille",
          nom: "Roux",
          email: "camille.roux@example.com",
          telephone: "+33639981234",
        },
        accordMoinsDe24h: false,
        conditionsVersion: "2026-12-04",
        cookieHache: empreinte(jeton),
      },
      new Date("2027-03-09T13:07:00+01:00"),
    );
  }

  it("[reservation/voir-les-creneaux-libres-de-la-semaine] ouvre sur la semaine du 9 au 13 mars, sans semaine précédente", async () => {
    const vue = await vueDuCalendrier(db, {}, A_13H);
    expect(vue.titre).toBe("Semaine du 9 au 13 mars 2027");
    expect(vue.precedente).toBeNull();
    expect(vue.suivante).toBe("/reserver?semaine=2027-03-15");
    expect(vue.choisi).toBeNull();
  });

  it("[reservation/reserver-jusqu-a-30-jours-a-l-avance] va jusqu'à la semaine du 6 au 10 avril, pas au-delà", async () => {
    const vue = await vueDuCalendrier(db, { semaine: "2027-04-05" }, A_13H);
    expect(vue.titre).toBe("Semaine du 6 au 10 avril 2027");
    expect(vue.suivante).toBeNull();
    expect(vue.precedente).toBe("/reserver?semaine=2027-03-29");
    // Une semaine hors de la fenêtre, ou qui n'est pas un lundi, ramène à la première.
    for (const semaine of [
      "2027-04-12",
      "2027-03-01",
      "2027-03-10",
      "n'importe quoi",
      42,
    ]) {
      expect((await vueDuCalendrier(db, { semaine }, A_13H)).titre).toBe(
        "Semaine du 9 au 13 mars 2027",
      );
    }
  });

  it("[reservation/retenir-le-creneau-le-temps-de-payer] ne garde le créneau choisi que s'il est libre", async () => {
    const libre = await vueDuCalendrier(
      db,
      { semaine: "2027-03-08", creneau: JEUDI },
      A_13H,
    );
    expect(libre.choisi?.date).toBe("Jeudi 11 mars 2027");
    await retenirJeudi();
    const pris = await vueDuCalendrier(
      db,
      { semaine: "2027-03-08", creneau: JEUDI },
      A_13H,
    );
    expect(pris.choisi).toBeNull();
    expect(
      pris.jours[2].creneaux.find((c) => c.debut.toISOString() === JEUDI)?.etat,
    ).toBe("pris");
  });

  it("n'ouvre la page des coordonnées que pour un créneau proposé et libre", async () => {
    expect((await vueDesCoordonnees(db, JEUDI, A_13H))?.heures).toBe(
      "14 h 30 – 15 h 30",
    );
    expect(
      await vueDesCoordonnees(db, "2027-03-09T12:30:00.000Z", A_13H),
    ).toBeNull();
    expect(await vueDesCoordonnees(db, undefined, A_13H)).toBeNull();
    expect(await vueDesCoordonnees(db, "x".repeat(50), A_13H)).toBeNull();
    expect(await vueDesCoordonnees(db, "pas une date", A_13H)).toBeNull();
    await retenirJeudi();
    expect(await vueDesCoordonnees(db, JEUDI, A_13H)).toBeNull();
  });

  it("[reservation/ouvrir-la-page-de-la-retenue-depuis-un-autre-navigateur] montre la retenue au seul cookie qui l'a faite", async () => {
    await retenirJeudi("jeton-de-camille");
    const vue = await vueDeLaRetenue(
      db,
      "jeton-de-camille",
      new Date("2027-03-09T13:10:00+01:00"),
    );
    expect(vue).toMatchObject({
      prenom: "Camille",
      jusqua: "13 h 22",
      enCours: true,
    });
    expect(vue?.creneau.date).toBe("Jeudi 11 mars 2027");
    expect(vue?.autres).toEqual([]);
    expect(await vueDeLaRetenue(db, undefined, A_13H)).toBeNull();
    expect(await vueDeLaRetenue(db, "un-autre-jeton", A_13H)).toBeNull();
    expect(await vueDeLaRetenue(db, "x".repeat(200), A_13H)).toBeNull();
  });

  it("montre aussi les autres retenues du même navigateur", async () => {
    await retenirJeudi("jeton-de-camille");
    await retenir(
      db,
      {
        creneau: new Date("2027-03-13T11:00:00.000Z"),
        coordonnees: {
          prenom: "Camille",
          nom: "Roux",
          email: "camille.roux@example.com",
          telephone: "+33639981234",
        },
        accordMoinsDe24h: false,
        conditionsVersion: "2026-12-04",
        cookieHache: empreinte("jeton-de-camille"),
      },
      new Date("2027-03-09T13:09:00+01:00"),
    );
    const vue = await vueDeLaRetenue(
      db,
      "jeton-de-camille",
      new Date("2027-03-09T13:10:00+01:00"),
    );
    expect(vue?.creneau.date).toBe("Samedi 13 mars 2027");
    expect(
      vue?.autres.map((a) => [a.creneau.date, a.jusqua, a.enCours]),
    ).toEqual([["Jeudi 11 mars 2027", "13 h 22", true]]);
  });

  it("écrit les liens du parcours", () => {
    expect(lienDuCalendrier({ annee: 2027, mois: 3, jour: 8 })).toBe(
      "/reserver?semaine=2027-03-08",
    );
    expect(
      lienDuCalendrier({ annee: 2027, mois: 3, jour: 8 }, new Date(JEUDI)),
    ).toBe("/reserver?semaine=2027-03-08&creneau=2027-03-11T13%3A30%3A00.000Z");
    expect(lienDesCoordonnees(JEUDI)).toBe(
      "/reserver/coordonnees?creneau=2027-03-11T13%3A30%3A00.000Z",
    );
  });
});
