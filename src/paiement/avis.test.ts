// Les avis du prestataire, de bout en bout côté serveur : le simulateur, démarré dans le test, signe
// et livre ses avis à un récepteur qui appelle le point d'entrée de l'application ; le SDK officiel de
// Stripe vérifie les signatures et relit la vérité ; la base est un PostgreSQL en mémoire (PGlite).
// Chaque cas est joué par le pilotage du simulateur : perdre, retenir, rejouer, vieillir, falsifier.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db/client";
import {
  alertes,
  avisTraites,
  baux,
  journalOperations,
  MOTIFS_DE_REMBOURSEMENT,
  reservations,
} from "@/db/schema";
import { verifierSante } from "@/db/sante";
import { baseDeTest } from "@/db/test-db";
import { empreinte } from "@/reservation/demande-de-retenue";
import { creneauxPris, retenir } from "@/reservation/retenue";
import { soumettrePaiement } from "../../outils/psp-simule/banc.mjs";
import { creerSimulateur } from "../../outils/psp-simule/simulateur.mjs";
import { oublierLesRefus, recevoirAvis } from "./avis";
import {
  confirmerAuRetour,
  ouvrirSessionDePaiement,
  parametresDeSession,
} from "./paiement";
import {
  clientStripe,
  PrestataireIndisponible,
  prestataireStripe,
  type Prestataire,
} from "./prestataire";
import { cleDeRemboursement, demanderRemboursement } from "./remboursement";
import { ISSUES, passerVerification, VERIFICATION } from "./verification";
import { vueDeMaReservation } from "./vues";

const SECRET = "secret-avis-de-test";
const SITE = "https://atelier.example";
const JEUDI_14H30 = new Date("2027-03-11T13:30:00.000Z");
const SAMEDI_MIDI = new Date("2027-03-13T11:00:00.000Z");
/** Le mardi 9 mars 2027 à cette heure, à Paris. */
const le9 = (heure: string) => new Date(`2027-03-09T${heure}:00+01:00`);

type Client = {
  prenom: string;
  nom: string;
  email: string;
  telephone: string;
  cookie: string;
};
const CAMILLE: Client = {
  prenom: "Camille",
  nom: "Roux",
  email: "camille.roux@example.com",
  telephone: "+33639981234",
  cookie: "c".repeat(43),
};
const HUGO: Client = {
  prenom: "Hugo",
  nom: "Lefèvre",
  email: "hugo.lefevre@example.com",
  telephone: "+33651228740",
  cookie: "h".repeat(43),
};

type Instance = ReturnType<typeof creerSimulateur>;
let instance: Instance;
let base: string;
let port: number;
let urlAvis: string;
let recepteur: Server;
let db: Db;
/** L'horloge des règles de l'application ; celle du simulateur, réelle, peut être décalée. */
let horloge = le9("13:07");
const decalage = { ms: 0 };
let journalDuServeur: string[] = [];

function prestataire(
  reglages: { port?: number; reessais?: number } = {},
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
      },
      { reessais: reglages.reessais ?? 1 },
    ),
    SECRET,
  );
}

beforeEach(async () => {
  db = await baseDeTest();
  oublierLesRefus();
  horloge = le9("13:07");
  decalage.ms = 0;
  journalDuServeur = [];
  vi.spyOn(console, "error").mockImplementation((...m: unknown[]) => {
    journalDuServeur.push(m.join(" "));
  });
  // Le récepteur appelle le point d'entrée des avis de l'application, corps brut et signature compris.
  recepteur = createServer((req, res) => {
    const morceaux: Buffer[] = [];
    req.on("data", (m: Buffer) => morceaux.push(m));
    req.on("end", () => {
      void recevoirAvis(
        db,
        prestataire(),
        Buffer.concat(morceaux).toString("utf8"),
        (req.headers["stripe-signature"] as string | undefined) ?? null,
        { metier: horloge, reel: new Date() },
      ).then(async (reponse) => {
        res.writeHead(reponse.status);
        res.end(await reponse.text());
      });
    });
  });
  await new Promise<void>((ok) => recepteur.listen(0, "127.0.0.1", ok));
  urlAvis = `http://127.0.0.1:${(recepteur.address() as AddressInfo).port}/api/paiement/avis`;
  instance = creerSimulateur({
    urlAvis,
    secretsAvis: [SECRET],
    controles: true,
    reessaiMs: 20,
    tentativesMax: 3,
    delaiRemboursementMs: 30,
    horloge: () => Date.now() + decalage.ms,
    journal: () => {},
  });
  ({ url: base, port } = await instance.ecouter(0));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await instance.fermer();
  recepteur.closeAllConnections();
  await new Promise<void>((ok) => recepteur.close(() => ok()));
});

/** Une commande du pilotage du simulateur ; rend son corps JSON. */
async function piloter(chemin: string, corps: unknown = {}) {
  const r = await fetch(`${base}/_simulateur/${chemin}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corps),
  });
  const reponse = (await r.json()) as Record<string, unknown>;
  expect(r.status, JSON.stringify(reponse)).toBeLessThan(300);
  return reponse;
}

/** Attend la fin des livraisons d'avis en cours, réessais compris, deux fois : un avis en appelle d'autres. */
async function avisLivres() {
  await instance.attendreAvis();
  await new Promise((ok) => setTimeout(ok, 60));
  await instance.attendreAvis();
}

type Livraison = { evenement: string; type: string; statut: number };
const livraisons = () =>
  instance.simulateur.livreur.livraisons as unknown as Livraison[];

/** Le client retient un créneau et part payer : la session est ouverte chez le prestataire. */
async function partirPayer(
  qui: Client,
  creneau = JEUDI_14H30,
  instant = le9("13:07"),
) {
  const { cookie, ...coordonnees } = qui;
  const retenue = await retenir(
    db,
    {
      creneau,
      coordonnees,
      accordMoinsDe24h: false,
      conditionsVersion: "2026-12-04",
      cookieHache: empreinte(cookie),
    },
    instant,
  );
  if (retenue.statut !== "retenue") throw new Error(retenue.statut);
  const ouverte = await ouvrirSessionDePaiement(
    db,
    { prestataire: prestataire(), siteUrl: SITE },
    { reference: retenue.reference, creneau, jusqua: retenue.jusqua },
    { maintenant: instant, reel: new Date() },
  );
  if (ouverte.statut !== "ouverte") throw new Error(ouverte.statut);
  return {
    reference: retenue.reference,
    sessionId: ouverte.url.split("/pay/")[1],
  };
}

/** Le client paie sur la page du prestataire, puis ferme son navigateur : il ne revient pas sur le site. */
const payerSansRevenir = (sessionId: string) =>
  soumettrePaiement(base, sessionId, {
    email: "payeur.stripe@exemple.test",
    nom: "Titulaire Simule",
  });

async function ligne(reference: string) {
  const [r] = await db
    .select()
    .from(reservations)
    .where(eq(reservations.id, reference));
  return r;
}

const journal = (reference: string) =>
  db
    .select()
    .from(journalOperations)
    .where(eq(journalOperations.reservation, reference))
    .orderBy(journalOperations.id);

const alertesDe = (type: string) =>
  db.select().from(alertes).where(eq(alertes.type, type));

/** Envoie au point d'entrée un avis fabriqué, signé avec ce secret à cet horodatage. */
async function envoyerAvisFabrique(
  evenement: Record<string, unknown>,
  secret: string,
) {
  const corps = JSON.stringify(evenement);
  const signature = clientStripe({
    cleApi: "cle-simulee-demonstration",
    api: null,
  }).webhooks.generateTestHeaderString({ payload: corps, secret });
  return fetch(urlAvis, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Stripe-Signature": signature,
    },
    body: corps,
  });
}

/** Camille paie le samedi à midi au dernier moment : sa retenue expire, Hugo prend le créneau et paie. */
async function paiementTardifDeCamille() {
  const camille = await partirPayer(CAMILLE, SAMEDI_MIDI);
  await piloter("avis/retenir", { type: "checkout.session.completed" });
  await payerSansRevenir(camille.sessionId);
  horloge = le9("13:23");
  const hugo = await partirPayer(HUGO, SAMEDI_MIDI, horloge);
  await payerSansRevenir(hugo.sessionId);
  await avisLivres();
  expect((await ligne(hugo.reference)).etat).toBe("confirmee");
  expect((await ligne(camille.reference)).etat).toBe("expiree");
  horloge = le9("13:24");
  return { camille, hugo };
}

const verifier = (titulaire = "instance-a", reel = new Date()) =>
  passerVerification(db, titulaire, { metier: horloge, reel }, prestataire());

describe("confirmer sur l'avis signé du prestataire", () => {
  it("[paiement/confirmee-sans-revenir-sur-le-site] payée puis navigateur fermé : l'avis signé confirme la réservation, le créneau n'est plus proposé, « Ma réservation » l'affiche", async () => {
    const { reference, sessionId } = await partirPayer(CAMILLE);
    await payerSansRevenir(sessionId);
    await avisLivres();
    const r = await ligne(reference);
    expect(r.etat).toBe("confirmee");
    expect([r.acompteCentimes, r.acompteDevise]).toEqual([2000, "eur"]);
    const [traite] = await db.select().from(avisTraites);
    expect(traite).toMatchObject({
      type: "checkout.session.completed",
      source: "avis",
      reservation: reference,
      effet: "confirmée",
    });
    const pris = await creneauxPris(
      db,
      le9("00:00"),
      new Date("2027-03-14T00:00:00Z"),
      le9("13:30"),
    );
    expect(pris.has(JEUDI_14H30.getTime())).toBe(true);
    const vue = await vueDeMaReservation(
      db,
      { prestataire: prestataire(), siteUrl: SITE },
      CAMILLE.cookie,
      le9("13:30"),
    );
    expect(vue.confirmee?.reservation.prenom).toBe("Camille");
    // Ce que le payeur a saisi chez le prestataire n'est gardé nulle part (M22).
    const tout = JSON.stringify(
      await Promise.all([
        db.select().from(reservations),
        db.select().from(avisTraites),
        db.select().from(journalOperations),
        db.select().from(alertes),
      ]),
    );
    expect(tout + journalDuServeur.join("\n")).not.toMatch(
      /payeur\.stripe|Titulaire Simule/,
    );
  });
});

describe("refuser un avis faux, trop ancien ou rejoué", () => {
  it("[paiement/refuser-un-avis-falsifie] un « paiement réussi » fabriqué, signé avec un mauvais secret, est refusé : la retenue de Hugo reste en attente", async () => {
    const hugo = await partirPayer(HUGO, SAMEDI_MIDI);
    const faux = {
      id: "evt_fabrique_1",
      object: "event",
      type: "checkout.session.completed",
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: hugo.sessionId,
          object: "checkout.session",
          status: "complete",
          payment_status: "paid",
          amount_total: 2000,
          currency: "eur",
          client_reference_id: hugo.reference,
          payment_intent: "pi_fabrique",
        },
      },
    };
    const reponse = await envoyerAvisFabrique(faux, "un-autre-secret");
    expect(reponse.status).toBe(400);
    expect((await ligne(hugo.reference)).etat).toBe("retenue");
    expect(await db.select().from(avisTraites)).toEqual([]);
    expect((await journal(hugo.reference)).map((l) => l.type)).toEqual([
      "retenue",
    ]);
    // Même bien signé, un avis n'est qu'un signal : la session relue n'est pas payée (M1).
    const bienSigne = await envoyerAvisFabrique(
      { ...faux, id: "evt_fabrique_2" },
      SECRET,
    );
    expect(bienSigne.status).toBe(200);
    expect((await ligne(hugo.reference)).etat).toBe("retenue");
    const [traite] = await db.select().from(avisTraites);
    expect(traite.effet).toBe("sans effet : session non payée");
  });

  it("[paiement/refuser-un-avis-falsifie] livré par le simulateur avec un mauvais secret, chaque tentative est refusée sans rien changer ; au-delà de 3 refus en une heure, une alerte", async () => {
    await piloter("avis/mauvais-secret", {
      type: "checkout.session.completed",
    });
    const { reference, sessionId } = await partirPayer(CAMILLE);
    await payerSansRevenir(sessionId);
    await avisLivres();
    const tentatives = livraisons().filter(
      (l) => l.type === "checkout.session.completed",
    );
    expect(tentatives.map((l) => l.statut)).toEqual([400, 400, 400]);
    expect((await ligne(reference)).etat).toBe("retenue");
    expect(await alertesDe("avis-refuses")).toEqual([]);
    const refus = await envoyerAvisFabrique({ id: "evt_x" }, "faux");
    expect(refus.status).toBe(400);
    const [alerte] = await alertesDe("avis-refuses");
    expect(alerte.destinataires).toEqual(["opérateur"]);
    await envoyerAvisFabrique({ id: "evt_y" }, "faux");
    expect(await alertesDe("avis-refuses")).toHaveLength(1);
    expect(journalDuServeur.join("\n")).toMatch(/Avis du prestataire refusé/);
  });

  it("[paiement/un-avis-recu-deux-fois] traité à 13 h 07, le même avis renvoyé à 13 h 09, puis deux fois en même temps, ne change rien : un seul acompte de 20 € au journal", async () => {
    const { reference, sessionId } = await partirPayer(CAMILLE);
    await payerSansRevenir(sessionId);
    await avisLivres();
    const [traite] = await db.select().from(avisTraites);
    horloge = le9("13:09");
    const renvoi = await piloter(`avis/${traite.id}/renvoyer`);
    expect(renvoi.statut).toBe(200);
    const ensemble = await Promise.all([
      piloter(`avis/${traite.id}/renvoyer`),
      piloter(`avis/${traite.id}/renvoyer`),
    ]);
    expect(ensemble.map((r) => r.statut)).toEqual([200, 200]);
    expect((await ligne(reference)).etat).toBe("confirmee");
    const acomptes = (await journal(reference)).filter(
      (l) => l.montant === 2000,
    );
    expect(acomptes).toHaveLength(1);
    expect(acomptes[0]).toMatchObject({ type: "confirmation", devise: "eur" });
    expect(await db.select().from(avisTraites)).toHaveLength(1);
  });

  it("[paiement/un-avis-trop-ancien] capturé à 13 h 07 et renvoyé tel quel à 13 h 15, ou vieilli de 8 minutes, l'avis est refusé", async () => {
    // L'avis est capturé 8 minutes avant l'heure réelle du serveur : à « 13 h 07 ».
    decalage.ms = -8 * 60_000;
    await piloter("avis/perdre", { type: "checkout.session.completed" });
    const { reference, sessionId } = await partirPayer(CAMILLE);
    await payerSansRevenir(sessionId);
    await avisLivres();
    const [perdu] = livraisons();
    // À « 13 h 15 », il est renvoyé tel quel, avec la signature de son horodatage d'origine.
    decalage.ms = 0;
    const tel = await piloter(`avis/${perdu.evenement}/renvoyer`, {
      horodatage: "origine",
    });
    expect(tel.statut).toBe(400);
    const vieilli = await piloter(`avis/${perdu.evenement}/renvoyer`, {
      age_secondes: 480,
    });
    expect(vieilli.statut).toBe(400);
    expect((await ligne(reference)).etat).toBe("retenue");
    expect(await db.select().from(avisTraites)).toEqual([]);
  });
});

describe("l'ordre des avis", () => {
  it("[paiement/des-avis-dans-le-desordre] annulée et remboursée le mercredi 10 mars, la réservation le reste quand l'avis de paiement du 9 mars, retenu, arrive après", async () => {
    await piloter("avis/retenir", { type: "checkout.session.completed" });
    const { reference, sessionId } = await partirPayer(CAMILLE);
    await payerSansRevenir(sessionId);
    // Camille est revenue sur le site : la page de retour a confirmé, l'avis est toujours retenu.
    expect(
      await confirmerAuRetour(db, prestataire(), sessionId, le9("13:07")),
    ).toEqual({ statut: "confirmee", reference });
    // Le 10 mars à 10 h 16, elle annule et elle est remboursée : la transition que #17 fera.
    horloge = new Date("2027-03-10T10:16:00+01:00");
    await db
      .update(reservations)
      .set({
        etat: "remboursement_en_cours",
        etatDepuis: horloge,
        motifRemboursement: MOTIFS_DE_REMBOURSEMENT.annulationClient,
      })
      .where(eq(reservations.id, reference));
    await demanderRemboursement(db, prestataire(), reference, horloge);
    await avisLivres();
    expect((await ligne(reference)).etat).toBe("remboursee");
    // L'avis de paiement du 9 mars, retardé, arrive enfin.
    await piloter("avis/liberer");
    await avisLivres();
    const r = await ligne(reference);
    expect([r.etat, r.motifRemboursement]).toEqual([
      "remboursee",
      "annulation par le client",
    ]);
    const tardif = livraisons().find(
      (l) => l.type === "checkout.session.completed",
    );
    expect(tardif?.statut).toBe(200);
    const [trace] = await db
      .select()
      .from(avisTraites)
      .where(eq(avisTraites.id, tardif?.evenement ?? ""));
    expect(trace.effet).toBe("sans effet : la réservation a déjà avancé");
    expect((await journal(reference)).map((l) => l.type)).toEqual([
      "retenue",
      "confirmation",
      "annulation",
      "demande de remboursement",
      "remboursement",
    ]);
    // La base elle-même refuse le retour en arrière.
    await expect(
      db
        .update(reservations)
        .set({ etat: "confirmee" })
        .where(eq(reservations.id, reference)),
    ).rejects.toThrow();
  });
});

describe("rattraper un avis perdu", () => {
  it("[paiement/un-avis-perdu] l'avis jamais livré, la vérification qui passe à 13 h 12 confirme la réservation, une fois, et signale l'écart", async () => {
    await piloter("avis/perdre", { type: "checkout.session.completed" });
    const { reference, sessionId } = await partirPayer(CAMILLE);
    await payerSansRevenir(sessionId);
    await avisLivres();
    expect((await ligne(reference)).etat).toBe("retenue");
    horloge = le9("13:12");
    const passage = await verifier();
    expect(passage).toMatchObject({ tenu: true, issue: ISSUES.ok, ecarts: 1 });
    expect((await ligne(reference)).etat).toBe("confirmee");
    const [traite] = await db.select().from(avisTraites);
    expect(traite).toMatchObject({
      source: "verification",
      effet: "confirmée",
    });
    const [ecart] = await alertesDe("ecart");
    expect(ecart).toMatchObject({
      destinataires: ["opérateur"],
      reservation: reference,
    });
    // Rejouée, la vérification ne refait rien.
    expect(await verifier()).toMatchObject({ tenu: true, ecarts: 0 });
    expect(await alertesDe("ecart")).toHaveLength(1);
  });
});

describe("le paiement tardif", () => {
  it("[paiement/un-paiement-arrive-apres-la-reprise-du-creneau] confirmé à 13 h 24 par l'avis, la vérification et le retour en même temps : un seul remboursement de 20 €, Hugo reste confirmé, « Ma réservation » l'explique", async () => {
    const { camille, hugo } = await paiementTardifDeCamille();
    await Promise.all([
      piloter("avis/liberer"),
      verifier(),
      confirmerAuRetour(db, prestataire(), camille.sessionId, horloge),
    ]);
    await avisLivres();
    expect(instance.simulateur.etat.remboursements.size).toBe(1);
    const demandes = (
      instance.simulateur.etat.requetes as {
        methode: string;
        chemin: string;
        cle_idempotence: string | null;
      }[]
    ).filter((q) => q.methode === "POST" && q.chemin === "/v1/refunds");
    expect(new Set(demandes.map((q) => q.cle_idempotence))).toEqual(
      new Set([cleDeRemboursement(camille.reference, 0)]),
    );
    const r = await ligne(camille.reference);
    expect([r.etat, r.motifRemboursement]).toEqual([
      "remboursee",
      "paiement tardif",
    ]);
    expect((await ligne(hugo.reference)).etat).toBe("confirmee");
    const lignes = await journal(camille.reference);
    expect(lignes.map((l) => [l.type, l.montant])).toEqual([
      ["retenue", null],
      ["expiration", null],
      ["paiement tardif", 2000],
      ["demande de remboursement", 2000],
      ["remboursement", 2000],
    ]);
    expect(lignes[3].referencesPrestataire).toEqual([
      r.paiement,
      r.remboursement,
    ]);
    const vue = await vueDeMaReservation(
      db,
      { prestataire: prestataire(), siteUrl: SITE },
      CAMILLE.cookie,
      horloge,
    );
    expect(vue.nonConfirmee).toMatchObject({
      type: "paiement-tardif",
      remboursement: "effectue",
      finDeRetenue: "13 h 22",
    });
  });

  it("[paiement/un-paiement-arrive-apres-la-reprise-du-creneau] une erreur 500 sur la demande de remboursement : rien n'est doublé, la vérification relit puis redemande avec une nouvelle clé", async () => {
    const { camille } = await paiementTardifDeCamille();
    await piloter("pannes", {
      mode: "erreur",
      methode: "POST",
      chemin: "/v1/refunds",
    });
    await piloter("avis/liberer");
    await avisLivres();
    let r = await ligne(camille.reference);
    expect([r.etat, r.remboursement, r.remboursementEssai]).toEqual([
      "remboursement_en_cours",
      null,
      1,
    ]);
    expect(instance.simulateur.etat.remboursements.size).toBe(0);
    await verifier();
    await avisLivres();
    r = await ligne(camille.reference);
    expect(r.etat).toBe("remboursee");
    expect(instance.simulateur.etat.remboursements.size).toBe(1);
  });

  it("[paiement/un-paiement-arrive-apres-la-reprise-du-creneau] une 500 arrivée après la création : la vérification retrouve le remboursement et n'en crée pas un second", async () => {
    const { camille } = await paiementTardifDeCamille();
    await piloter("pannes", {
      mode: "erreur",
      methode: "POST",
      chemin: "/v1/refunds",
      executer: true,
    });
    await piloter("avis/liberer");
    await avisLivres();
    await verifier();
    await avisLivres();
    expect(instance.simulateur.etat.remboursements.size).toBe(1);
    expect((await ligne(camille.reference)).etat).toBe("remboursee");
  });

  it("[paiement/un-remboursement-en-attente-puis-en-echec] en attente : alerte à 7 jours, une fois ; puis l'échec annoncé passe à « remboursement en échec », alerte Claire et l'opérateur, sans second remboursement", async () => {
    await piloter("remboursements/prochain", { issue: "en_attente" });
    const { camille } = await paiementTardifDeCamille();
    await piloter("avis/liberer");
    await avisLivres();
    let r = await ligne(camille.reference);
    expect(r.etat).toBe("remboursement_en_cours");
    expect(r.remboursement).toMatch(/^re_/);
    horloge = new Date("2027-03-17T13:30:00+01:00");
    await verifier();
    await verifier("instance-a");
    const [attente] = await alertesDe("remboursement-en-attente");
    expect(attente.destinataires).toEqual(["Claire", "opérateur"]);
    expect(await alertesDe("remboursement-en-attente")).toHaveLength(1);
    await piloter(`remboursements/${r.remboursement}/statut`, {
      status: "failed",
      failure_reason: "expired_or_canceled_card",
    });
    await avisLivres();
    r = await ligne(camille.reference);
    expect([r.etat, r.remboursementEchecMotif]).toEqual([
      "remboursement_echec",
      "expired_or_canceled_card",
    ]);
    const [echec] = await alertesDe("remboursement-en-echec");
    expect(echec).toMatchObject({
      destinataires: ["Claire", "opérateur"],
      reservation: camille.reference,
    });
    await verifier();
    expect(instance.simulateur.etat.remboursements.size).toBe(1);
    const vue = await vueDeMaReservation(db, null, CAMILLE.cookie, horloge);
    expect(vue.nonConfirmee).toMatchObject({ remboursement: "echec" });
  });

  it("[paiement/un-remboursement-en-attente-puis-en-echec] un remboursement réussi puis annoncé en échec passe de « remboursée » à « remboursement en échec »", async () => {
    const { camille } = await paiementTardifDeCamille();
    await piloter("avis/liberer");
    await avisLivres();
    const r = await ligne(camille.reference);
    expect(r.etat).toBe("remboursee");
    await piloter(`remboursements/${r.remboursement}/statut`, {
      status: "failed",
    });
    await avisLivres();
    expect((await ligne(camille.reference)).etat).toBe("remboursement_echec");
    expect(await alertesDe("remboursement-en-echec")).toHaveLength(1);
  });
});

describe("les alertes sur l'argent", () => {
  it("[paiement/un-montant-inattendu] un paiement de 1,00 € pour la réservation de Camille ne confirme rien, et alerte l'opérateur sans aucune coordonnée", async () => {
    const { cookie, ...coordonnees } = CAMILLE;
    const retenue = await retenir(
      db,
      {
        creneau: JEUDI_14H30,
        coordonnees,
        accordMoinsDe24h: false,
        conditionsVersion: "2026-12-04",
        cookieHache: empreinte(cookie),
      },
      horloge,
    );
    if (retenue.statut !== "retenue") throw new Error(retenue.statut);
    const parametres = parametresDeSession(
      {
        reference: retenue.reference,
        creneau: JEUDI_14H30,
        jusqua: retenue.jusqua,
      },
      SITE,
      new Date(),
    );
    const article = parametres.line_items?.[0];
    if (article?.price_data) article.price_data.unit_amount = 100;
    const session = await clientStripe({
      cleApi: "cle-simulee-demonstration",
      api: { host: "127.0.0.1", port, protocol: "http" },
    }).checkout.sessions.create(parametres);
    await db
      .update(reservations)
      .set({ sessionPaiement: session.id })
      .where(eq(reservations.id, retenue.reference));
    await payerSansRevenir(session.id);
    await avisLivres();
    expect((await ligne(retenue.reference)).etat).toBe("retenue");
    const [alerte] = await alertesDe("montant-inattendu");
    expect(alerte).toMatchObject({
      destinataires: ["opérateur"],
      reservation: retenue.reference,
    });
    expect(JSON.stringify(await db.select().from(alertes))).not.toMatch(
      /Camille|Roux|camille|33639981234|payeur/,
    );
    expect(journalDuServeur.find((l) => l.startsWith("ALERTE"))).toMatch(
      /"type":"montant-inattendu"/,
    );
  });

  it("[paiement/un-remboursement-que-le-site-n-a-pas-demande] un remboursement de 20 € fait depuis le tableau de bord alerte Claire et l'opérateur, et le jeudi 11 mars à 14 h 30 reste réservé", async () => {
    const { reference, sessionId } = await partirPayer(CAMILLE);
    await payerSansRevenir(sessionId);
    await avisLivres();
    const { paiement } = await ligne(reference);
    await piloter("remboursements", { payment_intent: paiement });
    await avisLivres();
    const r = await ligne(reference);
    expect([
      r.etat,
      r.tientLeCreneau,
      r.remboursementNonDemandeCentimes,
    ]).toEqual(["remboursement_non_demande", true, 2000]);
    const [alerte] = await alertesDe("remboursement-non-demande");
    expect(alerte).toMatchObject({
      destinataires: ["Claire", "opérateur"],
      reservation: reference,
    });
    const { cookie, ...coordonnees } = HUGO;
    const tentative = await retenir(
      db,
      {
        creneau: JEUDI_14H30,
        coordonnees,
        accordMoinsDe24h: false,
        conditionsVersion: "2026-12-04",
        cookieHache: empreinte(cookie),
      },
      le9("15:00"),
    );
    expect(tentative.statut).toBe("creneau-pris");
    const derniere = (await journal(reference)).at(-1);
    expect(derniere).toMatchObject({
      type: "remboursement non demandé",
      montant: 2000,
      devise: "eur",
    });
    const vue = await vueDeMaReservation(
      db,
      null,
      CAMILLE.cookie,
      le9("15:00"),
    );
    expect(vue.nonConfirmee).toMatchObject({ type: "en-verification" });
  });

  it("[paiement/une-contestation-apres-le-rendez-vous] le 2 avril, Hugo conteste son paiement du rendez-vous passé du 13 mars : « contestée », et une alerte à Claire", async () => {
    const hugo = await partirPayer(HUGO, SAMEDI_MIDI);
    await payerSansRevenir(hugo.sessionId);
    await avisLivres();
    const { paiement } = await ligne(hugo.reference);
    horloge = new Date("2027-04-02T10:00:00+02:00");
    await piloter("contestations", { payment_intent: paiement });
    await avisLivres();
    const r = await ligne(hugo.reference);
    expect([r.etat, r.contestationMotif]).toEqual(["contestee", "fraudulent"]);
    expect(r.contestation).toMatch(/^dp_/);
    const [alerte] = await alertesDe("contestation");
    expect(alerte).toMatchObject({
      destinataires: ["Claire"],
      reservation: hugo.reference,
    });
    expect(alerte.geste).toMatch(/Répondre à la contestation/);
    expect((await journal(hugo.reference)).at(-1)).toMatchObject({
      type: "contestation",
      montant: 2000,
      referencesPrestataire: [paiement, r.contestation],
    });
  });
});

describe("la vérification auprès du prestataire", () => {
  it("[exploitation/deux-verifications-en-meme-temps] deux instances au même instant : une seule passe ; figée, l'autre reprend à l'échéance du bail ; le repère reste en base", async () => {
    const { sessionId } = await partirPayer(CAMILLE);
    await payerSansRevenir(sessionId);
    await avisLivres();
    const reel = new Date();
    const passages = await Promise.all([
      verifier("instance-a", reel),
      verifier("instance-b", reel),
    ]);
    expect(passages.filter((p) => p.tenu)).toHaveLength(1);
    const [bail] = await db
      .select()
      .from(baux)
      .where(eq(baux.nom, VERIFICATION));
    const [evenement] = livraisons();
    const cree = instance.simulateur.etat.evenements.find(
      (e: { id: string }) => e.id === evenement.evenement,
    ) as unknown as { created: number };
    expect(bail.repere?.getTime()).toBe(cree.created * 1000);
    const tenante = passages[0].tenu ? "instance-a" : "instance-b";
    const autre = tenante === "instance-a" ? "instance-b" : "instance-a";
    expect(await verifier(autre, new Date(reel.getTime() + 60_000))).toEqual({
      tenu: false,
    });
    expect(
      await verifier(autre, new Date(reel.getTime() + 16 * 60_000)),
    ).toMatchObject({ tenu: true, issue: ISSUES.ok });
  });

  it("[exploitation/signaler-une-tache-de-fond-en-retard-sans-faire-tomber-le-site] en retard après 10 minutes, ou le prestataire en erreur : la santé reste « ok » et le signale ; l'alerte part au deuxième passage", async () => {
    const reel = new Date("2026-12-04T10:00:00Z");
    expect(await verifierSante(db, reel, false)).toMatchObject({
      statut: "ok",
      verification: { enRetard: true },
    });
    await verifier("instance-a", reel);
    expect(
      await verifierSante(db, new Date(reel.getTime() + 9 * 60_000), false),
    ).toMatchObject({ verification: { issue: "ok", enRetard: false } });
    expect(
      await verifierSante(db, new Date(reel.getTime() + 11 * 60_000), false),
    ).toMatchObject({ statut: "ok", verification: { enRetard: true } });
    const enPanne = prestataire({ port: 1, reessais: 0 });
    const passer = (minutes: number) =>
      passerVerification(
        db,
        "instance-a",
        { metier: horloge, reel: new Date(reel.getTime() + minutes * 60_000) },
        enPanne,
      );
    expect(await passer(12)).toMatchObject({ issue: ISSUES.prestataire });
    expect(await alertesDe("prestataire-en-erreur")).toEqual([]);
    await passer(17);
    expect(await alertesDe("prestataire-en-erreur")).toHaveLength(1);
    expect(
      await verifierSante(db, new Date(reel.getTime() + 18 * 60_000), false),
    ).toMatchObject({
      statut: "ok",
      verification: { issue: "prestataire en erreur", enRetard: false },
    });
  });

  it("[exploitation/signaler-une-tache-de-fond-en-retard-sans-faire-tomber-le-site] un refus 401 du prestataire alerte aussitôt l'opérateur ; une autre erreur est notée « erreur », pas « prestataire en erreur »", async () => {
    const refuse: Prestataire = {
      ...prestataire(),
      evenements: () =>
        Promise.reject(
          new PrestataireIndisponible("StripeAuthenticationError 401", 401),
        ),
    };
    await passerVerification(
      db,
      "instance-a",
      { metier: horloge, reel: new Date() },
      refuse,
    );
    expect(await alertesDe("refus-du-prestataire")).toHaveLength(1);
    const casse: Prestataire = {
      ...prestataire(),
      evenements: () => Promise.reject(new Error("autre")),
    };
    expect(
      await passerVerification(
        db,
        "instance-a",
        { metier: horloge, reel: new Date() },
        casse,
      ),
    ).toMatchObject({ issue: ISSUES.erreur });
    const [bail] = await db
      .select()
      .from(baux)
      .where(and(eq(baux.nom, VERIFICATION)));
    expect([bail.issue, bail.erreursDeSuite]).toEqual([ISSUES.erreur, 2]);
    expect(await alertesDe("verification-en-erreur")).toHaveLength(1);
  });
});

describe("la vérification dans le processus de l'application", () => {
  it("[exploitation/deux-verifications-en-meme-temps] démarre au lancement, se fait passer à la demande, et ne fait rien sans prestataire", async () => {
    const { demarrerVerification, verifierMaintenant } =
      await import("./verification");
    let branche: Prestataire | null = null;
    const minuterie = demarrerVerification(
      () => db,
      () => horloge,
      () => branche,
    );
    try {
      expect(await verifierMaintenant()).toBe(true);
      expect(await db.select().from(baux)).toEqual([]);
      branche = prestataire();
      expect(await verifierMaintenant()).toBe(true);
      const [bail] = await db
        .select()
        .from(baux)
        .where(eq(baux.nom, VERIFICATION));
      expect(bail.issue).toBe(ISSUES.ok);
    } finally {
      clearInterval(minuterie);
    }
  });
});

describe("ce que la relecture a trouvé", () => {
  it("[paiement/refuser-un-avis-falsifie] une rafale de faux avis : la mémoire reste bornée, et la base ne reçoit qu'une alerte par heure", async () => {
    const { refusEnMemoire } = await import("./avis");
    const insertions = vi.spyOn(db, "insert");
    for (let i = 0; i < 12; i++) {
      expect(
        (await envoyerAvisFabrique({ id: `evt_${i}` }, "faux")).status,
      ).toBe(400);
    }
    expect(refusEnMemoire()).toBeLessThanOrEqual(4);
    expect(insertions).toHaveBeenCalledTimes(1);
    expect(await alertesDe("avis-refuses")).toHaveLength(1);
  });

  it("[paiement/un-remboursement-que-le-site-n-a-pas-demande] l'avis du remboursement fait depuis le tableau de bord arrive avant celui du paiement : à la confirmation, Claire est quand même alertée", async () => {
    await piloter("avis/retenir", { type: "checkout.session.completed" });
    const { reference, sessionId } = await partirPayer(CAMILLE);
    await payerSansRevenir(sessionId);
    const paiement = (
      instance.simulateur.etat.sessions.get(sessionId) as {
        objet: { payment_intent: string };
      }
    ).objet.payment_intent;
    await piloter("remboursements", { payment_intent: paiement });
    await avisLivres();
    expect((await ligne(reference)).etat).toBe("retenue");
    expect(await alertesDe("ecart")).toHaveLength(1);
    await piloter("avis/liberer");
    await avisLivres();
    expect((await ligne(reference)).etat).toBe("remboursement_non_demande");
    const [alerte] = await alertesDe("remboursement-non-demande");
    expect(alerte.destinataires).toEqual(["Claire", "opérateur"]);
  });

  it("[paiement/un-paiement-arrive-apres-la-reprise-du-creneau] un remboursement partiel existe déjà : il n'est pas pris pour les 20 €, rien n'est doublé, et l'opérateur est alerté", async () => {
    const { camille } = await paiementTardifDeCamille();
    const paiement = (
      instance.simulateur.etat.sessions.get(camille.sessionId) as {
        objet: { payment_intent: string };
      }
    ).objet.payment_intent;
    await piloter("remboursements", { payment_intent: paiement, amount: 500 });
    await avisLivres();
    await piloter("avis/liberer");
    await avisLivres();
    await verifier();
    const r = await ligne(camille.reference);
    expect([r.etat, r.remboursement]).toEqual(["remboursement_en_cours", null]);
    expect(instance.simulateur.etat.remboursements.size).toBe(1);
    const partiel = (await alertesDe("ecart")).filter((a) =>
      a.cle.includes("remboursement-partiel"),
    );
    expect(partiel).toHaveLength(1);
    expect((await journal(camille.reference)).map((l) => l.type)).not.toContain(
      "remboursement",
    );
  });

  it("[paiement/un-avis-perdu] un événement qui échoue n'arrête pas la vérification : les suivants sont rattrapés, le repère l'attend, et il est repris au passage suivant", async () => {
    await piloter("avis/perdre", { type: "checkout.session.completed" });
    const camille = await partirPayer(CAMILLE);
    await payerSansRevenir(camille.sessionId);
    await piloter("avis/perdre", { type: "checkout.session.completed" });
    const hugo = await partirPayer(HUGO, SAMEDI_MIDI);
    await new Promise((ok) => setTimeout(ok, 1100));
    await payerSansRevenir(hugo.sessionId);
    await avisLivres();
    const reel = prestataire();
    const capricieux: Prestataire = {
      ...reel,
      lire: (id) =>
        id === camille.sessionId
          ? Promise.reject(new Error("session illisible"))
          : reel.lire(id),
    };
    const passer = (p: Prestataire) =>
      passerVerification(
        db,
        "instance-a",
        { metier: horloge, reel: new Date() },
        p,
      );
    expect(await passer(capricieux)).toMatchObject({
      issue: ISSUES.erreur,
      evenements: 2,
      ecarts: 1,
    });
    expect((await ligne(hugo.reference)).etat).toBe("confirmee");
    expect((await ligne(camille.reference)).etat).toBe("retenue");
    const evenementDeCamille = (
      instance.simulateur.etat.evenements as {
        created: number;
        data: { object: { id: string } };
      }[]
    ).find((e) => e.data.object.id === camille.sessionId);
    const [bail] = await db
      .select()
      .from(baux)
      .where(eq(baux.nom, VERIFICATION));
    expect(bail.repere?.getTime()).toBe(
      (evenementDeCamille?.created ?? 0) * 1000,
    );
    expect(await passer(reel)).toMatchObject({ issue: ISSUES.ok, ecarts: 1 });
    expect((await ligne(camille.reference)).etat).toBe("confirmee");
  });
});
