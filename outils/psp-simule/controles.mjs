// Le pilotage des tests, sous /_simulateur/, actif seulement avec PSP_SIMULE_CONTROLES=1.
// Stripe ne l'a pas : il n'existe jamais en production. Corps et réponses en JSON.
import {
  ErreurApi,
  MOTIFS_CONTESTATION,
  MOTIFS_ECHEC_REMBOURSEMENT,
  decoderSegment,
  envoyerJson,
  estObjet,
  introuvable,
  invalide,
  lireCorps,
} from "./commun.mjs";

const DELAI_MAX_MS = 120_000;
const AGE_MAX_S = 30 * 86_400;
const MONTANT_MAX = 99_999_999;

async function lireJson(req) {
  const texte = await lireCorps(req, 100_000);
  if (texte.trim() === "") return {};
  let valeur;
  try {
    valeur = JSON.parse(texte);
  } catch {
    throw invalide("Le corps doit être un objet JSON.");
  }
  if (!estObjet(valeur)) throw invalide("Le corps doit être un objet JSON.");
  return valeur;
}

function texte(corps, cle, valeurs) {
  const valeur = corps[cle];
  if (valeur === undefined || valeur === null) return undefined;
  if (typeof valeur !== "string" || (valeurs && !valeurs.includes(valeur))) {
    const attendu = valeurs ? ` parmi : ${valeurs.join(", ")}` : "";
    throw invalide(`« ${cle} » doit être une chaîne${attendu}.`, cle);
  }
  return valeur;
}

function entierBorne(corps, cle, max) {
  const valeur = corps[cle];
  if (valeur === undefined || valeur === null) return undefined;
  if (!Number.isInteger(valeur) || valeur < 0 || valeur > max) {
    throw invalide(`« ${cle} » doit être un entier entre 0 et ${max}.`, cle);
  }
  return valeur;
}

function exigerAvis(simulateur) {
  if (!simulateur.livreur.actif) {
    throw new ErreurApi(
      409,
      "invalid_request_error",
      "PSP_WEBHOOK_URL n'est pas réglée : le simulateur ne livre aucun avis.",
    );
  }
}

function listerRequetes(simulateur, _corps, _id, url) {
  const methode = url.searchParams.get("methode");
  const chemin = url.searchParams.get("chemin");
  const data = simulateur.etat.requetes.filter(
    (r) =>
      (!methode || r.methode === methode) &&
      (!chemin || r.chemin.startsWith(chemin)),
  );
  return { data };
}

async function listerLivraisons(simulateur, _corps, _id, url) {
  if (url.searchParams.get("attendre") === "1")
    await simulateur.livreur.attendre();
  return {
    data: simulateur.livreur.livraisons,
    retenus: simulateur.livreur.retenus,
  };
}

function reinitialiser(simulateur) {
  simulateur.reinitialiser();
  return { reinitialise: true };
}

async function renvoyerAvis(simulateur, corps, id) {
  exigerAvis(simulateur);
  const evenement = simulateur.etat.evenements.find((e) => e.id === id);
  if (!evenement) throw introuvable("event", id);
  const mode = texte(corps, "horodatage", ["origine"]);
  const age = entierBorne(corps, "age_secondes", AGE_MAX_S);
  let horodatage;
  if (mode === "origine")
    horodatage = simulateur.livreur.horodatageOrigine(id) ?? evenement.created;
  else if (age !== undefined) horodatage = simulateur.secondes() - age;
  const trace = await simulateur.livreur.tenter(evenement, { horodatage });
  return { evenement: id, horodatage: trace.horodatage, statut: trace.statut };
}

function regle(action) {
  return (simulateur, corps) => {
    exigerAvis(simulateur);
    const type = texte(corps, "type");
    simulateur.livreur.ajouterRegle(action, type);
    return { regle: action, type: type ?? null };
  };
}

function libererAvis(simulateur, corps) {
  return { liberes: simulateur.livreur.liberer(texte(corps, "id")) };
}

function exigerIntention(simulateur, corps) {
  const id = texte(corps, "payment_intent");
  if (!id) throw invalide("« payment_intent » est requis.", "payment_intent");
  return simulateur.intention(id);
}

function rembourserHorsApplication(simulateur, corps) {
  const intention = exigerIntention(simulateur, corps);
  return simulateur.rembourser(intention, {
    montant: entierBorne(corps, "amount", MONTANT_MAX),
  });
}

function prochainRemboursement(simulateur, corps) {
  const issue = texte(corps, "issue", ["en_attente", "echec"]);
  if (!issue)
    throw invalide("« issue » est requis : en_attente ou echec.", "issue");
  const motif = texte(corps, "failure_reason", MOTIFS_ECHEC_REMBOURSEMENT);
  simulateur.etat.prochainRemboursement = { issue, failure_reason: motif };
  return { prochain_remboursement: simulateur.etat.prochainRemboursement };
}

const TRANSITIONS = {
  pending: ["succeeded", "failed", "canceled"],
  succeeded: ["failed"],
};

function statutRemboursement(simulateur, corps, id) {
  const remboursement = simulateur.remboursement(id);
  const statut = texte(corps, "status", ["succeeded", "failed", "canceled"]);
  if (!statut) throw invalide("« status » est requis.", "status");
  const motif = texte(corps, "failure_reason", MOTIFS_ECHEC_REMBOURSEMENT);
  if (!(TRANSITIONS[remboursement.status] ?? []).includes(statut)) {
    throw invalide(
      `Un remboursement ${remboursement.status} ne peut pas passer à ${statut}.`,
      "status",
    );
  }
  simulateur.changerStatutRemboursement(remboursement, statut, motif);
  return remboursement;
}

function contester(simulateur, corps) {
  const intention = exigerIntention(simulateur, corps);
  return simulateur.contester(
    intention,
    texte(corps, "reason", MOTIFS_CONTESTATION),
  );
}

function ajouterPanne(simulateur, corps) {
  const mode = texte(corps, "mode", ["erreur", "lenteur"]);
  if (!mode) throw invalide("« mode » est requis : erreur ou lenteur.", "mode");
  const chemin = texte(corps, "chemin");
  if (chemin !== undefined && !chemin.startsWith("/v1/")) {
    throw invalide("« chemin » doit commencer par /v1/.", "chemin");
  }
  if (corps.executer !== undefined && typeof corps.executer !== "boolean") {
    throw invalide("« executer » doit être un booléen.", "executer");
  }
  const panne = {
    mode,
    delaiMs: entierBorne(corps, "delai_ms", DELAI_MAX_MS) ?? 30_000,
    methode: texte(corps, "methode", ["GET", "POST"]),
    chemin,
    executer: corps.executer === true,
  };
  simulateur.etat.pannes.push(panne);
  return { panne };
}

const ROUTES = [
  { methode: "GET", motif: ["requetes"], action: listerRequetes },
  { methode: "GET", motif: ["livraisons"], action: listerLivraisons },
  { methode: "POST", motif: ["reinitialiser"], action: reinitialiser },
  { methode: "POST", motif: ["avis", ":id", "renvoyer"], action: renvoyerAvis },
  { methode: "POST", motif: ["avis", "retenir"], action: regle("retenir") },
  { methode: "POST", motif: ["avis", "liberer"], action: libererAvis },
  { methode: "POST", motif: ["avis", "perdre"], action: regle("perdre") },
  {
    methode: "POST",
    motif: ["avis", "mauvais-secret"],
    action: regle("mauvais-secret"),
  },
  {
    methode: "POST",
    motif: ["remboursements"],
    action: rembourserHorsApplication,
  },
  {
    methode: "POST",
    motif: ["remboursements", "prochain"],
    action: prochainRemboursement,
  },
  {
    methode: "POST",
    motif: ["remboursements", ":id", "statut"],
    action: statutRemboursement,
  },
  { methode: "POST", motif: ["contestations"], action: contester },
  { methode: "POST", motif: ["pannes"], action: ajouterPanne },
];

export async function traiterControle(simulateur, req, res, url) {
  const segments = url.pathname.split("/").filter(Boolean).slice(1);
  const route = ROUTES.find(
    (r) =>
      r.methode === req.method &&
      r.motif.length === segments.length &&
      r.motif.every((partie, i) => partie === ":id" || partie === segments[i]),
  );
  if (!route)
    throw new ErreurApi(
      404,
      "invalid_request_error",
      "Commande de pilotage inconnue.",
    );
  const indice = route.motif.indexOf(":id");
  const id = indice === -1 ? undefined : decoderSegment(segments[indice]);
  const corps = req.method === "POST" ? await lireJson(req) : {};
  envoyerJson(res, 200, await route.action(simulateur, corps, id, url));
}
