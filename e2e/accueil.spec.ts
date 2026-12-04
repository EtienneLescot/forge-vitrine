import { expect, test, type Page } from "@playwright/test";

// Les valeurs attendues sont celles de l'intention, écrites ici telles quelles :
// le test échoue si la page s'en écarte, quelle que soit la façon dont elle est construite.
const TELEPHONE = "03 53 01 42 17";
const LIEN_APPEL = "tel:+33353014217";
const PRESTATIONS = [
  ["Révision complète", "59 €"],
  ["Réparation de crevaison", "15 €"],
  ["Réglage des freins", "12 €"],
  ["Réglage du dérailleur", "15 €"],
  ["Entretien de vélo électrique", "79 €"],
  ["Montage d'accessoires", "dès 10 €"],
] as const;

const prestations = (page: Page) =>
  page.getByRole("region", { name: "Nos prestations et tarifs" });
const carte = (page: Page, nom: string) =>
  prestations(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: nom, level: 3 }) });
/** Le texte de la carte commence par le nom de la prestation suivi de son tarif, et de rien d'autre. */
const nomPuisTarif = (nom: string, prix: string) =>
  new RegExp(`^${nom}\\s*${prix.replaceAll(" ", "\\s")}(?![\\d,])`);
const horaires = (page: Page) =>
  page.getByRole("table", { name: /Horaires d'ouverture/ });

test("la page d'accueil répond", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/La Bicyclerie Mirabelle/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Votre vélo réparé, souvent dans la journée.",
  );
});

test("[accueil/voir-le-prix-d-une-revision-complete] je lis le prix de la révision complète et que le devis est gratuit", async ({
  page,
}) => {
  await page.goto("/");
  const revision = carte(page, "Révision complète");
  await revision.scrollIntoViewIfNeeded();

  await expect(revision).toBeVisible();
  await expect(revision).toHaveText(nomPuisTarif("Révision complète", "59 €"));
  await expect(prestations(page)).toContainText("Le devis est gratuit");
});

test("[accueil/lire-les-six-prestations-et-leur-tarif] je lis les six prestations, chacune avec son tarif exact", async ({
  page,
}) => {
  await page.goto("/");
  await prestations(page).scrollIntoViewIfNeeded();

  await expect(prestations(page).getByRole("listitem")).toHaveCount(6);
  for (const [nom, prix] of PRESTATIONS) {
    await expect(carte(page, nom)).toHaveText(nomPuisTarif(nom, prix));
  }
  await expect(prestations(page)).toContainText(
    "la plupart des réparations sont faites dans la journée",
  );
});

test("[accueil/savoir-si-l-atelier-est-ouvert-le-samedi] je lis les horaires du samedi, et « Fermé » le dimanche et le lundi", async ({
  page,
}) => {
  await page.goto("/");
  await horaires(page).scrollIntoViewIfNeeded();

  const jour = (nom: string) => horaires(page).getByRole("row", { name: nom });
  await expect(jour("Samedi")).toContainText("9 h – 17 h");
  await expect(jour("Dimanche")).toContainText("Fermé");
  await expect(jour("Lundi")).toContainText("Fermé");
});

test("[accueil/lire-les-horaires-des-sept-jours] un lecteur d'écran annonce les sept jours avec leurs horaires", async ({
  page,
}) => {
  await page.goto("/");
  await horaires(page).scrollIntoViewIfNeeded();

  // Ce que l'arbre d'accessibilité expose : chaque jour en en-tête de ligne, ses horaires dans la cellule.
  await expect(horaires(page)).toMatchAriaSnapshot(`
    - table "Horaires d'ouverture de l'atelier, jour par jour":
      - rowgroup:
        - row "Lundi Fermé":
          - rowheader "Lundi"
          - cell "Fermé"
        - row "Mardi 9 h 30 – 18 h 30":
          - rowheader "Mardi"
          - cell "9 h 30 – 18 h 30"
        - row "Mercredi 9 h 30 – 18 h 30":
          - rowheader "Mercredi"
          - cell "9 h 30 – 18 h 30"
        - row "Jeudi 9 h 30 – 18 h 30":
          - rowheader "Jeudi"
          - cell "9 h 30 – 18 h 30"
        - row "Vendredi 9 h 30 – 18 h 30":
          - rowheader "Vendredi"
          - cell "9 h 30 – 18 h 30"
        - row "Samedi 9 h – 17 h":
          - rowheader "Samedi"
          - cell "9 h – 17 h"
        - row "Dimanche Fermé":
          - rowheader "Dimanche"
          - cell "Fermé"
  `);
});

// Les fenêtres de navigateur des ordinateurs courants, barres du navigateur déduites.
const ORDINATEURS = [
  { nom: "portable 1280 × 800", width: 1280, height: 800 },
  { nom: "fenêtre 1280 × 720", width: 1280, height: 720 },
  { nom: "portable 1366 × 768", width: 1366, height: 657 },
  { nom: "écran 1920 × 1080 à 125 %", width: 1536, height: 730 },
  { nom: "écran 1920 × 1080", width: 1920, height: 950 },
];

test("[accueil/trouver-le-telephone-et-l-adresse-des-l-arrivee] sur un ordinateur, je vois le téléphone et l'adresse sans faire défiler", async ({
  page,
}) => {
  await page.setViewportSize(ORDINATEURS[0]);
  await page.goto("/");
  const essentiel = page.getByRole("region", { name: "Infos pratiques" });
  const telephone = essentiel.getByRole("link", { name: TELEPHONE });
  const adresse = essentiel.getByRole("link", {
    name: /8 rue des Rayons\s+54000 Nancy/,
  });
  await expect(telephone).toHaveText(TELEPHONE);

  for (const { nom, width, height } of ORDINATEURS) {
    await test.step(nom, async () => {
      await page.setViewportSize({ width, height });
      await expect(telephone).toBeInViewport({ ratio: 1 });
      await expect(adresse).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    });
  }
});

test("[accueil/venir-a-l-atelier-mene-a-l-adresse-et-aux-horaires] « Venir à l'atelier » mène à l'adresse et aux horaires", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("main")
    .getByRole("link", { name: "Venir à l'atelier" })
    .click();

  await expect(page).toHaveURL(/#contact$/);
  const venir = page.getByRole("region", { name: "Horaires et adresse" });
  await expect(
    venir.getByRole("heading", { name: "Venir à l'atelier" }),
  ).toBeInViewport();
  await expect(horaires(page)).toBeInViewport();
  await expect(venir.locator("address")).toHaveText(
    /8 rue des Rayons\s+54000 Nancy/,
  );
  await expect(
    venir.getByRole("link", { name: TELEPHONE, exact: true }),
  ).toHaveAttribute("href", LIEN_APPEL);
  await expect(
    venir.getByRole("link", { name: "contact@bicyclerie-mirabelle.example" }),
  ).toHaveAttribute("href", "mailto:contact@bicyclerie-mirabelle.example");
});

test.describe("sur un téléphone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

  test("[accueil/lire-la-page-et-appeler-depuis-un-telephone] je lis toute la page sans zoomer ni défiler de côté, et j'appelle d'un geste", async ({
    page,
  }) => {
    await page.goto("/");

    // La page s'adapte à la largeur de l'écran, avec un texte lisible sans zoom.
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
      "content",
      /width=device-width/,
    );
    const taille = await page.evaluate(() =>
      Number.parseFloat(getComputedStyle(document.body).fontSize),
    );
    expect(taille).toBeGreaterThanOrEqual(16);

    // En faisant défiler jusqu'en bas : les prestations, les horaires, l'adresse.
    for (const etape of [
      prestations(page),
      carte(page, "Montage d'accessoires"),
      horaires(page),
      page.locator("address"),
      page.getByRole("contentinfo"),
    ]) {
      await etape.scrollIntoViewIfNeeded();
      await expect(etape).toBeInViewport();
    }
    await expect(page.locator("address")).toHaveText(
      /8 rue des Rayons\s+54000 Nancy/,
    );

    // Rien ne dépasse sur le côté.
    const largeurs = await page.evaluate(() => ({
      contenu: document.documentElement.scrollWidth,
      ecran: document.documentElement.clientWidth,
    }));
    expect(largeurs.ecran).toBe(375);
    expect(largeurs.contenu).toBeLessThanOrEqual(largeurs.ecran);

    // Le bouton d'appel propose d'appeler le numéro de l'atelier.
    const appeler = page.getByRole("link", {
      name: `Appeler le ${TELEPHONE}`,
    });
    await appeler.scrollIntoViewIfNeeded();
    await expect(appeler).toBeInViewport({ ratio: 1 });
    await expect(appeler).toHaveAttribute("href", LIEN_APPEL);
  });
});

test("[accueil/parcourir-la-page-au-clavier] chaque lien et chaque bouton s'atteint au clavier, avec un focus visible", async ({
  page,
}) => {
  await page.goto("/");
  // Les liens et boutons de la page elle-même (le serveur de développement ajoute les siens à part).
  const total = await page.evaluate(
    () => document.querySelectorAll("a[href], button").length,
  );
  expect(total).toBeGreaterThan(10);

  // Tab après Tab, on relève l'élément qui a le focus et son contour.
  const atteints: number[] = [];
  for (let i = 0; i < total + 5 && atteints.length < total; i++) {
    await page.keyboard.press("Tab");
    const focus = await page.evaluate(() => {
      const actif = document.activeElement;
      const tous = [...document.querySelectorAll("a[href], button")];
      if (!actif || !tous.includes(actif)) return null;
      const style = getComputedStyle(actif);
      return {
        rang: tous.indexOf(actif),
        visible: actif.matches(":focus-visible"),
        contour: style.outlineStyle,
        epaisseur: Number.parseFloat(style.outlineWidth),
      };
    });
    if (!focus) continue;
    expect(focus.visible).toBe(true);
    expect(focus.contour).toBe("solid");
    expect(focus.epaisseur).toBeGreaterThanOrEqual(2);
    atteints.push(focus.rang);
  }
  expect(atteints).toEqual([...Array(total).keys()]);

  // « Venir à l'atelier » s'active au clavier.
  const venir = page
    .getByRole("main")
    .getByRole("link", { name: "Venir à l'atelier" });
  await venir.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#contact$/);
  await expect(horaires(page)).toBeInViewport();
});

test("[accueil/parcourir-les-titres-de-la-page] les titres sont hiérarchisés, avec un seul titre de premier niveau", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Votre vélo réparé, souvent dans la journée.",
  );
  for (const titre of [
    "Nos prestations et tarifs",
    "Horaires d'ouverture",
    "Venir à l'atelier",
  ]) {
    await expect(
      page.getByRole("heading", { level: 2, name: titre }),
    ).toBeVisible();
  }
  await expect(
    prestations(page).getByRole("heading", { level: 3 }),
  ).toHaveCount(6);

  // Aucun niveau sauté : chaque titre descend d'un niveau au plus.
  const niveaux = await page
    .locator("h1, h2, h3, h4, h5, h6")
    .evaluateAll((titres) => titres.map((t) => Number(t.tagName.slice(1))));
  expect(niveaux[0]).toBe(1);
  niveaux.slice(1).forEach((niveau, i) => {
    expect(niveau).toBeGreaterThan(1);
    expect(niveau).toBeLessThanOrEqual(niveaux[i] + 1);
  });
});

test("[accueil/lire-que-l-atelier-est-fictif] le pied de page dit que l'atelier est fictif", async ({
  page,
}) => {
  await page.goto("/");
  const pied = page.getByRole("contentinfo");
  await pied.scrollIntoViewIfNeeded();

  await expect(pied).toBeInViewport();
  await expect(pied).toContainText(
    "Site de démonstration : la Bicyclerie Mirabelle est un atelier fictif.",
  );
});

test("[accueil/ne-charger-aucune-ressource-tierce] la page ne charge rien d'un autre site et ne dépose aucun cookie", async ({
  page,
  context,
}) => {
  const origines = new Set<string>();
  page.on("request", (requete) => origines.add(new URL(requete.url()).origin));

  await page.goto("/");
  await page.waitForLoadState("networkidle");

  const site = new URL(page.url()).origin;
  expect([...origines]).toEqual([site]);
  expect(await context.cookies()).toEqual([]);
});
