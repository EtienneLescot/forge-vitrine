// La limite de débit par adresse IP (modèle de menaces, M12). L'adresse ne sert qu'à cela : elle est
// prise au dernier proxy de confiance, hachée avec une clé aléatoire renouvelée à chaque fenêtre, et
// oubliée avec la fenêtre. La limite qui fait foi est celle par e-mail et téléphone, en base.
import { createHmac, randomBytes } from "node:crypto";

/** Les variables d'environnement lues, sans exiger les autres. */
type Variables = Readonly<Record<string, string | undefined>>;

/**
 * L'adresse du client, telle que l'a vue le dernier proxy de confiance. Chaque proxy ajoute à droite
 * de `x-forwarded-for` l'adresse de qui lui parle ; ce qui est plus à gauche vient du client et peut
 * être forgé. Avec N proxys de confiance, l'adresse est la N-ième en partant de la droite. Sans proxy
 * (preview), le serveur Next.js pose lui-même l'adresse du socket quand l'en-tête est absent.
 */
export function adresseDuClient(
  entetes: Headers,
  proxysDeConfiance: number,
): string {
  const adresses = (entetes.get("x-forwarded-for") ?? "")
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean);
  if (adresses.length === 0) return "inconnue";
  return adresses[
    Math.max(0, adresses.length - Math.max(1, proxysDeConfiance))
  ];
}

export function proxysDeConfiance(env: Variables = process.env): number {
  const n = Number.parseInt(env.PROXYS_DE_CONFIANCE ?? "1", 10);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

export class LimiteDeDebit {
  private fenetre = -1;
  private cle = randomBytes(32);
  private readonly comptes = new Map<string, number>();

  constructor(
    private readonly limite: number,
    private readonly dureeFenetreMs: number,
  ) {}

  /** Compte une demande de cette adresse ; faux si elle dépasse la limite de la fenêtre en cours. */
  accepter(adresse: string, instantMs: number): boolean {
    const fenetre = Math.floor(instantMs / this.dureeFenetreMs);
    if (fenetre !== this.fenetre) {
      this.fenetre = fenetre;
      this.cle = randomBytes(32);
      this.comptes.clear();
    }
    const empreinte = createHmac("sha256", this.cle)
      .update(adresse)
      .digest("base64url");
    const compte = (this.comptes.get(empreinte) ?? 0) + 1;
    this.comptes.set(empreinte, compte);
    return compte <= this.limite;
  }

  /** Les empreintes gardées : jamais l'adresse elle-même. */
  empreintes(): string[] {
    return [...this.comptes.keys()];
  }

  reinitialiser(): void {
    this.fenetre = -1;
    this.comptes.clear();
  }
}

/** 30 demandes de retenue par adresse et par fenêtre de 15 minutes, par instance de l'application. */
export const LIMITE_PAR_ADRESSE = 30;
export const FENETRE_MS = 15 * 60_000;

const CLE = Symbol.for("bicyclerie-mirabelle.limite-de-debit");
const global = globalThis as { [CLE]?: LimiteDeDebit };

export function limiteDesRetenues(): LimiteDeDebit {
  global[CLE] ??= new LimiteDeDebit(LIMITE_PAR_ADRESSE, FENETRE_MS);
  return global[CLE];
}
