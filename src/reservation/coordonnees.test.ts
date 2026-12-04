import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  ecrireTelephone,
  MESSAGES,
  normaliserEmail,
  normaliserTelephone,
  validerCoordonnees,
} from "./coordonnees";

const CAMILLE = {
  prenom: "Camille",
  nom: "Roux",
  email: "camille.roux@example.com",
  telephone: "06 39 98 12 34",
};

describe("les coordonnées", () => {
  it("normalise des coordonnées valides : e-mail en minuscules, téléphone au format international", () => {
    expect(
      validerCoordonnees({
        ...CAMILLE,
        prenom: "  Anne-Sophie ",
        nom: "d'Aubigné",
        email: " Camille.Roux@Example.COM ",
      }),
    ).toEqual({
      ok: true,
      coordonnees: {
        prenom: "Anne-Sophie",
        nom: "d'Aubigné",
        email: "camille.roux@example.com",
        telephone: "+33639981234",
      },
    });
  });

  it("[reservation/corriger-des-coordonnees-refusees] refuse un e-mail sans arobase et un téléphone trop court, champ par champ", () => {
    const r = validerCoordonnees({
      ...CAMILLE,
      email: "camille.roux.example.com",
      telephone: "06 39 98",
    });
    expect(r).toEqual({
      ok: false,
      erreurs: { email: MESSAGES.email, telephone: MESSAGES.telephone },
    });
  });

  it("refuse des champs vides, trop longs, ou qui ne sont pas des noms", () => {
    expect(validerCoordonnees({})).toEqual({
      ok: false,
      erreurs: {
        prenom: MESSAGES.prenomVide,
        nom: MESSAGES.nomVide,
        email: MESSAGES.email,
        telephone: MESSAGES.telephone,
      },
    });
    expect(
      validerCoordonnees({ ...CAMILLE, prenom: "C".repeat(51) }),
    ).toMatchObject({ erreurs: { prenom: MESSAGES.nomTropLong } });
    expect(validerCoordonnees({ ...CAMILLE, nom: 42 })).toMatchObject({
      erreurs: { nom: MESSAGES.nomVide },
    });
  });

  it("refuse les valeurs piégées (balises, requêtes) au lieu de les garder", () => {
    for (const piege of [
      "<script>alert(1)</script>",
      "Roux'); drop table reservations;--",
      "Camille2",
      "-Roux",
    ]) {
      expect(validerCoordonnees({ ...CAMILLE, nom: piege })).toMatchObject({
        ok: false,
        erreurs: { nom: MESSAGES.nomInvalide },
      });
    }
    expect(normaliserEmail("camille@exa mple.com")).toBeNull();
    expect(normaliserEmail("<camille>@example.com")).toBeNull();
  });

  it("reconnaît les écritures courantes d'un numéro français, et refuse les autres", () => {
    for (const ecrit of [
      "06 39 98 12 34",
      "06.39.98.12.34",
      "06-39-98-12-34",
      "0639981234",
      "+33 6 39 98 12 34",
      "+33639981234",
    ]) {
      expect(normaliserTelephone(ecrit)).toBe("+33639981234");
    }
    for (const faux of [
      "06 39 98",
      "00 39 98 12 34",
      "+44 20 7946 0000",
      "06 39 98 12 34 56",
      "téléphone",
      639981234,
      "0".repeat(40),
    ]) {
      expect(normaliserTelephone(faux)).toBeNull();
    }
    expect(ecrireTelephone("+33639981234")).toBe("06 39 98 12 34");
  });

  it("reconnaît les adresses e-mail courantes, et refuse les autres", () => {
    expect(
      normaliserEmail("prenom.nom+velo@atelier-mirabelle.example.fr"),
    ).toBe("prenom.nom+velo@atelier-mirabelle.example.fr");
    for (const faux of [
      "camille@",
      "@example.com",
      "camille@example",
      "camille..roux@example.com",
      ".camille@example.com",
      "camille.@example.com",
      "camille@-example.com",
      "camille@example.c0m",
      "a@b@example.com",
      `${"a".repeat(250)}@example.com`,
      null,
    ]) {
      expect(normaliserEmail(faux)).toBeNull();
    }
  });

  it("propriété : un numéro normalisé, réécrit puis relu, redonne le même numéro", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 9 }),
        fc.stringMatching(/^\d{8}$/),
        (premier, reste) => {
          const international = normaliserTelephone(`0${premier}${reste}`);
          expect(international).toBe(`+33${premier}${reste}`);
          expect(normaliserTelephone(ecrireTelephone(international!))).toBe(
            international,
          );
        },
      ),
    );
  });

  it("propriété : la validation ne lève jamais d'erreur, quoi qu'on lui envoie", () => {
    fc.assert(
      fc.property(
        fc.dictionary(
          fc.constantFrom("prenom", "nom", "email", "telephone"),
          fc.anything(),
        ),
        (brut) => {
          const r = validerCoordonnees(brut);
          expect(typeof r.ok).toBe("boolean");
        },
      ),
    );
  });
});
