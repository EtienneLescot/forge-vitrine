import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { baux, reservations } from "@/db/schema";
import { baseDeTest } from "@/db/test-db";
import type { Db } from "@/db/client";

// Les routes ne font que brancher les modules testés à la base et à l'horloge du serveur.
let db: Db;
vi.mock("@/db/client", () => ({ getDb: () => db }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/reservation/tache-de-fond", async (original) => ({
  ...(await original<typeof import("@/reservation/tache-de-fond")>()),
  passerMaintenant: async () => true,
}));
vi.mock("@/paiement/verification", async (original) => ({
  ...(await original<typeof import("@/paiement/verification")>()),
  verifierMaintenant: async () => true,
}));
vi.mock("@/paiement/prestataire", async (original) => ({
  ...(await original<typeof import("@/paiement/prestataire")>()),
  prestataireDuServeur: () => ({
    siteUrl: "http://localhost",
    prestataire: {
      authentifier: () => {
        throw new Error("signature fausse");
      },
      ouvrir: async () => ({
        id: "cs_test_route",
        url: "http://localhost:4010/pay/cs_test_route",
      }),
      expirer: async () => ({ id: "cs_test_route", statut: "expired" }),
    },
  }),
}));

describe("les routes du serveur", () => {
  beforeEach(async () => {
    db = await baseDeTest();
    vi.stubEnv("HORLOGE_PILOTABLE", "oui");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("[exploitation/verifier-que-l-application-joint-sa-base] la santé répond « ok » quand la base répond, sans donnée personnelle", async () => {
    const { GET } = await import("./sante/route");
    const reponse = await GET();
    expect(reponse.status).toBe(200);
    const corps = await reponse.json();
    expect(corps).toMatchObject({ statut: "ok", demonstration: true });
    expect(reponse.headers.get("cache-control")).toBe("no-store");
  });

  it("[exploitation/signaler-une-tache-de-fond-en-retard-sans-faire-tomber-le-site] la vérification en retard ou le prestataire en erreur : la santé répond toujours 200, et le signale", async () => {
    await db.insert(baux).values({
      nom: "verification-du-prestataire",
      titulaire: "instance-a",
      jusqua: new Date(),
      dernierPassage: new Date(Date.now() - 60_000),
      issue: "prestataire en erreur",
    });
    const { GET } = await import("./sante/route");
    const reponse = await GET();
    expect(reponse.status).toBe(200);
    expect(await reponse.json()).toMatchObject({
      statut: "ok",
      verification: { issue: "prestataire en erreur", enRetard: false },
      tache: { enRetard: true },
    });
  });

  it("la santé répond 503 quand la base ne répond pas", async () => {
    db = {
      execute: () => Promise.reject(new Error("coupée")),
    } as unknown as Db;
    const { GET } = await import("./sante/route");
    expect((await GET()).status).toBe(503);
  });

  it("branche la retenue, l'horloge et la remise à zéro", async () => {
    const horloge = await import("./pilotage/horloge/route");
    await horloge.POST(
      new Request("http://localhost/api/pilotage/horloge", {
        method: "POST",
        body: JSON.stringify({ instant: "2027-03-09T13:07:00+01:00" }),
      }),
    );
    const { POST } = await import("./retenues/route");
    const reponse = await POST(
      new Request("http://localhost/api/retenues", {
        method: "POST",
        headers: {
          origin: "http://localhost",
          host: "localhost",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          creneau: "2027-03-11T13:30:00.000Z",
          prenom: "Camille",
          nom: "Roux",
          email: "camille.roux@example.com",
          telephone: "06 39 98 12 34",
          conditions: true,
          conditionsVersion: "2026-12-04",
        }),
      }),
    );
    expect(await reponse.json()).toEqual({
      statut: "retenue",
      jusqua: "2027-03-09T12:22:00.000Z",
      paiement: "http://localhost:4010/pay/cs_test_route",
    });
    // Revenue sans payer, sur le navigateur de la retenue : le créneau est libéré, retour au récapitulatif.
    const cookie = (reponse.headers.get("set-cookie") ?? "").split(";")[0];
    const [{ id: reference }] = await db
      .select({ id: reservations.id })
      .from(reservations);
    const { GET } = await import("../reserver/paiement/retour/route");
    const ailleurs = await GET(
      new Request(
        `http://localhost/reserver/paiement/retour?reference=${reference}`,
      ),
    );
    expect([ailleurs.status, ailleurs.headers.get("location")]).toEqual([
      303,
      "/reserver",
    ]);
    const retour = await GET(
      new Request(
        `http://localhost/reserver/paiement/retour?reference=${reference}`,
        { headers: { cookie } },
      ),
    );
    expect(retour.status).toBe(303);
    expect(retour.headers.get("location")).toBe(
      "/reserver/coordonnees?creneau=2027-03-11T13%3A30%3A00.000Z&retour=sans-payer",
    );
    expect(retour.headers.get("referrer-policy")).toBe("no-referrer");
    const tache = await import("./pilotage/tache/route");
    expect(
      (await tache.POST(new Request("http://localhost/api/pilotage/tache")))
        .status,
    ).toBe(204);
    const remise = await import("./pilotage/reinitialiser/route");
    expect((await remise.POST()).status).toBe(204);
    await horloge.POST(
      new Request("http://localhost/api/pilotage/horloge", {
        method: "POST",
        body: JSON.stringify({ instant: null }),
      }),
    );
  });

  it("hors démonstration, le pilotage de la tâche et des alertes n'existe pas", async () => {
    vi.stubEnv("HORLOGE_PILOTABLE", "");
    const tache = await import("./pilotage/tache/route");
    expect(
      (await tache.POST(new Request("http://localhost/api/pilotage/tache")))
        .status,
    ).toBe(404);
    const alertes = await import("./pilotage/alertes/route");
    expect((await alertes.GET()).status).toBe(404);
  });

  it("[exploitation/refuser-un-avis-non-signe-une-fois-en-service] le point d'entrée des avis refuse une requête non signée, sans rien écrire", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { POST } = await import("./paiement/avis/route");
    const reponse = await POST(
      new Request("http://localhost/api/paiement/avis", {
        method: "POST",
        body: JSON.stringify({ type: "checkout.session.completed" }),
      }),
    );
    expect(reponse.status).toBe(400);
    expect(await db.select().from(reservations)).toEqual([]);
  });

  it("[annulation/un-lien-invente] le point d'entrée de l'annulation répond à un jeton inventé par la page générique, sans rien écrire", async () => {
    const { POST } = await import("./annulation/route");
    const reponse = await POST(
      new Request("http://localhost/api/annulation", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost",
          host: "localhost",
        },
        body: JSON.stringify({ geste: "annuler", jeton: "k".repeat(43) }),
      }),
    );
    expect(reponse.status).toBe(404);
    expect(await reponse.json()).toEqual({ statut: "inconnue" });
    expect(await db.select().from(reservations)).toEqual([]);
  });

  it("en démonstration, le pilotage fait passer la vérification et rend les alertes", async () => {
    const tache = await import("./pilotage/tache/route");
    expect(
      (
        await tache.POST(
          new Request("http://localhost/api/pilotage/tache?nom=verification"),
        )
      ).status,
    ).toBe(204);
    const alertes = await import("./pilotage/alertes/route");
    const reponse = await alertes.GET();
    expect(await reponse.json()).toEqual({ alertes: [] });
  });
});
