// L'annulation par le client, côté serveur : le simulateur du prestataire est démarré dans le test et
// livre ses avis à l'application ; le SDK officiel de Stripe lui parle ; la base est un PostgreSQL en
// mémoire (PGlite). Nous sommes le mardi 9 mars 2027 : Camille Roux a réservé et payé le jeudi
// 11 mars à 14 h 30 ; elle annule, ou essaie d'annuler, le mercredi 10 mars.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db/client";
import { alertes, journalOperations, reservations } from "@/db/schema";
import { baseDeTest } from "@/db/test-db";
import { empreinte } from "@/reservation/demande-de-retenue";
import { LimiteDeDebit } from "@/reservation/limite-de-debit";
import { creneauxPris, retenir } from "@/reservation/retenue";
import { soumettrePaiement } from "../../outils/psp-simule/banc.mjs";
import { creerSimulateur } from "../../outils/psp-simule/simulateur.mjs";
import {
  annuler,
  traiterDemandeDAnnulation,
  voirAnnulation,
  type Designation,
  type VueDAnnulation,
} from "./annulation";
import { recevoirAvis } from "./avis";
import {
  confirmerAuRetour,
  emettreJetonDAnnulation,
  ouvrirSessionDePaiement,
} from "./paiement";
import {
  clientStripe,
  prestataireStripe,
  type Prestataire,
} from "./prestataire";
import { cleDeRemboursement } from "./remboursement";
import { passerVerification } from "./verification";
import { vueDeMaReservation } from "./vues";

const SECRET = "secret-avis-annulation-test";
const SITE = "https://atelier.example";
const JEUDI_14H30 = new Date("2027-03-11T14:30:00+01:00");
const JEUDI_15H30 = new Date("2027-03-11T15:30:00+01:00");
const A_13H07 = new Date("2027-03-09T13:07:00+01:00");
/** Le mercredi 10 mars 2027 à cette heure, à Paris. */
const le10 = (heure: string) => new Date(`2027-03-10T${heure}+01:00`);
const COOKIE_CAMILLE = "c".repeat(43);
const CAMILLE = {
  prenom: "Camille",
  nom: "Roux",
  email: "camille.roux@example.com",
  telephone: "+33639981234",
};
const HUGO = {
  prenom: "Hugo",
  nom: "Lefèvre",
  email: "hugo.lefevre@example.com",
  telephone: "+33651228740",
};

let db: Db;
let simulateur: ReturnType<typeof creerSimulateur>;
let port: number;
let base: string;
let recepteur: Server;
/** L'horloge des règles de l'application, que les avis reçus lisent aussi. */
let horloge = A_13H07;
let journalDuServeur: string[] = [];

const prestataire = (): Prestataire =>
  prestataireStripe(
    clientStripe(
      {
        cleApi: "cle-simulee-demonstration",
        api: { host: "127.0.0.1", port, protocol: "http" },
      },
      { reessais: 0 },
    ),
    SECRET,
  );

beforeEach(async () => {
  db = await baseDeTest();
  horloge = A_13H07;
  journalDuServeur = [];
  vi.spyOn(console, "error").mockImplementation((...m: unknown[]) => {
    journalDuServeur.push(m.join(" "));
  });
  // Les avis du simulateur arrivent au point d'entrée de l'application, corps brut et signature.
  recepteur = createServer((req, res) => {
    const morceaux: Buffer[] = [];
    req.on("data", (m: Buffer) => morceaux.push(m));
    req.on("end", () => {
      const signature = req.headers["stripe-signature"];
      void recevoirAvis(
        db,
        prestataire(),
        Buffer.concat(morceaux).toString("utf8"),
        typeof signature === "string" ? signature : null,
        { metier: horloge, reel: new Date() },
      ).then((reponse) => {
        res.writeHead(reponse.status);
        res.end();
      });
    });
  });
  await new Promise<void>((ok) => recepteur.listen(0, "127.0.0.1", ok));
  const { port: portRecepteur } = recepteur.address() as AddressInfo;
  simulateur = creerSimulateur({
    urlAvis: `http://127.0.0.1:${portRecepteur}/avis`,
    secretsAvis: [SECRET],
    controles: true,
    reessaiMs: 20,
    tentativesMax: 3,
    delaiRemboursementMs: 30,
    journal: () => {},
  });
  ({ port, url: base } = await simulateur.ecouter(0));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await simulateur.fermer();
  recepteur.closeAllConnections();
  await new Promise<void>((ok) => recepteur.close(() => ok()));
});

async function piloter(chemin: string, corps: unknown = {}) {
  const r = await fetch(`${base}/_simulateur/${chemin}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corps),
  });
  expect(r.status).toBeLessThan(300);
}

/** Les avis en route sont livrés, réessais compris ; un avis peut en appeler un autre. */
async function avisArrives() {
  for (let i = 0; i < 3; i++) {
    await simulateur.attendreAvis();
    await new Promise((ok) => setTimeout(ok, 50));
  }
}

/** Les demandes de remboursement reçues par le prestataire, avec leur clé d'idempotence. */
const demandesDeRemboursement = () =>
  (
    simulateur.simulateur.etat.requetes as {
      methode: string;
      chemin: string;
      cle_idempotence: string | null;
      parametres: Record<string, unknown>;
    }[]
  ).filter((q) => q.methode === "POST" && q.chemin === "/v1/refunds");

const remboursementsChezLePrestataire = () =>
  simulateur.simulateur.etat.remboursements.size;

/** Réserve et paie ce créneau le mardi à 13 h 07, puis rend le jeton du lien d'annulation montré. */
async function reserverEtPayer(
  qui = CAMILLE,
  creneau = JEUDI_14H30,
  cookie = COOKIE_CAMILLE,
) {
  const retenue = await retenir(
    db,
    {
      creneau,
      coordonnees: qui,
      accordMoinsDe24h: false,
      conditionsVersion: "2026-12-04",
      cookieHache: empreinte(cookie),
    },
    A_13H07,
  );
  if (retenue.statut !== "retenue") throw new Error(retenue.statut);
  const ouverte = await ouvrirSessionDePaiement(
    db,
    { prestataire: prestataire(), siteUrl: SITE },
    { reference: retenue.reference, creneau, jusqua: retenue.jusqua },
    { maintenant: A_13H07, reel: new Date() },
  );
  if (ouverte.statut !== "ouverte") throw new Error(ouverte.statut);
  const session = ouverte.url.split("/pay/")[1];
  await soumettrePaiement(base, session, {
    email: "payeur.stripe@exemple.test",
    nom: "Titulaire Simule",
  });
  await confirmerAuRetour(db, prestataire(), session, A_13H07);
  await avisArrives();
  const jeton = await emettreJetonDAnnulation(
    db,
    retenue.reference,
    empreinte(cookie),
  );
  if (!jeton) throw new Error("jeton non émis");
  return { reference: retenue.reference, jeton };
}

async function ligne(reference: string) {
  const [r] = await db
    .select()
    .from(reservations)
    .where(eq(reservations.id, reference));
  return r;
}

const typesAuJournal = async (reference: string) =>
  (
    await db
      .select({ type: journalOperations.type })
      .from(journalOperations)
      .where(eq(journalOperations.reservation, reference))
      .orderBy(journalOperations.id)
  ).map((l) => l.type);

const alertesDe = (type: string) =>
  db.select().from(alertes).where(eq(alertes.type, type));

const verifier = () =>
  passerVerification(
    db,
    "instance-a",
    { metier: horloge, reel: new Date() },
    prestataire(),
  );

const parLeLien = (jeton: string): Designation => ({ jeton });

describe("annuler au moins 24 h avant", () => {
  it("[annulation/annuler-la-veille-au-matin-et-etre-rembourse] le mercredi à 10 h 15, Camille annule : un remboursement de 20 € vers sa carte, le jeudi 14 h 30 de nouveau proposé, un journal sans coordonnée", async () => {
    const { reference, jeton } = await reserverEtPayer();
    horloge = le10("10:15:00");
    const vue = await voirAnnulation(db, parLeLien(jeton), horloge);
    expect(vue).toMatchObject({
      statut: "annulable",
      reservation: {
        prenom: "Camille",
        ilEst: "mercredi 10 mars 2027, 10 h 15",
        jusqua: "aujourd'hui, 14 h 30",
        creneau: { dateCourte: "jeudi 11 mars", heure: "14 h 30" },
      },
    });
    expect(vue).not.toHaveProperty("reservation.reference");

    const issue = await annuler(db, prestataire(), parLeLien(jeton), horloge);
    expect(issue).toEqual({
      statut: "annulee",
      annulation: expect.objectContaining({
        annuleeLe: "le mercredi 10 mars 2027 à 10 h 15",
        remboursement: "demande",
      }),
    });
    const r = await ligne(reference);
    expect([r.etat, r.motifRemboursement]).toEqual([
      "remboursement_en_cours",
      "annulation par le client",
    ]);
    // Le remboursement intégral, sur le paiement de la carte, avec la clé propre à cette annulation.
    const [demande] = demandesDeRemboursement();
    expect(demandesDeRemboursement()).toHaveLength(1);
    expect(demande.cle_idempotence).toBe(cleDeRemboursement(reference, 0));
    expect(demande.parametres).toMatchObject({
      payment_intent: r.paiement,
      amount: "2000",
    });
    // Le créneau est de nouveau proposé : Hugo peut le prendre aussitôt.
    const pris = await creneauxPris(
      db,
      le10("00:00:00"),
      new Date("2027-03-12T00:00:00+01:00"),
      horloge,
    );
    expect(pris.has(JEUDI_14H30.getTime())).toBe(false);
    const hugo = await retenir(
      db,
      {
        creneau: JEUDI_14H30,
        coordonnees: HUGO,
        accordMoinsDe24h: false,
        conditionsVersion: "2026-12-04",
        cookieHache: empreinte("h".repeat(43)),
      },
      horloge,
    );
    expect(hugo.statut).toBe("retenue");
    // Le prestataire confirme le remboursement par son avis.
    await avisArrives();
    expect((await ligne(reference)).etat).toBe("remboursee");
    expect(await typesAuJournal(reference)).toEqual([
      "retenue",
      "confirmation",
      "annulation",
      "demande de remboursement",
      "remboursement",
    ]);
    const [annulation] = await db
      .select()
      .from(journalOperations)
      .where(eq(journalOperations.type, "annulation"));
    expect(annulation).toMatchObject({
      instant: horloge,
      motif: "annulation par le client",
      referencesPrestataire: [r.paiement],
      montant: null,
    });
    const tout = JSON.stringify([
      await db.select().from(journalOperations),
      await db.select().from(alertes),
      journalDuServeur,
    ]);
    expect(tout).not.toMatch(
      /Camille|Roux|camille|0639|\+336|payeur|Titulaire/,
    );
  });

  it("[annulation/annuler-a-24-h-pile] [annulation/refuser-l-annulation-a-moins-de-24-h] à 14 h 30 min 01 s la veille, c'est refusé sans rien demander ; à 14 h 30 précises, c'est remboursé", async () => {
    const { reference, jeton } = await reserverEtPayer();
    // 23 h 59 min 59 s avant le rendez-vous : refusé, rien ne change.
    const tard = le10("14:30:01");
    expect(await voirAnnulation(db, parLeLien(jeton), tard)).toMatchObject({
      statut: "trop-tard",
      reservation: { jusqua: "aujourd'hui, 14 h 30" },
    });
    expect(
      await annuler(db, prestataire(), parLeLien(jeton), tard),
    ).toMatchObject({ statut: "trop-tard" });
    const uneMillisecondeDeTrop = new Date(le10("14:30:00").getTime() + 1);
    expect(
      await annuler(db, prestataire(), parLeLien(jeton), uneMillisecondeDeTrop),
    ).toMatchObject({ statut: "trop-tard" });
    expect((await ligne(reference)).etat).toBe("confirmee");
    expect(demandesDeRemboursement()).toHaveLength(0);
    // 24 h pile : accepté et remboursé.
    horloge = le10("14:30:00");
    expect(
      await annuler(db, prestataire(), parLeLien(jeton), horloge),
    ).toMatchObject({ statut: "annulee" });
    await avisArrives();
    expect((await ligne(reference)).etat).toBe("remboursee");
    expect(remboursementsChezLePrestataire()).toBe(1);
  });
});

describe("un geste explicite, une seule fois", () => {
  it("[annulation/ouvrir-le-lien-n-annule-rien] voir la réservation, par le lien ou par le cookie, autant de fois qu'on veut, ne change rien", async () => {
    const { reference, jeton } = await reserverEtPayer();
    const avant = await typesAuJournal(reference);
    horloge = le10("10:15:00");
    for (let i = 0; i < 3; i++) {
      await voirAnnulation(db, parLeLien(jeton), horloge);
      await voirAnnulation(
        db,
        { cookieHache: empreinte(COOKIE_CAMILLE) },
        horloge,
      );
    }
    const r = await ligne(reference);
    expect(r.etat).toBe("confirmee");
    expect(r.jetonAnnulationHache).toBe(empreinte(jeton));
    expect(await typesAuJournal(reference)).toEqual(avant);
    expect(demandesDeRemboursement()).toHaveLength(0);
  });

  it("[annulation/un-double-clic-ne-rembourse-qu-une-fois] cinq demandes simultanées par le lien et une par « Ma réservation » : une seule annulation, un seul remboursement de 20 €", async () => {
    const { reference, jeton } = await reserverEtPayer();
    horloge = le10("10:15:00");
    const issues = await Promise.all([
      ...Array.from({ length: 5 }, () =>
        annuler(db, prestataire(), parLeLien(jeton), horloge),
      ),
      annuler(
        db,
        prestataire(),
        { cookieHache: empreinte(COOKIE_CAMILLE), reference },
        horloge,
      ),
    ]);
    const statuts = issues.map((i: VueDAnnulation) => i.statut);
    expect(statuts.filter((s) => s === "annulee")).toHaveLength(1);
    expect(statuts.filter((s) => s === "inconnue")).toHaveLength(5);
    await avisArrives();
    expect(demandesDeRemboursement()).toHaveLength(1);
    expect(remboursementsChezLePrestataire()).toBe(1);
    expect(
      (await typesAuJournal(reference)).filter((t) => t === "annulation"),
    ).toHaveLength(1);
    expect((await ligne(reference)).etat).toBe("remboursee");
  });
});

describe("un lien personnel, qui meurt", () => {
  it("[annulation/un-lien-invente] [annulation/un-lien-deja-utilise-ou-echu] inventé, mal formé, déjà utilisé ou échu : la même réponse, sans rien d'une réservation", async () => {
    const camille = await reserverEtPayer();
    const hugo = await reserverEtPayer(HUGO, JEUDI_15H30, "h".repeat(43));
    horloge = le10("10:15:00");
    await annuler(db, prestataire(), parLeLien(camille.jeton), horloge);
    // Le jeton est mort : son empreinte est effacée dans la même mise à jour.
    expect((await ligne(camille.reference)).jetonAnnulationHache).toBeNull();
    const envoyer = async (corps: Record<string, unknown>, instant: Date) => {
      const reponse = await traiterDemandeDAnnulation(
        new Request("http://atelier.example/api/annulation", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://atelier.example",
            host: "atelier.example",
          },
          body: JSON.stringify(corps),
        }),
        {
          db,
          prestataire: prestataire(),
          maintenant: instant,
          limite: new LimiteDeDebit(100, 60_000),
          proxysDeConfiance: 1,
        },
      );
      return { status: reponse.status, corps: await reponse.text() };
    };
    const inventee = await envoyer(
      { geste: "voir", jeton: "Zx".repeat(21) + "Q" },
      horloge,
    );
    expect(inventee).toEqual({
      status: 404,
      corps: JSON.stringify({ statut: "inconnue" }),
    });
    for (const [corps, instant] of [
      [{ geste: "voir", jeton: "abc" }, horloge],
      [{ geste: "voir", jeton: camille.jeton }, horloge],
      [{ geste: "annuler", jeton: camille.jeton }, horloge],
      // Au début du créneau de Hugo, son lien est échu ; une milliseconde avant, il valait encore.
      [{ geste: "voir", jeton: hugo.jeton }, JEUDI_15H30],
      [{ geste: "annuler", jeton: hugo.jeton }, JEUDI_15H30],
    ] as const) {
      expect(await envoyer(corps, instant)).toEqual(inventee);
    }
    const veille = new Date(JEUDI_15H30.getTime() - 1);
    expect(
      (await envoyer({ geste: "voir", jeton: hugo.jeton }, veille)).corps,
    ).toContain('"statut":"trop-tard"');
    expect((await ligne(hugo.reference)).etat).toBe("confirmee");
    expect(demandesDeRemboursement()).toHaveLength(1);
  });
});

describe("annuler depuis « Ma réservation »", () => {
  it("[annulation/annuler-depuis-ma-reservation] le cookie de réservation et la référence affichée annulent, puis « Ma réservation » affiche l'annulation et son remboursement", async () => {
    const { reference } = await reserverEtPayer();
    horloge = le10("10:15:00");
    const parLeCookie = { cookieHache: empreinte(COOKIE_CAMILLE) };
    const vue = await voirAnnulation(db, parLeCookie, horloge);
    expect(vue).toMatchObject({
      statut: "annulable",
      reservation: { reference, prenom: "Camille" },
    });
    // Sans la référence affichée, ou avec un autre cookie, rien n'est annulé.
    expect(await annuler(db, prestataire(), parLeCookie, horloge)).toEqual({
      statut: "inconnue",
    });
    expect(
      await annuler(
        db,
        prestataire(),
        { cookieHache: empreinte("x".repeat(43)), reference },
        horloge,
      ),
    ).toEqual({ statut: "inconnue" });
    expect((await ligne(reference)).etat).toBe("confirmee");
    expect(
      await annuler(db, prestataire(), { ...parLeCookie, reference }, horloge),
    ).toMatchObject({ statut: "annulee" });
    const apres = await vueDeMaReservation(db, null, COOKIE_CAMILLE, horloge);
    expect(apres.confirmee).toBeNull();
    expect(apres.nonConfirmee).toEqual({
      type: "annulee",
      annulation: expect.objectContaining({
        annuleeLe: "le mercredi 10 mars 2027 à 10 h 15",
        remboursement: "demande",
      }),
    });
    // Rouverte sur ce navigateur, la page d'annulation retrouve l'annulation ; remboursée ensuite.
    await avisArrives();
    expect(await voirAnnulation(db, parLeCookie, horloge)).toMatchObject({
      statut: "annulee",
      annulation: { remboursement: "effectue" },
    });
  });
});

describe("les suites du remboursement", () => {
  it("[annulation/un-remboursement-en-attente-chez-le-prestataire] le solde ne couvre pas le remboursement : « en cours » pour Camille, puis à 7 jours l'alerte de recharger le solde, jamais de rembourser autrement", async () => {
    await piloter("remboursements/prochain", { issue: "en_attente" });
    const { reference, jeton } = await reserverEtPayer();
    horloge = le10("10:15:00");
    expect(
      await annuler(db, prestataire(), parLeLien(jeton), horloge),
    ).toMatchObject({
      statut: "annulee",
      annulation: { remboursement: "demande" },
    });
    await avisArrives();
    const r = await ligne(reference);
    expect([r.etat, r.remboursement?.startsWith("re_")]).toEqual([
      "remboursement_en_cours",
      true,
    ]);
    const vue = await vueDeMaReservation(db, null, COOKIE_CAMILLE, horloge);
    expect(vue.nonConfirmee).toMatchObject({
      type: "annulee",
      annulation: { remboursement: "demande" },
    });
    // Six jours plus tard, rien ; au-delà de 7 jours, une alerte, une seule fois.
    horloge = new Date("2027-03-16T10:15:00+01:00");
    await verifier();
    expect(await alertesDe("remboursement-en-attente")).toHaveLength(0);
    horloge = new Date("2027-03-17T10:16:00+01:00");
    await verifier();
    await verifier();
    const [alerte] = await alertesDe("remboursement-en-attente");
    expect(await alertesDe("remboursement-en-attente")).toHaveLength(1);
    expect(alerte).toMatchObject({
      destinataires: ["Claire", "opérateur"],
      reservation: reference,
      referencesPrestataire: [r.remboursement],
    });
    expect(alerte.geste).toContain("Recharger le solde");
    expect(alerte.geste).toContain("Ne jamais rembourser autrement");
    expect(remboursementsChezLePrestataire()).toBe(1);
    expect((await ligne(reference)).etat).toBe("remboursement_en_cours");
  });

  it("[annulation/un-remboursement-qui-echoue] accepté le mercredi 10 mars, annoncé en échec le samedi 20 mars, carte expirée : « remboursement en échec » et l'alerte de rembourser autrement, sans second remboursement", async () => {
    const { reference, jeton } = await reserverEtPayer();
    horloge = le10("10:15:00");
    await annuler(db, prestataire(), parLeLien(jeton), horloge);
    await avisArrives();
    const r = await ligne(reference);
    expect(r.etat).toBe("remboursee");
    horloge = new Date("2027-03-20T09:00:00+01:00");
    await piloter(`remboursements/${r.remboursement}/statut`, {
      status: "failed",
      failure_reason: "expired_or_canceled_card",
    });
    await avisArrives();
    const apres = await ligne(reference);
    expect([apres.etat, apres.remboursementEchecMotif]).toEqual([
      "remboursement_echec",
      "expired_or_canceled_card",
    ]);
    const [alerte] = await alertesDe("remboursement-en-echec");
    expect(alerte).toMatchObject({
      destinataires: ["Claire", "opérateur"],
      reservation: reference,
    });
    expect(alerte.geste).toContain("Rembourser le client par un autre moyen");
    await verifier();
    expect(remboursementsChezLePrestataire()).toBe(1);
    expect(demandesDeRemboursement()).toHaveLength(1);
    const vue = await vueDeMaReservation(db, null, COOKIE_CAMILLE, horloge);
    expect(vue.nonConfirmee).toMatchObject({
      type: "annulee",
      annulation: { remboursement: "echec" },
    });
  });

  it("[annulation/une-reponse-incertaine-du-prestataire] le prestataire répond 500 après avoir enregistré le remboursement : l'annulation tient, la vérification le retrouve et n'en crée pas un second", async () => {
    const { reference, jeton } = await reserverEtPayer();
    await piloter("pannes", {
      mode: "erreur",
      methode: "POST",
      chemin: "/v1/refunds",
      executer: true,
    });
    horloge = le10("10:15:00");
    expect(
      await annuler(db, prestataire(), parLeLien(jeton), horloge),
    ).toMatchObject({
      statut: "annulee",
      annulation: { remboursement: "demande" },
    });
    let r = await ligne(reference);
    expect([r.etat, r.remboursement, r.remboursementEssai]).toEqual([
      "remboursement_en_cours",
      null,
      1,
    ]);
    expect(remboursementsChezLePrestataire()).toBe(1);
    expect(journalDuServeur.join("\n")).toContain(
      "remboursement à relancer par la vérification",
    );
    await verifier();
    await avisArrives();
    r = await ligne(reference);
    expect(r.remboursement).toMatch(/^re_/);
    expect(r.etat).toBe("remboursee");
    expect(remboursementsChezLePrestataire()).toBe(1);
    // Une seule création : la vérification a relu la liste avant de redemander.
    expect(demandesDeRemboursement()).toHaveLength(1);
  });
});

describe("le point d'entrée de l'annulation", () => {
  const requete = (
    corps: unknown,
    entetes: Record<string, string> = {},
  ): Request =>
    new Request("http://atelier.example/api/annulation", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://atelier.example",
        host: "atelier.example",
        ...entetes,
      },
      body: typeof corps === "string" ? corps : JSON.stringify(corps),
    });
  const dependances = (
    reglages: { prestataire?: Prestataire | null; limite?: LimiteDeDebit } = {},
  ) => ({
    db,
    prestataire:
      reglages.prestataire === undefined ? prestataire() : reglages.prestataire,
    maintenant: le10("10:15:00"),
    limite: reglages.limite ?? new LimiteDeDebit(100, 60_000),
    proxysDeConfiance: 1,
  });

  it("refuse une autre origine, un débit trop fort, une demande mal formée ; sans prestataire, n'annule rien", async () => {
    const { reference, jeton } = await reserverEtPayer();
    const autreSite = await traiterDemandeDAnnulation(
      requete({ geste: "annuler", jeton }, { origin: "https://autre.example" }),
      dependances(),
    );
    expect(autreSite.status).toBe(403);
    const limite = new LimiteDeDebit(1, 60_000);
    await traiterDemandeDAnnulation(
      requete({ geste: "voir", jeton }),
      dependances({ limite }),
    );
    const deTrop = await traiterDemandeDAnnulation(
      requete({ geste: "voir", jeton }),
      dependances({ limite }),
    );
    expect(deTrop.status).toBe(429);
    for (const corps of [
      "pas du json",
      { geste: "supprimer", jeton },
      { geste: "voir", jeton: 42 },
    ]) {
      const r = await traiterDemandeDAnnulation(requete(corps), dependances());
      expect(r.status).toBe(400);
    }
    const sansPrestataire = await traiterDemandeDAnnulation(
      requete({ geste: "annuler", jeton }),
      dependances({ prestataire: null }),
    );
    expect(sansPrestataire.status).toBe(503);
    expect((await ligne(reference)).etat).toBe("confirmee");
    const voir = await traiterDemandeDAnnulation(
      requete({ geste: "voir", jeton }),
      dependances(),
    );
    expect(voir.status).toBe(200);
    expect(voir.headers.get("cache-control")).toBe("no-store");
  });

  it("par le cookie : sans cookie ou avec une référence mal formée, rien ; avec, la référence est rendue puis exigée", async () => {
    const { reference } = await reserverEtPayer();
    const cookie = { cookie: `reservation=${COOKIE_CAMILLE}` };
    const sansCookie = await traiterDemandeDAnnulation(
      requete({ geste: "voir" }),
      dependances(),
    );
    expect(sansCookie.status).toBe(404);
    const malFormee = await traiterDemandeDAnnulation(
      requete({ geste: "annuler", reference: "pas-une-reference" }, cookie),
      dependances(),
    );
    expect(malFormee.status).toBe(404);
    const vue = await traiterDemandeDAnnulation(
      requete({ geste: "voir" }, cookie),
      dependances(),
    );
    expect(await vue.json()).toMatchObject({
      statut: "annulable",
      reservation: { reference },
    });
    const annulee = await traiterDemandeDAnnulation(
      requete({ geste: "annuler", reference }, cookie),
      dependances(),
    );
    expect(await annulee.json()).toMatchObject({ statut: "annulee" });
  });

  it("la base qui ne répond pas : 503, sans détail de la demande au journal", async () => {
    const enPanne = {
      select: () => {
        throw Object.assign(new Error("base"), { cause: { code: "57P01" } });
      },
    } as unknown as Db;
    const reponse = await traiterDemandeDAnnulation(
      requete({ geste: "voir", jeton: "k".repeat(43) }),
      { ...dependances(), db: enPanne },
    );
    expect(reponse.status).toBe(503);
    expect(journalDuServeur.join("\n")).toContain("code 57P01");
    expect(journalDuServeur.join("\n")).not.toContain("k".repeat(43));
  });
});
