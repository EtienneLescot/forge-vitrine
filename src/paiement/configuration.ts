// La configuration du prestataire de paiement et son garde-fou de branchement (ADR 0003, règle 3 ;
// modèle de menaces, M25). Elle se lit dans l'environnement ; un branchement dangereux est refusé,
// avec un message qui ne contient jamais la clé.

/** Les variables d'environnement lues, sans exiger les autres. */
type Variables = Readonly<Record<string, string | undefined>>;

export type ConfigurationDuPaiement = {
  readonly cleApi: string;
  /** L'hôte de l'API, pour le simulateur ; null pour l'API de Stripe. */
  readonly api: {
    readonly host: string;
    readonly port: number;
    readonly protocol: "http" | "https";
  } | null;
  /** L'adresse publique du site, sans barre finale : la seule source des adresses de retour (M9). */
  readonly siteUrl: string;
  /** Le secret de signature des avis ; null sans avis (poste sans paiement complet). */
  readonly secretAvis: string | null;
};

/** Un branchement refusé : le serveur ne démarre pas. */
export class BranchementRefuse extends Error {
  constructor(raison: string) {
    super(`Paiement : branchement refusé. ${raison}`);
    this.name = "BranchementRefuse";
  }
}

const HOTE_STRIPE = "api.stripe.com";

type GenreDeCle = "production" | "test" | "demonstration";

function genreDeCle(cle: string): GenreDeCle {
  if (/^(sk|rk)_live_/.test(cle)) return "production";
  if (/^(sk|rk)_test_/.test(cle)) return "test";
  return "demonstration";
}

function adresse(texte: string, nom: string): URL {
  let url: URL;
  try {
    url = new URL(texte);
  } catch {
    throw new BranchementRefuse(`${nom} n'est pas une adresse valide.`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new BranchementRefuse(`${nom} doit être une adresse http ou https.`);
  }
  return url;
}

/** Une clé de production : seulement vers Stripe, avec un site en HTTPS, jamais avec l'horloge de démonstration. */
function verifierCleDeProduction(
  versStripe: boolean,
  site: URL,
  env: Variables,
): void {
  if (!versStripe) {
    throw new BranchementRefuse(
      "Une clé de production ne part que vers l'API de Stripe, jamais vers un autre hôte.",
    );
  }
  if (site.protocol !== "https:") {
    throw new BranchementRefuse(
      "Avec une clé de production, SITE_URL doit être en HTTPS.",
    );
  }
  if (env.HORLOGE_PILOTABLE === "oui") {
    throw new BranchementRefuse(
      "Une clé de production ne tourne jamais avec l'horloge de démonstration.",
    );
  }
}

/** L'adresse de l'API visée, et si c'est celle de Stripe (vide, ou api.stripe.com en HTTPS). */
function cibleDeLApi(env: Variables): { api: URL | null; versStripe: boolean } {
  const texteApi = env.PAIEMENT_API_URL?.trim();
  const api = texteApi ? adresse(texteApi, "PAIEMENT_API_URL") : null;
  const versStripe = !api || api.hostname === HOTE_STRIPE;
  if (api && versStripe && api.protocol !== "https:") {
    throw new BranchementRefuse("L'API de Stripe ne se joint qu'en HTTPS.");
  }
  return { api, versStripe };
}

/** Lit et vérifie la configuration du paiement ; lève BranchementRefuse si elle est absente ou dangereuse. */
export function lireConfigurationDuPaiement(
  env: Variables = process.env,
): ConfigurationDuPaiement {
  const cle = env.PAIEMENT_CLE_API?.trim();
  if (!cle) throw new BranchementRefuse("PAIEMENT_CLE_API n'est pas définie.");
  const texteSite = env.SITE_URL?.trim();
  if (!texteSite) throw new BranchementRefuse("SITE_URL n'est pas définie.");
  const site = adresse(texteSite, "SITE_URL");
  const { api, versStripe } = cibleDeLApi(env);

  const genre = genreDeCle(cle);
  if (genre === "production") verifierCleDeProduction(versStripe, site, env);
  if (genre === "demonstration" && versStripe) {
    throw new BranchementRefuse(
      "Une clé de démonstration ne part jamais vers l'API réelle de Stripe : réglez PAIEMENT_API_URL sur le simulateur.",
    );
  }

  return {
    cleApi: cle,
    api:
      api && !versStripe
        ? {
            host: api.hostname,
            port: Number(api.port) || (api.protocol === "https:" ? 443 : 80),
            protocol: api.protocol === "https:" ? "https" : "http",
          }
        : null,
    siteUrl: site.origin,
    secretAvis: env.PAIEMENT_SECRET_AVIS?.trim() || null,
  };
}

/**
 * Le garde-fou du démarrage. En production, la configuration est exigée et vérifiée, secret des avis
 * compris. Ailleurs, sans clé, le serveur démarre sans paiement en ligne ; avec une clé, elle est
 * vérifiée de même. Aucun message ne contient la clé ni le secret.
 */
export function verifierBranchementAuDemarrage(
  env: Variables = process.env,
): void {
  const production = env.NODE_ENV === "production";
  if (!production && !env.PAIEMENT_CLE_API?.trim()) return;
  const config = lireConfigurationDuPaiement(env);
  if (production && !config.secretAvis) {
    throw new BranchementRefuse(
      "PAIEMENT_SECRET_AVIS n'est pas défini : les avis du prestataire ne pourraient pas être authentifiés.",
    );
  }
}
