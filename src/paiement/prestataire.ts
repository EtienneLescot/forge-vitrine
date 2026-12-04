// Le prestataire de paiement, par le SDK officiel de Stripe à version d'API épinglée (ADR 0001). Seul
// l'hôte change pour le simulateur. Le reste de l'application ne voit que trois opérations et des
// sessions réduites à ce qu'elle vérifie : rien de `customer_details` n'en sort (D1, M22).
import Stripe from "stripe";
import {
  lireConfigurationDuPaiement,
  type ConfigurationDuPaiement,
} from "./configuration";

export const VERSION_API = "2026-11-18.endive";

export type ParametresDeSession = Stripe.Checkout.SessionCreateParams;

/** Une session de paiement, réduite à ce que l'application vérifie. */
export type SessionLue = {
  readonly id: string;
  readonly statut: "open" | "complete" | "expired";
  readonly payee: boolean;
  readonly montant: number | null;
  readonly devise: string | null;
  readonly reference: string | null;
  readonly referenceMetadonnee: string | null;
  readonly paiement: string | null;
  readonly url: string | null;
};

export interface Prestataire {
  /** Ouvre une session ; la clé d'idempotence rend la même session à un réessai. */
  ouvrir(
    parametres: ParametresDeSession,
    cleIdempotence: string,
  ): Promise<SessionLue>;
  lire(id: string): Promise<SessionLue>;
  /** Expire une session ouverte ; sur une session déjà payée ou expirée, la rend telle qu'elle est. */
  expirer(id: string): Promise<SessionLue>;
}

/** Le prestataire n'a pas répondu, ou a répondu en erreur : l'issue de l'appel est inconnue. */
export class PrestataireIndisponible extends Error {
  constructor(readonly code: string) {
    super(`Prestataire de paiement indisponible (${code}).`);
    this.name = "PrestataireIndisponible";
  }
}

/** Le seul détail d'une erreur du SDK qui puisse être journalisé : son type et son code HTTP. */
function indisponible(erreur: unknown): PrestataireIndisponible {
  const e = erreur as { type?: string; statusCode?: number } | null;
  const code = e?.statusCode ? " " + String(e.statusCode) : "";
  return new PrestataireIndisponible((e?.type ?? "inconnue") + code);
}

const STATUTS = ["open", "complete", "expired"] as const;

function reduire(session: Stripe.Checkout.Session): SessionLue {
  const paiement = session.payment_intent;
  const statut = STATUTS.find((s) => s === session.status) ?? "open";
  return {
    id: session.id,
    statut,
    payee: session.payment_status === "paid",
    montant: session.amount_total,
    devise: session.currency,
    reference: session.client_reference_id,
    referenceMetadonnee: session.metadata?.reservation ?? null,
    paiement: typeof paiement === "string" ? paiement : (paiement?.id ?? null),
    url: session.url,
  };
}

function sessionInconnue(id: string): SessionLue {
  return {
    id,
    statut: "expired",
    payee: false,
    montant: null,
    devise: null,
    reference: null,
    referenceMetadonnee: null,
    paiement: null,
    url: null,
  };
}

export type ReglagesDuClient = {
  /** Le délai d'attente d'un appel, en millisecondes : 8 s, loin des 80 s par défaut du SDK. */
  readonly delaiMs?: number;
  /** Les réessais du SDK sans réponse, toujours avec la même clé d'idempotence. */
  readonly reessais?: number;
};

export function clientStripe(
  config: ConfigurationDuPaiement,
  { delaiMs = 8_000, reessais = 1 }: ReglagesDuClient = {},
): Stripe {
  return new Stripe(config.cleApi, {
    apiVersion: VERSION_API,
    ...(config.api ?? {}),
    timeout: delaiMs,
    maxNetworkRetries: reessais,
    telemetry: false,
  });
}

export function prestataireStripe(stripe: Stripe): Prestataire {
  return {
    async ouvrir(parametres, cleIdempotence) {
      try {
        return reduire(
          await stripe.checkout.sessions.create(parametres, {
            idempotencyKey: cleIdempotence,
          }),
        );
      } catch (erreur) {
        throw indisponible(erreur);
      }
    },
    async lire(id) {
      try {
        return reduire(await stripe.checkout.sessions.retrieve(id));
      } catch (erreur) {
        throw indisponible(erreur);
      }
    },
    async expirer(id) {
      try {
        return reduire(await stripe.checkout.sessions.expire(id));
      } catch (erreur) {
        const e = erreur as { type?: string; statusCode?: number };
        if (e.type !== "StripeInvalidRequestError") throw indisponible(erreur);
        // Une session que le prestataire ne connaît pas ne peut pas être payée : elle compte pour fermée.
        if (e.statusCode === 404) return sessionInconnue(id);
      }
      // Une session qui n'est plus ouverte (payée, ou déjà expirée) ne s'expire pas : on la relit.
      return this.lire(id);
    },
  };
}

const CLE = Symbol.for("bicyclerie-mirabelle.prestataire");
const global = globalThis as {
  [CLE]?: { prestataire: Prestataire; siteUrl: string } | null;
};

/** Le prestataire de ce processus et l'adresse du site ; null si le paiement n'est pas configuré. */
export function prestataireDuServeur(): {
  prestataire: Prestataire;
  siteUrl: string;
} | null {
  if (global[CLE] !== undefined) return global[CLE];
  let branche: { prestataire: Prestataire; siteUrl: string } | null = null;
  try {
    const config = lireConfigurationDuPaiement();
    branche = {
      prestataire: prestataireStripe(clientStripe(config)),
      siteUrl: config.siteUrl,
    };
  } catch {
    // Le garde-fou du démarrage a déjà refusé un branchement dangereux ; ici, pas de paiement en ligne.
  }
  global[CLE] = branche;
  return branche;
}
