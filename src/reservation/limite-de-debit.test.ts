import { describe, expect, it } from "vitest";
import {
  adresseDuClient,
  FENETRE_MS,
  LimiteDeDebit,
  limiteDesRetenues,
  LIMITE_PAR_ADRESSE,
  proxysDeConfiance,
} from "./limite-de-debit";

const entetes = (xff?: string) =>
  new Headers(xff === undefined ? {} : { "x-forwarded-for": xff });

describe("l'adresse du client", () => {
  it("[reservation/limiter-le-debit-d-une-meme-adresse] un en-tête de transfert forgé par le client ne change pas l'adresse retenue", () => {
    // Le client écrit ce qu'il veut à gauche ; le proxy de confiance ajoute à droite l'adresse qu'il voit.
    expect(adresseDuClient(entetes("203.0.113.66, 198.51.100.7"), 1)).toBe(
      "198.51.100.7",
    );
    expect(adresseDuClient(entetes("1.1.1.1, 2.2.2.2, 198.51.100.7"), 1)).toBe(
      "198.51.100.7",
    );
    // Deux proxys de confiance : l'adresse est l'avant-dernière.
    expect(adresseDuClient(entetes("1.1.1.1, 198.51.100.7, 10.0.0.2"), 2)).toBe(
      "198.51.100.7",
    );
  });

  it("prend l'adresse du socket que pose le serveur quand il n'y a pas de proxy, et dit « inconnue » sans rien", () => {
    expect(adresseDuClient(entetes("127.0.0.1"), 1)).toBe("127.0.0.1");
    expect(adresseDuClient(entetes(), 1)).toBe("inconnue");
    expect(adresseDuClient(entetes(" , "), 1)).toBe("inconnue");
    // Moins d'adresses que de proxys déclarés : la plus à gauche.
    expect(adresseDuClient(entetes("198.51.100.7"), 3)).toBe("198.51.100.7");
  });

  it("lit le nombre de proxys de confiance, 1 par défaut et au moins 1", () => {
    expect(proxysDeConfiance({})).toBe(1);
    expect(proxysDeConfiance({ PROXYS_DE_CONFIANCE: "2" })).toBe(2);
    expect(proxysDeConfiance({ PROXYS_DE_CONFIANCE: "0" })).toBe(1);
    expect(proxysDeConfiance({ PROXYS_DE_CONFIANCE: "beaucoup" })).toBe(1);
  });
});

describe("la limite de débit", () => {
  it("[reservation/limiter-le-debit-d-une-meme-adresse] refuse la demande de trop d'une adresse, et laisse passer une autre adresse derrière le même proxy", () => {
    const limite = new LimiteDeDebit(3, 60_000);
    const t = 1_000_000_020_000;
    const proxy = "203.0.113.66";
    for (let i = 0; i < 3; i++) {
      expect(
        limite.accepter(
          adresseDuClient(entetes(`${proxy}, 198.51.100.7`), 1),
          t,
        ),
      ).toBe(true);
    }
    // Forger l'en-tête n'y change rien : l'adresse retenue reste la même.
    expect(
      limite.accepter(adresseDuClient(entetes(`10.9.9.9, 198.51.100.7`), 1), t),
    ).toBe(false);
    expect(
      limite.accepter(adresseDuClient(entetes(`${proxy}, 198.51.100.8`), 1), t),
    ).toBe(true);
  });

  it("repart de zéro à chaque fenêtre, avec une nouvelle clé", () => {
    const limite = new LimiteDeDebit(1, 60_000);
    expect(limite.accepter("198.51.100.7", 0)).toBe(true);
    const avant = limite.empreintes();
    expect(limite.accepter("198.51.100.7", 59_999)).toBe(false);
    expect(limite.accepter("198.51.100.7", 60_000)).toBe(true);
    expect(limite.empreintes()).toHaveLength(1);
    expect(limite.empreintes()).not.toEqual(avant);
  });

  it("ne garde jamais l'adresse elle-même, seulement une empreinte", () => {
    const limite = new LimiteDeDebit(5, 60_000);
    limite.accepter("198.51.100.7", 0);
    expect(limite.empreintes().join()).not.toContain("198.51.100.7");
    limite.reinitialiser();
    expect(limite.empreintes()).toEqual([]);
  });

  it("partage une seule limite par processus : 30 demandes par quart d'heure", () => {
    expect(limiteDesRetenues()).toBe(limiteDesRetenues());
    expect([LIMITE_PAR_ADRESSE, FENETRE_MS]).toEqual([30, 900_000]);
  });
});
