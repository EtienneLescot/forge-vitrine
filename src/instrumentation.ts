// Au démarrage du serveur : le garde-fou de branchement du prestataire de paiement, qui refuse de
// démarrer sur un branchement dangereux (ADR 0003, règle 3), puis la tâche de fond de la réservation.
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
  ] = await Promise.all([
    import("./db/client"),
    import("./reservation/horloge"),
    import("./reservation/tache-de-fond"),
    import("./paiement/prestataire"),
  ]);
  demarrerTacheDeFond(
    getDb,
    maintenant,
    () => prestataireDuServeur()?.prestataire ?? null,
  );
}
