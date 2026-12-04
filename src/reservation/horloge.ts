// L'horloge du serveur, seule à faire foi. En démonstration seulement (HORLOGE_PILOTABLE=oui, posée par
// la preview et nulle part ailleurs), les scénarios la figent à leur instant : « nous sommes le mardi
// 9 mars 2027 à 13 h ». Sans cette variable, elle ne se règle pas.

/** Les variables d'environnement lues, sans exiger les autres. */
type Variables = Readonly<Record<string, string | undefined>>;

const CLE = Symbol.for("bicyclerie-mirabelle.horloge");
const global = globalThis as { [CLE]?: number };

export function horlogePilotable(env: Variables = process.env): boolean {
  return env.HORLOGE_PILOTABLE === "oui";
}

/** L'instant présent pour les règles de la réservation. */
export function maintenant(): Date {
  const fixe = horlogePilotable() ? global[CLE] : undefined;
  return new Date(fixe ?? Date.now());
}

/** Fige l'horloge à cet instant, ou la rend à l'heure réelle avec null. Refusé hors démonstration. */
export function reglerHorloge(instant: Date | null): void {
  if (!horlogePilotable())
    throw new Error("L'horloge n'est pas pilotable ici.");
  if (instant === null) delete global[CLE];
  else global[CLE] = instant.getTime();
}
