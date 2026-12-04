// Les alertes de la supervision, avec leur destinataire et leur geste attendu (ADR 0003). Chacune est
// écrite deux fois : une ligne structurée dans les journaux de l'application, que l'hébergeur transmet
// à sa supervision, et une ligne de la table `alertes`, que l'opérateur consulte. Une clé d'unicité :
// rejouée, une alerte n'est enregistrée et journalisée qu'une fois. Jamais de donnée personnelle.
import { desc } from "drizzle-orm";
import type { Db } from "@/db/client";
import { alertes } from "@/db/schema";

const OPERATEUR = "opérateur";
const CLAIRE = "Claire";

export const TYPES_D_ALERTE = {
  "montant-inattendu": {
    destinataires: [OPERATEUR],
    geste:
      "Lire le paiement chez le prestataire et rembourser le client si besoin : rien n'a été confirmé.",
  },
  "avis-refuses": {
    destinataires: [OPERATEUR],
    geste:
      "Vérifier le secret des avis ; chercher une tentative de falsification.",
  },
  ecart: {
    destinataires: [OPERATEUR],
    geste: "Lire l'écart : avis perdu, ou paiement sans réservation.",
  },
  "remboursement-non-demande": {
    destinataires: [CLAIRE, OPERATEUR],
    geste:
      "Vérifier qu'il vient de l'atelier, puis garder ou annuler la réservation ; sinon, traiter comme une clé compromise. Le créneau reste réservé d'ici là.",
  },
  "remboursement-en-attente": {
    destinataires: [CLAIRE, OPERATEUR],
    geste:
      "Recharger le solde chez le prestataire, ou attendre : il exécutera le remboursement. Ne jamais rembourser autrement.",
  },
  "remboursement-en-echec": {
    destinataires: [CLAIRE, OPERATEUR],
    geste:
      "Rembourser le client par un autre moyen et l'enregistrer ; si l'échec vient d'une contestation, répondre à la contestation.",
  },
  contestation: {
    destinataires: [CLAIRE],
    geste:
      "Répondre à la contestation dans le tableau de bord du prestataire, dans le délai du réseau (7 à 21 jours).",
  },
  "prestataire-en-erreur": {
    destinataires: [OPERATEUR],
    geste:
      "Consulter l'état du prestataire ; rien à redémarrer, le téléphone de l'atelier reste ouvert.",
  },
  "verification-en-erreur": {
    destinataires: [OPERATEUR],
    geste:
      "Lire les journaux de l'application : la vérification bute sur un événement ou un remboursement, et le reprendra au passage suivant.",
  },
  "refus-du-prestataire": {
    destinataires: [OPERATEUR],
    geste: "Vérifier la clé d'API, sa rotation et la politique d'accès.",
  },
} as const;

export type TypeDAlerte = keyof typeof TYPES_D_ALERTE;

export type Alerte = {
  readonly type: TypeDAlerte;
  /** Ce qui rend l'alerte unique : la même clé n'est enregistrée qu'une fois. */
  readonly cle: string;
  readonly instant: Date;
  readonly reservation?: string | null;
  readonly references?: readonly string[];
};

/** Lève une alerte ; vrai si elle est nouvelle. */
export async function alerter(db: Db, alerte: Alerte): Promise<boolean> {
  const { destinataires, geste } = TYPES_D_ALERTE[alerte.type];
  const inseree = await db
    .insert(alertes)
    .values({
      cle: `${alerte.type}:${alerte.cle}`,
      type: alerte.type,
      destinataires: [...destinataires],
      geste,
      instant: alerte.instant,
      reservation: alerte.reservation ?? null,
      referencesPrestataire: alerte.references ? [...alerte.references] : null,
    })
    .onConflictDoNothing({ target: alertes.cle })
    .returning({ id: alertes.id });
  if (inseree.length === 0) return false;
  console.error(
    "ALERTE " +
      JSON.stringify({
        type: alerte.type,
        destinataires,
        geste,
        reservation: alerte.reservation ?? null,
        references: alerte.references ?? [],
      }),
  );
  return true;
}

/** Les alertes enregistrées, de la plus récente à la plus ancienne. */
export async function dernieresAlertes(db: Db, limite = 50) {
  return db
    .select({
      type: alertes.type,
      destinataires: alertes.destinataires,
      geste: alertes.geste,
      instant: alertes.instant,
      reservation: alertes.reservation,
      references: alertes.referencesPrestataire,
    })
    .from(alertes)
    .orderBy(desc(alertes.id))
    .limit(limite);
}
