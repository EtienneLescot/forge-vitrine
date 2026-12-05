// Le point d'entrée de la retenue : `POST /api/retenues`, en JSON, depuis la page des coordonnées.
// Dans l'ordre : origine (falsification de requête), débit par adresse IP, forme de la demande,
// champs, puis la retenue en base. Les coordonnées ne sont jamais journalisées ni renvoyées.
import { createHash, randomBytes } from "node:crypto";
import type { Db } from "@/db/client";
import { estUnCreneau, moinsDe24h } from "./calendrier";
import {
  MESSAGES,
  validerCoordonnees,
  type ErreursDeChamps,
} from "./coordonnees";
import { decrireCreneau, type DescriptionDeCreneau } from "./description";
import { adresseDuClient, type LimiteDeDebit } from "./limite-de-debit";
import { CONDITIONS } from "./offre";
import { dernierCreneauDuNavigateur, retenir } from "./retenue";
import { lireCreneau } from "./creneau-lu";

export const COOKIE_RESERVATION = "reservation";
const TAILLE_MAX = 4_096;

export type CorpsDeReponse =
  | { statut: "retenue"; jusqua: string; paiement: string }
  | {
      statut: "champs";
      erreurs: ErreursDeChamps;
      /** Le créneau tel qu'il se présente maintenant : il a pu passer sous les 24 h depuis l'ouverture de la page. */
      creneau?: DescriptionDeCreneau;
    }
  | {
      statut: "creneau-pris" | "creneau-indisponible";
      proches: DescriptionDeCreneau[];
    }
  | {
      statut:
        | "limite-atteinte"
        | "trop-de-demandes"
        | "origine-refusee"
        | "demande-invalide"
        | "indisponible"
        | "paiement-indisponible";
    };

/** Le départ vers le paiement d'une retenue faite : l'adresse de la page du prestataire, ou la panne. */
export type DepartVersLePaiement = (retenue: {
  reference: string;
  creneau: Date;
  jusqua: Date;
}) => Promise<{ statut: "ouverte"; url: string } | { statut: "indisponible" }>;

export type Dependances = {
  readonly db: Db;
  readonly maintenant: Date;
  readonly limite: LimiteDeDebit;
  readonly proxysDeConfiance: number;
  readonly partirPayer: DepartVersLePaiement;
};

/** L'empreinte SHA-256 d'un cookie de réservation : la seule forme gardée en base. */
export function empreinte(jeton: string): string {
  return createHash("sha256").update(jeton).digest("hex");
}

/** Le jeton du cookie de réservation que le navigateur présente, s'il en a la forme ; sinon null. */
export function jetonDuNavigateur(entetes: Headers): string | null {
  for (const morceau of (entetes.get("cookie") ?? "").split(";")) {
    const [nom, valeur] = morceau.trim().split("=");
    if (nom === COOKIE_RESERVATION && /^[\w-]{43}$/.test(valeur ?? "")) {
      return valeur;
    }
  }
  return null;
}

/** Le cookie de réservation : 256 bits d'aléa, illisible par les scripts, envoyé au seul site, jusqu'au créneau. */
export function cookieDeReservation(jeton: string, creneau: Date): string {
  return `${COOKIE_RESERVATION}=${jeton}; Path=/; Expires=${creneau.toUTCString()}; HttpOnly; Secure; SameSite=Lax`;
}

const repondre = (
  status: number,
  corps: CorpsDeReponse,
  entetes: Record<string, string> = {},
) =>
  Response.json(corps, {
    status,
    headers: { "Cache-Control": "no-store", ...entetes },
  });

/** La demande vient-elle d'une page du site ? Un autre site ne peut pas faire partir une retenue. */
export function origineDuSite(entetes: Headers): boolean {
  const origine = entetes.get("origin");
  const hote = entetes.get("x-forwarded-host") ?? entetes.get("host");
  const site = entetes.get("sec-fetch-site");
  if (!origine || !hote || (site && site !== "same-origin")) return false;
  try {
    return new URL(origine).host === hote;
  } catch {
    return false;
  }
}

/** Le corps, lu au plus jusqu'à TAILLE_MAX octets : une demande plus lourde est coupée sans être lue en entier. */
export async function lireTexteBorne(
  requete: Request,
  max = TAILLE_MAX,
): Promise<string | null> {
  if (Number(requete.headers.get("content-length") ?? 0) > max) return null;
  if (!requete.body) return "";
  const lecteur = requete.body.getReader();
  const morceaux: Uint8Array[] = [];
  let taille = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    taille += value.byteLength;
    if (taille > max) {
      await lecteur.cancel();
      return null;
    }
    morceaux.push(value);
  }
  return Buffer.concat(morceaux).toString("utf8");
}

/** Un corps JSON d'objet, borné à TAILLE_MAX octets ; null s'il manque, déborde ou ne se lit pas. */
export async function lireCorps(
  requete: Request,
): Promise<Record<string, unknown> | null> {
  if (!requete.headers.get("content-type")?.startsWith("application/json"))
    return null;
  const texte = await lireTexteBorne(requete);
  if (texte === null) return null;
  try {
    const corps: unknown = JSON.parse(texte);
    return corps && typeof corps === "object" && !Array.isArray(corps)
      ? (corps as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function traiterDemandeDeRetenue(
  requete: Request,
  { db, maintenant, limite, proxysDeConfiance, partirPayer }: Dependances,
): Promise<Response> {
  if (!origineDuSite(requete.headers))
    return repondre(403, { statut: "origine-refusee" });
  const adresse = adresseDuClient(requete.headers, proxysDeConfiance);
  if (!limite.accepter(adresse, Date.now()))
    return repondre(429, { statut: "trop-de-demandes" });

  const corps = await lireCorps(requete);
  const creneau = corps && lireCreneau(corps.creneau);
  if (!corps || !creneau || !estUnCreneau(creneau)) {
    return repondre(400, { statut: "demande-invalide" });
  }

  const validation = validerCoordonnees(corps);
  const erreurs: ErreursDeChamps = validation.ok
    ? {}
    : { ...validation.erreurs };
  if (
    corps.conditions !== true ||
    corps.conditionsVersion !== CONDITIONS.version
  ) {
    erreurs.conditions = MESSAGES.conditions;
  }
  const accord = corps.accordMoinsDe24h === true;
  if (moinsDe24h(creneau, maintenant) && !accord) {
    erreurs.accordMoinsDe24h = MESSAGES.accordMoinsDe24h;
  }
  if (!validation.ok || Object.keys(erreurs).length > 0) {
    return repondre(400, {
      statut: "champs",
      erreurs,
      creneau: decrireCreneau(creneau, maintenant),
    });
  }

  // Un navigateur qui a déjà un cookie de réservation le garde : ses retenues s'affichent ensemble.
  const jeton =
    jetonDuNavigateur(requete.headers) ?? randomBytes(32).toString("base64url");
  try {
    const issue = await retenir(
      db,
      {
        creneau,
        coordonnees: validation.coordonnees,
        accordMoinsDe24h: accord,
        conditionsVersion: CONDITIONS.version,
        cookieHache: empreinte(jeton),
      },
      maintenant,
    );
    switch (issue.statut) {
      case "retenue": {
        const dernier = await dernierCreneauDuNavigateur(db, empreinte(jeton));
        const cookie = {
          "Set-Cookie": cookieDeReservation(jeton, dernier ?? creneau),
        };
        const depart = await partirPayer({
          reference: issue.reference,
          creneau,
          jusqua: issue.jusqua,
        });
        if (depart.statut === "indisponible") {
          return repondre(503, { statut: "paiement-indisponible" }, cookie);
        }
        return repondre(
          201,
          {
            statut: "retenue",
            jusqua: issue.jusqua.toISOString(),
            paiement: depart.url,
          },
          cookie,
        );
      }
      case "creneau-pris":
      case "creneau-indisponible":
        return repondre(409, {
          statut: issue.statut,
          proches: issue.proches.map((p) => decrireCreneau(p, maintenant)),
        });
      case "accord-requis":
        return repondre(400, {
          statut: "champs",
          erreurs: { accordMoinsDe24h: MESSAGES.accordMoinsDe24h },
          creneau: decrireCreneau(creneau, maintenant),
        });
      case "limite-atteinte":
        return repondre(409, { statut: "limite-atteinte" });
    }
  } catch (erreur) {
    // Seulement le code de l'erreur : ni la requête, ni ses paramètres, qui portent des coordonnées.
    const code =
      (erreur as { cause?: { code?: string } }).cause?.code ?? "inconnu";
    console.error(`Retenue : la base n'a pas pu répondre (code ${code}).`);
    return repondre(503, { statut: "indisponible" });
  }
}
