// Ce que la page des coordonnées envoie, et ce qu'elle fait de la réponse du serveur. Sans React :
// la page n'a plus qu'à afficher l'issue.
import type { ErreursDeChamps } from "./coordonnees";
import type { CorpsDeReponse } from "./demande-de-retenue";
import type { DescriptionDeCreneau } from "./description";

export type CorpsDeDemande = {
  creneau: string;
  prenom: string;
  nom: string;
  email: string;
  telephone: string;
  conditions: boolean;
  conditionsVersion: string;
  accordMoinsDe24h: boolean;
};

export function lireFormulaire(
  donnees: FormData,
  creneau: string,
  conditionsVersion: string,
): CorpsDeDemande {
  const texte = (nom: string) => {
    const v = donnees.get(nom);
    return typeof v === "string" ? v : "";
  };
  return {
    creneau,
    prenom: texte("prenom"),
    nom: texte("nom"),
    email: texte("email"),
    telephone: texte("telephone"),
    conditions: donnees.get("conditions") === "on",
    conditionsVersion,
    accordMoinsDe24h: donnees.get("accordMoinsDe24h") === "on",
  };
}

export type Issue =
  | { type: "paiement"; url: string }
  | {
      type: "champs";
      erreurs: ErreursDeChamps;
      creneau?: DescriptionDeCreneau;
    }
  | { type: "creneau-pris"; titre: string; proches: DescriptionDeCreneau[] }
  | { type: "message"; titre: string; texte: string };

export function messagesDeRefus(telephone: string) {
  const appeler = `appelez l'atelier au ${telephone}`;
  return {
    pris: "Ce créneau vient d'être réservé.",
    indisponible: "Ce créneau n'est plus proposé.",
    choisir:
      "Choisissez l'un des créneaux libres les plus proches : vos coordonnées sont gardées.",
    limite: {
      titre:
        "Trop de créneaux sont déjà retenus ou réservés avec cet e-mail ou ce téléphone.",
      texte: `Terminez les paiements en cours, ou ${appeler}.`,
    },
    debit: {
      titre: "Trop de demandes depuis votre connexion.",
      texte: `Réessayez dans quelques minutes, ou ${appeler}.`,
    },
    panne: {
      titre: "La réservation n'a pas pu aboutir.",
      texte: `Réessayez dans un instant, ou ${appeler}.`,
    },
    paiementIndisponible: {
      titre: "Le paiement en ligne est momentanément indisponible.",
      texte: `Le créneau n'est pas retenu. Réessayez dans quelques minutes, ou ${appeler} pour réserver.`,
    },
  };
}

/** Envoie la demande de retenue et traduit la réponse du serveur en ce que la page doit montrer. */
export async function demanderRetenue(
  envoyer: typeof fetch,
  corps: CorpsDeDemande,
  telephone: string,
): Promise<Issue> {
  const m = messagesDeRefus(telephone);
  let reponse: CorpsDeReponse;
  try {
    const r = await envoyer("/api/retenues", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corps),
    });
    reponse = (await r.json()) as CorpsDeReponse;
  } catch {
    return { type: "message", ...m.panne };
  }
  switch (reponse.statut) {
    case "retenue":
      // La seule adresse de paiement suivie est celle que le prestataire a rendue au serveur (M9).
      return /^https?:\/\//.test(reponse.paiement ?? "")
        ? { type: "paiement", url: reponse.paiement }
        : { type: "message", ...m.panne };
    case "paiement-indisponible":
      return { type: "message", ...m.paiementIndisponible };
    case "champs":
      return {
        type: "champs",
        erreurs: reponse.erreurs,
        creneau: reponse.creneau,
      };
    case "creneau-pris":
      return { type: "creneau-pris", titre: m.pris, proches: reponse.proches };
    case "creneau-indisponible":
      return {
        type: "creneau-pris",
        titre: m.indisponible,
        proches: reponse.proches,
      };
    case "limite-atteinte":
      return { type: "message", ...m.limite };
    case "trop-de-demandes":
      return { type: "message", ...m.debit };
    default:
      return { type: "message", ...m.panne };
  }
}
