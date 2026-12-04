// Les paramètres de l'API de Stripe : `application/x-www-form-urlencoded` avec la notation à crochets
// du SDK (`line_items[0][price_data][currency]=eur`, `types[]=…`, `metadata[cle]=…`).
import { estObjet, invalide } from "./commun.mjs";

/** Découpe `a[b][c]` en `["a", "b", "c"]`. */
export function decouperCle(cle) {
  const ouvrant = cle.indexOf("[");
  if (ouvrant === -1) return [cle];
  const segments = [cle.slice(0, ouvrant)];
  let reste = cle.slice(ouvrant);
  while (reste.length > 0) {
    const fermant = reste.indexOf("]");
    if (!reste.startsWith("[") || fermant === -1) {
      throw invalide(`Invalid parameter name: ${cle}`, cle);
    }
    segments.push(reste.slice(1, fermant));
    reste = reste.slice(fermant + 1);
  }
  return segments;
}

function placer(racine, segments, valeur, cle) {
  let noeud = racine;
  for (let i = 0; i < segments.length; i++) {
    const segment =
      segments[i] === "" ? String(Object.keys(noeud).length) : segments[i];
    if (
      segment === "__proto__" ||
      segment === "constructor" ||
      segment === "prototype"
    ) {
      throw invalide(`Invalid parameter name: ${cle}`, cle);
    }
    const existant = noeud[segment];
    if (i === segments.length - 1) {
      if (estObjet(existant))
        throw invalide(`Conflicting parameter: ${cle}`, cle);
      noeud[segment] = valeur;
      return;
    }
    if (existant === undefined) {
      const enfant = Object.create(null);
      noeud[segment] = enfant;
      noeud = enfant;
    } else if (estObjet(existant)) {
      noeud = existant;
    } else {
      throw invalide(`Conflicting parameter: ${cle}`, cle);
    }
  }
}

/** Les paramètres d'une requête, en objets imbriqués sans prototype. */
export function lireParametres(texte) {
  const racine = Object.create(null);
  for (const [cle, valeur] of new URLSearchParams(texte)) {
    placer(racine, decouperCle(cle), valeur, cle);
  }
  return racine;
}

/** Une forme canonique des paramètres, clés triées, pour comparer deux requêtes idempotentes. */
export function empreinte(valeur) {
  if (!estObjet(valeur)) return JSON.stringify(valeur);
  const cles = Object.keys(valeur).sort((a, b) => a.localeCompare(b));
  const membres = cles.map(
    (cle) => JSON.stringify(cle) + ":" + empreinte(valeur[cle]),
  );
  return "{" + membres.join(",") + "}";
}

/** Refuse les paramètres que le simulateur ne connaît pas, comme Stripe. */
export function verifierConnus(objet, connus, prefixe = "") {
  for (const cle of Object.keys(objet)) {
    if (!connus.includes(cle)) {
      const nom = prefixe ? `${prefixe}[${cle}]` : cle;
      throw invalide(`Received unknown parameter: ${nom}`, nom);
    }
  }
}

export function chaine(valeur, param) {
  if (valeur === undefined) return undefined;
  if (typeof valeur !== "string")
    throw invalide(`Invalid string: ${param}`, param);
  return valeur;
}

export function entier(valeur, param) {
  const texte = chaine(valeur, param);
  if (texte === undefined || texte === "") return undefined;
  if (!/^-?\d{1,15}$/.test(texte)) {
    throw invalide(
      `Invalid integer: ${param}`,
      param,
      "parameter_invalid_integer",
    );
  }
  return Number(texte);
}

export function objet(valeur, param) {
  if (valeur === undefined) return undefined;
  if (!estObjet(valeur)) throw invalide(`Invalid object: ${param}`, param);
  return valeur;
}

/** Une liste au format du SDK : `x[0]=…&x[1]=…` ou `x[]=…`, ou une valeur seule. */
export function liste(valeur, param) {
  if (valeur === undefined) return [];
  if (typeof valeur === "string") return [valeur];
  const cles = Object.keys(valeur);
  if (!cles.every((cle) => /^\d{1,4}$/.test(cle)))
    throw invalide(`Invalid array: ${param}`, param);
  return cles.sort((a, b) => Number(a) - Number(b)).map((cle) => valeur[cle]);
}

/** Les métadonnées : au plus 50 clés de 40 caractères, des valeurs de 500 caractères. */
export function metadonnees(valeur, param = "metadata") {
  const brut = objet(valeur, param);
  if (brut === undefined) return {};
  const entrees = Object.entries(brut);
  if (entrees.length > 50)
    throw invalide(`Too many keys in ${param} (maximum 50).`, param);
  for (const [cle, val] of entrees) {
    const nom = `${param}[${cle}]`;
    if (typeof val !== "string") throw invalide(`Invalid string: ${nom}`, nom);
    if (cle.length > 40 || val.length > 500)
      throw invalide(`Metadata too long: ${nom}`, nom);
  }
  return Object.fromEntries(entrees.filter(([, val]) => val !== ""));
}
