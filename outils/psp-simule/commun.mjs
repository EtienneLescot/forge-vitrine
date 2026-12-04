// Briques partagées du simulateur : identifiants, erreurs au format de Stripe, réponses HTTP.
import { randomInt } from "node:crypto";

const ALPHABET =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** Un identifiant à la façon de Stripe : un préfixe (`cs_test_`, `pi_`, `re_`…), puis 24 caractères. */
export function genererId(prefixe, longueur = 24) {
  let suffixe = "";
  for (let i = 0; i < longueur; i++) {
    suffixe += ALPHABET[randomInt(ALPHABET.length)];
  }
  return prefixe + suffixe;
}

/** Une erreur rendue au format de Stripe : `{"error": {"type", "code", "message", "param"}}`. */
export class ErreurApi extends Error {
  constructor(statut, type, message, details = {}) {
    super(message);
    this.statut = statut;
    this.type = type;
    this.code = details.code;
    this.param = details.param;
    this.entetes = details.entetes ?? {};
  }

  get corps() {
    const erreur = { type: this.type, message: this.message };
    if (this.code) erreur.code = this.code;
    if (this.param) erreur.param = this.param;
    return { error: erreur };
  }
}

export function invalide(message, param, code) {
  return new ErreurApi(400, "invalid_request_error", message, { param, code });
}

export function manquant(param) {
  return invalide(
    `Missing required param: ${param}.`,
    param,
    "parameter_missing",
  );
}

export function introuvable(objet, id, param = "id") {
  return new ErreurApi(
    404,
    "invalid_request_error",
    `No such ${objet}: '${id}'`,
    {
      code: "resource_missing",
      param,
    },
  );
}

export function erreurInterne() {
  return new ErreurApi(500, "api_error", "An unknown error occurred.", {
    entetes: { "Stripe-Should-Retry": "false" },
  });
}

export const MOTIFS_ECHEC_REMBOURSEMENT = [
  "charge_for_pending_refund_disputed",
  "declined",
  "expired_or_canceled_card",
  "insufficient_funds",
  "lost_or_stolen_card",
  "merchant_request",
  "unknown",
];

export const MOTIFS_CONTESTATION = [
  "credit_not_processed",
  "duplicate",
  "fraudulent",
  "general",
  "product_not_received",
  "product_unacceptable",
  "unrecognized",
];

/** Le corps d'une requête, en texte, limité en taille. */
export function lireCorps(req, limite = 1_000_000) {
  return new Promise((resoudre, rejeter) => {
    const morceaux = [];
    let taille = 0;
    req.on("data", (morceau) => {
      taille += morceau.length;
      if (taille <= limite) morceaux.push(morceau);
    });
    req.on("end", () => {
      if (taille > limite) {
        rejeter(
          new ErreurApi(
            413,
            "invalid_request_error",
            "Request body too large.",
          ),
        );
      } else {
        resoudre(Buffer.concat(morceaux).toString("utf8"));
      }
    });
    req.on("error", rejeter);
  });
}

/** Une réponse JSON. Le type de contenu est fixé ici, jamais par l'appelant. */
export function envoyerJson(res, statut, corps, entetes = {}) {
  if (res.writableEnded || res.destroyed) return;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.writeHead(statut, entetes);
  res.end(JSON.stringify(corps, null, 2));
}

export function estObjet(valeur) {
  return (
    typeof valeur === "object" && valeur !== null && !Array.isArray(valeur)
  );
}

/** Un segment d'adresse décodé ; un encodage invalide vaut une ressource introuvable. */
export function decoderSegment(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    throw new ErreurApi(
      404,
      "invalid_request_error",
      "Unrecognized request URL.",
    );
  }
}
