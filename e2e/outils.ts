import type { APIRequestContext, Page } from "@playwright/test";

// Les outils des scénarios de réservation : l'horloge de la démonstration, des coordonnées de test,
// et la saisie du formulaire comme le ferait un client.

export type Client = {
  prenom: string;
  nom: string;
  email: string;
  telephone: string;
};

export const CAMILLE: Client = {
  prenom: "Camille",
  nom: "Roux",
  email: "camille.roux@example.com",
  telephone: "06 39 98 12 34",
};

export const HUGO: Client = {
  prenom: "Hugo",
  nom: "Lefèvre",
  email: "hugo.lefevre@example.com",
  telephone: "06 51 22 87 40",
};

/** Un client différent à chaque numéro. */
export const client = (n: number): Client => ({
  prenom: "Client",
  nom: `Visiteur ${String.fromCodePoint(65 + (n % 26))}`,
  email: `client${n}@example.com`,
  telephone: `06 12 00 ${String(Math.floor(n / 100)).padStart(2, "0")} ${String(n % 100).padStart(2, "0")}`,
});

/** Repart d'une réservation vide, l'horloge du serveur figée à cet instant (« 2027-03-09T13:00:00+01:00 »). */
export async function nousSommesLe(
  request: APIRequestContext,
  instant: string,
) {
  const vide = await request.post("/api/pilotage/reinitialiser");
  if (!vide.ok())
    throw new Error(
      `Pilotage indisponible (${vide.status()}) : HORLOGE_PILOTABLE=oui ?`,
    );
  await reglerHorloge(request, instant);
}

export async function reglerHorloge(
  request: APIRequestContext,
  instant: string | null,
) {
  const r = await request.post("/api/pilotage/horloge", { data: { instant } });
  if (!r.ok())
    throw new Error(`L'horloge n'a pas pu être réglée (${r.status()}).`);
}

/** Une demande de retenue envoyée comme la page la fait partir, depuis le site lui-même. */
export function demanderRetenue(
  request: APIRequestContext,
  baseURL: string,
  creneau: string,
  qui: Client,
  autres: Record<string, unknown> = {},
) {
  return request.post("/api/retenues", {
    headers: { Origin: new URL(baseURL).origin },
    data: {
      creneau,
      ...qui,
      conditions: true,
      conditionsVersion: "2026-12-04",
      accordMoinsDe24h: false,
      ...autres,
    },
  });
}

export async function remplirCoordonnees(page: Page, qui: Client) {
  await page.getByLabel("Prénom").fill(qui.prenom);
  await page.getByLabel("Nom", { exact: true }).fill(qui.nom);
  await page.getByLabel("E-mail").fill(qui.email);
  await page.getByLabel("Téléphone").fill(qui.telephone);
}

export const accepterLesConditions = (page: Page) =>
  page.getByLabel(/J'accepte les conditions générales/).check();

export const payer = (page: Page) =>
  page.getByRole("button", { name: "Payer l'acompte de 20 €" });

export const jour = (page: Page, nom: string) =>
  page.getByRole("group", { name: nom });

/** Le lien d'un créneau proposé, par son nom complet : « Jeudi 11 mars à 14 h 30 ». */
export const creneau = (page: Page, nom: string) =>
  page.getByRole("link", { name: nom, exact: true });

/** Le défilement de côté : la largeur du contenu ne dépasse pas celle de l'écran. */
export async function largeurs(page: Page) {
  return page.evaluate(() => ({
    contenu: document.documentElement.scrollWidth,
    ecran: document.documentElement.clientWidth,
  }));
}

/** Sur la page de paiement du prestataire, le libellé qui annonce le créneau et la fin de la retenue. */
export const retenuSurLaPageDePaiement = (page: Page, heure: string) =>
  page.getByText(`créneau retenu jusqu'à ${heure}`);

/** Le prestataire simulé, que le navigateur et les scénarios joignent dans le même runner. */
export const PRESTATAIRE =
  process.env.PSP_SIMULE_URL_PUBLIQUE ?? "http://localhost:4010";

/** Une commande du pilotage du prestataire simulé (preview et poste seulement). */
export async function piloterLePrestataire(
  request: APIRequestContext,
  chemin: string,
  corps: unknown = {},
) {
  const r = await request.post(`${PRESTATAIRE}/_simulateur/${chemin}`, {
    data: corps,
  });
  if (!r.ok())
    throw new Error(
      `Pilotage du prestataire simulé indisponible (${r.status()}) : PSP_SIMULE_CONTROLES=1 ?`,
    );
}

/** La carte saisie sur la page du prestataire : nom et e-mail différents de ceux donnés à l'atelier. */
export async function payerAvecLaCarte(page: Page, carte: string) {
  await page.getByLabel("E-mail").fill("c.roux@example.org");
  await page.getByLabel("Nom du titulaire de la carte").fill("C. Roux");
  await page.getByLabel("Numéro de carte").fill(carte);
  await page.getByLabel("Expiration (MM/AA)").fill("12/29");
  await page.getByLabel("Code de sécurité (CVC)").fill("123");
  await page.getByRole("button", { name: "Réserver" }).click();
}
