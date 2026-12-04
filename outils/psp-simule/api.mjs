// Le sous-ensemble de l'API v1 de Stripe décrit par l'ADR 0001 : authentification, idempotence,
// sessions Checkout, remboursements et événements.
import {
  ErreurApi,
  decoderSegment,
  envoyerJson,
  erreurInterne,
  genererId,
  introuvable,
  invalide,
  lireCorps,
  manquant,
} from "./commun.mjs";
import {
  chaine,
  empreinte,
  entier,
  liste,
  lireParametres,
  metadonnees,
  objet,
  verifierConnus,
} from "./formulaire.mjs";

const TRENTE_MINUTES = 30 * 60;
const VINGT_QUATRE_HEURES = 24 * 3600;
const MONTANT_MINIMUM = 50;
const RAISONS_REMBOURSEMENT = [
  "duplicate",
  "fraudulent",
  "requested_by_customer",
];
const TYPES_SOUMISSION = ["auto", "book", "donate", "pay"];

function refuserExpand(p) {
  if (p.expand !== undefined) {
    throw invalide("The simulator does not support expand.", "expand");
  }
}

function urlDeRetour(valeur, param, requise) {
  const texte = chaine(valeur, param);
  if (texte === undefined || texte === "") {
    if (requise) throw manquant(param);
    return null;
  }
  let url;
  try {
    url = new URL(texte);
  } catch {
    throw invalide("Not a valid URL", param, "url_invalid");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw invalide("Not a valid URL", param, "url_invalid");
  }
  return texte;
}

function produit(prix, param) {
  const donnees = objet(prix.product_data, `${param}[product_data]`);
  if (donnees === undefined) throw manquant(`${param}[product_data]`);
  verifierConnus(donnees, ["name", "description"], `${param}[product_data]`);
  const nom = chaine(donnees.name, `${param}[product_data][name]`);
  if (!nom) throw manquant(`${param}[product_data][name]`);
  return {
    nom,
    description:
      chaine(donnees.description, `${param}[product_data][description]`) ??
      null,
  };
}

function article(brut, indice) {
  const param = `line_items[${indice}]`;
  const ligne = objet(brut, param);
  if (ligne === undefined) throw manquant(param);
  verifierConnus(ligne, ["price", "price_data", "quantity"], param);
  if (ligne.price !== undefined) {
    throw introuvable(
      "price",
      chaine(ligne.price, `${param}[price]`),
      `${param}[price]`,
    );
  }
  const quantite = entier(ligne.quantity, `${param}[quantity]`);
  if (quantite === undefined) throw manquant(`${param}[quantity]`);
  if (quantite < 1)
    throw invalide("Quantity must be at least 1.", `${param}[quantity]`);
  const prix = objet(ligne.price_data, `${param}[price_data]`);
  if (prix === undefined) throw manquant(`${param}[price_data]`);
  verifierConnus(
    prix,
    ["currency", "product_data", "unit_amount"],
    `${param}[price_data]`,
  );
  const devise = chaine(prix.currency, `${param}[price_data][currency]`);
  if (!devise) throw manquant(`${param}[price_data][currency]`);
  const montant = entier(prix.unit_amount, `${param}[price_data][unit_amount]`);
  if (montant === undefined)
    throw manquant(`${param}[price_data][unit_amount]`);
  if (montant < 0)
    throw invalide(
      "Invalid non-negative integer",
      `${param}[price_data][unit_amount]`,
    );
  return {
    ...produit(prix, `${param}[price_data]`),
    quantite,
    montantUnitaire: montant,
    devise: devise.toLowerCase(),
  };
}

function articles(valeur) {
  const lignes = liste(valeur, "line_items");
  if (lignes.length === 0) throw manquant("line_items");
  const resultat = lignes.map((ligne, indice) => article(ligne, indice));
  if (new Set(resultat.map((a) => a.devise)).size > 1) {
    throw invalide("All line items must use the same currency.", "line_items");
  }
  return resultat;
}

function expiration(valeur, maintenant) {
  const expiresAt = entier(valeur, "expires_at");
  if (expiresAt === undefined) return maintenant + VINGT_QUATRE_HEURES;
  if (
    expiresAt < maintenant + TRENTE_MINUTES ||
    expiresAt > maintenant + VINGT_QUATRE_HEURES
  ) {
    throw invalide(
      "The `expires_at` timestamp must be between 30 minutes and 24 hours from Checkout Session creation.",
      "expires_at",
    );
  }
  return expiresAt;
}

function optionsDePage(p) {
  const uiMode = chaine(p.ui_mode, "ui_mode");
  if (uiMode !== undefined && uiMode !== "hosted") {
    throw invalide("The simulator only supports ui_mode=hosted.", "ui_mode");
  }
  for (const type of liste(p.payment_method_types, "payment_method_types")) {
    if (type !== "card")
      throw invalide(
        "The simulator only supports card payments.",
        "payment_method_types",
      );
  }
  const submitType = chaine(p.submit_type, "submit_type") ?? "auto";
  if (!TYPES_SOUMISSION.includes(submitType))
    throw invalide("Invalid submit_type.", "submit_type");
  const locale = chaine(p.locale, "locale") ?? "auto";
  if (!/^(?:auto|[a-z]{2}(?:-[A-Z]{2})?)$/.test(locale))
    throw invalide("Invalid locale.", "locale");
  return { submitType, locale };
}

function intentionDeSession(p) {
  const donnees = objet(p.payment_intent_data, "payment_intent_data");
  if (donnees === undefined) return {};
  verifierConnus(donnees, ["description", "metadata"], "payment_intent_data");
  return metadonnees(donnees.metadata, "payment_intent_data[metadata]");
}

const PARAMS_SESSION = [
  "cancel_url",
  "client_reference_id",
  "customer_email",
  "expires_at",
  "line_items",
  "locale",
  "metadata",
  "mode",
  "payment_intent_data",
  "payment_method_types",
  "submit_type",
  "success_url",
  "ui_mode",
];

function creerSession(simulateur, p) {
  refuserExpand(p);
  verifierConnus(p, PARAMS_SESSION);
  const mode = chaine(p.mode, "mode");
  if (!mode) throw manquant("mode");
  if (mode !== "payment")
    throw invalide("The simulator only supports mode=payment.", "mode");
  const successUrl = urlDeRetour(p.success_url, "success_url", true);
  const cancelUrl = urlDeRetour(p.cancel_url, "cancel_url", false);
  const lignes = articles(p.line_items);
  const total = lignes.reduce(
    (somme, a) => somme + a.montantUnitaire * a.quantite,
    0,
  );
  if (total < MONTANT_MINIMUM) {
    throw invalide(
      "The Checkout Session's total amount due must add up to at least €0.50 eur",
      "line_items",
    );
  }
  const clientReference =
    chaine(p.client_reference_id, "client_reference_id") ?? null;
  if (clientReference && clientReference.length > 200) {
    throw invalide(
      "client_reference_id is too long (maximum 200).",
      "client_reference_id",
    );
  }
  const { submitType, locale } = optionsDePage(p);
  const metadataIntention = intentionDeSession(p);
  const maintenant = simulateur.secondes();
  const id = genererId("cs_test_", 58);
  const session = {
    id,
    object: "checkout.session",
    amount_subtotal: total,
    amount_total: total,
    cancel_url: cancelUrl,
    client_reference_id: clientReference,
    created: maintenant,
    currency: lignes[0].devise,
    customer_details: null,
    customer_email: chaine(p.customer_email, "customer_email") ?? null,
    expires_at: expiration(p.expires_at, maintenant),
    livemode: false,
    locale,
    metadata: metadonnees(p.metadata),
    mode,
    payment_intent: null,
    payment_method_types: ["card"],
    payment_status: "unpaid",
    status: "open",
    submit_type: submitType,
    success_url: successUrl,
    ui_mode: "hosted",
    url: `${simulateur.urlPublique()}/pay/${id}`,
  };
  simulateur.ajouterSession(session, lignes, metadataIntention);
  return session;
}

function lireSession(simulateur, p, id) {
  refuserExpand(p);
  verifierConnus(p, []);
  return simulateur.session(id).objet;
}

function expirerSession(simulateur, p, id) {
  refuserExpand(p);
  verifierConnus(p, []);
  const enregistrement = simulateur.session(id);
  const { status } = enregistrement.objet;
  if (!simulateur.expirer(enregistrement)) {
    throw invalide(
      `Only Checkout Sessions with a status in ["open"] can be expired. This Checkout Session has a status of "${status}".`,
    );
  }
  return enregistrement.objet;
}

function creerRemboursement(simulateur, p) {
  refuserExpand(p);
  verifierConnus(p, [
    "amount",
    "charge",
    "metadata",
    "payment_intent",
    "reason",
  ]);
  const intentionId = chaine(p.payment_intent, "payment_intent");
  const chargeId = chaine(p.charge, "charge");
  let intention;
  if (intentionId) intention = simulateur.intention(intentionId);
  else if (chargeId) intention = simulateur.intentionDeCharge(chargeId);
  else {
    throw invalide(
      "One of the following params should be provided for this request: charge or payment_intent.",
      "payment_intent",
    );
  }
  const raison = chaine(p.reason, "reason") ?? null;
  if (raison !== null && !RAISONS_REMBOURSEMENT.includes(raison))
    throw invalide("Invalid reason.", "reason");
  return simulateur.rembourser(intention, {
    montant: entier(p.amount, "amount"),
    raison,
    metadata: metadonnees(p.metadata),
  });
}

function lireRemboursement(simulateur, p, id) {
  refuserExpand(p);
  verifierConnus(p, []);
  return simulateur.remboursement(id);
}

/** Une page de liste au format de Stripe, par `limit`, `starting_after` et `ending_before`. */
export function paginer(elements, p, url) {
  const limite = entier(p.limit, "limit") ?? 10;
  if (limite < 1 || limite > 100)
    throw invalide("Invalid limit: must be between 1 and 100.", "limit");
  const apres = chaine(p.starting_after, "starting_after");
  const avant = chaine(p.ending_before, "ending_before");
  let debut = 0;
  let fin = elements.length;
  if (apres) {
    const indice = elements.findIndex((e) => e.id === apres);
    if (indice === -1) throw introuvable("object", apres, "starting_after");
    debut = indice + 1;
  } else if (avant) {
    const indice = elements.findIndex((e) => e.id === avant);
    if (indice === -1) throw introuvable("object", avant, "ending_before");
    fin = indice;
    debut = Math.max(0, fin - limite);
  }
  const data = elements.slice(debut, Math.min(fin, debut + limite));
  const hasMore = avant && !apres ? debut > 0 : debut + limite < fin;
  return { object: "list", data, has_more: hasMore, url };
}

function listerRemboursements(simulateur, p) {
  refuserExpand(p);
  verifierConnus(p, [
    "charge",
    "ending_before",
    "limit",
    "payment_intent",
    "starting_after",
  ]);
  const intentionId = chaine(p.payment_intent, "payment_intent");
  const chargeId = chaine(p.charge, "charge");
  let elements = [...simulateur.etat.remboursements.values()].reverse();
  if (intentionId)
    elements = elements.filter((r) => r.payment_intent === intentionId);
  if (chargeId) elements = elements.filter((r) => r.charge === chargeId);
  return paginer(elements, p, "/v1/refunds");
}

function filtreDate(valeur) {
  if (valeur === undefined) return () => true;
  if (typeof valeur === "string") {
    const exact = entier(valeur, "created");
    return (t) => t === exact;
  }
  verifierConnus(valeur, ["gt", "gte", "lt", "lte"], "created");
  const bornes = Object.fromEntries(
    Object.keys(valeur).map((cle) => [
      cle,
      entier(valeur[cle], `created[${cle}]`),
    ]),
  );
  return (t) =>
    (bornes.gt === undefined || t > bornes.gt) &&
    (bornes.gte === undefined || t >= bornes.gte) &&
    (bornes.lt === undefined || t < bornes.lt) &&
    (bornes.lte === undefined || t <= bornes.lte);
}

function filtreType(p) {
  const type = chaine(p.type, "type");
  const types = liste(p.types, "types");
  if (type && types.length > 0)
    throw invalide(
      "You may only specify one of these parameters: type, types.",
      "types",
    );
  if (types.length > 20)
    throw invalide("You may pass at most 20 types.", "types");
  const motifs = type ? [type] : types;
  if (motifs.length === 0) return () => true;
  return (t) =>
    motifs.some((motif) =>
      motif.endsWith(".*") ? t.startsWith(motif.slice(0, -1)) : t === motif,
    );
}

function listerEvenements(simulateur, p) {
  refuserExpand(p);
  verifierConnus(p, [
    "created",
    "delivery_success",
    "ending_before",
    "limit",
    "starting_after",
    "type",
    "types",
  ]);
  const dateConvient = filtreDate(p.created);
  const typeConvient = filtreType(p);
  const elements = simulateur
    .evenementsRecents()
    .filter((e) => dateConvient(e.created) && typeConvient(e.type));
  return paginer(elements, p, "/v1/events");
}

function lireEvenement(simulateur, p, id) {
  refuserExpand(p);
  verifierConnus(p, []);
  const evenement = simulateur.evenementsRecents().find((e) => e.id === id);
  if (!evenement) throw introuvable("event", id);
  return evenement;
}

const ROUTES = [
  { methode: "POST", motif: ["checkout", "sessions"], action: creerSession },
  {
    methode: "GET",
    motif: ["checkout", "sessions", ":id"],
    action: lireSession,
  },
  {
    methode: "POST",
    motif: ["checkout", "sessions", ":id", "expire"],
    action: expirerSession,
  },
  { methode: "POST", motif: ["refunds"], action: creerRemboursement },
  { methode: "GET", motif: ["refunds"], action: listerRemboursements },
  { methode: "GET", motif: ["refunds", ":id"], action: lireRemboursement },
  { methode: "GET", motif: ["events"], action: listerEvenements },
  { methode: "GET", motif: ["events", ":id"], action: lireEvenement },
];

function trouverRoute(methode, chemin) {
  const segments = chemin.split("/").filter(Boolean).slice(1);
  for (const route of ROUTES) {
    if (route.methode !== methode || route.motif.length !== segments.length)
      continue;
    const convient = route.motif.every(
      (partie, i) => partie === ":id" || partie === segments[i],
    );
    if (convient) {
      const indice = route.motif.indexOf(":id");
      return {
        action: route.action,
        id: indice === -1 ? undefined : decoderSegment(segments[indice]),
      };
    }
  }
  return undefined;
}

/** `Authorization: Bearer <clé>` : une clé est exigée ; une clé de production n'est jamais acceptée. */
function verifierCle(simulateur, entete) {
  const correspondance = /^Bearer (\S+)$/.exec(entete ?? "");
  const cle = correspondance?.[1];
  if (!cle) {
    throw new ErreurApi(
      401,
      "authentication_error",
      "You did not provide an API key. You need to provide your API key in the Authorization header, using Bearer auth.",
    );
  }
  if (cle.startsWith("sk_live_") || cle.startsWith("rk_live_")) {
    throw new ErreurApi(
      401,
      "authentication_error",
      "A live mode key was sent to the payment simulator. Never send a production key outside Stripe.",
    );
  }
  if (simulateur.options.cleApi && cle !== simulateur.options.cleApi) {
    throw new ErreurApi(
      401,
      "authentication_error",
      "Invalid API Key provided.",
    );
  }
}

function executer(simulateur, route, parametres) {
  try {
    return {
      statut: 200,
      corps: structuredClone(route.action(simulateur, parametres, route.id)),
      entetes: {},
    };
  } catch (erreur) {
    if (!(erreur instanceof ErreurApi)) throw erreur;
    return {
      statut: erreur.statut,
      corps: erreur.corps,
      entetes: erreur.entetes,
    };
  }
}

function reponseEnPanne() {
  const erreur = erreurInterne();
  return {
    statut: erreur.statut,
    corps: erreur.corps,
    entetes: erreur.entetes,
  };
}

/** Exécute la requête, ou rejoue la réponse enregistrée sous sa clé d'idempotence. */
function repondre(simulateur, req, route, parametres, trace) {
  const cle =
    req.method === "POST" ? req.headers["idempotency-key"] : undefined;
  const signature = `${req.method} ${trace.chemin} ${empreinte(parametres)}`;
  const enregistre = cle ? simulateur.etat.idempotence.get(cle) : undefined;
  if (enregistre) {
    if (enregistre.signature !== signature) {
      throw new ErreurApi(
        400,
        "idempotency_error",
        `Keys for idempotent requests can only be used with the same parameters they were first used with. Try using a key other than '${cle}' if you meant to execute a different request.`,
      );
    }
    trace.rejoue = true;
    return {
      ...enregistre.reponse,
      entetes: { ...enregistre.reponse.entetes, "Idempotent-Replayed": "true" },
    };
  }
  const panne = simulateur.prendrePanne(req.method, trace.chemin);
  let reponse;
  if (panne?.mode === "erreur" && !panne.executer) reponse = reponseEnPanne();
  else {
    reponse = executer(simulateur, route, parametres);
    if (panne?.mode === "erreur") reponse = reponseEnPanne();
  }
  // Comme Stripe : une réponse n'est gardée que si le traitement a commencé (succès ou 500).
  if (cle && (reponse.statut < 300 || reponse.statut >= 500)) {
    simulateur.etat.idempotence.set(cle, {
      signature,
      reponse,
      enregistree: simulateur.secondes(),
    });
  }
  return { ...reponse, delaiMs: panne?.mode === "lenteur" ? panne.delaiMs : 0 };
}

export async function traiterApi(simulateur, req, res, url) {
  const requestId = genererId("req_", 14);
  const entetes = {
    "Request-Id": requestId,
    "Stripe-Version":
      req.headers["stripe-version"] ?? simulateur.options.versionApi,
  };
  const texte = await lireCorps(req);
  const trace = {
    id: requestId,
    methode: req.method,
    chemin: url.pathname,
    parametres: {},
    cle_idempotence: req.headers["idempotency-key"] ?? null,
    version_stripe: req.headers["stripe-version"] ?? null,
    rejoue: false,
    statut: 0,
    recue: simulateur.secondes(),
  };
  simulateur.etat.requetes.push(trace);
  let reponse;
  try {
    verifierCle(simulateur, req.headers.authorization);
    const parametres = lireParametres(
      req.method === "GET" ? url.search.slice(1) : texte,
    );
    trace.parametres = parametres;
    const route = trouverRoute(req.method, url.pathname);
    if (!route) {
      throw new ErreurApi(
        404,
        "invalid_request_error",
        `Unrecognized request URL (${req.method}: ${url.pathname}).`,
      );
    }
    reponse = repondre(simulateur, req, route, parametres, trace);
  } catch (erreur) {
    if (!(erreur instanceof ErreurApi)) throw erreur;
    reponse = {
      statut: erreur.statut,
      corps: erreur.corps,
      entetes: erreur.entetes,
      delaiMs: 0,
    };
  }
  trace.statut = reponse.statut;
  const envoyer = () =>
    envoyerJson(res, reponse.statut, reponse.corps, {
      ...entetes,
      ...reponse.entetes,
    });
  if (!reponse.delaiMs) {
    envoyer();
    return;
  }
  const minuterie = setTimeout(() => {
    simulateur.reponsesEnAttente.delete(minuterie);
    envoyer();
  }, reponse.delaiMs);
  simulateur.reponsesEnAttente.add(minuterie);
}
