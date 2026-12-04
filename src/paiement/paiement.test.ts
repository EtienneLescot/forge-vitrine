// Le paiement de bout en bout côté serveur : le SDK officiel de Stripe pointé sur le simulateur démarré
// dans le test, et une base PostgreSQL en mémoire (PGlite), migrée.
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db/client";
import { journalOperations, reservations } from "@/db/schema";
import { baseDeTest } from "@/db/test-db";
import { empreinte } from "@/reservation/demande-de-retenue";
import { retenir } from "@/reservation/retenue";
import { passer } from "@/reservation/tache-de-fond";
import { soumettrePaiement } from "../../outils/psp-simule/banc.mjs";
import { creerSimulateur } from "../../outils/psp-simule/simulateur.mjs";
import {
  ACOMPTE_CENTIMES,
  cleIdempotence,
  confirmerAuRetour,
  emettreJetonDAnnulation,
  fermerSessionsEchues,
  ouvrirSessionDePaiement,
  parametresDeSession,
  revenirSansPayer,
} from "./paiement";
import {
  clientStripe,
  prestataireStripe,
  type Prestataire,
} from "./prestataire";
import {
  referenceCourte,
  vueDeLaConfirmation,
  vueDeMaReservation,
} from "./vues";

const SITE = "https://atelier.example";
const A_13H07 = new Date("2027-03-09T13:07:00+01:00");
const A_13H22 = new Date("2027-03-09T13:22:00+01:00");
const JEUDI = new Date("2027-03-11T13:30:00.000Z");
const COOKIE = "c".repeat(43);
const CAMILLE = {
  prenom: "Camille",
  nom: "Roux",
  email: "camille.roux@example.com",
  telephone: "+33639981234",
};
/** Ce que Camille saisit sur la page du prestataire : jamais gardé par le site (D1). */
const CHEZ_LE_PRESTATAIRE = {
  email: "payeur.stripe@exemple.test",
  nom: "Camille Payeur",
};

type Instance = ReturnType<typeof creerSimulateur>;
let instance: Instance;
let base: string;
let port: number;
let db: Db;

function prestataire(
  reglages: { delaiMs?: number; reessais?: number; port?: number } = {},
): Prestataire {
  return prestataireStripe(
    clientStripe(
      {
        cleApi: "cle-simulee-demonstration",
        api: {
          host: "127.0.0.1",
          port: reglages.port ?? port,
          protocol: "http",
        },
        siteUrl: SITE,
      },
      reglages,
    ),
  );
}

const branche = (p: Prestataire = prestataire()) => ({
  prestataire: p,
  siteUrl: SITE,
});

async function piloter(chemin: string, corps: unknown) {
  const r = await fetch(`${base}/_simulateur/${chemin}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corps),
  });
  expect(r.status).toBeLessThan(300);
}

async function retenirCamille(creneau = JEUDI) {
  const issue = await retenir(
    db,
    {
      creneau,
      coordonnees: CAMILLE,
      accordMoinsDe24h: false,
      conditionsVersion: "2026-12-04",
      cookieHache: empreinte(COOKIE),
    },
    A_13H07,
  );
  if (issue.statut !== "retenue") throw new Error(issue.statut);
  return { reference: issue.reference, creneau, jusqua: issue.jusqua };
}

async function partirPayer(p: Prestataire = prestataire()) {
  const retenue = await retenirCamille();
  const issue = await ouvrirSessionDePaiement(db, branche(p), retenue, {
    maintenant: A_13H07,
    reel: new Date(),
  });
  if (issue.statut !== "ouverte") throw new Error(issue.statut);
  const [ligne] = await db
    .select()
    .from(reservations)
    .where(eq(reservations.id, retenue.reference));
  return { ...retenue, url: issue.url, sessionId: ligne.sessionPaiement ?? "" };
}

const payer = (sessionId: string, champs = {}) =>
  soumettrePaiement(base, sessionId, { ...CHEZ_LE_PRESTATAIRE, ...champs });

async function ligneDe(reference: string) {
  const [ligne] = await db
    .select()
    .from(reservations)
    .where(eq(reservations.id, reference));
  return ligne;
}

async function journalDe(reference: string) {
  return db
    .select()
    .from(journalOperations)
    .where(eq(journalOperations.reservation, reference))
    .orderBy(journalOperations.id);
}

/** Une requête reçue par le simulateur, telle que son pilotage la liste. */
type Requete = {
  methode: string;
  chemin: string;
  cle_idempotence: string | null;
  rejoue: boolean;
  /** Les paramètres en notation à crochets, dépliés par le simulateur. */
  parametres: Record<string, unknown>;
};

const sessionsCreees = (): Requete[] =>
  (instance.simulateur.etat.requetes as Requete[]).filter(
    (r) => r.methode === "POST" && r.chemin === "/v1/checkout/sessions",
  );

beforeEach(async () => {
  instance = creerSimulateur({ controles: true, journal: () => {} });
  ({ url: base, port } = await instance.ecouter(0));
  db = await baseDeTest();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await instance.fermer();
});

describe("ouvrir la session de paiement", () => {
  it("[paiement/une-seule-session-par-retenue-meme-rejouee] 20,00 € en euros fixés par le serveur, la référence, les adresses de SITE_URL, 31 minutes et la clé de la retenue", async () => {
    const avant = Math.floor(Date.now() / 1000);
    const { reference, url, sessionId } = await partirPayer();
    expect(url).toBe(`${base}/pay/${sessionId}`);
    const [requete] = sessionsCreees();
    expect(requete.cle_idempotence).toBe(cleIdempotence(reference));
    const p = requete.parametres;
    expect(p).toMatchObject({
      line_items: {
        0: {
          quantity: "1",
          price_data: {
            currency: "eur",
            unit_amount: "2000",
            product_data: {
              name: "Acompte de réservation · Révision complète, jeudi 11 mars 2027 à 14 h 30 · créneau retenu jusqu'à 13 h 22",
            },
          },
        },
      },
      mode: "payment",
      client_reference_id: reference,
      metadata: { reservation: reference },
      payment_intent_data: { metadata: { reservation: reference } },
      success_url: `${SITE}/reserver/confirmation?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${SITE}/reserver/paiement/retour?reference=${reference}`,
      locale: "fr",
      submit_type: "book",
    });
    const expiration = Number(p.expires_at);
    expect(expiration - avant).toBeGreaterThanOrEqual(31 * 60);
    expect(expiration - avant).toBeLessThan(31 * 60 + 5);
    // Aucune coordonnée ne part chez le prestataire.
    expect(JSON.stringify(p)).not.toMatch(/Camille|Roux|camille|33639981234/);
  });

  it("[paiement/une-seule-session-par-retenue-meme-rejouee] rejouée avec la même clé, la création rend la même session, et le prestataire n'en a qu'une", async () => {
    const retenue = await retenirCamille();
    const p = prestataire();
    const parametres = parametresDeSession(retenue, SITE, new Date());
    const cle = cleIdempotence(retenue.reference);
    const premiere = await p.ouvrir(parametres, cle);
    const seconde = await p.ouvrir(parametres, cle);
    expect(seconde.id).toBe(premiere.id);
    expect(instance.simulateur.etat.sessions.size).toBe(1);
    expect(sessionsCreees().map((r) => r.rejoue)).toEqual([false, true]);
  });

  it("[paiement/une-seule-session-par-retenue-meme-rejouee] une réponse trop lente : le SDK réessaie avec la même clé, et le client part payer la session déjà créée", async () => {
    await piloter("pannes", {
      mode: "lenteur",
      delai_ms: 1500,
      methode: "POST",
      chemin: "/v1/checkout/sessions",
    });
    const { url, sessionId } = await partirPayer(
      prestataire({ delaiMs: 400, reessais: 1 }),
    );
    expect(url).toContain(sessionId);
    expect(instance.simulateur.etat.sessions.size).toBe(1);
    const creations = sessionsCreees();
    expect(creations).toHaveLength(2);
    expect(new Set(creations.map((r) => r.cle_idempotence)).size).toBe(1);
  });
});

describe("le prestataire ne répond pas", () => {
  async function partirEnPanne(p: Prestataire | null) {
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});
    const retenue = await retenirCamille();
    const issue = await ouvrirSessionDePaiement(
      db,
      p ? branche(p) : null,
      retenue,
      { maintenant: A_13H07, reel: new Date() },
    );
    const ligne = await ligneDe(retenue.reference);
    const messages = journal.mock.calls.flat().join("\n");
    return { issue, ligne, messages, reference: retenue.reference };
  }

  function libere(r: Awaited<ReturnType<typeof partirEnPanne>>) {
    expect(r.issue).toEqual({ statut: "indisponible" });
    expect(r.ligne.etat).toBe("expiree");
    expect(r.ligne.sessionPaiement).toBeNull();
    expect(r.messages).toMatch(/créneau libéré/);
    expect(r.messages).not.toMatch(
      /camille|Camille|Roux|33639981234|cle-simulee/,
    );
  }

  it("[paiement/le-prestataire-ne-repond-pas] une erreur 500 : la retenue est libérée, avec son motif au journal", async () => {
    await piloter("pannes", { mode: "erreur", methode: "POST" });
    const r = await partirEnPanne(prestataire());
    libere(r);
    const [, expiration] = await journalDe(r.reference);
    expect([expiration.type, expiration.motif]).toEqual([
      "expiration",
      "paiement en ligne indisponible",
    ]);
  });

  it("[paiement/le-prestataire-ne-repond-pas] une 500 arrivée après la création : la session n'est jamais remise au client, la retenue est libérée", async () => {
    await piloter("pannes", {
      mode: "erreur",
      methode: "POST",
      executer: true,
    });
    const r = await partirEnPanne(prestataire());
    libere(r);
    // La session existe chez le prestataire, mais son adresse n'a jamais quitté le serveur.
    expect(instance.simulateur.etat.sessions.size).toBe(1);
  });

  it("[paiement/le-prestataire-ne-repond-pas] un délai dépassé sans réessai, une connexion refusée, un paiement non configuré : la retenue est libérée", async () => {
    await piloter("pannes", { mode: "lenteur", delai_ms: 1500 });
    libere(await partirEnPanne(prestataire({ delaiMs: 300, reessais: 0 })));
    await db.execute(sql`delete from reservations`);
    libere(await partirEnPanne(prestataire({ port: 1, reessais: 0 })));
    await db.execute(sql`delete from reservations`);
    libere(await partirEnPanne(null));
  });
});

describe("confirmer au retour du client", () => {
  it("[paiement/la-confirmation-ne-se-fie-pas-a-l-adresse] une session non payée, inconnue ou mal formée ne confirme rien", async () => {
    const { reference, sessionId } = await partirPayer();
    const p = prestataire();
    expect(await confirmerAuRetour(db, p, sessionId, A_13H07)).toEqual({
      statut: "en-attente",
      reference,
    });
    expect(await confirmerAuRetour(db, p, "cs_test_inconnue", A_13H07)).toEqual(
      { statut: "inconnue" },
    );
    expect(await confirmerAuRetour(db, p, "../admin", A_13H07)).toEqual({
      statut: "inconnue",
    });
    expect(await confirmerAuRetour(db, p, ["cs_x"], A_13H07)).toEqual({
      statut: "inconnue",
    });
    expect((await ligneDe(reference)).etat).toBe("retenue");
  });

  it("[paiement/la-confirmation-ne-se-fie-pas-a-l-adresse] le prestataire injoignable à la relecture : paiement en cours de confirmation", async () => {
    const { reference, sessionId } = await partirPayer();
    await payer(sessionId);
    const injoignable = prestataire({ port: 1, reessais: 0 });
    expect(
      await confirmerAuRetour(db, injoignable, sessionId, A_13H07),
    ).toEqual({ statut: "en-attente", reference });
    expect(await confirmerAuRetour(db, null, sessionId, A_13H07)).toEqual({
      statut: "en-attente",
      reference,
    });
    expect((await ligneDe(reference)).etat).toBe("retenue");
  });

  it("[paiement/un-paiement-d-un-autre-montant-ou-d-une-autre-devise-ne-confirme-rien] une session payée à 1 € ou en dollars ne confirme pas, et lève une alerte sans coordonnée", async () => {
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});
    const stripe = clientStripe({
      cleApi: "cle-simulee-demonstration",
      api: { host: "127.0.0.1", port, protocol: "http" },
      siteUrl: SITE,
    });
    for (const [montant, devise] of [
      [100, "eur"],
      [ACOMPTE_CENTIMES, "usd"],
    ] as const) {
      await db.execute(sql`delete from reservations`);
      const retenue = await retenirCamille();
      const parametres = parametresDeSession(retenue, SITE, new Date());
      const session = await stripe.checkout.sessions.create({
        ...parametres,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: devise,
              unit_amount: montant,
              product_data: { name: "Acompte" },
            },
          },
        ],
      });
      await db
        .update(reservations)
        .set({ sessionPaiement: session.id })
        .where(eq(reservations.id, retenue.reference));
      await payer(session.id);
      expect(
        await confirmerAuRetour(db, prestataire(), session.id, A_13H07),
      ).toEqual({ statut: "inattendue", reference: retenue.reference });
      expect((await ligneDe(retenue.reference)).etat).toBe("retenue");
    }
    const messages = journal.mock.calls.flat().join("\n");
    expect(messages).toMatch(/alerte.*montant, devise ou référence/);
    expect(messages).not.toMatch(/camille|Camille|payeur|Payeur/);
  });

  it("[paiement/recharger-la-confirmation-ne-la-repete-pas] payée avec 4242, rechargée deux fois en même temps puis une troisième : une confirmation, une ligne de journal, rien du payeur gardé", async () => {
    const { reference, sessionId } = await partirPayer();
    const paiement = await payer(sessionId);
    expect(paiement.status).toBe(303);
    expect(paiement.headers.get("location")).toBe(
      `${SITE}/reserver/confirmation?session_id=${sessionId}`,
    );
    const p = prestataire();
    const issues = await Promise.all([
      confirmerAuRetour(db, p, sessionId, A_13H07),
      confirmerAuRetour(db, p, sessionId, A_13H07),
    ]);
    issues.push(await confirmerAuRetour(db, p, sessionId, A_13H07));
    expect(issues).toEqual(
      Array.from({ length: 3 }, () => ({ statut: "confirmee", reference })),
    );
    const ligne = await ligneDe(reference);
    expect(ligne).toMatchObject({
      etat: "confirmee",
      acompteCentimes: 2000,
      acompteDevise: "eur",
      acomptePayeLe: A_13H07,
    });
    expect(ligne.paiement).toMatch(/^pi_/);
    const confirmations = (await journalDe(reference)).filter(
      (l) => l.type === "confirmation",
    );
    expect(confirmations).toHaveLength(1);
    expect(confirmations[0]).toMatchObject({
      montant: 2000,
      devise: "eur",
      referencesPrestataire: [sessionId, ligne.paiement],
      instant: A_13H07,
    });
    const tout = JSON.stringify(
      await db.execute(
        sql`select (select json_agg(r) from reservations r) as r, (select json_agg(j) from journal_operations j) as j`,
      ),
    );
    expect(tout).not.toContain(CHEZ_LE_PRESTATAIRE.email);
    expect(tout).not.toContain(CHEZ_LE_PRESTATAIRE.nom);
  });

  it("[paiement/la-confirmation-ne-se-fie-pas-a-l-adresse] une session payée qui porte la référence d'une autre réservation ne confirme rien, et lève une alerte", async () => {
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});
    const retenue = await retenirCamille();
    const autre = "00000000-0000-4000-8000-000000000000";
    const parametres = parametresDeSession(
      { ...retenue, reference: autre },
      SITE,
      new Date(),
    );
    const session = await clientStripe({
      cleApi: "cle-simulee-demonstration",
      api: { host: "127.0.0.1", port, protocol: "http" },
      siteUrl: SITE,
    }).checkout.sessions.create(parametres);
    await db
      .update(reservations)
      .set({ sessionPaiement: session.id })
      .where(eq(reservations.id, retenue.reference));
    await payer(session.id);
    expect(
      await confirmerAuRetour(db, prestataire(), session.id, A_13H07),
    ).toEqual({ statut: "inattendue", reference: retenue.reference });
    expect((await ligneDe(retenue.reference)).etat).toBe("retenue");
    expect(journal.mock.calls.flat().join("\n")).toMatch(
      /alerte.*ne correspond pas à la réservation/,
    );
  });

  it("[paiement/un-paiement-arrive-apres-la-reprise-du-creneau] payée après la fin de la retenue sur un créneau repris : jamais deux réservations sur un créneau, remboursée d'office, et la page le dit", async () => {
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});
    const { reference, sessionId } = await partirPayer();
    await payer(sessionId);
    // La retenue de Camille a pris fin et le créneau a été repris par un autre client.
    await db
      .update(reservations)
      .set({ etat: "expiree", etatDepuis: A_13H22 })
      .where(eq(reservations.id, reference));
    await retenir(
      db,
      {
        creneau: JEUDI,
        coordonnees: {
          ...CAMILLE,
          email: "hugo@example.com",
          telephone: "+33651228740",
        },
        accordMoinsDe24h: false,
        conditionsVersion: "2026-12-04",
        cookieHache: "autre",
      },
      A_13H22,
    );
    expect(
      await confirmerAuRetour(db, prestataire(), sessionId, A_13H22),
    ).toEqual({ statut: "trop-tard", reference });
    expect(
      await vueDeLaConfirmation(
        db,
        branche(),
        { sessionId, jetonCookie: COOKIE },
        A_13H22,
      ),
    ).toEqual({ type: "trop-tard" });
    const ligne = await ligneDe(reference);
    expect(ligne.etat).toBe("remboursement_en_cours");
    expect(ligne.remboursement).toMatch(/^re_/);
    expect(instance.simulateur.etat.remboursements.size).toBe(1);
    expect(journal.mock.calls.flat().join("\n")).toMatch(/créneau .* repris/);
  });
});

describe("fermer la session quand la retenue prend fin", () => {
  it("[paiement/revenir-sans-payer] revenu sans payer, la session est expirée chez le prestataire et la retenue se termine, motif au journal", async () => {
    const { reference, sessionId } = await partirPayer();
    const issue = await revenirSansPayer(
      db,
      prestataire(),
      reference,
      empreinte(COOKIE),
      A_13H07,
    );
    expect(issue).toEqual({ statut: "liberee", creneau: JEUDI });
    expect((await prestataire().lire(sessionId)).statut).toBe("expired");
    const ligne = await ligneDe(reference);
    expect([ligne.etat, ligne.sessionFermeeLe]).toEqual(["expiree", A_13H07]);
    const [, expiration] = await journalDe(reference);
    expect(expiration).toMatchObject({
      type: "expiration",
      motif: "retour sans payer",
      referencesPrestataire: [sessionId],
      instant: A_13H07,
    });
  });

  it("[paiement/revenir-sans-payer] sans le cookie de la réservation, rien ne change ; payée dans un autre onglet, elle mène à la confirmation", async () => {
    const { reference, sessionId } = await partirPayer();
    for (const [ref, cookie] of [
      [reference, empreinte("autre")],
      [reference, null],
      ["pas-une-reference", empreinte(COOKIE)],
    ] as const) {
      expect(
        await revenirSansPayer(db, prestataire(), ref, cookie, A_13H07),
      ).toEqual({ statut: "ignore" });
    }
    expect((await ligneDe(reference)).etat).toBe("retenue");
    await payer(sessionId);
    expect(
      await revenirSansPayer(
        db,
        prestataire(),
        reference,
        empreinte(COOKIE),
        A_13H07,
      ),
    ).toEqual({ statut: "confirmee", sessionId });
    expect((await ligneDe(reference)).etat).toBe("confirmee");
    expect(
      await revenirSansPayer(
        db,
        prestataire(),
        reference,
        empreinte(COOKIE),
        A_13H07,
      ),
    ).toEqual({ statut: "confirmee", sessionId });
  });

  it("[paiement/la-retenue-se-termine-pendant-le-paiement] à 13 h 22, la tâche de fond expire la session chez le prestataire, puis la retenue", async () => {
    const { reference, sessionId } = await partirPayer();
    const reel = new Date();
    expect(
      await passer(
        db,
        "instance",
        { metier: new Date("2027-03-09T13:21:00+01:00"), reel },
        prestataire(),
      ),
    ).toMatchObject({ sessions: 0, expirees: 0 });
    expect(
      await passer(db, "instance", { metier: A_13H22, reel }, prestataire()),
    ).toMatchObject({ sessions: 1 });
    expect((await prestataire().lire(sessionId)).statut).toBe("expired");
    const ligne = await ligneDe(reference);
    expect(ligne.etat).toBe("expiree");
    expect(ligne.etatDepuis).toEqual(A_13H22);
    const [, expiration] = await journalDe(reference);
    expect(expiration.motif).toBe("retenue échue sans paiement");
    // Rejouée, la tâche ne refait rien.
    expect(await fermerSessionsEchues(db, prestataire(), A_13H22)).toBe(0);
  });

  it("[paiement/la-retenue-se-termine-pendant-le-paiement] payée au dernier moment, la session ne s'expire pas : la tâche confirme la réservation", async () => {
    const { reference, sessionId } = await partirPayer();
    await payer(sessionId);
    expect(await fermerSessionsEchues(db, prestataire(), A_13H22)).toBe(1);
    expect((await ligneDe(reference)).etat).toBe("confirmee");
  });

  it("[paiement/la-retenue-se-termine-pendant-le-paiement] le prestataire injoignable : le créneau est libéré quand même, et la session est fermée au passage suivant", async () => {
    const { reference, sessionId } = await partirPayer();
    const injoignable = prestataire({ port: 1, reessais: 0 });
    expect(await fermerSessionsEchues(db, injoignable, A_13H22)).toBe(1);
    let ligne = await ligneDe(reference);
    expect([ligne.etat, ligne.sessionFermeeLe]).toEqual(["expiree", null]);
    expect((await prestataire().lire(sessionId)).statut).toBe("open");
    expect(await fermerSessionsEchues(db, prestataire(), A_13H22)).toBe(1);
    ligne = await ligneDe(reference);
    expect(ligne.sessionFermeeLe).toEqual(A_13H22);
    expect((await prestataire().lire(sessionId)).statut).toBe("expired");
  });
});

describe("une session que le prestataire ne connaît plus", () => {
  it("[paiement/la-retenue-se-termine-pendant-le-paiement] compte pour fermée : la tâche de fond ne la réessaie pas sans fin", async () => {
    const { reference } = await partirPayer();
    await db
      .update(reservations)
      .set({ sessionPaiement: "cs_test_inconnue_du_prestataire" })
      .where(eq(reservations.id, reference));
    expect(await fermerSessionsEchues(db, prestataire(), A_13H22)).toBe(1);
    const ligne = await ligneDe(reference);
    expect([ligne.etat, ligne.sessionFermeeLe]).toEqual(["expiree", A_13H22]);
    expect(await fermerSessionsEchues(db, prestataire(), A_13H22)).toBe(0);
  });
});

describe("la page de confirmation et le lien d'annulation", () => {
  it("[paiement/l-adresse-de-retour-ne-devoile-rien-dans-un-autre-navigateur] la réservation et le lien au seul navigateur de la réservation, une seule fois", async () => {
    const { reference, sessionId } = await partirPayer();
    await payer(sessionId);
    const ailleurs = await vueDeLaConfirmation(
      db,
      branche(),
      { sessionId, jetonCookie: "a".repeat(43) },
      A_13H07,
    );
    expect(ailleurs).toEqual({ type: "ailleurs" });
    const sansCookie = await vueDeLaConfirmation(
      db,
      branche(),
      { sessionId, jetonCookie: undefined },
      A_13H07,
    );
    expect(sansCookie).toEqual({ type: "ailleurs" });

    const vue = await vueDeLaConfirmation(
      db,
      branche(),
      { sessionId, jetonCookie: COOKIE },
      A_13H07,
    );
    if (vue.type !== "confirmee") throw new Error(vue.type);
    expect(vue.reservation).toMatchObject({
      prenom: "Camille",
      referenceCourte: referenceCourte(reference),
      payeLe: "le 9 mars 2027 à 13 h 07",
    });
    expect(vue.reservation.creneau.limiteAnnulation).toBe(
      "mercredi 10 mars 2027 à 14 h 30",
    );
    const jeton = vue.lienAnnulation?.split("#")[1] ?? "";
    expect(vue.lienAnnulation).toBe(`${SITE}/annuler#${jeton}`);
    expect(jeton).toMatch(/^[\w-]{43}$/);
    const ligne = await ligneDe(reference);
    expect(ligne.jetonAnnulationHache).toBe(empreinte(jeton));

    const rechargee = await vueDeLaConfirmation(
      db,
      branche(),
      { sessionId, jetonCookie: COOKIE },
      A_13H07,
    );
    expect(rechargee).toMatchObject({
      type: "confirmee",
      lienAnnulation: null,
    });
    expect(
      await emettreJetonDAnnulation(db, reference, empreinte(COOKIE)),
    ).toBeNull();
  });

  it("[paiement/retrouver-sa-reservation-apres-avoir-ferme-l-onglet] « Ma réservation » retrouve la réservation confirmée à venir, au seul cookie de la réservation, sans réafficher le lien", async () => {
    const { sessionId } = await partirPayer();
    await payer(sessionId);
    await vueDeLaConfirmation(
      db,
      branche(),
      { sessionId, jetonCookie: COOKIE },
      A_13H07,
    );
    const vue = await vueDeMaReservation(db, branche(), COOKIE, A_13H07);
    expect(vue.confirmee?.reservation).toMatchObject({
      prenom: "Camille",
      payeLe: "le 9 mars 2027 à 13 h 07",
    });
    expect(vue.confirmee?.lienAnnulation).toBeNull();
    for (const autre of ["a".repeat(43), undefined, "x".repeat(101)]) {
      expect(await vueDeMaReservation(db, branche(), autre, A_13H07)).toEqual({
        confirmee: null,
        reprendre: null,
      });
    }
    // Passé le créneau, elle ne s'affiche plus.
    const apres = new Date("2027-03-11T16:00:00+01:00");
    expect(
      (await vueDeMaReservation(db, branche(), COOKIE, apres)).confirmee,
    ).toBeNull();
  });

  it("[paiement/retrouver-sa-reservation-apres-avoir-ferme-l-onglet] payée puis onglet fermé avant le retour : « Ma réservation » relit le paiement, confirme, et montre le lien une fois", async () => {
    const { reference, sessionId } = await partirPayer();
    await payer(sessionId);
    const vue = await vueDeMaReservation(db, branche(), COOKIE, A_13H07);
    expect((await ligneDe(reference)).etat).toBe("confirmee");
    expect(vue.confirmee?.lienAnnulation).toMatch(
      new RegExp(`^${SITE}/annuler#[\\w-]{43}$`),
    );
    expect(
      (await vueDeMaReservation(db, branche(), COOKIE, A_13H07)).confirmee
        ?.lienAnnulation,
    ).toBeNull();
  });

  it("[paiement/retrouver-sa-reservation-apres-avoir-ferme-l-onglet] quittée par « Précédent » sans payer : « Ma réservation » rend l'adresse de la session encore ouverte, pour reprendre le paiement", async () => {
    const { url } = await partirPayer();
    expect(await vueDeMaReservation(db, branche(), COOKIE, A_13H07)).toEqual({
      confirmee: null,
      reprendre: url,
    });
    // Le prestataire injoignable, rien à reprendre, rien de cassé.
    expect(
      await vueDeMaReservation(
        db,
        branche(prestataire({ port: 1, reessais: 0 })),
        COOKIE,
        A_13H07,
      ),
    ).toEqual({ confirmee: null, reprendre: null });
    // La retenue terminée, plus rien à reprendre.
    expect(
      (await vueDeMaReservation(db, branche(), COOKIE, A_13H22)).reprendre,
    ).toBeNull();
  });

  it("une session non payée : paiement en cours de confirmation, sur tout navigateur", async () => {
    const { sessionId } = await partirPayer();
    expect(
      await vueDeLaConfirmation(
        db,
        branche(),
        { sessionId, jetonCookie: COOKIE },
        A_13H07,
      ),
    ).toEqual({ type: "en-attente" });
  });

  it("la référence courte est stable, lisible et tirée de la référence opaque", () => {
    expect(referenceCourte("00000000-0000-4000-8000-000000000000")).toBe(
      "R-0000-00",
    );
    expect(referenceCourte("ffffffff-ffff-4fff-bfff-ffffffffffff")).toMatch(
      /^R-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{2}$/,
    );
  });
});
