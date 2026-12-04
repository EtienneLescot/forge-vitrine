// Les informations du site, et le chemin des ressources publiques sous GitHub Pages.

export const SITE = {
  nom: "La Bicyclerie Mirabelle",
  description:
    "Atelier de réparation et d'entretien de vélos. Entreprise fictive : site de démonstration de forge-kit.",
} as const;

/**
 * Le chemin d'une ressource de `public/`, préfixé par le chemin du site
 * (par exemple `/forge-vitrine` sur GitHub Pages). Next.js ne le fait pas pour
 * les images d'un export statique.
 */
export function cheminPublic(
  chemin: string,
  base = process.env.NEXT_PUBLIC_BASE_PATH ?? "",
): string {
  const propre = chemin.startsWith("/") ? chemin : `/${chemin}`;
  const racine = base.endsWith("/") ? base.slice(0, -1) : base;
  return `${racine}${propre}`;
}
