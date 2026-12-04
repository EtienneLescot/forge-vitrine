import type { APIRequestContext, Browser, Page } from "@playwright/test";
import { etape, expect, montrer, test } from "forge-kit/lib/demo.mjs";
import {
  CAMILLE,
  creneau,
  demanderRetenue,
  nousSommesLe,
  payerAvecLaCarte,
  piloterLePrestataire,
  PRESTATAIRE,
  reglerHorloge,
} from "./outils";

// L'annulation par le client, jouée avec le prestataire simulé et l'horloge de la démonstration.
// Camille Roux réserve et paie le jeudi 11 mars 2027 à 14 h 30, le mardi 9 mars à 13 h 07 ; elle
// annule, ou essaie d'annuler, le mercredi 10 mars. Les demandes simultanées, la réponse incertaine
// du prestataire et l'échec d'un remboursement sont prouvés en intégration, contre le même
// simulateur et le SDK officiel (src/paiement/annulation.test.ts).
const A_13H07 = "2027-03-09T13:07:00+01:00";
const JEUDI_11_MARS_14H30 = "2027-03-11T13:30:00.000Z";
const MERCREDI_10H15 = "2027-03-10T10:15:00+01:00";
const CARTE_ACCEPTEE = "4242 4242 4242 4242";

test.beforeEach(async ({ request }) => {
  await piloterLePrestataire(request, "reinitialiser");
});

test.afterEach(async ({ request }) => {
  await reglerHorloge(request, null);
});

const confirmee = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Votre révision est réservée" });

const boutonAnnuler = (page: Page) =>
  page.getByRole("button", { name: "Annuler et être remboursé de 20 €" });

const annulee = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Réservation annulée" });

const nonValable = (page: Page) =>
  page.getByRole("heading", {
    level: 1,
    name: "Ce lien d'annulation n'est pas valable",
  });

/**
 * Camille a réservé le jeudi 11 mars à 14 h 30 le mardi à 13 h 07 et payé 20 € sur la page du
 * prestataire : rend le chemin de son lien d'annulation, montré une fois sur la confirmation.
 */
async function camilleAReserve(page: Page, baseURL: string): Promise<string> {
  await nousSommesLe(page.request, A_13H07);
  const retenue = await demanderRetenue(
    page.request,
    baseURL,
    JEUDI_11_MARS_14H30,
    CAMILLE,
  );
  expect(retenue.status()).toBe(201);
  const { paiement } = (await retenue.json()) as { paiement: string };
  await page.goto(paiement);
  await payerAvecLaCarte(page, CARTE_ACCEPTEE);
  await expect(confirmee(page)).toBeVisible();
  const lien = await page
    .getByRole("textbox", { name: "Votre lien d'annulation" })
    .inputValue();
  return new URL(lien).hash ? `/annuler${new URL(lien).hash}` : "";
}

/** Les demandes de remboursement reçues par le prestataire simulé. */
async function demandesDeRemboursement(request: APIRequestContext) {
  const r = await request.get(
    `${PRESTATAIRE}/_simulateur/requetes?methode=POST&chemin=/v1/refunds`,
  );
  return (
    (await r.json()) as { data: { parametres?: Record<string, string> }[] }
  ).data;
}

/** Montre dans la page ce que le prestataire a reçu : la preuve filmée d'une seule demande. */
async function montrerLesDemandes(page: Page, request: APIRequestContext) {
  const demandes = await demandesDeRemboursement(request);
  const montants = demandes
    .map((d) => String(Number(d.parametres?.amount) / 100) + " €")
    .join(", ");
  await page.setContent(
    `<main><p id="demandes">Demandes de remboursement reçues par le prestataire : ${demandes.length}${montants ? ", de " + montants : ""}</p></main>`,
  );
  await montrer(page, page.locator("#demandes"));
  return demandes;
}

/** Le calendrier vu d'un autre navigateur, pour savoir si le créneau est de nouveau proposé à tous. */
async function calendrierAilleurs(browser: Browser, baseURL?: string) {
  const contexte = await browser.newContext({ baseURL, locale: "fr-FR" });
  const page = await contexte.newPage();
  await page.goto("/reserver?semaine=2027-03-08");
  return { contexte, page };
}

test("[annulation/annuler-la-veille-au-matin-et-etre-rembourse] la veille à 10 h 15, Camille ouvre son lien, confirme, est remboursée de 20 € sur sa carte, et le créneau est de nouveau proposé", async ({
  page,
  browser,
  baseURL,
}) => {
  const lien = await etape(
    page,
    "Étant donné que Camille Roux a réservé le jeudi 11 mars 2027 à 14 h 30 et payé 20 €",
    () => camilleAReserve(page, baseURL ?? ""),
  );
  await etape(
    page,
    "Quand elle ouvre son lien d'annulation le mercredi 10 mars à 10 h 15 et confirme l'annulation",
    async () => {
      await reglerHorloge(page.request, MERCREDI_10H15);
      await page.goto(lien);
      await expect(
        page.getByText("Il est mercredi 10 mars 2027, 10 h 15."),
      ).toBeVisible();
      await expect(
        page.getByText("Annulation gratuite jusqu'à aujourd'hui, 14 h 30"),
      ).toBeVisible();
      await montrer(page, page.locator(".annulation"));
      await boutonAnnuler(page).click();
    },
  );
  await etape(page, "Alors sa réservation est annulée", async () => {
    await expect(annulee(page)).toBeVisible();
    // Au clavier, le focus suit : il va au titre du résultat, qui remplace le bouton.
    await expect(annulee(page)).toBeFocused();
    await expect(page.locator(".resultat .intro")).toContainText(
      "Votre créneau du jeudi 11 mars à 14 h 30 est libéré",
    );
    await montrer(page, annulee(page), page.locator(".resultat .intro"));
  });
  await etape(
    page,
    "Et un remboursement de 20 € part sur la carte qu'elle a utilisée",
    async () => {
      await expect(page.locator(".chronologie")).toContainText(
        "Remboursement de 20 € demandé à notre prestataire",
      );
      await expect(page.locator(".chronologie")).toContainText(
        "5 à 10 jours ouvrés",
      );
      await montrer(page, page.locator(".chronologie"));
      const demandes = await montrerLesDemandes(page, page.request);
      expect(demandes).toHaveLength(1);
      expect(demandes[0].parametres).toMatchObject({ amount: "2000" });
      expect(demandes[0].parametres?.payment_intent).toMatch(/^pi_/);
    },
  );
  const ailleurs = await calendrierAilleurs(browser, baseURL);
  await etape(
    ailleurs.page,
    "Et le jeudi 11 mars à 14 h 30 est de nouveau proposé",
    async () => {
      const jeudi = creneau(ailleurs.page, "Jeudi 11 mars à 14 h 30");
      await expect(jeudi).toHaveCount(1);
      await montrer(
        ailleurs.page,
        ailleurs.page.getByRole("group", { name: "Jeudi 11 mars" }),
      );
    },
  );
  await ailleurs.contexte.close();
});

test("[annulation/annuler-a-24-h-pile] le mercredi 10 mars à 14 h 30 précises, Camille confirme l'annulation et elle est remboursée de 20 €", async ({
  page,
  baseURL,
}) => {
  const lien = await etape(
    page,
    "Étant donné que le rendez-vous de Camille Roux est le jeudi 11 mars 2027 à 14 h 30",
    () => camilleAReserve(page, baseURL ?? ""),
  );
  await etape(
    page,
    "Quand elle confirme l'annulation le mercredi 10 mars à 14 h 30 précises",
    async () => {
      await reglerHorloge(page.request, "2027-03-10T14:30:00+01:00");
      await page.goto(lien);
      await expect(
        page.getByText("Il est mercredi 10 mars 2027, 14 h 30."),
      ).toBeVisible();
      await montrer(page, page.locator(".annulation"));
      await boutonAnnuler(page).click();
    },
  );
  await etape(page, "Alors elle est remboursée de 20 €", async () => {
    await expect(annulee(page)).toBeVisible();
    await expect(page.locator(".chronologie")).toContainText(
      "Annulation enregistrée le mercredi 10 mars 2027 à 14 h 30",
    );
    await montrer(page, annulee(page), page.locator(".chronologie"));
    expect(await montrerLesDemandes(page, page.request)).toHaveLength(1);
  });
});

test("[annulation/refuser-l-annulation-a-moins-de-24-h] à 16 h 40 la veille, l'annulation en ligne est refusée avec son explication et le bouton pour appeler l'atelier ; rien n'est remboursé", async ({
  page,
  baseURL,
}) => {
  const lien = await etape(
    page,
    "Étant donné que le rendez-vous de Camille Roux est le jeudi 11 mars 2027 à 14 h 30",
    () => camilleAReserve(page, baseURL ?? ""),
  );
  await etape(
    page,
    "Quand elle ouvre son lien d'annulation le mercredi 10 mars à 16 h 40",
    async () => {
      await reglerHorloge(page.request, "2027-03-10T16:40:00+01:00");
      await page.goto(lien);
    },
  );
  const titre = page.getByRole("heading", {
    level: 1,
    name: "L'annulation en ligne n'est plus possible",
  });
  await etape(
    page,
    "Alors elle lit « L'annulation en ligne n'est plus possible » et pourquoi",
    async () => {
      await expect(titre).toBeVisible();
      await expect(page.locator(".refus .intro")).toContainText(
        "il reste moins de 24 h",
      );
      await expect(page.locator(".refus .encadre")).toContainText(
        "ouverte jusqu'à 24 h avant le rendez-vous, soit jusqu'à aujourd'hui, 14 h 30",
      );
      // Nulle part la page ne dit que l'acompte est perdu.
      await expect(page.locator("main")).not.toContainText(
        /perd|perte|conserv|non rembours/i,
      );
      await montrer(page, titre, page.locator(".refus .encadre"));
    },
  );
  await etape(
    page,
    "Et elle voit le bouton « Appeler l'atelier au 03 53 01 42 17 »",
    async () => {
      const appeler = page.getByRole("link", {
        name: "Appeler l'atelier au 03 53 01 42 17",
      });
      await expect(appeler).toHaveAttribute("href", "tel:+33353014217");
      await expect(boutonAnnuler(page)).toHaveCount(0);
      await montrer(page, appeler);
    },
  );
  await etape(page, "Et aucun remboursement n'est demandé", async () => {
    expect(await montrerLesDemandes(page, page.request)).toHaveLength(0);
  });
});

test("[annulation/ouvrir-le-lien-n-annule-rien] un aperçu de messagerie, sans script, ouvre le lien : la réservation de Camille reste confirmée", async ({
  page,
  browser,
  baseURL,
}) => {
  const lien = await etape(
    page,
    "Étant donné que la réservation de Camille Roux est confirmée",
    () => camilleAReserve(page, baseURL ?? ""),
  );
  await reglerHorloge(page.request, MERCREDI_10H15);
  const apercu = await browser.newContext({
    baseURL,
    locale: "fr-FR",
    javaScriptEnabled: false,
  });
  const robot = await apercu.newPage();
  await etape(
    robot,
    "Quand un logiciel de messagerie ouvre son lien d'annulation pour en afficher un aperçu",
    async () => {
      // Le robot lit la page, et le fragment de l'adresse ne part jamais au serveur.
      const reponse = await robot.request.get(lien);
      expect(reponse.status()).toBe(200);
      expect(reponse.headers()["cache-control"]).toContain("no-store");
      expect(reponse.headers()["referrer-policy"]).toBe("no-referrer");
      expect(await reponse.text()).not.toMatch(/Camille|11 mars/);
      // Sans script, la page ne demande rien au serveur : elle reste sur l'attente, sans donnée.
      await robot.goto(lien);
      const attente = robot.getByRole("heading", {
        level: 1,
        name: "Lecture de votre réservation…",
      });
      await expect(attente).toBeVisible();
      await expect(robot.locator("main")).not.toContainText(/Camille|11 mars/);
      await montrer(robot, attente);
    },
  );
  await apercu.close();
  await etape(page, "Alors la réservation reste confirmée", async () => {
    await page.goto("/reserver/ma-reservation");
    await expect(confirmee(page)).toBeVisible();
    await montrer(page, confirmee(page));
    // Le lien vaut toujours : il mène à la réservation, prête à être annulée par le bouton.
    await page.goto(lien);
    await expect(boutonAnnuler(page)).toBeVisible();
    expect(await demandesDeRemboursement(page.request)).toHaveLength(0);
  });
});

test("[annulation/un-double-clic-ne-rembourse-qu-une-fois] [annulation/un-lien-deja-utilise-ou-echu] Camille clique deux fois sur « Annuler et être remboursé de 20 € » : un seul remboursement ; rouvert, le lien affiche la page générique", async ({
  page,
  baseURL,
}) => {
  const lien = await etape(
    page,
    "Étant donné que Camille Roux annule le mercredi 10 mars à 10 h 15",
    async () => {
      const chemin = await camilleAReserve(page, baseURL ?? "");
      await reglerHorloge(page.request, MERCREDI_10H15);
      await page.goto(chemin);
      await expect(boutonAnnuler(page)).toBeVisible();
      return chemin;
    },
  );
  // Chaque demande d'annulation partie de la page arrive deux fois au serveur, en même temps : le
  // serveur seul doit garantir qu'un seul remboursement part, quoi que fasse le navigateur.
  const statuts: string[] = [];
  await page.route("**/api/annulation", async (route) => {
    const demande = route.request();
    if (!demande.postData()?.includes('"annuler"')) return route.continue();
    const reponses = await Promise.all([
      route.fetch(),
      page.request.post(demande.url(), {
        headers: {
          origin: new URL(baseURL ?? "").origin,
          "content-type": "application/json",
        },
        data: demande.postData() ?? "",
      }),
    ]);
    const lues = await Promise.all(
      reponses.map(async (r) => ({
        r,
        statut: ((await r.json()) as { statut: string }).statut,
      })),
    );
    statuts.push(...lues.map((l) => l.statut));
    const gagnante = lues.find((l) => l.statut === "annulee") ?? lues[0];
    await route.fulfill({ response: gagnante.r });
  });
  await etape(
    page,
    "Quand elle clique deux fois de suite sur « Annuler et être remboursé de 20 € »",
    () => boutonAnnuler(page).dblclick(),
  );
  await etape(
    page,
    "Alors un seul remboursement de 20 € est demandé",
    async () => {
      await expect(annulee(page)).toBeVisible();
      await montrer(page, annulee(page));
      // Les deux demandes sont arrivées ; une seule a annulé, l'autre n'a plus trouvé de lien valable.
      expect([...statuts].sort()).toEqual(["annulee", "inconnue"]);
      const demandes = await montrerLesDemandes(page, page.request);
      expect(demandes).toHaveLength(1);
      expect(demandes[0].parametres).toMatchObject({ amount: "2000" });
    },
  );
  await page.unroute("**/api/annulation");
  await etape(
    page,
    "Et le même lien, rouvert, affiche la page générique et ne permet plus d'annuler",
    async () => {
      await page.goto("/");
      await page.goto(lien);
      await expect(nonValable(page)).toBeVisible();
      await expect(page.locator("main")).not.toContainText(/Camille|11 mars/);
      await expect(boutonAnnuler(page)).toHaveCount(0);
      await montrer(page, nonValable(page));
    },
  );
});

test("[annulation/un-lien-invente] un lien d'annulation inventé affiche une page générique, sans aucune information sur une réservation", async ({
  page,
}) => {
  await etape(
    page,
    "Étant donné qu'aucune réservation ne correspond à un lien d'annulation inventé",
    () => nousSommesLe(page.request, MERCREDI_10H15),
  );
  await etape(page, "Quand quelqu'un l'ouvre", () =>
    page.goto(`/annuler#${"Zx".repeat(21)}Q`),
  );
  await etape(
    page,
    "Alors il voit une page générique, sans aucune information sur une réservation",
    async () => {
      await expect(nonValable(page)).toBeVisible();
      await expect(page.locator("main")).not.toContainText(
        /Rendez-vous|Réservé par|Référence|20 €/,
      );
      await montrer(page, page.locator(".resultat"));
    },
  );
});

test("[annulation/un-remboursement-en-attente-chez-le-prestataire] le solde de l'atelier ne couvre pas le remboursement : Camille lit qu'il est en cours, puis à 7 jours une alerte demande de recharger le solde", async ({
  page,
  baseURL,
}) => {
  const lien = await etape(
    page,
    "Étant donné que le solde de l'atelier chez le prestataire ne couvre pas, pour l'instant, le remboursement de Camille Roux",
    async () => {
      const chemin = await camilleAReserve(page, baseURL ?? "");
      await piloterLePrestataire(page.request, "remboursements/prochain", {
        issue: "en_attente",
      });
      return chemin;
    },
  );
  await etape(
    page,
    "Quand Camille annule le mercredi 10 mars à 10 h 15",
    async () => {
      await reglerHorloge(page.request, MERCREDI_10H15);
      await page.goto(lien);
      await boutonAnnuler(page).click();
      await expect(annulee(page)).toBeVisible();
    },
  );
  await etape(
    page,
    "Alors elle lit que son remboursement est en cours",
    async () => {
      // Deux jours plus tard, « Ma réservation » le dit toujours.
      await reglerHorloge(page.request, "2027-03-12T09:00:00+01:00");
      await page.goto("/reserver/ma-reservation");
      await expect(page.locator(".chronologie")).toContainText(
        "Remboursement de 20 € demandé à notre prestataire : en cours",
      );
      await montrer(page, annulee(page), page.locator(".chronologie"));
    },
  );
  await etape(
    page,
    "Et après 7 jours d'attente, une alerte demande à l'atelier de recharger son solde, sans jamais rembourser autrement",
    async () => {
      await reglerHorloge(page.request, "2027-03-17T10:30:00+01:00");
      const passage = await page.request.post(
        "/api/pilotage/tache?nom=verification",
      );
      expect(passage.status()).toBe(204);
      const { alertes } = (await (
        await page.request.get("/api/pilotage/alertes")
      ).json()) as { alertes: { type: string; geste: string }[] };
      const attente = alertes.find(
        (a) => a.type === "remboursement-en-attente",
      );
      expect(attente?.geste).toContain("Recharger le solde");
      expect(attente?.geste).toContain("Ne jamais rembourser autrement");
      await page.setContent(
        `<main><p id="alerte">Alerte « remboursement en attente » : ${attente?.geste}</p></main>`,
      );
      await montrer(page, page.locator("#alerte"));
      expect(await demandesDeRemboursement(page.request)).toHaveLength(1);
    },
  );
});

test("[annulation/annuler-depuis-ma-reservation] sur son navigateur, Camille annule depuis « Ma réservation », avec le même geste, puis y retrouve l'annulation et son remboursement", async ({
  page,
  baseURL,
}) => {
  await etape(
    page,
    "Étant donné que Camille Roux a réservé le jeudi 11 mars 2027 à 14 h 30 sur son navigateur",
    () => camilleAReserve(page, baseURL ?? ""),
  );
  await etape(
    page,
    "Quand le mercredi 10 mars à 10 h 15, elle va dans « Ma réservation » et confirme l'annulation",
    async () => {
      await reglerHorloge(page.request, MERCREDI_10H15);
      await page.goto("/reserver/ma-reservation");
      await expect(confirmee(page)).toBeVisible();
      await page.getByRole("link", { name: "Annuler ma réservation" }).click();
      await expect(boutonAnnuler(page)).toBeVisible();
      await expect(
        page.getByText("Ouvrir cette page n'annule rien"),
      ).toBeVisible();
      await montrer(page, page.locator(".annulation"));
      await boutonAnnuler(page).click();
    },
  );
  await etape(
    page,
    "Alors sa réservation est annulée et le remboursement de 20 € demandé",
    async () => {
      await expect(annulee(page)).toBeVisible();
      await expect(page.locator(".chronologie")).toContainText(
        "Remboursement de 20 € demandé à notre prestataire",
      );
      await montrer(page, annulee(page), page.locator(".chronologie"));
      expect(await demandesDeRemboursement(page.request)).toHaveLength(1);
    },
  );
  await etape(
    page,
    "Et « Ma réservation » affiche l'annulation et son remboursement",
    async () => {
      await page.goto("/reserver/ma-reservation");
      await expect(annulee(page)).toBeVisible();
      await expect(page.locator(".chronologie")).toContainText(
        "Annulation enregistrée le mercredi 10 mars 2027 à 10 h 15",
      );
      await montrer(page, annulee(page), page.locator(".chronologie"));
    },
  );
});
