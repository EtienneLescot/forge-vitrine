// Côté navigateur : lire le jeton dans le fragment de l'adresse, qui n'est jamais envoyé au serveur
// par l'ouverture de la page, puis le transmettre dans le corps d'une requête POST (ADR 0002).
import type { CorpsDAnnulation, VueDAnnulation } from "@/paiement/annulation";
import type { Affichage } from "./annulation";

/** Ce qui désigne la réservation : le jeton du lien, ou, sans lui, le cookie et la référence affichée. */
export type DesignationDuNavigateur = {
  readonly jeton?: string;
  readonly reference?: string;
};

/** Le jeton du fragment « #… », s'il y en a un ; sinon, la page passe par le cookie de réservation. */
export function jetonDuFragment(fragment: string): string | null {
  const jeton = fragment.replace(/^#/, "").trim();
  return jeton === "" ? null : jeton;
}

const VUES: readonly VueDAnnulation["statut"][] = [
  "inconnue",
  "annulable",
  "trop-tard",
  "annulee",
];

const estUneVue = (corps: CorpsDAnnulation): corps is VueDAnnulation =>
  (VUES as readonly string[]).includes(corps.statut);

/**
 * Demande au serveur de voir ou d'annuler. Un refus, une limite ou une panne annoncée deviennent
 * « indisponible » ; une annulation dont la réponse s'est perdue en route est « incertaine » : elle a
 * pu partir, et le client doit le savoir avant de réessayer ou d'appeler.
 */
export async function demanderAnnulation(
  geste: "voir" | "annuler",
  designation: DesignationDuNavigateur,
  envoyer: typeof fetch = fetch,
): Promise<Affichage> {
  try {
    const reponse = await envoyer("/api/annulation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ geste, ...designation }),
      cache: "no-store",
      credentials: "same-origin",
    });
    const corps = (await reponse.json()) as CorpsDAnnulation;
    return estUneVue(corps) ? corps : { statut: "indisponible" };
  } catch {
    return { statut: geste === "annuler" ? "incertaine" : "indisponible" };
  }
}
