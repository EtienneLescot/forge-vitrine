// Les coordonnées du client : prénom, nom, e-mail et téléphone, et rien d'autre (minimisation, D1).
// Le serveur valide chaque champ ; ce qui n'est pas valide est refusé, jamais corrigé en silence.

export type Coordonnees = {
  readonly prenom: string;
  readonly nom: string;
  /** En minuscules. */
  readonly email: string;
  /** Au format international : +33 suivi de 9 chiffres. */
  readonly telephone: string;
};

export type Champ =
  "prenom" | "nom" | "email" | "telephone" | "conditions" | "accordMoinsDe24h";

export type ErreursDeChamps = Partial<Record<Champ, string>>;

export const LONGUEUR_NOM_MAX = 50;
const LONGUEUR_EMAIL_MAX = 254;

export const MESSAGES = {
  prenomVide: "Indiquez votre prénom.",
  nomVide: "Indiquez votre nom.",
  nomTropLong: `${LONGUEUR_NOM_MAX} caractères au plus.`,
  nomInvalide:
    "Seulement des lettres, des espaces, des tirets et des apostrophes.",
  email:
    "Indiquez une adresse e-mail complète, par exemple camille@example.com.",
  telephone:
    "Indiquez un numéro de téléphone à 10 chiffres, par exemple 06 12 34 56 78.",
  conditions:
    "Acceptez les conditions générales et les conditions d'annulation pour continuer.",
  accordMoinsDe24h:
    "Confirmez avoir compris que l'acompte ne sera pas remboursé en ligne.",
} as const;

// Une lettre d'abord, puis des lettres (accents compris), des espaces, des tirets, des apostrophes ou des points.
const NOM = /^\p{L}[\p{L}\p{M} '’.-]*$/u;

function validerNom(
  valeur: unknown,
  vide: string,
): { ok: true; valeur: string } | { ok: false; message: string } {
  const texte =
    typeof valeur === "string" ? valeur.trim().replace(/\s+/g, " ") : "";
  if (!texte) return { ok: false, message: vide };
  if (texte.length > LONGUEUR_NOM_MAX)
    return { ok: false, message: MESSAGES.nomTropLong };
  if (!NOM.test(texte)) return { ok: false, message: MESSAGES.nomInvalide };
  return { ok: true, valeur: texte };
}

const LOCAL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}$/;
const ETIQUETTE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** L'adresse e-mail en minuscules, ou null si elle n'a pas la forme d'une adresse. */
export function normaliserEmail(valeur: unknown): string | null {
  if (typeof valeur !== "string") return null;
  const email = valeur.trim().toLowerCase();
  if (email.length > LONGUEUR_EMAIL_MAX) return null;
  const parties = email.split("@");
  if (parties.length !== 2) return null;
  const [local, domaine] = parties;
  const etiquettes = domaine.split(".");
  const tld = etiquettes.at(-1) ?? "";
  const valide =
    LOCAL.test(local) &&
    !local.startsWith(".") &&
    !local.endsWith(".") &&
    !local.includes("..") &&
    etiquettes.length >= 2 &&
    etiquettes.every((e) => ETIQUETTE.test(e)) &&
    /^[a-z]{2,}$/.test(tld);
  return valide ? email : null;
}

/**
 * Le numéro au format international (+33…), ou null. Accepte « 06 39 98 12 34 », « 06.39.98.12.34 »,
 * « 0639981234 » et « +33 6 39 98 12 34 ».
 */
export function normaliserTelephone(valeur: unknown): string | null {
  if (typeof valeur !== "string" || valeur.length > 30) return null;
  const chiffres = valeur.trim().replace(/[\s.-]/g, "");
  const national = chiffres.startsWith("+33")
    ? `0${chiffres.slice(3)}`
    : chiffres;
  return /^0[1-9]\d{8}$/.test(national) ? `+33${national.slice(1)}` : null;
}

/** « +33639981234 » devient « 06 39 98 12 34 ». */
export function ecrireTelephone(international: string): string {
  const national = `0${international.slice(3)}`;
  return national.replace(/(\d{2})(?=\d)/g, "$1 ");
}

/** Valide les quatre champs ; rend soit les coordonnées normalisées, soit le message de chaque champ refusé. */
export function validerCoordonnees(
  brut: Record<string, unknown>,
):
  | { ok: true; coordonnees: Coordonnees }
  | { ok: false; erreurs: ErreursDeChamps } {
  const erreurs: ErreursDeChamps = {};
  const prenom = validerNom(brut.prenom, MESSAGES.prenomVide);
  const nom = validerNom(brut.nom, MESSAGES.nomVide);
  const email = normaliserEmail(brut.email);
  const telephone = normaliserTelephone(brut.telephone);
  if (!prenom.ok) erreurs.prenom = prenom.message;
  if (!nom.ok) erreurs.nom = nom.message;
  if (!email) erreurs.email = MESSAGES.email;
  if (!telephone) erreurs.telephone = MESSAGES.telephone;
  if (prenom.ok && nom.ok && email && telephone) {
    return {
      ok: true,
      coordonnees: { prenom: prenom.valeur, nom: nom.valeur, email, telephone },
    };
  }
  return { ok: false, erreurs };
}
