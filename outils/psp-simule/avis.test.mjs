import { randomBytes } from "node:crypto";
import Stripe from "stripe";
import { afterEach, describe, expect, it } from "vitest";
import { signerAvis } from "./avis.mjs";
import {
  attendreQue,
  demarrerBanc,
  parametresSession,
  sessionPayee,
  typesRecus,
} from "./banc.mjs";
import { VERSION_API_PAR_DEFAUT, lireConfiguration } from "./simulateur.mjs";

let banc;

afterEach(async () => {
  await banc?.fermer();
  banc = undefined;
});

function horodatage(signature) {
  return Number(/t=(\d+)/.exec(signature)[1]);
}

describe("la signature des avis", () => {
  it("est celle du SDK : t=<horodatage>,v1=<HMAC SHA-256 de « t.corps »>", () => {
    const secret = randomBytes(16).toString("hex");
    const corps = JSON.stringify({ id: "evt_1", object: "event" });
    const attendue = Stripe.webhooks.generateTestHeaderString({
      payload: corps,
      secret,
      timestamp: 1_790_000_000,
    });
    expect(signerAvis(corps, 1_790_000_000, [secret])).toBe(attendue);
  });

  it("est acceptée par stripe.webhooks.constructEvent avec le secret de l'endpoint", async () => {
    banc = await demarrerBanc();
    const session = await sessionPayee(banc);
    await banc.instance.attendreAvis();
    const [recu] = banc.recepteur.recues;
    const evenement = banc.stripe.webhooks.constructEvent(
      recu.corps,
      recu.signature,
      banc.secret,
    );
    expect(evenement).toMatchObject({
      object: "event",
      type: "checkout.session.completed",
      api_version: VERSION_API_PAR_DEFAUT,
      livemode: false,
    });
    expect(evenement.id).toMatch(/^evt_/);
    expect(evenement.data.object).toMatchObject({
      id: session.id,
      status: "complete",
      payment_status: "paid",
    });
    expect(() =>
      banc.stripe.webhooks.constructEvent(
        recu.corps,
        recu.signature,
        "un-autre-secret",
      ),
    ).toThrow(/signature/i);
  });

  it("porte une signature v1 par secret actif pendant une rotation", async () => {
    const ancien = randomBytes(16).toString("hex");
    const nouveau = randomBytes(16).toString("hex");
    banc = await demarrerBanc({ secretsAvis: [ancien, nouveau] });
    await sessionPayee(banc);
    await banc.instance.attendreAvis();
    const [recu] = banc.recepteur.recues;
    expect(recu.signature.match(/v1=/g)).toHaveLength(2);
    for (const secret of [ancien, nouveau]) {
      expect(
        banc.stripe.webhooks.constructEvent(recu.corps, recu.signature, secret)
          .type,
      ).toBe("checkout.session.completed");
    }
  });
});

describe("la livraison des avis", () => {
  it("livre les avis des remboursements et des expirations", async () => {
    banc = await demarrerBanc();
    const session = await sessionPayee(banc);
    await banc.stripe.refunds.create({
      payment_intent: session.payment_intent,
    });
    const autre =
      await banc.stripe.checkout.sessions.create(parametresSession());
    await banc.stripe.checkout.sessions.expire(autre.id);
    await attendreQue(() => banc.recepteur.recues.length === 4);
    expect(typesRecus(banc).sort((a, b) => a.localeCompare(b))).toEqual([
      "checkout.session.completed",
      "checkout.session.expired",
      "refund.created",
      "refund.updated",
    ]);
  });

  it("réessaie avec un délai croissant tant que la réponse n'est pas 2xx, signée à nouveau à chaque fois", async () => {
    banc = await demarrerBanc();
    banc.recepteur.codes.push(500, 503);
    banc.recepteur.surReception = () => {
      banc.temps.decalage += 2000;
    };
    await sessionPayee(banc);
    await banc.instance.attendreAvis();

    const recues = banc.recepteur.recues;
    expect(recues).toHaveLength(3);
    expect(new Set(recues.map((r) => r.evenement.id)).size).toBe(1);
    const horodatages = recues.map((r) => horodatage(r.signature));
    expect(horodatages[1]).toBeGreaterThan(horodatages[0]);
    expect(horodatages[2]).toBeGreaterThan(horodatages[1]);
    expect(new Set(recues.map((r) => r.signature)).size).toBe(3);
    const statuts = banc.simulateur.livreur.livraisons.map((l) => l.statut);
    expect(statuts).toEqual([500, 503, 200]);
  });

  it("abandonne après le nombre de tentatives réglé", async () => {
    banc = await demarrerBanc({ tentativesMax: 3 });
    banc.recepteur.codes.push(500, 500, 500, 500);
    await sessionPayee(banc);
    await banc.instance.attendreAvis();
    expect(banc.recepteur.recues).toHaveLength(3);
  });

  it("réessaie quand l'application ne répond pas", async () => {
    banc = await demarrerBanc({
      urlAvis: "http://127.0.0.1:9/avis",
      tentativesMax: 2,
    });
    await sessionPayee(banc);
    await banc.instance.attendreAvis();
    const livraisons = banc.simulateur.livreur.livraisons;
    expect(livraisons).toHaveLength(2);
    expect(livraisons.every((l) => l.statut === 0 && l.erreur)).toBe(true);
  });

  it("garde les événements sans les livrer quand PSP_WEBHOOK_URL est absente", async () => {
    banc = await demarrerBanc({ urlAvis: undefined });
    await sessionPayee(banc);
    await banc.instance.attendreAvis();
    expect(banc.recepteur.recues).toEqual([]);
    const evenements = await banc.stripe.events.list();
    expect(evenements.data[0]).toMatchObject({
      type: "checkout.session.completed",
      pending_webhooks: 0,
    });
  });
});

describe("la configuration", () => {
  it("a des valeurs par défaut sans secret", () => {
    expect(lireConfiguration({})).toMatchObject({
      port: 4010,
      hote: "127.0.0.1",
      urlAvis: undefined,
      secretsAvis: [],
      controles: false,
      versionApi: VERSION_API_PAR_DEFAUT,
    });
  });

  it("lit les variables d'environnement, plusieurs secrets séparés par des virgules", () => {
    const configuration = lireConfiguration({
      PSP_SIMULE_PORT: "4020",
      PSP_WEBHOOK_URL: "http://localhost:3000/api/paiement/avis",
      PSP_SECRET_WEBHOOK: "premier, second",
      PSP_SIMULE_CONTROLES: "1",
      PSP_SIMULE_URL_PUBLIQUE: "http://localhost:4020/",
      PSP_SIMULE_REESSAI_MS: "50",
    });
    expect(configuration).toMatchObject({
      port: 4020,
      urlAvis: "http://localhost:3000/api/paiement/avis",
      secretsAvis: ["premier", "second"],
      controles: true,
      urlPublique: "http://localhost:4020",
      reessaiMs: 50,
    });
  });

  it("refuse une adresse d'avis sans secret, un port invalide ou une adresse non http", () => {
    expect(() =>
      lireConfiguration({ PSP_WEBHOOK_URL: "http://localhost:3000/avis" }),
    ).toThrow(/PSP_SECRET_WEBHOOK/);
    expect(() => lireConfiguration({ PSP_SIMULE_PORT: "abc" })).toThrow(
      /PSP_SIMULE_PORT/,
    );
    expect(() =>
      lireConfiguration({
        PSP_WEBHOOK_URL: "ftp://localhost/avis",
        PSP_SECRET_WEBHOOK: "s",
      }),
    ).toThrow(/http/);
    expect(() =>
      lireConfiguration({ PSP_SIMULE_URL_PUBLIQUE: "pas une adresse" }),
    ).toThrow(/PSP_SIMULE_URL_PUBLIQUE/);
  });
});
