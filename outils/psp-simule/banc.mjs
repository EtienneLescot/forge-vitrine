// Le banc d'essai des tests du simulateur : un simulateur, un récepteur d'avis et le SDK officiel
// `stripe` pointé dessus, comme l'application le sera. Les clés sont tirées au hasard à chaque essai.
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import Stripe from "stripe";
import { creerSimulateur } from "./simulateur.mjs";

/** Un récepteur d'avis : garde le corps brut et la signature, répond par les codes mis en file, 200 sinon. */
export async function demarrerRecepteur() {
  const recepteur = { recues: [], codes: [], surReception: () => {} };
  const serveur = createServer((req, res) => {
    const morceaux = [];
    req.on("data", (morceau) => morceaux.push(morceau));
    req.on("end", () => {
      const corps = Buffer.concat(morceaux).toString("utf8");
      recepteur.recues.push({
        corps,
        signature: req.headers["stripe-signature"],
        evenement: JSON.parse(corps),
      });
      recepteur.surReception();
      res.writeHead(recepteur.codes.shift() ?? 200);
      res.end();
    });
  });
  await new Promise((resoudre) => serveur.listen(0, "127.0.0.1", resoudre));
  recepteur.url = "http://127.0.0.1:" + serveur.address().port + "/avis";
  recepteur.fermer = () => {
    serveur.closeAllConnections();
    return new Promise((resoudre) => serveur.close(() => resoudre()));
  };
  return recepteur;
}

export async function demarrerBanc(options = {}) {
  const secret = randomBytes(16).toString("hex");
  const cle = "cle-demo-" + randomBytes(8).toString("hex");
  const temps = { decalage: 0 };
  const recepteur = await demarrerRecepteur();
  const instance = creerSimulateur({
    urlAvis: recepteur.url,
    secretsAvis: [secret],
    controles: true,
    reessaiMs: 10,
    tentativesMax: 4,
    delaiRemboursementMs: 20,
    horloge: () => Date.now() + temps.decalage,
    journal: () => {},
    ...options,
  });
  const { port, url } = await instance.ecouter(0);
  const stripe = new Stripe(cle, {
    host: "localhost",
    port,
    protocol: "http",
    maxNetworkRetries: 0,
  });
  return {
    base: url,
    cle,
    secret,
    temps,
    stripe,
    recepteur,
    instance,
    simulateur: instance.simulateur,
    /** Un appel brut à l'API, authentifié. */
    api(chemin, init = {}) {
      return fetch(url + chemin, {
        ...init,
        headers: { Authorization: "Bearer " + cle, ...init.headers },
      });
    },
    /** Une commande du pilotage ; rend le code et le corps JSON. */
    async piloter(chemin, corps) {
      const reponse = await fetch(url + "/_simulateur/" + chemin, {
        method: corps === undefined ? "GET" : "POST",
        headers: { "Content-Type": "application/json" },
        body: corps === undefined ? undefined : JSON.stringify(corps),
      });
      return { statut: reponse.status, corps: await reponse.json() };
    },
    async fermer() {
      await instance.fermer();
      await recepteur.fermer();
    },
  };
}

// Un instant fixé au chargement : deux appels à parametresSession() rendent les mêmes paramètres,
// ce qu'exige une clé d'idempotence rejouée.
const DEBUT = Math.floor(Date.now() / 1000);

/** Les paramètres de session que l'application enverra (ADR 0001), expirant 45 minutes après DEBUT. */
export function parametresSession() {
  return {
    mode: "payment",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "eur",
          unit_amount: 2000,
          product_data: { name: "Acompte de révision" },
        },
      },
    ],
    success_url:
      "http://localhost:3000/reservation/confirmee?session_id={CHECKOUT_SESSION_ID}",
    cancel_url: "http://localhost:3000/reservation/abandon",
    client_reference_id: "retenue-42",
    metadata: { retenue: "retenue-42" },
    payment_intent_data: { metadata: { retenue: "retenue-42" } },
    expires_at: DEBUT + 45 * 60,
    locale: "fr",
    submit_type: "book",
  };
}

/** Soumet le formulaire de la page de paiement simulée, sans suivre la redirection. */
export function soumettrePaiement(base, sessionId, champs = {}, etape = "") {
  const saisie = {
    email: "payeur.stripe@exemple.test",
    nom: "Camille Payeur",
    carte: "4242 4242 4242 4242",
    expiration: "12/40",
    cvc: "123",
    ...champs,
  };
  return fetch(base + "/pay/" + sessionId + etape, {
    method: "POST",
    redirect: "manual",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(saisie),
  });
}

/** Une session créée par le SDK puis payée avec la carte 4242 ; rend la session relue. */
export async function sessionPayee(banc) {
  const session =
    await banc.stripe.checkout.sessions.create(parametresSession());
  await soumettrePaiement(banc.base, session.id);
  return banc.stripe.checkout.sessions.retrieve(session.id);
}

/** Attend qu'une condition devienne vraie, au plus `delai` millisecondes. */
export async function attendreQue(condition, delai = 3000) {
  const fin = Date.now() + delai;
  while (!(await condition())) {
    if (Date.now() > fin)
      throw new Error("Condition non atteinte dans le délai.");
    await new Promise((resoudre) => setTimeout(resoudre, 10));
  }
}

/** Les types des avis reçus, dans l'ordre d'arrivée. */
export function typesRecus(banc) {
  return banc.recepteur.recues.map((r) => r.evenement.type);
}
