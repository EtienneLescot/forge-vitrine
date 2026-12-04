import Link from "next/link";
import { COORDONNEES, lienTelephone } from "@/contenu/atelier";
import { SITE } from "@/site";
import { Icone, Roue } from "./icones";

export type LienDeNavigation = {
  readonly href: string;
  readonly libelle: string;
  readonly courant?: boolean;
};

/** L'en-tête du site : la marque, la navigation et le bouton d'appel. */
export function EnTete({ liens }: { liens: readonly LienDeNavigation[] }) {
  return (
    <header className="entete">
      <div className="conteneur">
        <Link className="marque" href="/" prefetch={false}>
          <span className="marque-logo" aria-hidden="true">
            <Roue />
          </span>
          <span className="marque-nom">
            {SITE.nom}
            <small>Atelier de réparation de vélos à Nancy</small>
          </span>
        </Link>
        <nav className="navigation" aria-label="Navigation principale">
          <ul>
            {liens.map(({ href, libelle, courant }) => (
              <li key={href}>
                <a href={href} aria-current={courant ? "page" : undefined}>
                  {libelle}
                </a>
              </li>
            ))}
          </ul>
          <a
            className="bouton bouton-vert bouton-compact"
            href={lienTelephone(COORDONNEES.telephone)}
          >
            <Icone nom="tel" />
            Appeler
          </a>
        </nav>
      </div>
    </header>
  );
}
