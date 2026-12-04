import { describe, expect, it } from "vitest";
import { cheminPublic, SITE } from "./site";

describe("cheminPublic", () => {
  it("préfixe le chemin du site", () => {
    expect(cheminPublic("/atelier.jpg", "/forge-vitrine")).toBe(
      "/forge-vitrine/atelier.jpg",
    );
  });

  it("ajoute la barre initiale et ignore la barre finale de la base", () => {
    expect(cheminPublic("atelier.jpg", "/forge-vitrine/")).toBe(
      "/forge-vitrine/atelier.jpg",
    );
  });

  it("laisse le chemin tel quel sans base", () => {
    expect(cheminPublic("/atelier.jpg", "")).toBe("/atelier.jpg");
  });
});

describe("SITE", () => {
  it("dit que l'entreprise est fictive", () => {
    expect(SITE.description).toMatch(/fictive/);
  });
});
