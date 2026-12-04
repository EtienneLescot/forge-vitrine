// Au démarrage du serveur : le garde-fou de branchement du prestataire de paiement, qui refuse de
// démarrer sur un branchement dangereux (ADR 0003, règle 3), puis les deux tâches de fond : l'entretien
// des réservations et la vérification auprès du prestataire.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.DATABASE_URL)
    return;
  const { verifierBranchementAuDemarrage } =
    await import("./paiement/configuration");
  try {
    verifierBranchementAuDemarrage();
  } catch (erreur) {
    console.error((erreur as Error).message);
    process.exit(1);
  }
  const [
    { getDb },
    { maintenant },
    { demarrerTacheDeFond },
    { prestataireDuServeur },
    { demarrerVerification },
  ] = await Promise.all([
    import("./db/client"),
    import("./reservation/horloge"),
    import("./reservation/tache-de-fond"),
    import("./paiement/prestataire"),
    import("./paiement/verification"),
  ]);
  const prestataire = () => prestataireDuServeur()?.prestataire ?? null;
  demarrerTacheDeFond(getDb, maintenant, prestataire);
  demarrerVerification(getDb, maintenant, prestataire);
}
