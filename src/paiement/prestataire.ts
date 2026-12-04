// Le prestataire de paiement, par le SDK officiel de Stripe à version d'API épinglée (ADR 0001). Seul
// l'hôte change pour le simulateur. Le reste de l'application ne voit que quelques opérations et des
// objets réduits à ce qu'elle vérifie : rien de `customer_details` ni du corps d'un avis n'en sort
// (D1, M22).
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

/** Un remboursement, réduit à ce que l'application rapproche. */
export type RemboursementLu = {
  readonly id: string;
  readonly statut: "pending" | "succeeded" | "failed" | "canceled";
  readonly montant: number;
  /** Le code d'échec du prestataire (`declined`, `charge_for_pending_refund_disputed`…). */
  readonly motifEchec: string | null;
};

/** Un événement du prestataire, réduit à ses références : jamais son contenu. */
export type EvenementLu = {
  readonly id: string;
  readonly type: string;
  /** L'instant de l'événement chez le prestataire, en secondes. */
  readonly creeLe: number;
  /** L'objet concerné : la session, le remboursement ou la contestation. */
  readonly objet: string | null;
  /** Le paiement concerné (payment_intent), quand l'objet en a un. */
  readonly paiement: string | null;
  /** Le code de motif d'une contestation. */
  readonly motif: string | null;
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
  /** Rembourse un paiement ; la clé d'idempotence rend le même remboursement à un réessai. */
  rembourser(
    paiement: string,
    montant: number,
    cleIdempotence: string,
    reservation: string,
  ): Promise<RemboursementLu>;
  /** Les remboursements d'un paiement, du plus récent au plus ancien, même ceux faits hors du site. */
  remboursements(paiement: string): Promise<RemboursementLu[]>;
  /** Les événements de ces types depuis cet instant (en secondes), toutes pages lues. */
  evenements(depuis: number, types: readonly string[]): Promise<EvenementLu[]>;
  evenement(id: string): Promise<EvenementLu>;
  /** Authentifie un avis : signature sur le corps brut, horodatage de moins de 5 minutes. */
  authentifier(corps: string, signature: string | null): EvenementLu;
}

/** Le prestataire n'a pas répondu, ou a répondu en erreur : l'issue de l'appel est inconnue. */
export class PrestataireIndisponible extends Error {
  constructor(
    readonly code: string,
    /** Le code HTTP de la réponse ; absent sans réponse. */
    readonly statut?: number,
  ) {
    super(`Prestataire de paiement indisponible (${code}).`);
    this.name = "PrestataireIndisponible";
  }
  /** Sans réponse, ou une erreur du serveur : l'opération a pu avoir lieu (ADR 0001, décision 7). */
  get issueInconnue(): boolean {
    return this.statut === undefined || this.statut >= 500;
  }
}

/** Un avis refusé : signature fausse ou absente, horodatage trop ancien, ou secret non configuré. */
export class AvisRefuse extends Error {
  constructor(readonly raison: "signature" | "non-configure") {
    super(`Avis refusé (${raison}).`);
    this.name = "AvisRefuse";
  }
}

/** La tolérance sur l'horodatage signé d'un avis : 5 minutes (modèle de menaces, M2). */
export const TOLERANCE_AVIS_S = 300;

/** Le seul détail d'une erreur du SDK qui puisse être journalisé : son type et son code HTTP. */
function indisponible(erreur: unknown): PrestataireIndisponible {
  const e = erreur as { type?: string; statusCode?: number } | null;
  const code = e?.statusCode ? " " + String(e.statusCode) : "";
  return new PrestataireIndisponible(
    (e?.type ?? "inconnue") + code,
    e?.statusCode,
  );
}

const STATUTS_DE_REMBOURSEMENT = [
  "pending",
  "succeeded",
  "failed",
  "canceled",
] as const;

function reduireRemboursement(r: Stripe.Refund): RemboursementLu {
  return {
    id: r.id,
    // `requires_action` (virements) ne concerne pas la carte : il compte comme en attente.
    statut: STATUTS_DE_REMBOURSEMENT.find((s) => s === r.status) ?? "pending",
    montant: r.amount,
    motifEchec: r.failure_reason ?? null,
  };
}

const texteOuNul = (v: unknown): string | null =>
  typeof v === "string" ? v : null;

/** Les seules références d'un événement : l'objet, son paiement, le motif d'une contestation. */
function reduireEvenement(e: Stripe.Event): EvenementLu {
  const objet = e.data.object as unknown as Record<string, unknown>;
  return {
    id: e.id,
    type: e.type,
    creeLe: e.created,
    objet: texteOuNul(objet.id),
    paiement: texteOuNul(objet.payment_intent),
    motif:
      e.type === "charge.dispute.created" ? texteOuNul(objet.reason) : null,
  };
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
  config: Pick<ConfigurationDuPaiement, "cleApi" | "api"> &
    Partial<ConfigurationDuPaiement>,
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

export function prestataireStripe(
  stripe: Stripe,
  secretAvis: string | null = null,
): Prestataire {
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
    async rembourser(paiement, montant, cleIdempotence, reservation) {
      try {
        return reduireRemboursement(
          await stripe.refunds.create(
            {
              payment_intent: paiement,
              amount: montant,
              reason: "requested_by_customer",
              metadata: { reservation },
            },
            { idempotencyKey: cleIdempotence },
          ),
        );
      } catch (erreur) {
        throw indisponible(erreur);
      }
    },
    async remboursements(paiement) {
      try {
        const liste = await stripe.refunds
          .list({ payment_intent: paiement, limit: 100 })
          .autoPagingToArray({ limit: 1000 });
        return liste.map(reduireRemboursement);
      } catch (erreur) {
        throw indisponible(erreur);
      }
    },
    async evenements(depuis, types) {
      try {
        const liste = await stripe.events
          .list({ created: { gte: depuis }, types: [...types], limit: 100 })
          .autoPagingToArray({ limit: 10_000 });
        return liste.map(reduireEvenement);
      } catch (erreur) {
        throw indisponible(erreur);
      }
    },
    async evenement(id) {
      try {
        return reduireEvenement(await stripe.events.retrieve(id));
      } catch (erreur) {
        throw indisponible(erreur);
      }
    },
    authentifier(corps, signature) {
      if (!secretAvis) throw new AvisRefuse("non-configure");
      try {
        return reduireEvenement(
          stripe.webhooks.constructEvent(
            corps,
            signature ?? "",
            secretAvis,
            TOLERANCE_AVIS_S,
          ),
        );
      } catch {
        throw new AvisRefuse("signature");
      }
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
      prestataire: prestataireStripe(clientStripe(config), config.secretAvis),
      siteUrl: config.siteUrl,
    };
  } catch {
    // Le garde-fou du démarrage a déjà refusé un branchement dangereux ; ici, pas de paiement en ligne.
  }
  global[CLE] = branche;
  return branche;
}
