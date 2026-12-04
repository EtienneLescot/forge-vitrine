import { describe, expect, it } from "vitest";
import {
  adresseSurUneLigne,
  capitaliser,
  COORDONNEES,
  designerJours,
  formaterHeure,
  formaterMontant,
  formaterPlage,
  formaterPrix,
  HORAIRES,
  insecable,
  lienEmail,
  lienTelephone,
  PRESTATIONS,
  regrouperHoraires,
  type Horaire,
} from "./atelier";

// Les espaces insécables empêchent un retour à la ligne entre un nombre et son unité.
const nb = (texte: string) => texte.replaceAll(" ", " ");

describe("prestations et tarifs", () => {
  it("[accueil/lire-les-six-prestations-et-leur-tarif] liste les six prestations de l'intention avec leur tarif exact", () => {
    const tarifs = PRESTATIONS.map(({ nom, prix }) => {
      const { prefixe, montant } = formaterPrix(prix);
      return [nom, prefixe ? `${prefixe} ${montant}` : montant];
    });

    expect(tarifs).toEqual([
      ["Révision complète", nb("59 €")],
      ["Réparation de crevaison", nb("15 €")],
      ["Réglage des freins", nb("12 €")],
      ["Réglage du dérailleur", nb("15 €")],
      ["Entretien de vélo électrique", nb("79 €")],
      ["Montage d'accessoires", `dès ${nb("10 €")}`],
    ]);
  });

  it("[accueil/voir-le-prix-d-une-revision-complete] affiche la révision complète à 59 €, sans « dès »", () => {
    const revision = PRESTATIONS.find((p) => p.nom === "Révision complète");

    expect(revision && formaterPrix(revision.prix)).toEqual({
      prefixe: null,
      montant: nb("59 €"),
    });
  });

  it("donne une phrase de description à chaque prestation", () => {
    for (const prestation of PRESTATIONS) {
      expect(prestation.description.length).toBeGreaterThan(20);
    }
  });

  it("écrit « dès » devant un tarif à partir de", () => {
    expect(formaterPrix({ montant: 10, aPartirDe: true })).toEqual({
      prefixe: "dès",
      montant: nb("10 €"),
    });
  });

  it("ne sépare jamais le montant du symbole de l'euro", () => {
    expect(formaterMontant(79)).toBe("79 €");
  });
});

describe("horaires", () => {
  const plages = () =>
    HORAIRES.map(({ jour, plage }) => [
      capitaliser(jour),
      formaterPlage(plage).replaceAll(" ", " "),
    ]);

  it("[accueil/lire-les-horaires-des-sept-jours] décrit les sept jours, du lundi au dimanche, fermé le dimanche et le lundi", () => {
    expect(plages()).toEqual([
      ["Lundi", "Fermé"],
      ["Mardi", "9 h 30 – 18 h 30"],
      ["Mercredi", "9 h 30 – 18 h 30"],
      ["Jeudi", "9 h 30 – 18 h 30"],
      ["Vendredi", "9 h 30 – 18 h 30"],
      ["Samedi", "9 h – 17 h"],
      ["Dimanche", "Fermé"],
    ]);
  });

  it("[accueil/savoir-si-l-atelier-est-ouvert-le-samedi] ouvre le samedi de 9 h à 17 h", () => {
    const samedi = HORAIRES.find((h) => h.jour === "samedi");

    expect(samedi && formaterPlage(samedi.plage)).toBe(
      `${nb("9 h")} – ${nb("17 h")}`,
    );
  });

  it("écrit les heures à la française, les minutes sur deux chiffres", () => {
    expect(formaterHeure({ h: 9, min: 0 })).toBe(nb("9 h"));
    expect(formaterHeure({ h: 18, min: 30 })).toBe(nb("18 h 30"));
    expect(formaterHeure({ h: 8, min: 5 })).toBe(nb("8 h 05"));
  });

  it("regroupe les jours qui se suivent avec les mêmes horaires, en partant du premier jour d'ouverture", () => {
    const groupes = regrouperHoraires(HORAIRES).map((g) => [
      g.jours,
      g.plage && formaterPlage(g.plage).replaceAll(" ", " "),
    ]);

    expect(groupes).toEqual([
      [["mardi", "mercredi", "jeudi", "vendredi"], "9 h 30 – 18 h 30"],
      [["samedi"], "9 h – 17 h"],
      [["dimanche", "lundi"], null],
    ]);
  });

  it("fait un seul groupe d'une semaine aux horaires identiques", () => {
    const plage = { ouverture: { h: 8, min: 0 }, fermeture: { h: 20, min: 0 } };
    const semaine: Horaire[] = HORAIRES.map(({ jour }) => ({ jour, plage }));

    expect(regrouperHoraires(semaine)).toEqual([
      { jours: HORAIRES.map((h) => h.jour), plage },
    ]);
  });

  it("désigne les jours d'un groupe en abrégé, simplement ou avec l'article", () => {
    const deux = ["dimanche", "lundi"] as const;
    const quatre = ["mardi", "mercredi", "jeudi", "vendredi"] as const;

    expect(designerJours(["samedi"], "abrege")).toBe("Samedi");
    expect(designerJours(deux, "abrege")).toBe("Dim. et lun.");
    expect(designerJours(quatre, "abrege")).toBe("Mar. au ven.");
    expect(designerJours(["samedi"], "simple")).toBe("samedi");
    expect(designerJours(deux, "simple")).toBe("dimanche et lundi");
    expect(designerJours(quatre, "simple")).toBe("du mardi au vendredi");
    expect(designerJours(["samedi"], "article")).toBe("le samedi");
    expect(designerJours(deux, "article")).toBe("le dimanche et le lundi");
    expect(designerJours(quatre, "article")).toBe("du mardi au vendredi");
  });
});

describe("coordonnées", () => {
  it("[accueil/lire-la-page-et-appeler-depuis-un-telephone] le lien d'appel compose le 03 53 01 42 17", () => {
    expect(COORDONNEES.telephone).toBe("03 53 01 42 17");
    expect(lienTelephone(COORDONNEES.telephone)).toBe("tel:+33353014217");
  });

  it("refuse un numéro qui n'est pas un numéro français à dix chiffres", () => {
    expect(() => lienTelephone("01 23 45")).toThrow(/dix chiffres/);
  });

  it("[accueil/trouver-le-telephone-et-l-adresse-des-l-arrivee] écrit l'adresse de l'atelier sur une ligne", () => {
    expect(adresseSurUneLigne(COORDONNEES)).toBe(
      "8 rue des Rayons, 54000 Nancy",
    );
  });

  it("propose d'écrire à l'adresse e-mail de l'atelier", () => {
    expect(lienEmail(COORDONNEES.email)).toBe(
      "mailto:contact@bicyclerie-mirabelle.example",
    );
  });

  it("garde le numéro de téléphone sur une seule ligne", () => {
    expect(insecable(COORDONNEES.telephone)).toBe(nb("03 53 01 42 17"));
  });
});
