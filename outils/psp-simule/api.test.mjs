import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  attendreQue,
  demarrerBanc,
  parametresSession,
  sessionPayee,
  soumettrePaiement,
} from "./banc.mjs";

let banc;

beforeEach(async () => {
  banc = await demarrerBanc();
});

afterEach(async () => {
  await banc.fermer();
});

async function erreurDe(promesse) {
  try {
    await promesse;
  } catch (erreur) {
    return erreur;
  }
  throw new Error("L'appel aurait dû échouer.");
}

describe("santé et authentification", () => {
  it("répond sur /sante sans authentification", async () => {
    const reponse = await fetch(banc.base + "/sante");
    expect(reponse.status).toBe(200);
    expect(await reponse.json()).toEqual({ statut: "ok" });
  });

  it("refuse un appel sans clé, au format d'erreur de Stripe", async () => {
    const reponse = await fetch(banc.base + "/v1/events");
    expect(reponse.status).toBe(401);
    const corps = await reponse.json();
    expect(corps.error.type).toBe("authentication_error");
    expect(reponse.headers.get("request-id")).toMatch(/^req_/);
  });

  it("accepte toute clé non vide, mais jamais une clé de production", async () => {
    expect((await banc.api("/v1/events")).status).toBe(200);
    const cleProduction = ["sk", "live", "0".repeat(24)].join("_");
    const reponse = await fetch(banc.base + "/v1/events", {
      headers: { Authorization: "Bearer " + cleProduction },
    });
    expect(reponse.status).toBe(401);
    expect((await reponse.json()).error.message).toMatch(/live mode key/);
  });

  it("refuse une clé inconnue quand PSP_SIMULE_CLE_API est réglée", async () => {
    await banc.fermer();
    banc = await demarrerBanc({ cleApi: "cle-attendue-" + Date.now() });
    const erreur = await erreurDe(banc.stripe.events.list());
    expect(erreur.type).toBe("StripeAuthenticationError");
    expect(erreur.statusCode).toBe(401);
  });

  it("répond 404 sur un point d'entrée hors du sous-ensemble", async () => {
    const reponse = await banc.api("/v1/customers");
    expect(reponse.status).toBe(404);
    expect((await reponse.json()).error.type).toBe("invalid_request_error");
  });
});

describe("sessions Checkout par le SDK officiel", () => {
  it("crée une session ouverte, non payée, avec la page simulée", async () => {
    const parametres = parametresSession();
    const session = await banc.stripe.checkout.sessions.create(parametres);
    expect(session).toMatchObject({
      object: "checkout.session",
      status: "open",
      payment_status: "unpaid",
      amount_total: 2000,
      currency: "eur",
      client_reference_id: "retenue-42",
      metadata: { retenue: "retenue-42" },
      payment_intent: null,
      customer_details: null,
      expires_at: parametres.expires_at,
      livemode: false,
      locale: "fr",
      submit_type: "book",
      mode: "payment",
    });
    expect(session.id).toMatch(/^cs_test_\w+$/);
    expect(session.url).toBe(banc.base + "/pay/" + session.id);
  });

  it("relit une session, puis l'expire une seule fois", async () => {
    const creee =
      await banc.stripe.checkout.sessions.create(parametresSession());
    const relue = await banc.stripe.checkout.sessions.retrieve(creee.id);
    expect(relue).toEqual(creee);

    const expiree = await banc.stripe.checkout.sessions.expire(creee.id);
    expect(expiree.status).toBe("expired");
    expect(expiree.url).toBeNull();

    const erreur = await erreurDe(
      banc.stripe.checkout.sessions.expire(creee.id),
    );
    expect(erreur.type).toBe("StripeInvalidRequestError");
    expect(erreur.statusCode).toBe(400);
  });

  it("répond 404 resource_missing pour une session inconnue", async () => {
    const erreur = await erreurDe(
      banc.stripe.checkout.sessions.retrieve("cs_test_inconnue"),
    );
    expect(erreur.statusCode).toBe(404);
    expect(erreur.code).toBe("resource_missing");
  });

  it("relit une session payée avec son paiement et les coordonnées saisies chez le prestataire", async () => {
    const session = await sessionPayee(banc);
    expect(session.status).toBe("complete");
    expect(session.payment_status).toBe("paid");
    expect(session.payment_intent).toMatch(/^pi_/);
    expect(session.customer_details).toMatchObject({
      email: "payeur.stripe@exemple.test",
      name: "Camille Payeur",
    });
  });

  it.each([
    [
      "une expiration à moins de 30 minutes",
      { expires_at: Math.floor(Date.now() / 1000) + 600 },
      "expires_at",
    ],
    [
      "une expiration à plus de 24 heures",
      { expires_at: Math.floor(Date.now() / 1000) + 90_000 },
      "expires_at",
    ],
    ["sans adresse de retour", { success_url: undefined }, "success_url"],
    [
      "une adresse d'abandon qui n'est pas http",
      { cancel_url: "javascript:alert(1)" },
      "cancel_url",
    ],
    ["un paramètre inconnu", { couleur: "rouge" }, "couleur"],
    ["un autre mode que le paiement", { mode: "subscription" }, "mode"],
  ])("refuse %s", async (_cas, changement, param) => {
    const erreur = await erreurDe(
      banc.stripe.checkout.sessions.create({
        ...parametresSession(),
        ...changement,
      }),
    );
    expect(erreur.statusCode).toBe(400);
    expect(erreur.param).toBe(param);
  });

  it("refuse un montant sous 0,50 € et un prix du catalogue", async () => {
    const petit = parametresSession();
    petit.line_items[0].price_data.unit_amount = 10;
    expect(
      (await erreurDe(banc.stripe.checkout.sessions.create(petit))).param,
    ).toBe("line_items");

    const catalogue = {
      ...parametresSession(),
      line_items: [{ price: "price_123", quantity: 1 }],
    };
    const erreur = await erreurDe(
      banc.stripe.checkout.sessions.create(catalogue),
    );
    expect(erreur.code).toBe("resource_missing");
  });

  it("refuse expand, que le simulateur ne sait pas rendre", async () => {
    const session =
      await banc.stripe.checkout.sessions.create(parametresSession());
    const erreur = await erreurDe(
      banc.stripe.checkout.sessions.retrieve(session.id, {
        expand: ["payment_intent"],
      }),
    );
    expect(erreur.param).toBe("expand");
  });
});

describe("remboursements par le SDK officiel", () => {
  it("crée un remboursement en attente, qui passe ensuite à succeeded", async () => {
    const session = await sessionPayee(banc);
    const remboursement = await banc.stripe.refunds.create({
      payment_intent: session.payment_intent,
      reason: "requested_by_customer",
      metadata: { annulation: "annulation-7" },
    });
    expect(remboursement).toMatchObject({
      object: "refund",
      amount: 2000,
      currency: "eur",
      status: "pending",
      payment_intent: session.payment_intent,
      reason: "requested_by_customer",
      metadata: { annulation: "annulation-7" },
    });
    expect(remboursement.id).toMatch(/^re_/);
    await attendreQue(
      async () =>
        (await banc.stripe.refunds.retrieve(remboursement.id)).status ===
        "succeeded",
    );
    const [maj] = (await banc.stripe.events.list({ type: "refund.updated" }))
      .data;
    expect(maj.data.object).toMatchObject({
      id: remboursement.id,
      status: "succeeded",
    });
  });

  it("liste les remboursements d'un paiement, du plus récent au plus ancien", async () => {
    const session = await sessionPayee(banc);
    const premier = await banc.stripe.refunds.create({
      payment_intent: session.payment_intent,
      amount: 500,
    });
    const second = await banc.stripe.refunds.create({
      payment_intent: session.payment_intent,
      amount: 700,
    });
    const liste = await banc.stripe.refunds.list({
      payment_intent: session.payment_intent,
    });
    expect(liste.object).toBe("list");
    expect(liste.data.map((r) => r.id)).toEqual([second.id, premier.id]);

    const reste = await banc.stripe.refunds.create({
      payment_intent: session.payment_intent,
    });
    expect(reste.amount).toBe(800);
  });

  it("refuse un remboursement trop grand, puis un paiement déjà remboursé", async () => {
    const session = await sessionPayee(banc);
    const tropGrand = await erreurDe(
      banc.stripe.refunds.create({
        payment_intent: session.payment_intent,
        amount: 2500,
      }),
    );
    expect(tropGrand.code).toBe("amount_too_large");

    await banc.stripe.refunds.create({
      payment_intent: session.payment_intent,
    });
    const deja = await erreurDe(
      banc.stripe.refunds.create({ payment_intent: session.payment_intent }),
    );
    expect(deja.statusCode).toBe(400);
    expect(deja.code).toBe("charge_already_refunded");
  });

  it("refuse un paiement inconnu, un paiement non abouti et une raison inconnue", async () => {
    const inconnu = await erreurDe(
      banc.stripe.refunds.create({ payment_intent: "pi_inconnu" }),
    );
    expect(inconnu.statusCode).toBe(404);

    const session =
      await banc.stripe.checkout.sessions.create(parametresSession());
    await soumettrePaiement(banc.base, session.id, {
      carte: "4000000000000002",
    });
    const echec = await banc.stripe.events.list({
      type: "payment_intent.payment_failed",
    });
    const intention = echec.data[0].data.object.id;
    const nonAbouti = await erreurDe(
      banc.stripe.refunds.create({ payment_intent: intention }),
    );
    expect(nonAbouti.code).toBe("charge_not_refundable");

    const payee = await sessionPayee(banc);
    const raison = await erreurDe(
      banc.stripe.refunds.create({
        payment_intent: payee.payment_intent,
        reason: "caprice",
      }),
    );
    expect(raison.param).toBe("reason");
  });
});

describe("événements par le SDK officiel", () => {
  it("filtre par types et par date, et pagine du plus récent au plus ancien", async () => {
    const debut = Math.floor(Date.now() / 1000);
    const session = await sessionPayee(banc);
    const remboursement = await banc.stripe.refunds.create({
      payment_intent: session.payment_intent,
    });
    // Le remboursement passe à « succeeded » après un délai : on l'attend, pour que son avis
    // refund.updated ne tombe pas au milieu de la pagination ci-dessous.
    await attendreQue(
      async () =>
        (await banc.stripe.refunds.retrieve(remboursement.id)).status ===
        "succeeded",
    );
    const expiree =
      await banc.stripe.checkout.sessions.create(parametresSession());
    await banc.stripe.checkout.sessions.expire(expiree.id);

    const filtres = await banc.stripe.events.list({
      types: ["checkout.session.completed", "checkout.session.expired"],
      created: { gte: debut },
    });
    expect(filtres.data.map((e) => e.type)).toEqual([
      "checkout.session.expired",
      "checkout.session.completed",
    ]);
    expect(filtres.data[1].data.object.id).toBe(session.id);

    const futurs = await banc.stripe.events.list({
      created: { gte: debut + 3600 },
    });
    expect(futurs.data).toEqual([]);

    const page = await banc.stripe.events.list({ limit: 1 });
    expect(page.has_more).toBe(true);
    const suivante = await banc.stripe.events.list({
      limit: 1,
      starting_after: page.data[0].id,
    });
    expect(suivante.data[0].id).not.toBe(page.data[0].id);

    const tous = await banc.stripe.events
      .list({ limit: 1 })
      .autoPagingToArray({ limit: 100 });
    expect(tous).toHaveLength(banc.simulateur.etat.evenements.length);

    const relu = await banc.stripe.events.retrieve(page.data[0].id);
    expect(relu.id).toBe(page.data[0].id);
  });

  it("accepte un type avec joker et refuse une limite hors bornes", async () => {
    await sessionPayee(banc);
    const sessions = await banc.stripe.events.list({
      type: "checkout.session.*",
    });
    expect(sessions.data.map((e) => e.type)).toEqual([
      "checkout.session.completed",
    ]);
    const erreur = await erreurDe(banc.stripe.events.list({ limit: 500 }));
    expect(erreur.param).toBe("limit");
  });
});

describe("idempotence", () => {
  it("rejoue la réponse enregistrée pour la même clé et les mêmes paramètres", async () => {
    const parametres = parametresSession();
    const options = { idempotencyKey: "retenue-42" };
    const premiere = await banc.stripe.checkout.sessions.create(
      parametres,
      options,
    );
    const seconde = await banc.stripe.checkout.sessions.create(
      parametres,
      options,
    );
    expect(seconde.id).toBe(premiere.id);
    expect(banc.simulateur.etat.sessions.size).toBe(1);

    const brute = await banc.api(
      "/v1/checkout/sessions/" + premiere.id + "/expire",
      {
        method: "POST",
        headers: { "Idempotency-Key": "expiration-1" },
      },
    );
    const rejouee = await banc.api(
      "/v1/checkout/sessions/" + premiere.id + "/expire",
      {
        method: "POST",
        headers: { "Idempotency-Key": "expiration-1" },
      },
    );
    expect(rejouee.status).toBe(brute.status);
    expect(rejouee.headers.get("idempotent-replayed")).toBe("true");
    expect(await rejouee.json()).toEqual(await brute.json());
  });

  it("refuse la même clé avec d'autres paramètres (idempotency_error)", async () => {
    const options = { idempotencyKey: "retenue-43" };
    await banc.stripe.checkout.sessions.create(parametresSession(), options);
    const autre = {
      ...parametresSession(),
      client_reference_id: "retenue-autre",
    };
    const erreur = await erreurDe(
      banc.stripe.checkout.sessions.create(autre, options),
    );
    expect(erreur.type).toBe("StripeIdempotencyError");
    expect(erreur.statusCode).toBe(400);
  });

  it("n'enregistre pas une requête refusée à la validation", async () => {
    const options = { idempotencyKey: "retenue-44" };
    const invalide = { ...parametresSession(), success_url: undefined };
    await erreurDe(banc.stripe.checkout.sessions.create(invalide, options));
    const session = await banc.stripe.checkout.sessions.create(
      parametresSession(),
      options,
    );
    expect(session.status).toBe("open");
  });

  it("rejoue une 500 enregistrée sous la clé, sans créer de session", async () => {
    await banc.piloter("pannes", {
      mode: "erreur",
      methode: "POST",
      chemin: "/v1/checkout/sessions",
    });
    const options = { idempotencyKey: "retenue-45" };
    const premiere = await erreurDe(
      banc.stripe.checkout.sessions.create(parametresSession(), options),
    );
    expect(premiere.type).toBe("StripeAPIError");
    expect(premiere.statusCode).toBe(500);

    const reessai = await erreurDe(
      banc.stripe.checkout.sessions.create(parametresSession(), options),
    );
    expect(reessai.statusCode).toBe(500);
    expect(banc.simulateur.etat.sessions.size).toBe(0);
  });

  it("peut rendre une 500 après avoir exécuté le remboursement, comme un résultat inconnu", async () => {
    const session = await sessionPayee(banc);
    await banc.piloter("pannes", {
      mode: "erreur",
      chemin: "/v1/refunds",
      executer: true,
    });
    const erreur = await erreurDe(
      banc.stripe.refunds.create(
        { payment_intent: session.payment_intent },
        { idempotencyKey: "annulation-9" },
      ),
    );
    expect(erreur.statusCode).toBe(500);
    const liste = await banc.stripe.refunds.list({
      payment_intent: session.payment_intent,
    });
    expect(liste.data).toHaveLength(1);
  });
});
