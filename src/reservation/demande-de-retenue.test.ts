import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db/client";
import { reservations } from "@/db/schema";
import { baseDeTest } from "@/db/test-db";
import {
  cookieDeReservation,
  empreinte,
  jetonDuNavigateur,
  lireTexteBorne,
  origineDuSite,
  traiterDemandeDeRetenue,
  type Dependances,
} from "./demande-de-retenue";
import { LimiteDeDebit } from "./limite-de-debit";

const SITE = "https://atelier.example";
const PAGE_DE_PAIEMENT = "https://paiement.example/pay/cs_test_1";
const JEUDI = "2027-03-11T13:30:00.000Z";
const CORPS = {
  creneau: JEUDI,
  prenom: "Camille",
  nom: "Roux",
  email: "Camille.Roux@Example.com",
  telephone: "06 39 98 12 34",
  conditions: true,
  conditionsVersion: "2026-12-04",
  accordMoinsDe24h: false,
};

function demande(corps: unknown = CORPS, entetes: Record<string, string> = {}) {
  return new Request(`${SITE}/api/retenues`, {
    method: "POST",
    headers: {
      origin: SITE,
      host: "atelier.example",
      "content-type": "application/json",
      ...entetes,
    },
    body: typeof corps === "string" ? corps : JSON.stringify(corps),
  });
}

describe("le point d'entrée de la retenue", () => {
  let db: Db;
  let deps: Dependances;
  beforeEach(async () => {
    db = await baseDeTest();
    deps = {
      db,
      maintenant: new Date("2027-03-09T13:07:00+01:00"),
      limite: new LimiteDeDebit(30, 900_000),
      proxysDeConfiance: 1,
      partirPayer: async () => ({ statut: "ouverte", url: PAGE_DE_PAIEMENT }),
    };
  });

  it("[reservation/retenir-le-creneau-le-temps-de-payer] retient le créneau, pose le cookie de réservation et n'en garde que l'empreinte", async () => {
    const reponse = await traiterDemandeDeRetenue(demande(), deps);
    expect(reponse.status).toBe(201);
    expect(await reponse.json()).toEqual({
      statut: "retenue",
      jusqua: "2027-03-09T12:22:00.000Z",
      paiement: PAGE_DE_PAIEMENT,
    });
    const cookie = reponse.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(
      /^reservation=[\w-]{43}; Path=\/; Expires=Thu, 11 Mar 2027 13:30:00 GMT; HttpOnly; Secure; SameSite=Lax$/,
    );
    const jeton = cookie.split(";")[0].split("=")[1];
    const [ligne] = await db.select().from(reservations);
    expect(ligne.cookieHache).toBe(empreinte(jeton));
    expect(ligne.cookieHache).not.toContain(jeton);
    expect([ligne.email, ligne.telephone]).toEqual([
      "camille.roux@example.com",
      "+33639981234",
    ]);
    expect(reponse.headers.get("cache-control")).toBe("no-store");
  });

  it("[reservation/deux-clients-sur-le-meme-creneau-a-la-meme-seconde] répond « créneau pris » avec les créneaux libres les plus proches, décrits pour la page", async () => {
    await traiterDemandeDeRetenue(demande(), deps);
    const reponse = await traiterDemandeDeRetenue(
      demande({
        ...CORPS,
        prenom: "Hugo",
        email: "hugo@example.com",
        telephone: "0651228740",
      }),
      deps,
    );
    expect(reponse.status).toBe(409);
    const corps = await reponse.json();
    expect(corps.statut).toBe("creneau-pris");
    expect(corps.proches.map((p: { heure: string }) => p.heure)).toEqual([
      "13 h 30",
      "15 h 30",
      "12 h 30",
    ]);
    expect(reponse.headers.get("set-cookie")).toBeNull();
  });

  it("[reservation/corriger-des-coordonnees-refusees] rend le message de chaque champ refusé, sans rien retenir", async () => {
    const reponse = await traiterDemandeDeRetenue(
      demande({
        ...CORPS,
        email: "camille.roux.example.com",
        telephone: "06 39 98",
        conditions: false,
      }),
      deps,
    );
    expect(reponse.status).toBe(400);
    const corps = await reponse.json();
    expect(corps.statut).toBe("champs");
    expect(Object.keys(corps.erreurs).sort()).toEqual([
      "conditions",
      "email",
      "telephone",
    ]);
    expect(await db.select().from(reservations)).toHaveLength(0);
  });

  it("[reservation/prevenir-pour-un-creneau-a-moins-de-24-h] exige l'accord pour un créneau à moins de 24 h", async () => {
    const aujourdhui = { ...CORPS, creneau: "2027-03-09T15:30:00.000Z" };
    const sans = await traiterDemandeDeRetenue(demande(aujourdhui), deps);
    expect(sans.status).toBe(400);
    expect((await sans.json()).erreurs).toEqual({
      accordMoinsDe24h:
        "Confirmez avoir compris que l'acompte ne sera pas remboursé en ligne.",
    });
    const avec = await traiterDemandeDeRetenue(
      demande({ ...aujourdhui, accordMoinsDe24h: true }),
      deps,
    );
    expect(avec.status).toBe(201);
  });

  it("refuse des conditions d'une autre version", async () => {
    const reponse = await traiterDemandeDeRetenue(
      demande({ ...CORPS, conditionsVersion: "2020-01-01" }),
      deps,
    );
    expect((await reponse.json()).erreurs).toHaveProperty("conditions");
  });

  it("[reservation/limiter-les-retenues-d-une-meme-personne] répond « limite atteinte » à la troisième retenue du même téléphone", async () => {
    for (const creneau of [
      "2027-03-12T08:30:00.000Z",
      "2027-03-12T09:30:00.000Z",
    ]) {
      expect(
        (await traiterDemandeDeRetenue(demande({ ...CORPS, creneau }), deps))
          .status,
      ).toBe(201);
    }
    const troisieme = await traiterDemandeDeRetenue(
      demande({
        ...CORPS,
        creneau: "2027-03-12T10:30:00.000Z",
        email: "autre@example.com",
      }),
      deps,
    );
    expect(troisieme.status).toBe(409);
    expect(await troisieme.json()).toEqual({ statut: "limite-atteinte" });
  });

  it("répond « créneau indisponible » pour un créneau à moins de 2 h", async () => {
    const reponse = await traiterDemandeDeRetenue(
      demande({
        ...CORPS,
        creneau: "2027-03-09T13:30:00.000Z",
        accordMoinsDe24h: true,
      }),
      deps,
    );
    expect(reponse.status).toBe(409);
    expect((await reponse.json()).statut).toBe("creneau-indisponible");
  });

  it("refuse une demande d'un autre site, une demande illisible et une heure qui n'est pas un créneau", async () => {
    expect(
      (
        await traiterDemandeDeRetenue(
          demande(CORPS, { origin: "https://ailleurs.example" }),
          deps,
        )
      ).status,
    ).toBe(403);
    expect(
      (await traiterDemandeDeRetenue(demande("{pas du json"), deps)).status,
    ).toBe(400);
    expect((await traiterDemandeDeRetenue(demande([1, 2]), deps)).status).toBe(
      400,
    );
    expect(
      (await traiterDemandeDeRetenue(demande("x".repeat(5000)), deps)).status,
    ).toBe(400);
    expect(
      (
        await traiterDemandeDeRetenue(
          demande({ ...CORPS, creneau: "2027-03-11T13:45:00.000Z" }),
          deps,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await traiterDemandeDeRetenue(
          demande(CORPS, { "content-type": "text/plain" }),
          deps,
        )
      ).status,
    ).toBe(400);
  });

  it("[reservation/limiter-le-debit-d-une-meme-adresse] refuse au-delà de la limite de débit de l'adresse", async () => {
    deps = { ...deps, limite: new LimiteDeDebit(1, 900_000) };
    const premiere = await traiterDemandeDeRetenue(
      demande(CORPS, { "x-forwarded-for": "198.51.100.7" }),
      deps,
    );
    expect(premiere.status).toBe(201);
    const seconde = await traiterDemandeDeRetenue(
      demande(
        { ...CORPS, creneau: "2027-03-12T08:30:00.000Z" },
        { "x-forwarded-for": "10.0.0.1, 198.51.100.7" },
      ),
      deps,
    );
    expect(seconde.status).toBe(429);
    expect(await seconde.json()).toEqual({ statut: "trop-de-demandes" });
  });

  it("[reservation/ouvrir-la-page-de-la-retenue-depuis-un-autre-navigateur] garde le même cookie pour les retenues d'un même navigateur, jusqu'au dernier créneau", async () => {
    const jeton = "b".repeat(43);
    const premiere = await traiterDemandeDeRetenue(
      demande(
        { ...CORPS, creneau: "2027-03-13T11:00:00.000Z" },
        { cookie: `reservation=${jeton}` },
      ),
      deps,
    );
    expect(premiere.headers.get("set-cookie")).toMatch(
      new RegExp(
        `^reservation=${jeton}; Path=/; Expires=Sat, 13 Mar 2027 11:00:00 GMT;`,
      ),
    );
    const seconde = await traiterDemandeDeRetenue(
      demande(CORPS, { cookie: `reservation=${jeton}` }),
      deps,
    );
    // Le jeudi est plus tôt que le samedi : le cookie vit jusqu'au samedi.
    expect(seconde.headers.get("set-cookie")).toMatch(
      new RegExp(
        `^reservation=${jeton}; Path=/; Expires=Sat, 13 Mar 2027 11:00:00 GMT;`,
      ),
    );
    const lignes = await db.select().from(reservations);
    expect(lignes.map((l) => l.cookieHache)).toEqual([
      empreinte(jeton),
      empreinte(jeton),
    ]);
  });

  it("[reservation/prevenir-pour-un-creneau-a-moins-de-24-h] renvoie le créneau tel qu'il est maintenant, pour une page ouverte avant le seuil des 24 h", async () => {
    // La page a été ouverte à 13 h, pour le lendemain à 13 h 30 ; la demande part à 13 h 31.
    const lendemain = { ...CORPS, creneau: "2027-03-10T12:30:00.000Z" };
    const reponse = await traiterDemandeDeRetenue(demande(lendemain), {
      ...deps,
      maintenant: new Date("2027-03-09T13:31:00+01:00"),
    });
    expect(reponse.status).toBe(400);
    const corps = await reponse.json();
    expect(corps.erreurs).toHaveProperty("accordMoinsDe24h");
    expect(corps.creneau).toMatchObject({
      moinsDe24h: true,
      heureActuelle: "13 h 31",
      relatif: "demain",
    });
  });

  describe("quand la base ne répond pas", () => {
    afterEach(() => vi.restoreAllMocks());

    it("répond 503, et ne journalise que le code de l'erreur, jamais les coordonnées", async () => {
      const journal = vi.spyOn(console, "error").mockImplementation(() => {});
      const enPanne = {
        ...db,
        transaction: () =>
          Promise.reject(
            new Error("requête avec camille.roux@example.com", {
              cause: { code: "57P01" },
            }),
          ),
      } as unknown as Db;
      const reponse = await traiterDemandeDeRetenue(demande(), {
        ...deps,
        db: enPanne,
      });
      expect(reponse.status).toBe(503);
      expect(journal).toHaveBeenCalledWith(
        "Retenue : la base n'a pas pu répondre (code 57P01).",
      );
      expect(JSON.stringify(journal.mock.calls)).not.toContain("camille");
    });
  });
});

describe("le corps et le cookie d'une demande", () => {
  const jeton = "a".repeat(43);

  it("lit un corps court, et coupe un corps trop lourd sans le lire en entier", async () => {
    expect(await lireTexteBorne(demande({ a: 1 }))).toBe('{"a":1}');
    expect(await lireTexteBorne(demande("x".repeat(5000)))).toBeNull();
    const annonce = new Request(`${SITE}/api/retenues`, {
      method: "POST",
      headers: { "content-length": "999999999" },
      body: "{}",
    });
    expect(await lireTexteBorne(annonce)).toBeNull();
    let lus = 0;
    const flux = new ReadableStream<Uint8Array>({
      pull(controle) {
        lus += 1;
        controle.enqueue(new Uint8Array(1024));
        if (lus > 1000) controle.close();
      },
    });
    const sansLongueur = new Request(`${SITE}/api/retenues`, {
      method: "POST",
      body: flux,
      duplex: "half",
    } as RequestInit);
    expect(await lireTexteBorne(sansLongueur)).toBeNull();
    expect(lus).toBeLessThan(10);
    expect(await lireTexteBorne(new Request(SITE))).toBe("");
  });

  it("reconnaît le cookie de réservation du navigateur, et seulement sous sa forme attendue", () => {
    const h = (cookie: string) => new Headers({ cookie });
    expect(jetonDuNavigateur(h(`autre=1; reservation=${jeton}`))).toBe(jeton);
    expect(jetonDuNavigateur(h("reservation=court"))).toBeNull();
    expect(jetonDuNavigateur(h(`reservation=${"<".repeat(43)}`))).toBeNull();
    expect(jetonDuNavigateur(new Headers())).toBeNull();
  });
});

describe("l'origine d'une demande", () => {
  const h = (e: Record<string, string>) => new Headers(e);

  it("n'accepte que les demandes parties du site lui-même", () => {
    expect(origineDuSite(h({ origin: SITE, host: "atelier.example" }))).toBe(
      true,
    );
    expect(
      origineDuSite(
        h({
          origin: SITE,
          host: "interne:3000",
          "x-forwarded-host": "atelier.example",
        }),
      ),
    ).toBe(true);
    expect(
      origineDuSite(
        h({
          origin: SITE,
          host: "atelier.example",
          "sec-fetch-site": "same-origin",
        }),
      ),
    ).toBe(true);
    expect(
      origineDuSite(
        h({
          origin: SITE,
          host: "atelier.example",
          "sec-fetch-site": "cross-site",
        }),
      ),
    ).toBe(false);
    expect(origineDuSite(h({ host: "atelier.example" }))).toBe(false);
    expect(origineDuSite(h({ origin: "null", host: "atelier.example" }))).toBe(
      false,
    );
    expect(
      origineDuSite(
        h({ origin: "https://ailleurs.example", host: "atelier.example" }),
      ),
    ).toBe(false);
  });

  it("écrit un cookie illisible par les scripts, réservé au site, valable jusqu'au créneau", () => {
    expect(cookieDeReservation("abc", new Date(JEUDI))).toBe(
      "reservation=abc; Path=/; Expires=Thu, 11 Mar 2027 13:30:00 GMT; HttpOnly; Secure; SameSite=Lax",
    );
  });
});
