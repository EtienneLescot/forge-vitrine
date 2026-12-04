import type { APIRequestContext, Browser, Page } from "@playwright/test";
import { etape, expect, montrer, test } from "forge-kit/lib/demo.mjs";
import {
  accepterLesConditions,
  CAMILLE,
  creneau,
  demanderRetenue,
  HUGO,
  nousSommesLe,
  payer,
  payerAvecLaCarte,
  piloterLePrestataire,
  PRESTATAIRE,
  reglerHorloge,
  remplirCoordonnees,
} from "./outils";

// Les avis du prestataire, joués avec le simulateur : il signe et livre ses avis à l'application, et
// son pilotage les retient pour en livrer d'autres avant. Nous sommes le mardi 9 mars 2027. Les cas
// d'avis faux, trop anciens, en double, dans le désordre ou perdus sont prouvés en intégration, contre
// le même simulateur et le SDK officiel (src/paiement/avis.test.ts).
const A_13H07 = "2027-03-09T13:07:00+01:00";
const JEUDI_11_MARS_14H30 = "2027-03-11T13:30:00.000Z";
const SAMEDI_13_MARS_MIDI = "2027-03-13T11:00:00.000Z";
const CARTE_ACCEPTEE = "4242 4242 4242 4242";

test.beforeEach(async ({ request }) => {
  await piloterLePrestataire(request, "reinitialiser");
});

test.afterEach(async ({ request }) => {
  await reglerHorloge(request, null);
});

/** Camille retient le créneau à 13 h 07 et arrive sur la page de paiement du prestataire. */
async function partirPayer(page: Page, instant: string) {
  await nousSommesLe(page.request, A_13H07);
  await page.goto(
    `/reserver/coordonnees?creneau=${encodeURIComponent(instant)}`,
  );
  await remplirCoordonnees(page, CAMILLE);
  await accepterLesConditions(page);
  await payer(page).click();
  await expect(page).toHaveURL(/\/pay\/cs_/);
}

/**
 * Le navigateur de Camille se ferme avant d'être ramené sur le site : la réponse du prestataire au
 * paiement, qui le renverrait vers la page de retour, ne mène nulle part.
 */
const fermerAvantLeRetour = (page: Page) =>
  page.route(`${PRESTATAIRE}/pay/**`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const reponse = await route.fetch({ maxRedirects: 0 });
    if (reponse.status() !== 303) return route.fulfill({ response: reponse });
    return route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><title>Navigateur fermé</title><p>Paiement envoyé. Le navigateur est fermé avant le retour sur le site.</p>",
    });
  });

/** Les avis livrés par le simulateur, une fois les livraisons en cours terminées. */
async function avisLivres(request: APIRequestContext) {
  const r = await request.get(
    `${PRESTATAIRE}/_simulateur/livraisons?attendre=1`,
  );
  return (await r.json()) as {
    data: { type: string; statut: number }[];
  };
}

const confirmee = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Votre révision est réservée" });

/** Un autre navigateur, celui d'un autre client. */
async function autreNavigateur(browser: Browser, baseURL?: string) {
  const contexte = await browser.newContext({ baseURL, locale: "fr-FR" });
  return { contexte, page: await contexte.newPage() };
}

test("[paiement/confirmee-sans-revenir-sur-le-site] Camille paie puis ferme son navigateur : l'avis signé du prestataire confirme sa réservation, que « Ma réservation » affiche", async ({
  page,
  browser,
  baseURL,
}) => {
  const contexte = page.context();
  await etape(
    page,
    "Étant donné que Camille Roux a payé 20 € pour le jeudi 11 mars 2027 à 14 h 30 puis fermé son navigateur avant le retour sur le site",
    async () => {
      await partirPayer(page, JEUDI_11_MARS_14H30);
      await fermerAvantLeRetour(page);
      await payerAvecLaCarte(page, CARTE_ACCEPTEE);
    },
  );
  await page.close();
  await etape(
    await contexte.newPage(),
    "Quand le prestataire envoie son avis signé de paiement réussi",
    async () => {
      const { data } = await avisLivres(contexte.request);
      expect(
        data.filter((l) => l.type === "checkout.session.completed"),
      ).toContainEqual(expect.objectContaining({ statut: 200 }));
    },
  );
  // La retenue a pris fin : seule une réservation confirmée tient encore le créneau.
  await reglerHorloge(contexte.request, "2027-03-09T13:30:00+01:00");
  const onglet = await contexte.newPage();
  await etape(
    onglet,
    "Alors la réservation de Camille est confirmée",
    async () => {
      await onglet.goto("/reserver/ma-reservation");
      await expect(confirmee(onglet)).toBeVisible();
      await expect(onglet.locator(".details")).toContainText(
        "Jeudi 11 mars, 14 h 30",
      );
      await expect(onglet.getByText(/Merci Camille/)).toBeVisible();
      await montrer(onglet, confirmee(onglet), onglet.locator(".details"));
    },
  );
  const ailleurs = await autreNavigateur(browser, baseURL);
  await etape(
    ailleurs.page,
    "Et le créneau n'est plus proposé à personne",
    async () => {
      await ailleurs.page.goto("/reserver?semaine=2027-03-08");
      const jeudi = ailleurs.page.getByRole("group", {
        name: "Jeudi 11 mars",
      });
      await expect(jeudi).toBeVisible();
      await expect(
        creneau(ailleurs.page, "Jeudi 11 mars à 14 h 30"),
      ).toHaveCount(0);
      await expect(
        creneau(ailleurs.page, "Jeudi 11 mars à 15 h 30"),
      ).toHaveCount(1);
      await montrer(ailleurs.page, jeudi);
    },
  );
  await ailleurs.contexte.close();
});

test("[paiement/un-paiement-arrive-apres-la-reprise-du-creneau] payée à la dernière seconde, Camille est remboursée d'office car Hugo a repris le créneau, et « Ma réservation » le lui explique", async ({
  page,
  browser,
  baseURL,
}) => {
  const hugo = await autreNavigateur(browser, baseURL);
  await etape(
    page,
    "Étant donné que la retenue de Camille Roux pour le samedi 13 mars à 12 h a expiré à 13 h 22 et que Hugo Lefèvre a réservé ce créneau à 13 h 23",
    async () => {
      // L'avis de paiement de Camille reste en route chez le prestataire : il arrivera à 13 h 24.
      await piloterLePrestataire(page.request, "avis/retenir", {
        type: "checkout.session.completed",
      });
      await partirPayer(page, SAMEDI_13_MARS_MIDI);
      await fermerAvantLeRetour(page);
      await payerAvecLaCarte(page, CARTE_ACCEPTEE);
      await reglerHorloge(page.request, "2027-03-09T13:23:00+01:00");
      const retenue = await demanderRetenue(
        hugo.contexte.request,
        baseURL ?? "",
        SAMEDI_13_MARS_MIDI,
        HUGO,
      );
      expect(retenue.status()).toBe(201);
      const { paiement } = (await retenue.json()) as { paiement: string };
      await hugo.page.goto(paiement);
      await payerAvecLaCarte(hugo.page, CARTE_ACCEPTEE);
      await expect(confirmee(hugo.page)).toBeVisible();
    },
  );
  await etape(
    page,
    "Quand le paiement de Camille, validé à la dernière seconde, est confirmé par le prestataire à 13 h 24",
    async () => {
      await reglerHorloge(page.request, "2027-03-09T13:24:00+01:00");
      await piloterLePrestataire(page.request, "avis/liberer");
      const { data } = await avisLivres(page.request);
      expect(
        data.filter((l) => l.type === "checkout.session.completed"),
      ).toContainEqual(expect.objectContaining({ statut: 200 }));
    },
  );
  await page.unroute(`${PRESTATAIRE}/pay/**`);
  await etape(
    page,
    "Alors Camille est remboursée de 20 € automatiquement",
    async () => {
      const effectue = page.getByText(
        "Remboursement de 20 € effectué par notre prestataire",
      );
      await expect(async () => {
        await page.goto("/reserver/ma-reservation");
        await expect(effectue).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: 30_000 });
      await montrer(page, page.locator(".chronologie"));
    },
  );
  await etape(
    page,
    "Et « Ma réservation » lui explique que le créneau a été repris et que l'acompte lui est rendu",
    async () => {
      const titre = page.getByRole("heading", {
        level: 1,
        name: "Le créneau a été repris, votre acompte vous est rendu",
      });
      await expect(titre).toBeVisible();
      await expect(page.locator(".resultat .intro")).toContainText(
        "a été réservé entre-temps par un autre client",
      );
      await expect(page.locator(".chronologie")).toContainText(
        "après la fin de votre retenue à 13 h 22",
      );
      await montrer(page, titre, page.locator(".resultat .intro"));
    },
  );
  await etape(
    hugo.page,
    "Et la réservation de Hugo reste confirmée",
    async () => {
      await hugo.page.goto("/reserver/ma-reservation");
      await expect(confirmee(hugo.page)).toBeVisible();
      await expect(hugo.page.locator(".details")).toContainText(
        "Samedi 13 mars, 12 h",
      );
      await montrer(hugo.page, confirmee(hugo.page));
    },
  );
  await hugo.contexte.close();
});
