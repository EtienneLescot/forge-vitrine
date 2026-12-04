import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { demarrerBanc, parametresSession, soumettrePaiement } from "./banc.mjs";

const BANDEAU = "Paiement simulé — aucune carte réelle";

let banc;
let session;

beforeEach(async () => {
  banc = await demarrerBanc();
  session = await banc.stripe.checkout.sessions.create(parametresSession());
});

afterEach(async () => {
  await banc.fermer();
});

async function page(chemin) {
  const reponse = await fetch(banc.base + chemin, { redirect: "manual" });
  return { reponse, html: await reponse.text() };
}

function relire() {
  return banc.stripe.checkout.sessions.retrieve(session.id);
}

async function evenements(type) {
  return (await banc.stripe.events.list({ type })).data;
}

describe("la page de paiement simulée", () => {
  it("s'affiche en français, avec le bandeau, l'atelier, le libellé et le montant", async () => {
    const { reponse, html } = await page("/pay/" + session.id);
    expect(reponse.status).toBe(200);
    expect(reponse.headers.get("content-type")).toMatch(/^text\/html/);
    expect(reponse.headers.get("content-security-policy")).toMatch(
      /default-src 'none'/,
    );
    expect(html).toContain('<html lang="fr">');
    expect(html).toContain(BANDEAU);
    expect(html).toContain("La Bicyclerie Mirabelle");
    expect(html).toContain("Acompte de révision");
    expect(html).toMatch(/20,00\s€/u);
    expect(html).toContain('<label for="email">');
    expect(html).toContain('<label for="carte">');
    expect(html).toContain('autocomplete="cc-number"');
    expect(html).toContain(">Réserver</button>");
    expect(html).toContain(
      '<a href="http://localhost:3000/reservation/abandon">Retour</a>',
    );
    expect(html).not.toMatch(/<script|https?:\/\/(?!localhost)/);
  });

  it("échappe le libellé fourni par l'application", async () => {
    const parametres = parametresSession();
    parametres.line_items[0].price_data.product_data.name =
      "<script>alert(1)</script>";
    const piegee = await banc.stripe.checkout.sessions.create(parametres);
    const { html } = await page("/pay/" + piegee.id);
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>");
  });

  it("répond 404 avec le bandeau pour une session inconnue", async () => {
    const { reponse, html } = await page("/pay/cs_test_inconnue");
    expect(reponse.status).toBe(404);
    expect(html).toContain(BANDEAU);
    expect(html).toContain("Session de paiement introuvable");
  });
});

describe("les cartes de test", () => {
  it("4242 accepte le paiement et redirige vers success_url, identifiant remplacé", async () => {
    const reponse = await soumettrePaiement(banc.base, session.id);
    expect(reponse.status).toBe(303);
    expect(reponse.headers.get("location")).toBe(
      "http://localhost:3000/reservation/confirmee?session_id=" + session.id,
    );
    const payee = await relire();
    expect(payee).toMatchObject({ status: "complete", payment_status: "paid" });
    expect(payee.customer_details.email).toBe("payeur.stripe@exemple.test");
    expect(
      (await evenements("checkout.session.completed"))[0].data.object.id,
    ).toBe(session.id);
  });

  it("4000 0027 6000 3184 demande 3-D Secure ; « Échouer » refuse et laisse la session ouverte", async () => {
    const reponse = await soumettrePaiement(banc.base, session.id, {
      carte: "4000 0027 6000 3184",
    });
    expect(reponse.status).toBe(303);
    expect(reponse.headers.get("location")).toBe("/pay/" + session.id + "/3ds");

    const defi = await page("/pay/" + session.id + "/3ds");
    expect(defi.html).toContain(BANDEAU);
    expect(defi.html).toContain('value="valider">Valider</button>');
    expect(defi.html).toContain(
      'value="echouer" class="secondaire">Échouer</button>',
    );

    const echec = await soumettrePaiement(
      banc.base,
      session.id,
      { action: "echouer" },
      "/3ds",
    );
    expect(echec.status).toBe(402);
    const html = await echec.text();
    expect(html).toContain(BANDEAU);
    expect(html).toContain("authentification 3-D Secure a échoué");
    expect((await relire()).status).toBe("open");
    const [refus] = await evenements("payment_intent.payment_failed");
    expect(refus.data.object.last_payment_error.code).toBe(
      "payment_intent_authentication_failure",
    );
  });

  it("4000 0027 6000 3184 puis « Valider » accepte le paiement", async () => {
    await soumettrePaiement(banc.base, session.id, {
      carte: "4000002760003184",
    });
    const reponse = await soumettrePaiement(
      banc.base,
      session.id,
      { action: "valider" },
      "/3ds",
    );
    expect(reponse.status).toBe(303);
    expect(reponse.headers.get("location")).toContain(session.id);
    expect((await relire()).payment_status).toBe("paid");
  });

  it("renvoie au formulaire un défi 3-D Secure qui n'a pas été demandé", async () => {
    const { reponse } = await page("/pay/" + session.id + "/3ds");
    expect(reponse.status).toBe(303);
    expect(reponse.headers.get("location")).toBe("/pay/" + session.id);
  });

  it.each([
    ["4000 0000 0000 0002", "generic_decline", "Votre carte a été refusée"],
    ["4000 0000 0000 9995", "insufficient_funds", "fonds suffisants"],
  ])(
    "%s est refusée (%s) et la session reste ouverte",
    async (carte, motif, message) => {
      const reponse = await soumettrePaiement(banc.base, session.id, { carte });
      expect(reponse.status).toBe(402);
      const html = await reponse.text();
      expect(html).toContain(message);
      expect(html).toContain('role="alert"');
      expect(html).toContain('value="payeur.stripe@exemple.test"');
      expect((await relire()).status).toBe("open");
      const [refus] = await evenements("payment_intent.payment_failed");
      expect(refus.data.object.last_payment_error).toMatchObject({
        type: "card_error",
        code: "card_declined",
        decline_code: motif,
      });

      const reessai = await soumettrePaiement(banc.base, session.id);
      expect(reessai.status).toBe(303);
    },
  );

  it("signale une carte inconnue du simulateur", async () => {
    const reponse = await soumettrePaiement(banc.base, session.id, {
      carte: "5555 5555 5555 4444",
    });
    expect(reponse.status).toBe(400);
    expect(await reponse.text()).toContain("Carte inconnue du simulateur");
    expect(await evenements("payment_intent.payment_failed")).toEqual([]);
  });

  it.each([
    [{ email: "pas-une-adresse" }, "email"],
    [{ nom: "" }, "nom"],
    [{ carte: "" }, "carte"],
    [{ expiration: "01/20" }, "expiration"],
    [{ cvc: "1" }, "cvc"],
  ])("signale un champ manquant ou invalide (%o)", async (champs, nom) => {
    const reponse = await soumettrePaiement(banc.base, session.id, champs);
    expect(reponse.status).toBe(400);
    const html = await reponse.text();
    expect(html).toContain('role="alert"');
    expect(html).toMatch(new RegExp(`id="${nom}"[^>]*aria-invalid="true"`));
  });
});

describe("paiement et expiration", () => {
  it("une session expirée affiche « Cette session de paiement a expiré » et ne peut plus être payée", async () => {
    await banc.stripe.checkout.sessions.expire(session.id);
    const { html } = await page("/pay/" + session.id);
    expect(html).toContain(BANDEAU);
    expect(html).toContain("Cette session de paiement a expiré");
    expect(html).toContain(">Retour</a>");

    const reponse = await soumettrePaiement(banc.base, session.id);
    expect(reponse.status).toBe(200);
    expect(await reponse.text()).toContain(
      "Cette session de paiement a expiré",
    );
    expect((await relire()).status).toBe("expired");
    expect(await evenements("checkout.session.completed")).toEqual([]);
  });

  it("une session payée ne peut plus être expirée", async () => {
    await soumettrePaiement(banc.base, session.id);
    await expect(
      banc.stripe.checkout.sessions.expire(session.id),
    ).rejects.toMatchObject({ statusCode: 400 });
    const { html } = await page("/pay/" + session.id);
    expect(html).toContain("Ce paiement a déjà été effectué");
    expect(await evenements("checkout.session.expired")).toEqual([]);
  });

  it("l'expiration pendant le défi 3-D Secure l'emporte sur « Valider »", async () => {
    await soumettrePaiement(banc.base, session.id, {
      carte: "4000002760003184",
    });
    await banc.stripe.checkout.sessions.expire(session.id);
    const reponse = await soumettrePaiement(
      banc.base,
      session.id,
      { action: "valider" },
      "/3ds",
    );
    expect(await reponse.text()).toContain(
      "Cette session de paiement a expiré",
    );
    expect((await relire()).payment_status).toBe("unpaid");
  });

  it("expire d'elle-même une session dont l'heure est passée, et émet l'avis", async () => {
    banc.temps.decalage = 50 * 60 * 1000;
    banc.simulateur.balayer();
    expect((await relire()).status).toBe("expired");
    const [expiration] = await evenements("checkout.session.expired");
    expect(expiration.data.object.id).toBe(session.id);
  });
});
