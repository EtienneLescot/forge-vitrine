import Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  attendreQue,
  demarrerBanc,
  parametresSession,
  sessionPayee,
  soumettrePaiement,
  typesRecus,
} from "./banc.mjs";

let banc;

beforeEach(async () => {
  banc = await demarrerBanc();
});

afterEach(async () => {
  await banc.fermer();
});

function attendre(ms) {
  return new Promise((resoudre) => setTimeout(resoudre, ms));
}

function verifier(recu) {
  return banc.stripe.webhooks.constructEvent(
    recu.corps,
    recu.signature,
    banc.secret,
  );
}

async function premierAvis() {
  await banc.instance.attendreAvis();
  return banc.recepteur.recues[0];
}

describe("le pilotage", () => {
  it("n'existe pas sans PSP_SIMULE_CONTROLES=1", async () => {
    await banc.fermer();
    banc = await demarrerBanc({ controles: false });
    const { statut } = await banc.piloter("requetes");
    expect(statut).toBe(404);
  });

  it("refuse une commande inconnue et un corps qui n'est pas un objet JSON", async () => {
    expect((await banc.piloter("inconnue", {})).statut).toBe(404);
    const reponse = await fetch(banc.base + "/_simulateur/pannes", {
      method: "POST",
      body: "[1]",
    });
    expect(reponse.status).toBe(400);
    expect(
      (await banc.piloter("pannes", { mode: "lenteur", delai_ms: 10_000_000 }))
        .statut,
    ).toBe(400);
    expect((await banc.piloter("pannes", { mode: "explosion" })).statut).toBe(
      400,
    );
  });

  it("liste les requêtes reçues, sans la clé d'API", async () => {
    await banc.stripe.checkout.sessions.create(parametresSession(), {
      idempotencyKey: "retenue-42",
    });
    await banc.stripe.events.list({ limit: 3 });
    const { corps } = await banc.piloter("requetes");
    expect(corps.data.map((r) => `${r.methode} ${r.chemin}`)).toEqual([
      "POST /v1/checkout/sessions",
      "GET /v1/events",
    ]);
    expect(corps.data[0]).toMatchObject({
      cle_idempotence: "retenue-42",
      statut: 200,
      parametres: { mode: "payment", client_reference_id: "retenue-42" },
    });
    expect(corps.data[0].version_stripe).toBeTruthy();
    expect(JSON.stringify(corps)).not.toContain(banc.cle);

    const filtre = await banc.piloter("requetes?methode=GET&chemin=/v1/events");
    expect(filtre.corps.data).toHaveLength(1);
  });

  it("remet l'état à zéro", async () => {
    const session = await sessionPayee(banc);
    await banc.instance.attendreAvis();
    expect((await banc.piloter("reinitialiser", {})).statut).toBe(200);
    await expect(
      banc.stripe.checkout.sessions.retrieve(session.id),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect((await banc.stripe.events.list()).data).toEqual([]);
    expect((await banc.piloter("livraisons")).corps.data).toEqual([]);
  });
});

describe("le pilotage des avis", () => {
  it("renvoie un avis déjà livré, même identifiant, nouvelle signature", async () => {
    await sessionPayee(banc);
    const premier = await premierAvis();
    banc.temps.decalage += 5000;
    const { corps } = await banc.piloter(
      `avis/${premier.evenement.id}/renvoyer`,
      {},
    );
    expect(corps.statut).toBe(200);
    const [, second] = banc.recepteur.recues;
    expect(second.evenement.id).toBe(premier.evenement.id);
    expect(second.signature).not.toBe(premier.signature);
    expect(verifier(second).id).toBe(premier.evenement.id);
  });

  it("renvoie un avis avec un horodatage vieux de plus de 5 minutes, que constructEvent refuse", async () => {
    await sessionPayee(banc);
    const premier = await premierAvis();
    const { corps } = await banc.piloter(
      `avis/${premier.evenement.id}/renvoyer`,
      { age_secondes: 360 },
    );
    expect(corps.horodatage).toBeLessThanOrEqual(
      Math.floor(Date.now() / 1000) - 360,
    );
    const [, vieux] = banc.recepteur.recues;
    expect(() => verifier(vieux)).toThrow(/tolerance/i);
  });

  it("renvoie un avis avec son horodatage d'origine", async () => {
    await sessionPayee(banc);
    const premier = await premierAvis();
    banc.temps.decalage += 400_000;
    await banc.piloter(`avis/${premier.evenement.id}/renvoyer`, {
      horodatage: "origine",
    });
    const [, rejoue] = banc.recepteur.recues;
    expect(rejoue.signature).toBe(premier.signature);
  });

  it("retient un avis pour en livrer un autre avant lui", async () => {
    await banc.piloter("avis/retenir", { type: "checkout.session.completed" });
    const session = await sessionPayee(banc);
    await banc.instance.attendreAvis();
    expect((await banc.piloter("livraisons")).corps.retenus).toHaveLength(1);

    await banc.stripe.refunds.create({
      payment_intent: session.payment_intent,
    });
    await banc.instance.attendreAvis();
    const { corps } = await banc.piloter("avis/liberer", {});
    expect(corps.liberes).toHaveLength(1);
    await banc.instance.attendreAvis();
    expect(typesRecus(banc).slice(0, 2)).toEqual([
      "refund.created",
      "checkout.session.completed",
    ]);
  });

  it("ne livre jamais un avis perdu, qui reste lisible dans les événements", async () => {
    await banc.piloter("avis/perdre", {});
    const session = await sessionPayee(banc);
    await banc.instance.attendreAvis();
    expect(banc.recepteur.recues).toEqual([]);
    const evenements = await banc.stripe.events.list({
      type: "checkout.session.completed",
    });
    expect(evenements.data[0].data.object.id).toBe(session.id);
  });

  it("livre un avis signé avec un mauvais secret", async () => {
    banc.recepteur.codes.push(400, 400, 400, 400);
    await banc.piloter("avis/mauvais-secret", {
      type: "checkout.session.completed",
    });
    await sessionPayee(banc);
    const recu = await premierAvis();
    expect(() => verifier(recu)).toThrow(/signature/i);
    expect(banc.simulateur.livreur.livraisons[0].mauvais_secret).toBe(true);
  });

  it("refuse le pilotage des avis quand PSP_WEBHOOK_URL est absente", async () => {
    await banc.fermer();
    banc = await demarrerBanc({ urlAvis: undefined });
    expect((await banc.piloter("avis/perdre", {})).statut).toBe(409);
  });
});

describe("le pilotage des remboursements", () => {
  it("garde un remboursement en attente aussi longtemps que voulu, puis le fait aboutir", async () => {
    const session = await sessionPayee(banc);
    await banc.piloter("remboursements/prochain", { issue: "en_attente" });
    const remboursement = await banc.stripe.refunds.create({
      payment_intent: session.payment_intent,
    });
    await attendre(80);
    expect((await banc.stripe.refunds.retrieve(remboursement.id)).status).toBe(
      "pending",
    );

    const { corps } = await banc.piloter(
      `remboursements/${remboursement.id}/statut`,
      { status: "succeeded" },
    );
    expect(corps.status).toBe("succeeded");
    const [maj] = (await banc.stripe.events.list({ type: "refund.updated" }))
      .data;
    expect(maj.data.object).toMatchObject({
      id: remboursement.id,
      status: "succeeded",
    });
  });

  it("fait échouer le prochain remboursement avec le motif choisi", async () => {
    const session = await sessionPayee(banc);
    await banc.piloter("remboursements/prochain", {
      issue: "echec",
      failure_reason: "insufficient_funds",
    });
    const remboursement = await banc.stripe.refunds.create({
      payment_intent: session.payment_intent,
    });
    await attendreQue(
      async () =>
        (await banc.stripe.refunds.retrieve(remboursement.id)).status ===
        "failed",
    );
    const [echec] = (await banc.stripe.events.list({ type: "refund.failed" }))
      .data;
    expect(echec.data.object).toMatchObject({
      id: remboursement.id,
      failure_reason: "insufficient_funds",
    });
  });

  it("fait passer un remboursement de succeeded à failed, et rend la somme remboursable", async () => {
    const session = await sessionPayee(banc);
    const remboursement = await banc.stripe.refunds.create({
      payment_intent: session.payment_intent,
    });
    await attendreQue(
      async () =>
        (await banc.stripe.refunds.retrieve(remboursement.id)).status ===
        "succeeded",
    );
    const { corps } = await banc.piloter(
      `remboursements/${remboursement.id}/statut`,
      {
        status: "failed",
        failure_reason: "expired_or_canceled_card",
      },
    );
    expect(corps).toMatchObject({
      status: "failed",
      failure_reason: "expired_or_canceled_card",
    });
    expect(
      (
        await banc.piloter(`remboursements/${remboursement.id}/statut`, {
          status: "succeeded",
        })
      ).statut,
    ).toBe(400);
    const nouveau = await banc.stripe.refunds.create({
      payment_intent: session.payment_intent,
    });
    expect(nouveau.amount).toBe(2000);
  });

  it("crée un remboursement que l'application n'a pas demandé, visible dans la liste", async () => {
    const session = await sessionPayee(banc);
    const { corps } = await banc.piloter("remboursements", {
      payment_intent: session.payment_intent,
      amount: 500,
    });
    expect(corps).toMatchObject({
      object: "refund",
      amount: 500,
      reason: null,
      metadata: {},
    });
    const liste = await banc.stripe.refunds.list({
      payment_intent: session.payment_intent,
    });
    expect(liste.data.map((r) => r.id)).toEqual([corps.id]);
    expect(
      banc.simulateur.etat.requetes.some(
        (r) => r.chemin === "/v1/refunds" && r.methode === "POST",
      ),
    ).toBe(false);
  });
});

describe("le pilotage des contestations", () => {
  it("ouvre une contestation, fait échouer le remboursement en attente et interdit d'en créer", async () => {
    const session = await sessionPayee(banc);
    await banc.piloter("remboursements/prochain", { issue: "en_attente" });
    const remboursement = await banc.stripe.refunds.create({
      payment_intent: session.payment_intent,
    });

    const { corps } = await banc.piloter("contestations", {
      payment_intent: session.payment_intent,
    });
    expect(corps).toMatchObject({
      object: "dispute",
      payment_intent: session.payment_intent,
      amount: 2000,
    });
    expect(corps.id).toMatch(/^dp_/);
    const [contestation] = (
      await banc.stripe.events.list({ type: "charge.dispute.created" })
    ).data;
    expect(contestation.data.object.id).toBe(corps.id);
    expect(
      (await banc.stripe.refunds.retrieve(remboursement.id)).failure_reason,
    ).toBe("charge_for_pending_refund_disputed");
    await expect(
      banc.stripe.refunds.create({ payment_intent: session.payment_intent }),
    ).rejects.toMatchObject({
      code: "charge_disputed",
    });
  });

  it("refuse une contestation sur un paiement inconnu", async () => {
    expect(
      (await banc.piloter("contestations", { payment_intent: "pi_inconnu" }))
        .statut,
    ).toBe(404);
    expect((await banc.piloter("contestations", {})).statut).toBe(400);
  });
});

describe("le pilotage des pannes de l'API", () => {
  it("répond 500 à l'appel suivant seulement", async () => {
    const session =
      await banc.stripe.checkout.sessions.create(parametresSession());
    await banc.piloter("pannes", { mode: "erreur", methode: "GET" });
    await expect(
      banc.stripe.checkout.sessions.retrieve(session.id),
    ).rejects.toMatchObject({
      type: "StripeAPIError",
      statusCode: 500,
    });
    expect((await banc.stripe.checkout.sessions.retrieve(session.id)).id).toBe(
      session.id,
    );
  });

  it("répond trop lentement à l'appel suivant, après l'avoir exécuté", async () => {
    await banc.piloter("pannes", {
      mode: "lenteur",
      delai_ms: 400,
      chemin: "/v1/checkout/sessions",
    });
    const impatient = new Stripe(banc.cle, {
      host: "localhost",
      port: banc.simulateur.port,
      protocol: "http",
      maxNetworkRetries: 0,
      timeout: 100,
    });
    const options = { idempotencyKey: "retenue-lente" };
    await expect(
      impatient.checkout.sessions.create(parametresSession(), options),
    ).rejects.toMatchObject({
      type: "StripeConnectionError",
    });
    expect(banc.simulateur.etat.sessions.size).toBe(1);
    const rejouee = await banc.stripe.checkout.sessions.create(
      parametresSession(),
      options,
    );
    expect(banc.simulateur.etat.sessions.has(rejouee.id)).toBe(true);
  });

  it("rend une page de paiement toujours payable après une panne de l'API", async () => {
    const session =
      await banc.stripe.checkout.sessions.create(parametresSession());
    await banc.piloter("pannes", { mode: "erreur" });
    expect((await soumettrePaiement(banc.base, session.id)).status).toBe(303);
  });
});
