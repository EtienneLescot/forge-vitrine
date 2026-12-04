import { getDb } from "@/db/client";
import { revenirSansPayer } from "@/paiement/paiement";
import { prestataireDuServeur } from "@/paiement/prestataire";
import { empreinte, jetonDuNavigateur } from "@/reservation/demande-de-retenue";
import { maintenant } from "@/reservation/horloge";

// Le retour du client depuis la page du prestataire, sans payer (`cancel_url`). La redirection reste
// sur le site : une adresse relative, jamais construite depuis la requête.
const rediriger = (adresse: string) =>
  new Response(null, {
    status: 303,
    headers: {
      Location: adresse,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });

export async function GET(requete: Request) {
  const reference = new URL(requete.url).searchParams.get("reference");
  const jeton = jetonDuNavigateur(requete.headers);
  const issue = await revenirSansPayer(
    getDb(),
    prestataireDuServeur()?.prestataire ?? null,
    reference,
    jeton ? empreinte(jeton) : null,
    maintenant(),
  );
  switch (issue.statut) {
    case "liberee":
      return rediriger(
        `/reserver/coordonnees?creneau=${encodeURIComponent(issue.creneau.toISOString())}&retour=sans-payer`,
      );
    case "confirmee":
      return rediriger(
        `/reserver/confirmation?session_id=${encodeURIComponent(issue.sessionId)}`,
      );
    default:
      return rediriger("/reserver");
  }
}
