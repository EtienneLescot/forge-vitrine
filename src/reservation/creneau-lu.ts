/** Un créneau lu dans une adresse ou une demande, en ISO ; null s'il est absent ou illisible. */
export function lireCreneau(valeur: unknown): Date | null {
  if (typeof valeur !== "string" || valeur.length > 40) return null;
  const date = new Date(valeur);
  return Number.isNaN(date.getTime()) ? null : date;
}
