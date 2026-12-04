// La page de paiement hébergée, simulée : en français, accessible, sans ressource extérieure,
// marquée « Paiement simulé » sur chaque écran. Elle accepte les cartes de test publiées par Stripe.
import { createHash } from "node:crypto";
import { decoderSegment, lireCorps } from "./commun.mjs";

const BANDEAU = "Paiement simulé — aucune carte réelle n'est débitée";

const CSS = `*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:1rem;line-height:1.5;color:#1b1b2f;background:#f4f5f9}
.bandeau{margin:0;padding:.75rem 1rem;text-align:center;font-weight:700;color:#3d2c00;background:#ffe08a;border-bottom:3px solid #8a6500}
.bandeau p{margin:0}
main{max-width:32rem;margin:1.5rem auto;padding:1.5rem;background:#fff;border-radius:.5rem;box-shadow:0 1px 3px #0003}
.marchand{margin:0;font-weight:600}
h1{font-size:1.5rem;margin:.25rem 0 1rem}
.recap{display:grid;grid-template-columns:auto 1fr;gap:.25rem 1rem;margin:0 0 1.5rem}
.recap dt{color:#45455f}
.recap dd{margin:0;font-weight:600}
label{display:block;margin-top:1rem;font-weight:600}
input{display:block;width:100%;margin-top:.25rem;padding:.6rem .75rem;font:inherit;border:1px solid #63637d;border-radius:.375rem}
input[aria-invalid=true]{border:2px solid #a1001c}
.aide{margin:.25rem 0 0;font-size:.875rem;color:#45455f}
.colonnes{display:grid;grid-template-columns:1fr 1fr;gap:1rem}
button{width:100%;margin-top:1.5rem;padding:.75rem 1rem;font:inherit;font-weight:700;color:#fff;background:#1d3fbb;border:2px solid #1d3fbb;border-radius:.375rem;cursor:pointer}
button.secondaire{color:#1d3fbb;background:#fff}
.actions{display:flex;gap:1rem}
.alerte{margin:0 0 1rem;padding:.75rem 1rem;color:#5c0011;background:#fde8eb;border-left:4px solid #a1001c}
a{color:#1d3fbb}
:focus-visible{outline:3px solid #1d3fbb;outline-offset:2px}`;

const CSP = `default-src 'none'; style-src 'sha256-${createHash("sha256").update(CSS).digest("base64")}'; base-uri 'none'; frame-ancestors 'none'`;

const REFUS_GENERIQUE = {
  type: "refus",
  erreur: {
    code: "card_declined",
    decline_code: "generic_decline",
    message: "Your card was declined.",
  },
  message: "Votre carte a été refusée. Essayez une autre carte.",
};

const REFUS_FONDS = {
  type: "refus",
  erreur: {
    code: "card_declined",
    decline_code: "insufficient_funds",
    message: "Your card has insufficient funds.",
  },
  message:
    "Votre carte ne dispose pas de fonds suffisants. Essayez une autre carte.",
};

/** Les cartes de test publiées par Stripe que le simulateur reconnaît. */
const CARTES = new Map([
  ["4242424242424242", { type: "succes" }],
  ["4000002760003184", { type: "3ds" }],
  ["4000000000000002", REFUS_GENERIQUE],
  ["4000000000009995", REFUS_FONDS],
]);

const ECHEC_3DS = {
  code: "payment_intent_authentication_failure",
  message: "The provided PaymentMethod has failed authentication.",
};

export function echapper(texte) {
  return String(texte)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function montant(centimes, devise) {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: devise.toUpperCase(),
  }).format(centimes / 100);
}

function gabarit(titre, contenu) {
  return [
    "<!doctype html>",
    '<html lang="fr">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex">',
    "<title>" + echapper(titre) + " — Paiement simulé</title>",
    "<style>" + CSS + "</style>",
    "</head>",
    "<body>",
    '<header class="bandeau"><p>' + BANDEAU + "</p></header>",
    "<main>",
    contenu,
    "</main>",
    "</body>",
    "</html>",
  ].join("\n");
}

function envoyerHtml(res, statut, html) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", CSP);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.writeHead(statut);
  res.end(html);
}

function rediriger(res, adresse) {
  res.setHeader("Cache-Control", "no-store");
  res.writeHead(303, { Location: adresse });
  res.end();
}

/** L'adresse de retour après paiement, `{CHECKOUT_SESSION_ID}` remplacé ; http ou https seulement. */
function adresseSucces(objet) {
  const adresse = new URL(
    objet.success_url.replaceAll("{CHECKOUT_SESSION_ID}", objet.id),
  );
  if (adresse.protocol !== "http:" && adresse.protocol !== "https:") {
    throw new Error("Adresse de retour invalide.");
  }
  return adresse.href;
}

function lienRetour(objet) {
  if (!objet.cancel_url) return "";
  return '<p><a href="' + echapper(objet.cancel_url) + '">Retour</a></p>';
}

function entete(simulateur, enregistrement) {
  const { objet, articles } = enregistrement;
  const lignes = articles
    .map((a) => {
      const quantite = a.quantite > 1 ? " × " + a.quantite : "";
      return "<dt>Article</dt><dd>" + echapper(a.nom + quantite) + "</dd>";
    })
    .join("");
  return [
    '<p class="marchand">' + echapper(simulateur.options.marchand) + "</p>",
    "<h1>Payer " +
      echapper(montant(objet.amount_total, objet.currency)) +
      "</h1>",
    '<dl class="recap">' +
      lignes +
      "<dt>Montant</dt><dd>" +
      echapper(montant(objet.amount_total, objet.currency)) +
      "</dd></dl>",
  ].join("\n");
}

function champ(nom, libelle, options) {
  const {
    type = "text",
    valeur = "",
    autocomplete,
    mode,
    aide,
    enErreur,
    focus,
  } = options;
  const attributs = [
    `id="${nom}"`,
    `name="${nom}"`,
    `type="${type}"`,
    `autocomplete="${autocomplete}"`,
    "required",
    valeur ? 'value="' + echapper(valeur) + '"' : "",
    mode ? `inputmode="${mode}"` : "",
    aide ? `aria-describedby="aide-${nom}"` : "",
    enErreur ? 'aria-invalid="true"' : "",
    focus ? "autofocus" : "",
  ].filter(Boolean);
  const texteAide = aide ? `<p class="aide" id="aide-${nom}">${aide}</p>` : "";
  return `<label for="${nom}">${libelle}</label><input ${attributs.join(" ")}>${texteAide}`;
}

const LIBELLES_BOUTON = {
  book: "Réserver",
  donate: "Faire un don",
  pay: "Payer",
  auto: "Payer",
};

function pageFormulaire(simulateur, enregistrement, saisie = {}) {
  const { objet } = enregistrement;
  const erreur = saisie.erreur
    ? '<div class="alerte" role="alert">' + echapper(saisie.erreur) + "</div>"
    : "";
  const enErreur = (nom) => saisie.champ === nom;
  const contenu = [
    lienRetour(objet),
    entete(simulateur, enregistrement),
    erreur,
    '<form method="post" action="/pay/' +
      encodeURIComponent(objet.id) +
      '" novalidate>',
    champ("email", "E-mail", {
      type: "email",
      valeur: saisie.email,
      autocomplete: "email",
      enErreur: enErreur("email"),
      focus: enErreur("email"),
    }),
    champ("nom", "Nom du titulaire de la carte", {
      valeur: saisie.nom,
      autocomplete: "cc-name",
      enErreur: enErreur("nom"),
      focus: enErreur("nom"),
    }),
    champ("carte", "Numéro de carte", {
      autocomplete: "cc-number",
      mode: "numeric",
      aide: "Cartes de test : 4242 4242 4242 4242 (acceptée), 4000 0027 6000 3184 (3-D Secure), 4000 0000 0000 0002 (refusée), 4000 0000 0000 9995 (fonds insuffisants).",
      enErreur: enErreur("carte"),
      focus: enErreur("carte"),
    }),
    '<div class="colonnes"><div>',
    champ("expiration", "Expiration (MM/AA)", {
      autocomplete: "cc-exp",
      aide: "Toute date future.",
      enErreur: enErreur("expiration"),
      focus: enErreur("expiration"),
    }),
    "</div><div>",
    champ("cvc", "Code de sécurité (CVC)", {
      autocomplete: "cc-csc",
      mode: "numeric",
      aide: "Trois chiffres.",
      enErreur: enErreur("cvc"),
      focus: enErreur("cvc"),
    }),
    "</div></div>",
    '<button type="submit">' +
      (LIBELLES_BOUTON[objet.submit_type] ?? "Payer") +
      "</button>",
    "</form>",
  ].join("\n");
  return gabarit("Paiement", contenu);
}

function pageDefi(simulateur, enregistrement, erreur) {
  const { objet } = enregistrement;
  const contenu = [
    '<p class="marchand">' + echapper(simulateur.options.marchand) + "</p>",
    "<h1>Authentification 3-D Secure</h1>",
    erreur
      ? '<div class="alerte" role="alert">' + echapper(erreur) + "</div>"
      : "",
    "<p>Votre banque demande de confirmer le paiement de " +
      echapper(montant(objet.amount_total, objet.currency)) +
      ". Dans ce simulateur, choisissez l'issue de l'authentification.</p>",
    '<form method="post" action="/pay/' +
      encodeURIComponent(objet.id) +
      '/3ds" class="actions">',
    '<button type="submit" name="action" value="valider">Valider</button>',
    '<button type="submit" name="action" value="echouer" class="secondaire">Échouer</button>',
    "</form>",
  ].join("\n");
  return gabarit("Authentification 3-D Secure", contenu);
}

function pageEtat(enregistrement) {
  const { objet } = enregistrement;
  if (objet.status === "expired") {
    return gabarit(
      "Session expirée",
      "<h1>Cette session de paiement a expiré</h1>\n<p>Aucun paiement n'a été effectué. Revenez sur le site du marchand pour recommencer.</p>\n" +
        lienRetour(objet),
    );
  }
  return gabarit(
    "Paiement effectué",
    '<h1>Ce paiement a déjà été effectué</h1>\n<p><a href="' +
      echapper(adresseSucces(objet)) +
      '">Revenir sur le site du marchand</a></p>',
  );
}

function pageIntrouvable() {
  return gabarit(
    "Session introuvable",
    "<h1>Session de paiement introuvable</h1>\n<p>Ce lien de paiement n'existe pas. Revenez sur le site du marchand.</p>",
  );
}

function expirationValide(texte, maintenant) {
  const correspondance = /^(\d{2})\/(\d{2})$/.exec(texte);
  if (!correspondance) return false;
  const mois = Number(correspondance[1]);
  const annee = 2000 + Number(correspondance[2]);
  if (mois < 1 || mois > 12) return false;
  return (
    annee * 12 + mois >=
    maintenant.getUTCFullYear() * 12 + maintenant.getUTCMonth() + 1
  );
}

/** Le premier champ en défaut, avec son message ; rien si la saisie est complète. */
function verifierSaisie(saisie, maintenant) {
  if (!/^[^\s@]+@[^\s@]+$/.test(saisie.email)) {
    return { champ: "email", erreur: "Saisissez une adresse e-mail valide." };
  }
  if (!saisie.nom)
    return {
      champ: "nom",
      erreur: "Saisissez le nom du titulaire de la carte.",
    };
  if (!/^\d{12,19}$/.test(saisie.carte))
    return { champ: "carte", erreur: "Saisissez un numéro de carte." };
  if (!expirationValide(saisie.expiration, maintenant)) {
    return {
      champ: "expiration",
      erreur: "La date d'expiration est invalide ou dépassée.",
    };
  }
  if (!/^\d{3,4}$/.test(saisie.cvc))
    return {
      champ: "cvc",
      erreur: "Le code de sécurité compte trois ou quatre chiffres.",
    };
  return undefined;
}

function soumettre(simulateur, res, enregistrement, champs) {
  const saisie = {
    email: (champs.get("email") ?? "").trim(),
    nom: (champs.get("nom") ?? "").trim(),
  };
  const probleme = verifierSaisie(
    {
      ...saisie,
      carte: (champs.get("carte") ?? "").replace(/[\s-]/g, ""),
      expiration: (champs.get("expiration") ?? "").replace(/\s/g, ""),
      cvc: (champs.get("cvc") ?? "").trim(),
    },
    new Date(simulateur.horloge()),
  );
  if (probleme) {
    envoyerHtml(
      res,
      400,
      pageFormulaire(simulateur, enregistrement, { ...saisie, ...probleme }),
    );
    return;
  }
  const issue = CARTES.get((champs.get("carte") ?? "").replace(/[\s-]/g, ""));
  if (!issue) {
    const erreur =
      "Carte inconnue du simulateur. Utilisez une des cartes de test indiquées sous le champ.";
    envoyerHtml(
      res,
      400,
      pageFormulaire(simulateur, enregistrement, {
        ...saisie,
        erreur,
        champ: "carte",
      }),
    );
  } else if (issue.type === "succes") {
    simulateur.payer(enregistrement, saisie);
    rediriger(res, adresseSucces(enregistrement.objet));
  } else if (issue.type === "3ds") {
    enregistrement.defi = saisie;
    rediriger(
      res,
      "/pay/" + encodeURIComponent(enregistrement.objet.id) + "/3ds",
    );
  } else {
    simulateur.refuser(enregistrement, issue.erreur);
    const erreur = issue.message;
    envoyerHtml(
      res,
      402,
      pageFormulaire(simulateur, enregistrement, {
        ...saisie,
        erreur,
        champ: "carte",
      }),
    );
  }
}

function defi(simulateur, req, res, enregistrement, champs) {
  const saisie = enregistrement.defi;
  if (!saisie) {
    rediriger(res, "/pay/" + encodeURIComponent(enregistrement.objet.id));
    return;
  }
  if (req.method === "GET") {
    envoyerHtml(res, 200, pageDefi(simulateur, enregistrement));
    return;
  }
  const action = champs.get("action");
  if (action === "valider") {
    simulateur.payer(enregistrement, saisie);
    rediriger(res, adresseSucces(enregistrement.objet));
  } else if (action === "echouer") {
    simulateur.refuser(enregistrement, ECHEC_3DS);
    const erreur =
      "L'authentification 3-D Secure a échoué : le paiement est refusé. Vous pouvez réessayer.";
    envoyerHtml(
      res,
      402,
      pageFormulaire(simulateur, enregistrement, {
        ...saisie,
        erreur,
        champ: "carte",
      }),
    );
  } else {
    envoyerHtml(
      res,
      400,
      pageDefi(
        simulateur,
        enregistrement,
        "Choisissez « Valider » ou « Échouer ».",
      ),
    );
  }
}

export async function traiterPage(simulateur, req, res, url) {
  const segments = url.pathname.split("/").filter(Boolean);
  const id = decoderSegment(segments[1] ?? "");
  const etape = segments[2];
  const cheminConnu =
    segments.length === 2 || (segments.length === 3 && etape === "3ds");
  if (req.method !== "GET" && req.method !== "POST") {
    res.writeHead(405, { Allow: "GET, POST" });
    res.end();
    return;
  }
  const champs = new URLSearchParams(
    req.method === "POST" ? await lireCorps(req, 10_000) : "",
  );
  if (!cheminConnu || !simulateur.etat.sessions.has(id)) {
    envoyerHtml(res, 404, pageIntrouvable());
    return;
  }
  const enregistrement = simulateur.session(id);
  if (enregistrement.objet.status !== "open") {
    envoyerHtml(res, 200, pageEtat(enregistrement));
  } else if (etape === "3ds") {
    defi(simulateur, req, res, enregistrement, champs);
  } else if (req.method === "GET") {
    envoyerHtml(res, 200, pageFormulaire(simulateur, enregistrement));
  } else {
    soumettre(simulateur, res, enregistrement, champs);
  }
}
