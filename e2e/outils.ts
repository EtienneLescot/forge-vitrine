import type { APIRequestContext, Locator, Page } from "@playwright/test";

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

/** L'élément qui a le focus montre-t-il un contour visible ? */
export async function focusVisible(cible: Locator) {
  return cible.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      visible: el.matches(":focus-visible"),
      contour: style.outlineStyle,
      epaisseur: Number.parseFloat(style.outlineWidth),
    };
  });
}
