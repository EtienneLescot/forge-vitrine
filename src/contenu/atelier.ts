// Le contenu de la page d'accueil : les prestations et leurs tarifs, les horaires et les coordonnées
// de l'atelier, avec leur mise en forme à la française. Une seule source pour toute la page.

const INSECABLE = " ";

/** Remplace les espaces par des espaces insécables : le texte ne se coupe jamais en fin de ligne. */
export function insecable(texte: string): string {
  return texte.replaceAll(" ", INSECABLE);
}

export function capitaliser(texte: string): string {
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}

// Prestations et tarifs

/** Un tarif en euros TTC ; `aPartirDe` pour un tarif qui dépend de la prestation (« dès 10 € »). */
export type Prix = { readonly montant: number; readonly aPartirDe?: boolean };

export type Prestation = {
  readonly nom: string;
  readonly description: string;
  readonly prix: Prix;
  readonly etiquette?: string;
};

export const PRESTATIONS: readonly Prestation[] = [
  {
    nom: "Révision complète",
    description:
      "Freins, vitesses, roues, transmission et serrages\u00a0: tout le vélo est contrôlé, réglé et graissé.",
    prix: { montant: 59 },
    etiquette: "Idéale à la sortie de l'hiver",
  },
  {
    nom: "Réparation de crevaison",
    description:
      "Chambre à air réparée ou remplacée, pneu inspecté, roue remontée et gonflée à la bonne pression.",
    prix: { montant: 15 },
  },
  {
    nom: "Réglage des freins",
    description:
      "Patins ou plaquettes recentrés, câbles retendus\u00a0: un freinage net et progressif.",
    prix: { montant: 12 },
  },
  {
    nom: "Réglage du dérailleur",
    description:
      "Des vitesses qui passent du premier coup, sans saut de chaîne ni bruit de frottement.",
    prix: { montant: 15 },
  },
  {
    nom: "Entretien de vélo électrique",
    description:
      "La révision complète, plus le contrôle de la batterie, du moteur, des connexions et de l'affichage.",
    prix: { montant: 79 },
  },
  {
    nom: "Montage d'accessoires",
    description:
      "Éclairage, garde-boue, porte-bagages, siège enfant ou béquille\u00a0: posés et réglés.",
    prix: { montant: 10, aPartirDe: true },
  },
];

export function formaterMontant(montant: number): string {
  return `${montant}${INSECABLE}€`;
}

/** Le tarif en deux parties, pour que la page puisse écrire « dès » plus petit que le montant. */
export function formaterPrix(prix: Prix): {
  prefixe: string | null;
  montant: string;
} {
  return {
    prefixe: prix.aPartirDe ? "dès" : null,
    montant: formaterMontant(prix.montant),
  };
}

// Horaires

export type Jour =
  "lundi" | "mardi" | "mercredi" | "jeudi" | "vendredi" | "samedi" | "dimanche";

/** Une heure de la journée : 9 h 30 s'écrit `{ h: 9, min: 30 }`. */
export type Heure = { readonly h: number; readonly min: number };
export type Plage = { readonly ouverture: Heure; readonly fermeture: Heure };
/** Les horaires d'un jour ; `plage` vaut `null` quand l'atelier est fermé. */
export type Horaire = { readonly jour: Jour; readonly plage: Plage | null };
export type GroupeHoraire = { jours: Jour[]; plage: Plage | null };

const EN_SEMAINE: Plage = {
  ouverture: { h: 9, min: 30 },
  fermeture: { h: 18, min: 30 },
};

/** Du lundi au dimanche. */
export const HORAIRES: readonly Horaire[] = [
  { jour: "lundi", plage: null },
  { jour: "mardi", plage: EN_SEMAINE },
  { jour: "mercredi", plage: EN_SEMAINE },
  { jour: "jeudi", plage: EN_SEMAINE },
  { jour: "vendredi", plage: EN_SEMAINE },
  {
    jour: "samedi",
    plage: { ouverture: { h: 9, min: 0 }, fermeture: { h: 17, min: 0 } },
  },
  { jour: "dimanche", plage: null },
];

export function formaterHeure({ h, min }: Heure): string {
  const heures = `${h}${INSECABLE}h`;
  return min === 0
    ? heures
    : `${heures}${INSECABLE}${String(min).padStart(2, "0")}`;
}

/** « 9 h 30 – 18 h 30 », ou « Fermé ». */
export function formaterPlage(plage: Plage | null): string {
  if (!plage) return "Fermé";
  return `${formaterHeure(plage.ouverture)} – ${formaterHeure(plage.fermeture)}`;
}

const memeHeure = (a: Heure, b: Heure) => a.h === b.h && a.min === b.min;

function memePlage(a: Plage | null, b: Plage | null): boolean {
  if (!a || !b) return a === b;
  return (
    memeHeure(a.ouverture, b.ouverture) && memeHeure(a.fermeture, b.fermeture)
  );
}

/**
 * Les jours qui se suivent avec les mêmes horaires, regroupés pour un résumé
 * (« du mardi au vendredi »). La semaine est lue en boucle à partir du premier
 * jour d'ouverture qui suit un jour de fermeture : le dimanche et le lundi fermés
 * forment ainsi un seul groupe.
 */
export function regrouperHoraires(
  horaires: readonly Horaire[],
): GroupeHoraire[] {
  const n = horaires.length;
  const depart = Math.max(
    0,
    horaires.findIndex(
      (h, i) => h.plage !== null && horaires[(i + n - 1) % n].plage === null,
    ),
  );
  const groupes: GroupeHoraire[] = [];
  for (let k = 0; k < n; k++) {
    const { jour, plage } = horaires[(depart + k) % n];
    const dernier = groupes.at(-1);
    if (dernier && memePlage(dernier.plage, plage)) dernier.jours.push(jour);
    else groupes.push({ jours: [jour], plage });
  }
  return groupes;
}

const ABREGES: Record<Jour, string> = {
  lundi: "lun.",
  mardi: "mar.",
  mercredi: "mer.",
  jeudi: "jeu.",
  vendredi: "ven.",
  samedi: "sam.",
  dimanche: "dim.",
};

/**
 * Les jours d'un groupe, en toutes lettres :
 * - `abrege` pour un résumé court : « Samedi », « Mar. au ven. » ;
 * - `simple` : « dimanche et lundi » ;
 * - `article` pour une phrase : « le samedi », « du mardi au vendredi ».
 */
export function designerJours(
  jours: readonly Jour[],
  style: "abrege" | "simple" | "article",
): string {
  const premier = jours[0];
  const dernier = jours[jours.length - 1];
  if (style === "abrege") {
    if (jours.length === 1) return capitaliser(premier);
    const lien = jours.length === 2 ? "et" : "au";
    return capitaliser(`${ABREGES[premier]} ${lien} ${ABREGES[dernier]}`);
  }
  const article = style === "article" ? "le " : "";
  if (jours.length === 1) return `${article}${premier}`;
  if (jours.length === 2) return `${article}${premier} et ${article}${dernier}`;
  return `du ${premier} au ${dernier}`;
}

/** « Mardi au vendredi 9 h 30 – 18 h 30, samedi 9 h – 17 h » : les jours d'ouverture, en une ligne. */
export function horairesEnUneLigne(horaires: readonly Horaire[]): string {
  return capitaliser(
    regrouperHoraires(horaires)
      .filter((g) => g.plage !== null)
      .map((g) => {
        const jours =
          g.jours.length > 2
            ? `${g.jours[0]} au ${g.jours[g.jours.length - 1]}`
            : designerJours(g.jours, "simple");
        return `${jours} ${formaterPlage(g.plage)}`;
      })
      .join(", "),
  );
}

// Coordonnées

export type Coordonnees = {
  readonly rue: string;
  readonly codePostal: string;
  readonly ville: string;
  readonly telephone: string;
  readonly email: string;
};

export const COORDONNEES: Coordonnees = {
  rue: "8 rue des Rayons",
  codePostal: "54000",
  ville: "Nancy",
  telephone: "03 53 01 42 17",
  email: "contact@bicyclerie-mirabelle.example",
};

/** Le lien qui propose d'appeler un numéro français, au format international. */
export function lienTelephone(numero: string): string {
  const chiffres = numero.replaceAll(/\D/g, "");
  if (!/^0\d{9}$/.test(chiffres)) {
    throw new Error(
      `Numéro de téléphone français à dix chiffres attendu (lu : ${numero}).`,
    );
  }
  return `tel:+33${chiffres.slice(1)}`;
}

export function lienEmail(email: string): string {
  return `mailto:${email}`;
}

export function adresseSurUneLigne({
  rue,
  codePostal,
  ville,
}: Coordonnees): string {
  return `${rue}, ${codePostal} ${ville}`;
}
