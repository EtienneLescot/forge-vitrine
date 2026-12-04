import { describe, expect, it } from "vitest";
import {
  BranchementRefuse,
  lireConfigurationDuPaiement,
  verifierBranchementAuDemarrage,
} from "./configuration";

// Des clés au format de Stripe, assemblées ici pour ne jamais ressembler à un secret dans le dépôt.
const cle = (genre: "live" | "test") => ["sk", genre, "0".repeat(8)].join("_");
const DEMO = "cle-simulee-demonstration";
const SIMULATEUR = "http://localhost:4010";

function refus(env: Record<string, string>): string {
  try {
    lireConfigurationDuPaiement(env);
  } catch (erreur) {
    expect(erreur).toBeInstanceOf(BranchementRefuse);
    return (erreur as Error).message;
  }
  throw new Error("Le branchement aurait dû être refusé.");
}

describe("le garde-fou de branchement du prestataire", () => {
  it("[exploitation/refuser-de-demarrer-sur-un-mauvais-branchement] refuse une clé de démonstration face à l'API réelle, et une clé de production face au simulateur, sans afficher la clé", () => {
    for (const api of ["", "https://api.stripe.com"]) {
      const message = refus({
        PAIEMENT_CLE_API: DEMO,
        PAIEMENT_API_URL: api,
        SITE_URL: "https://atelier.example",
      });
      expect(message).toMatch(/clé de démonstration/);
      expect(message).not.toContain(DEMO);
    }
    const message = refus({
      PAIEMENT_CLE_API: cle("live"),
      PAIEMENT_API_URL: SIMULATEUR,
      SITE_URL: "https://atelier.example",
    });
    expect(message).toMatch(/clé de production/);
    expect(message).not.toContain(cle("live"));
  });

  it("[exploitation/refuser-de-demarrer-sur-un-mauvais-branchement] avec une clé de démonstration et l'adresse du simulateur, il accepte et pointe le SDK sur le simulateur", () => {
    expect(
      lireConfigurationDuPaiement({
        PAIEMENT_CLE_API: DEMO,
        PAIEMENT_API_URL: SIMULATEUR,
        SITE_URL: "http://localhost:3000/",
      }),
    ).toEqual({
      cleApi: DEMO,
      api: { host: "localhost", port: 4010, protocol: "http" },
      siteUrl: "http://localhost:3000",
      secretAvis: null,
    });
  });

  it("une clé de production : seulement vers Stripe en HTTPS, avec un site en HTTPS et sans horloge de démonstration", () => {
    const reel = {
      PAIEMENT_CLE_API: cle("live"),
      SITE_URL: "https://atelier.example",
    };
    expect(lireConfigurationDuPaiement(reel).api).toBeNull();
    expect(
      lireConfigurationDuPaiement({
        ...reel,
        PAIEMENT_API_URL: "https://api.stripe.com",
      }).api,
    ).toBeNull();
    // Des adresses en clair, que le garde-fou doit refuser.
    const enClair = (adresse: string) => {
      const url = new URL(adresse);
      url.protocol = "http:";
      return url.href;
    };
    expect(
      refus({ ...reel, PAIEMENT_API_URL: enClair("https://api.stripe.com") }),
    ).toMatch(/HTTPS/);
    expect(
      refus({ ...reel, SITE_URL: enClair("https://atelier.example") }),
    ).toMatch(/SITE_URL doit être en HTTPS/);
    expect(refus({ ...reel, HORLOGE_PILOTABLE: "oui" })).toMatch(
      /horloge de démonstration/,
    );
    expect(
      refus({ ...reel, PAIEMENT_API_URL: "https://paiement.example" }),
    ).toMatch(/jamais vers un autre hôte/);
  });

  it("une clé de test de Stripe va vers Stripe ou vers le simulateur", () => {
    const site = { SITE_URL: "https://atelier.example" };
    expect(
      lireConfigurationDuPaiement({ ...site, PAIEMENT_CLE_API: cle("test") })
        .api,
    ).toBeNull();
    expect(
      lireConfigurationDuPaiement({
        ...site,
        PAIEMENT_CLE_API: cle("test"),
        PAIEMENT_API_URL: "https://psp.example",
      }).api,
    ).toEqual({ host: "psp.example", port: 443, protocol: "https" });
  });

  it("exige la clé et une adresse publique valide ; refuse une adresse d'API qui n'est pas http ou https", () => {
    expect(refus({ SITE_URL: "https://atelier.example" })).toMatch(
      /PAIEMENT_CLE_API/,
    );
    expect(refus({ PAIEMENT_CLE_API: DEMO })).toMatch(/SITE_URL n'est pas/);
    expect(
      refus({ PAIEMENT_CLE_API: DEMO, SITE_URL: "pas une adresse" }),
    ).toMatch(/SITE_URL n'est pas une adresse valide/);
    expect(
      refus({
        PAIEMENT_CLE_API: DEMO,
        SITE_URL: "https://atelier.example",
        PAIEMENT_API_URL: "ftp://localhost",
      }),
    ).toMatch(/http ou https/);
  });

  it("au démarrage : exigé en production, facultatif ailleurs tant qu'aucune clé n'est donnée", () => {
    expect(() =>
      verifierBranchementAuDemarrage({ NODE_ENV: "production" }),
    ).toThrow(BranchementRefuse);
    expect(() =>
      verifierBranchementAuDemarrage({ NODE_ENV: "development" }),
    ).not.toThrow();
    expect(() =>
      verifierBranchementAuDemarrage({
        NODE_ENV: "development",
        PAIEMENT_CLE_API: DEMO,
        SITE_URL: "http://localhost:3000",
      }),
    ).toThrow(/clé de démonstration/);
    expect(() =>
      verifierBranchementAuDemarrage({
        NODE_ENV: "production",
        PAIEMENT_CLE_API: DEMO,
        PAIEMENT_API_URL: SIMULATEUR,
        SITE_URL: "http://localhost:3000",
        PAIEMENT_SECRET_AVIS: "secret-avis-demonstration",
      }),
    ).not.toThrow();
  });

  it("[exploitation/refuser-de-demarrer-sur-un-mauvais-branchement] en production, refuse de démarrer sans secret des avis, sans afficher la clé ; ailleurs, démarre sans avis", () => {
    const sansSecret = {
      NODE_ENV: "production",
      PAIEMENT_CLE_API: DEMO,
      PAIEMENT_API_URL: SIMULATEUR,
      SITE_URL: "http://localhost:3000",
    };
    let message = "";
    try {
      verifierBranchementAuDemarrage({
        ...sansSecret,
        PAIEMENT_SECRET_AVIS: " ",
      });
    } catch (erreur) {
      message = (erreur as Error).message;
    }
    expect(message).toMatch(/PAIEMENT_SECRET_AVIS n'est pas défini/);
    expect(message).not.toContain(DEMO);
    expect(() =>
      verifierBranchementAuDemarrage({ ...sansSecret, NODE_ENV: "test" }),
    ).not.toThrow();
    expect(
      lireConfigurationDuPaiement({
        ...sansSecret,
        PAIEMENT_SECRET_AVIS: " secret-avis-demonstration ",
      }).secretAvis,
    ).toBe("secret-avis-demonstration");
  });
});
