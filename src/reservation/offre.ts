// Ce que le client réserve et paie : la révision complète, son acompte, et les conditions acceptées.
import { COORDONNEES, PRESTATIONS } from "@/contenu/atelier";

const REVISION = PRESTATIONS.find((p) => p.nom === "Révision complète");

/** Le prix de la révision complète, en euros TTC : celui de la page d'accueil. */
export const PRIX_REVISION = REVISION?.prix.montant ?? 59;
/** L'acompte payé en ligne, fixé par le serveur, jamais lu depuis le navigateur. */
export const ACOMPTE = 20;
export const RESTE_A_REGLER = PRIX_REVISION - ACOMPTE;

/** La version des conditions générales et d'annulation en vigueur ; la réservation garde celle acceptée. */
export const CONDITIONS = {
  version: "2026-12-04",
  libelle: "version du 4 décembre 2026",
} as const;

export const TELEPHONE_ATELIER = COORDONNEES.telephone;
