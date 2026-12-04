// Le simulateur de prestataire de paiement : un sous-ensemble à état de l'API v1 de Stripe
// (ADR 0001), sa page de paiement hébergée, ses avis signés et son pilotage pour les tests.
// Aucune dépendance : node:http, node:crypto et node:url seulement. L'état vit en mémoire.
import { createServer } from "node:http";
import { URL } from "node:url";
import { traiterApi } from "./api.mjs";
import { Livreur } from "./avis.mjs";
import {
  ErreurApi,
  envoyerJson,
  erreurInterne,
  genererId,
  introuvable,
  invalide,
} from "./commun.mjs";
import { traiterControle } from "./controles.mjs";
import { traiterPage } from "./page.mjs";

/** La version d'API du SDK `stripe` épinglé dans le projet ; réglable par PSP_SIMULE_VERSION_API. */
export const VERSION_API_PAR_DEFAUT = "2026-11-18.endive";

const TRENTE_JOURS = 30 * 86_400;
const STATUTS_QUI_COMPTENT = new Set([
  "pending",
  "succeeded",
  "requires_action",
]);

const PAR_DEFAUT = {
  urlAvis: undefined,
  secretsAvis: [],
  controles: false,
  cleApi: undefined,
  urlPublique: undefined,
  marchand: "La Bicyclerie Mirabelle",
  versionApi: VERSION_API_PAR_DEFAUT,
  reessaiMs: 1000,
  tentativesMax: 6,
  delaiReponseAvisMs: 10_000,
  delaiRemboursementMs: 2000,
  journal: (message) => console.log(message),
};

function etatVide() {
  return {
    sessions: new Map(),
    intentions: new Map(),
    charges: new Map(),
    remboursements: new Map(),
    contestations: new Map(),
    evenements: [],
    idempotence: new Map(),
    requetes: [],
    pannes: [],
    prochainRemboursement: null,
  };
}

export class Simulateur {
  constructor(options = {}) {
    this.options = { ...PAR_DEFAUT, ...options };
    this.horloge = options.horloge ?? Date.now;
    this.port = undefined;
    this.etat = etatVide();
    this.minuteries = new Set();
    // Les réponses retardées par une panne « lenteur » : elles survivent à la réinitialisation.
    this.reponsesEnAttente = new Set();
    this.livreur = new Livreur({
      url: this.options.urlAvis,
      secrets: this.options.secretsAvis,
      reessaiMs: this.options.reessaiMs,
      tentativesMax: this.options.tentativesMax,
      delaiReponseMs: this.options.delaiReponseAvisMs,
      horloge: this.horloge,
      journal: this.options.journal,
    });
  }

  secondes() {
    return Math.floor(this.horloge() / 1000);
  }

  urlPublique() {
    return this.options.urlPublique ?? `http://localhost:${this.port}`;
  }

  /** Exécute `action` dans `ms` millisecondes ; la minuterie meurt à la réinitialisation. */
  plusTard(ms, action) {
    const minuterie = setTimeout(() => {
      this.minuteries.delete(minuterie);
      action();
    }, ms);
    this.minuteries.add(minuterie);
  }

  emettre(type, objet) {
    const evenement = {
      id: genererId("evt_"),
      object: "event",
      api_version: this.options.versionApi,
      created: this.secondes(),
      data: { object: structuredClone(objet) },
      livemode: false,
      pending_webhooks: this.livreur.actif ? 1 : 0,
      request: { id: null, idempotency_key: null },
      type,
    };
    this.etat.evenements.push(evenement);
    this.livreur.planifier(evenement);
    return evenement;
  }

  /** Les événements gardés (30 jours), du plus récent au plus ancien. */
  evenementsRecents() {
    const limite = this.secondes() - TRENTE_JOURS;
    return this.etat.evenements.filter((e) => e.created >= limite).reverse();
  }

  // --- Sessions Checkout ---

  ajouterSession(objet, articles, metadataIntention) {
    const enregistrement = {
      objet,
      articles,
      metadataIntention,
      intention: null,
      defi: null,
    };
    this.etat.sessions.set(objet.id, enregistrement);
    return enregistrement;
  }

  /** La session, expirée au passage si son heure est venue ; 404 si elle n'existe pas. */
  session(id) {
    const enregistrement = this.etat.sessions.get(id);
    if (!enregistrement) throw introuvable("checkout.session", id);
    const { objet } = enregistrement;
    if (objet.status === "open" && objet.expires_at <= this.secondes()) {
      this.expirer(enregistrement);
    }
    return enregistrement;
  }

  balayer() {
    for (const id of this.etat.sessions.keys()) this.session(id);
  }

  /** Paiement et expiration sont atomiques : seul un des deux trouve la session ouverte. */
  expirer(enregistrement) {
    const { objet } = enregistrement;
    if (objet.status !== "open") return false;
    objet.status = "expired";
    objet.url = null;
    enregistrement.defi = null;
    this.emettre("checkout.session.expired", objet);
    return true;
  }

  #intentionPour(enregistrement) {
    if (enregistrement.intention) return enregistrement.intention;
    const { objet } = enregistrement;
    const intention = {
      id: genererId("pi_"),
      object: "payment_intent",
      amount: objet.amount_total,
      amount_received: 0,
      created: this.secondes(),
      currency: objet.currency,
      last_payment_error: null,
      latest_charge: null,
      livemode: false,
      metadata: { ...enregistrement.metadataIntention },
      payment_method_types: ["card"],
      status: "requires_payment_method",
    };
    this.etat.intentions.set(intention.id, intention);
    enregistrement.intention = intention;
    return intention;
  }

  payer(enregistrement, client) {
    const { objet } = enregistrement;
    if (objet.status !== "open") return false;
    const intention = this.#intentionPour(enregistrement);
    intention.status = "succeeded";
    intention.amount_received = intention.amount;
    intention.latest_charge = genererId("ch_");
    intention.last_payment_error = null;
    this.etat.charges.set(intention.latest_charge, intention.id);
    Object.assign(objet, {
      status: "complete",
      payment_status: "paid",
      payment_intent: intention.id,
      customer_details: {
        address: null,
        email: client.email,
        name: client.nom,
        phone: null,
        tax_exempt: "none",
        tax_ids: [],
      },
      url: null,
    });
    enregistrement.defi = null;
    this.emettre("checkout.session.completed", objet);
    return true;
  }

  /** Une carte refusée : la session reste ouverte, l'avis `payment_intent.payment_failed` part. */
  refuser(enregistrement, erreur) {
    const intention = this.#intentionPour(enregistrement);
    intention.status = "requires_payment_method";
    intention.last_payment_error = { type: "card_error", ...erreur };
    enregistrement.defi = null;
    this.emettre("payment_intent.payment_failed", intention);
  }

  // --- Paiements, remboursements, contestations ---

  intention(id, param = "payment_intent") {
    const intention = this.etat.intentions.get(id);
    if (!intention) throw introuvable("payment_intent", id, param);
    return intention;
  }

  intentionDeCharge(id) {
    const intentionId = this.etat.charges.get(id);
    if (!intentionId) throw introuvable("charge", id, "charge");
    return this.intention(intentionId);
  }

  remboursement(id) {
    const remboursement = this.etat.remboursements.get(id);
    if (!remboursement) throw introuvable("refund", id);
    return remboursement;
  }

  remboursementsDe(intentionId) {
    return [...this.etat.remboursements.values()]
      .filter((r) => r.payment_intent === intentionId)
      .reverse();
  }

  /** Ce qui reste à rembourser : un remboursement échoué ou annulé rend la somme disponible. */
  restant(intention) {
    let rembourse = 0;
    for (const r of this.remboursementsDe(intention.id)) {
      if (STATUTS_QUI_COMPTENT.has(r.status)) rembourse += r.amount;
    }
    return intention.amount_received - rembourse;
  }

  contestationOuverte(intention) {
    return [...this.etat.contestations.values()].some(
      (c) =>
        c.payment_intent === intention.id &&
        !["won", "lost"].includes(c.status),
    );
  }

  rembourser(intention, { montant, raison = null, metadata = {} }) {
    if (intention.status !== "succeeded") {
      throw invalide(
        `This PaymentIntent (${intention.id}) does not have a successful charge to refund.`,
        "payment_intent",
        "charge_not_refundable",
      );
    }
    if (this.contestationOuverte(intention)) {
      throw invalide(
        `Charge ${intention.latest_charge} has been disputed.`,
        undefined,
        "charge_disputed",
      );
    }
    const reste = this.restant(intention);
    if (reste <= 0) {
      throw invalide(
        `Charge ${intention.latest_charge} has already been refunded.`,
        undefined,
        "charge_already_refunded",
      );
    }
    const amount = montant ?? reste;
    if (amount <= 0)
      throw invalide(
        "Invalid positive integer",
        "amount",
        "parameter_invalid_integer",
      );
    if (amount > reste) {
      throw invalide(
        `Refund amount (${amount}) is greater than unrefunded amount on charge (${reste}).`,
        "amount",
        "amount_too_large",
      );
    }
    const remboursement = {
      id: genererId("re_"),
      object: "refund",
      amount,
      balance_transaction: null,
      charge: intention.latest_charge,
      created: this.secondes(),
      currency: intention.currency,
      metadata,
      payment_intent: intention.id,
      reason: raison,
      receipt_number: null,
      status: "pending",
    };
    this.etat.remboursements.set(remboursement.id, remboursement);
    this.emettre("refund.created", remboursement);
    this.#planifierIssue(remboursement);
    return remboursement;
  }

  #planifierIssue(remboursement) {
    const regle = this.etat.prochainRemboursement;
    this.etat.prochainRemboursement = null;
    if (regle?.issue === "en_attente") return;
    const statut = regle?.issue === "echec" ? "failed" : "succeeded";
    this.plusTard(this.options.delaiRemboursementMs, () => {
      if (remboursement.status === "pending") {
        this.changerStatutRemboursement(
          remboursement,
          statut,
          regle?.failure_reason,
        );
      }
    });
  }

  changerStatutRemboursement(remboursement, statut, motif) {
    remboursement.status = statut;
    if (statut === "failed") remboursement.failure_reason = motif ?? "declined";
    this.emettre("refund.updated", remboursement);
    if (statut === "failed") this.emettre("refund.failed", remboursement);
  }

  contester(intention, raison = "fraudulent") {
    if (intention.status !== "succeeded") {
      throw invalide(
        `PaymentIntent ${intention.id} has no successful charge to dispute.`,
        "payment_intent",
      );
    }
    const maintenant = this.secondes();
    const contestation = {
      id: genererId("dp_"),
      object: "dispute",
      amount: intention.amount_received,
      charge: intention.latest_charge,
      created: maintenant,
      currency: intention.currency,
      evidence_details: {
        due_by: maintenant + 7 * 86_400,
        has_evidence: false,
        past_due: false,
        submission_count: 0,
      },
      is_charge_refundable: false,
      livemode: false,
      metadata: {},
      payment_intent: intention.id,
      reason: raison,
      status: "needs_response",
    };
    this.etat.contestations.set(contestation.id, contestation);
    this.emettre("charge.dispute.created", contestation);
    for (const r of this.remboursementsDe(intention.id)) {
      if (r.status === "pending") {
        this.changerStatutRemboursement(
          r,
          "failed",
          "charge_for_pending_refund_disputed",
        );
      }
    }
    return contestation;
  }

  // --- Pilotage ---

  /** La prochaine panne qui vise cette requête, retirée de la file. */
  prendrePanne(methode, chemin) {
    const indice = this.etat.pannes.findIndex(
      (p) =>
        (!p.methode || p.methode === methode) &&
        (!p.chemin || chemin.startsWith(p.chemin)),
    );
    if (indice === -1) return undefined;
    return this.etat.pannes.splice(indice, 1)[0];
  }

  reinitialiser() {
    for (const minuterie of this.minuteries) clearTimeout(minuterie);
    this.minuteries.clear();
    this.livreur.reinitialiser();
    this.etat = etatVide();
  }
}

async function traiter(simulateur, req, res) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const chemin = url.pathname;
  try {
    if (chemin === "/sante" && req.method === "GET") {
      envoyerJson(res, 200, { statut: "ok" });
    } else if (chemin.startsWith("/v1/")) {
      await traiterApi(simulateur, req, res, url);
    } else if (chemin.startsWith("/pay/")) {
      await traiterPage(simulateur, req, res, url);
    } else if (
      simulateur.options.controles &&
      chemin.startsWith("/_simulateur/")
    ) {
      await traiterControle(simulateur, req, res, url);
    } else {
      throw new ErreurApi(
        404,
        "invalid_request_error",
        "Unrecognized request URL.",
      );
    }
  } catch (erreur) {
    if (erreur instanceof ErreurApi) {
      envoyerJson(res, erreur.statut, erreur.corps, erreur.entetes);
    } else {
      simulateur.options.journal(
        `Erreur interne du simulateur : ${erreur?.stack ?? erreur}`,
      );
      envoyerJson(res, 500, erreurInterne().corps);
    }
  }
}

/** Le simulateur et son serveur HTTP, prêt à écouter. */
export function creerSimulateur(options = {}) {
  const simulateur = new Simulateur(options);
  const serveur = createServer((req, res) => {
    void traiter(simulateur, req, res);
  });
  const balayage = setInterval(() => simulateur.balayer(), 1000);
  balayage.unref();
  return {
    simulateur,
    serveur,
    async ecouter(port = 0, hote = "127.0.0.1") {
      await new Promise((resoudre, rejeter) => {
        serveur.once("error", rejeter);
        serveur.listen(port, hote, () => {
          serveur.off("error", rejeter);
          resoudre();
        });
      });
      simulateur.port = serveur.address().port;
      return { port: simulateur.port, url: simulateur.urlPublique() };
    },
    attendreAvis: () => simulateur.livreur.attendre(),
    async fermer() {
      clearInterval(balayage);
      simulateur.reinitialiser();
      for (const minuterie of simulateur.reponsesEnAttente)
        clearTimeout(minuterie);
      serveur.closeAllConnections();
      await new Promise((resoudre) => serveur.close(() => resoudre()));
    },
  };
}

function entierEnv(valeur, defaut, nom) {
  if (valeur === undefined || valeur === "") return defaut;
  if (!/^\d{1,9}$/.test(valeur))
    throw new Error(`${nom} doit être un entier positif (lu : ${valeur}).`);
  return Number(valeur);
}

function urlHttp(valeur, nom) {
  let url;
  try {
    url = new URL(valeur);
  } catch {
    throw new Error(`${nom} n'est pas une adresse valide.`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`${nom} doit être une adresse http ou https.`);
  }
  return url.href;
}

/** La configuration lue dans les variables d'environnement. */
export function lireConfiguration(env = process.env) {
  const urlAvis = env.PSP_WEBHOOK_URL?.trim() || undefined;
  const secretsAvis = (env.PSP_SECRET_WEBHOOK ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (urlAvis && secretsAvis.length === 0) {
    throw new Error(
      "PSP_WEBHOOK_URL est réglée sans PSP_SECRET_WEBHOOK : les avis ne pourraient pas être signés.",
    );
  }
  return {
    port: entierEnv(env.PSP_SIMULE_PORT, 4010, "PSP_SIMULE_PORT"),
    hote: env.PSP_SIMULE_HOTE || "127.0.0.1",
    urlPublique: env.PSP_SIMULE_URL_PUBLIQUE
      ? urlHttp(env.PSP_SIMULE_URL_PUBLIQUE, "PSP_SIMULE_URL_PUBLIQUE").replace(
          /\/$/,
          "",
        )
      : undefined,
    urlAvis: urlAvis ? urlHttp(urlAvis, "PSP_WEBHOOK_URL") : undefined,
    secretsAvis,
    controles: env.PSP_SIMULE_CONTROLES === "1",
    cleApi: env.PSP_SIMULE_CLE_API || undefined,
    marchand: env.PSP_SIMULE_MARCHAND || PAR_DEFAUT.marchand,
    versionApi: env.PSP_SIMULE_VERSION_API || VERSION_API_PAR_DEFAUT,
    reessaiMs: entierEnv(
      env.PSP_SIMULE_REESSAI_MS,
      PAR_DEFAUT.reessaiMs,
      "PSP_SIMULE_REESSAI_MS",
    ),
    tentativesMax: entierEnv(
      env.PSP_SIMULE_TENTATIVES,
      PAR_DEFAUT.tentativesMax,
      "PSP_SIMULE_TENTATIVES",
    ),
    delaiRemboursementMs: entierEnv(
      env.PSP_SIMULE_DELAI_REMBOURSEMENT_MS,
      PAR_DEFAUT.delaiRemboursementMs,
      "PSP_SIMULE_DELAI_REMBOURSEMENT_MS",
    ),
  };
}
