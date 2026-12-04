// Au démarrage du serveur : la tâche de fond de la réservation, dans le processus de l'application.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.DATABASE_URL)
    return;
  const [{ getDb }, { maintenant }, { demarrerTacheDeFond }] =
    await Promise.all([
      import("./db/client"),
      import("./reservation/horloge"),
      import("./reservation/tache-de-fond"),
    ]);
  demarrerTacheDeFond(getDb, maintenant);
}
