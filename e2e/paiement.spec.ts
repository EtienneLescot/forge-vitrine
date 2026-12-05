import type { Browser, Page } from "@playwright/test";
import { etape, expect, montrer, test } from "forge-kit/lib/demo.mjs";
import {
  accepterLesConditions,
  CAMILLE,
  creneau,
  HUGO,
  nousSommesLe,
  payer,
  payerAvecLaCarte,
  piloterLePrestataire,
  reglerHorloge,
  remplirCoordonnees,
  retenuSurLaPageDePaiement,
  type Client,
} from "./outils";

// Les scénarios du paiement, joués avec le prestataire simulé : sa page de paiement, ses cartes de
// test, son pilotage. Nous sommes le mardi 9 mars 2027 ; Camille part payer à 13 h 07.
const A_13H07 = "2027-03-09T13:07:00+01:00";
const JEUDI_11_MARS_14H30 = "2027-03-11T13:30:00.000Z";
const SAMEDI_13_MARS_MIDI = "2027-03-13T11:00:00.000Z";
const SEMAINE_DU_9_MARS = "/reserver?semaine=2027-03-08";
const CARTES = {
  acceptee: "4242 4242 4242 4242",
  troisDS: "4000 0027 6000 3184",
  refusee: "4000 0000 0000 0002",
};

test.beforeEach(async ({ request }) => {
  await piloterLePrestataire(request, "reinitialiser");
});

test.afterEach(async ({ request }) => {
  await reglerHorloge(request, null);
});

/** Camille (ou Hugo) retient le créneau à 13 h 07 et arrive sur la page de paiement du prestataire. */
async function partirPayer(
  page: Page,
  qui: Client = CAMILLE,
  instant = JEUDI_11_MARS_14H30,
) {
  await nousSommesLe(page.request, A_13H07);
  await page.goto(
    `/reserver/coordonnees?creneau=${encodeURIComponent(instant)}`,
  );
  await remplirCoordonnees(page, qui);
  await accepterLesConditions(page);
  await payer(page).click();
  await expect(page).toHaveURL(/\/pay\/cs_/);
  await expect(
    page.getByText("Paiement simulé — aucune carte réelle n'est débitée"),
  ).toBeVisible();
}

/** Le champ qui montre le lien d'annulation, une seule fois. */
const champDuLien = (page: Page) =>
  page.getByRole("textbox", { name: "Votre lien d'annulation" });

const confirmee = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Votre révision est réservée" });

/** Le calendrier vu d'un autre navigateur, pour savoir si le créneau est proposé à tous. */
async function calendrierAilleurs(browser: Browser, baseURL?: string) {
  const contexte = await browser.newContext({ baseURL, locale: "fr-FR" });
  const page = await contexte.newPage();
  await page.goto(SEMAINE_DU_9_MARS);
  return { contexte, page };
}

/** « Ma réservation », ouverte dans un nouvel onglet du même navigateur. */
async function maReservation(page: Page) {
  const onglet = await page.context().newPage();
  await onglet.goto("/reserver/ma-reservation");
  return onglet;
}

test("[paiement/payer-et-voir-sa-reservation-confirmee] Camille paie 20,00 € avec 4242 et lit sa confirmation, 39 € à régler et son lien d'annulation", async ({
  page,
}) => {
  await etape(
    page,
    "Étant donné que Camille Roux a retenu le jeudi 11 mars 2027 à 14 h 30 à 13 h 07",
    async () => {
      await partirPayer(page);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "Payer 20,00 €",
      );
      await montrer(page, retenuSurLaPageDePaiement(page, "13 h 22"));
    },
  );
  await etape(
    page,
    "Quand elle paie 20,00 € avec la carte de test 4242 4242 4242 4242",
    () => payerAvecLaCarte(page, CARTES.acceptee),
  );
  await etape(
    page,
    "Alors elle arrive sur la page « Votre révision est réservée »",
    async () => {
      await expect(page).toHaveURL(/\/reserver\/confirmation\?session_id=cs_/);
      await expect(confirmee(page)).toBeVisible();
      await expect(page.locator(".details")).toContainText(
        "Jeudi 11 mars, 14 h 30",
      );
      await expect(page.locator(".details")).toContainText(
        "8 rue des Rayons, 54000 Nancy",
      );
      await expect(page.locator(".details")).toContainText(
        /20\s€, le 9 mars 2027 à 13 h 07/,
      );
      await expect(page.locator(".details")).toContainText(/R-[0-9A-Z]{4}-/);
      await montrer(page, confirmee(page));
    },
  );
  await etape(
    page,
    "Et elle lit qu'il reste 39 € à régler à l'atelier",
    async () => {
      const reste = page
        .locator(".detail")
        .filter({ hasText: "Reste à régler à l'atelier" });
      await expect(reste).toContainText(/39\s€/);
      await montrer(page, reste);
    },
  );
  const lien = champDuLien(page);
  await etape(
    page,
    "Et elle voit son lien d'annulation, valable jusqu'au mercredi 10 mars à 14 h 30",
    async () => {
      await expect(
        page.getByText(/jusqu'au mercredi 10 mars 2027 à 14 h 30/),
      ).toBeVisible();
      await expect(lien).toHaveValue(/\/annuler#[\w-]{43}$/);
      await expect(
        page.getByRole("button", {
          name: "Imprimer ou enregistrer le récapitulatif",
        }),
      ).toBeVisible();
      await montrer(
        page,
        page.getByRole("region", { name: "Gardez votre lien d'annulation" }),
      );
    },
  );
  // Le lien n'est montré qu'une fois : rechargée, la page ne le réaffiche pas, et rien n'est confirmé deux fois.
  // Ouvert, il mène à l'annulation (#17), sans rien annuler.
  const adresse = await lien.inputValue();
  await page.reload();
  await expect(confirmee(page)).toBeVisible();
  await expect(champDuLien(page)).toHaveCount(0);
  await page.goto(adresse);
  await expect(
    page.getByRole("button", { name: "Annuler et être remboursé de 20 €" }),
  ).toBeVisible();
});

test("[paiement/passer-l-authentification-3-d-secure] avec 4000 0027 6000 3184, Camille valide l'authentification et sa réservation est confirmée", async ({
  page,
}) => {
  await etape(
    page,
    "Étant donné que Camille Roux paie avec la carte de test 4000 0027 6000 3184",
    async () => {
      await partirPayer(page);
      await payerAvecLaCarte(page, CARTES.troisDS);
    },
  );
  await etape(
    page,
    "Quand sa banque lui demande de confirmer le paiement et qu'elle choisit « Valider »",
    async () => {
      await expect(
        page.getByRole("heading", { name: "Authentification 3-D Secure" }),
      ).toBeVisible();
      await montrer(page, page.getByRole("button", { name: "Valider" }));
      await page.getByRole("button", { name: "Valider" }).click();
    },
  );
  await etape(page, "Alors sa réservation est confirmée", async () => {
    await expect(confirmee(page)).toBeVisible();
    await montrer(page, confirmee(page));
  });
});

test("[paiement/echouer-a-l-authentification-3-d-secure] l'authentification échouée est refusée, rien n'est confirmé, et Camille réessaie avant 13 h 22", async ({
  page,
}) => {
  await etape(
    page,
    "Étant donné que Camille Roux paie avec la carte de test 4000 0027 6000 3184",
    async () => {
      await partirPayer(page);
      await payerAvecLaCarte(page, CARTES.troisDS);
    },
  );
  await etape(page, "Quand elle choisit « Échouer » à l'authentification", () =>
    page.getByRole("button", { name: "Échouer" }).click(),
  );
  const refus = page.getByRole("alert");
  await etape(
    page,
    "Alors la page du prestataire affiche un refus",
    async () => {
      await expect(refus).toContainText(
        "L'authentification 3-D Secure a échoué : le paiement est refusé.",
      );
      await montrer(page, refus);
    },
  );
  await etape(page, "Et sa réservation n'est pas confirmée", async () => {
    const onglet = await maReservation(page);
    await expect(
      onglet.getByRole("heading", {
        level: 1,
        name: "Votre créneau est retenu",
      }),
    ).toBeVisible();
    await expect(confirmee(onglet)).toHaveCount(0);
    await onglet.close();
  });
  await etape(
    page,
    "Et elle peut réessayer avec une autre carte jusqu'à 13 h 22",
    async () => {
      await expect(page.getByLabel("Numéro de carte")).toBeVisible();
      await expect(retenuSurLaPageDePaiement(page, "13 h 22")).toBeVisible();
      await montrer(page, retenuSurLaPageDePaiement(page, "13 h 22"));
      await payerAvecLaCarte(page, CARTES.acceptee);
      await expect(confirmee(page)).toBeVisible();
    },
  );
});

test("[paiement/carte-refusee] avec 4000 0000 0000 0002, la carte est refusée et le créneau reste retenu jusqu'à 13 h 22", async ({
  page,
  browser,
  baseURL,
}) => {
  await etape(
    page,
    "Étant donné que Camille Roux paie avec la carte de test 4000 0000 0000 0002",
    () => partirPayer(page),
  );
  await etape(page, "Quand elle valide le paiement", () =>
    payerAvecLaCarte(page, CARTES.refusee),
  );
  await etape(
    page,
    "Alors la page du prestataire lui dit que la carte est refusée",
    async () => {
      await expect(page.getByRole("alert")).toContainText(
        "Votre carte a été refusée.",
      );
      await montrer(page, page.getByRole("alert"));
    },
  );
  await etape(
    page,
    "Et le créneau lui reste retenu jusqu'à 13 h 22",
    async () => {
      await expect(retenuSurLaPageDePaiement(page, "13 h 22")).toBeVisible();
      const ailleurs = await calendrierAilleurs(browser, baseURL);
      await expect(
        creneau(ailleurs.page, "Jeudi 11 mars à 14 h 30"),
      ).toHaveCount(0);
      await ailleurs.contexte.close();
      const onglet = await maReservation(page);
      await expect(
        onglet.getByRole("heading", { name: "Retenu jusqu'à 13 h 22" }),
      ).toBeVisible();
      await onglet.close();
      await montrer(page, retenuSurLaPageDePaiement(page, "13 h 22"));
    },
  );
});

test("[paiement/la-confirmation-ne-se-fie-pas-a-l-adresse] l'adresse de retour d'une session non payée affiche « Paiement en cours de confirmation »", async ({
  page,
  browser,
  baseURL,
}) => {
  let session = "";
  await etape(
    page,
    "Étant donné que la session de paiement de Hugo Lefèvre pour le samedi 13 mars à 12 h n'est pas payée",
    async () => {
      await partirPayer(page, HUGO, SAMEDI_13_MARS_MIDI);
      session = new URL(page.url()).pathname.split("/").at(-1) ?? "";
      expect(session).toMatch(/^cs_/);
    },
  );
  const contexte = await browser.newContext({ baseURL, locale: "fr-FR" });
  const quelquun = await contexte.newPage();
  await etape(
    page,
    "Quand quelqu'un ouvre l'adresse de retour de confirmation avec l'identifiant de cette session",
    () => quelquun.goto(`/reserver/confirmation?session_id=${session}`),
  );
  await etape(
    page,
    "Alors la page affiche « Paiement en cours de confirmation »",
    async () => {
      const titre = quelquun.getByRole("heading", {
        level: 2,
        name: "Paiement en cours de confirmation",
      });
      await expect(titre).toBeVisible();
      await expect(quelquun.locator("main")).not.toContainText(/Hugo|13 mars/);
      await montrer(quelquun, titre);
    },
  );
  await etape(page, "Et la réservation n'est pas confirmée", async () => {
    // Même ouverte sur le navigateur de Hugo, l'adresse ne confirme rien.
    await page.goto(`/reserver/confirmation?session_id=${session}`);
    await expect(confirmee(page)).toHaveCount(0);
    const onglet = await maReservation(page);
    await expect(
      onglet.getByRole("heading", {
        level: 1,
        name: "Votre créneau est retenu",
      }),
    ).toBeVisible();
    await onglet.close();
  });
  await contexte.close();
});

test("[paiement/l-adresse-de-retour-ne-devoile-rien-dans-un-autre-navigateur] ouverte ailleurs, l'adresse de retour de Camille n'affiche ni son prénom, ni le créneau, ni le lien", async ({
  page,
  browser,
  baseURL,
}) => {
  await etape(
    page,
    "Étant donné que la réservation de Camille Roux est confirmée",
    async () => {
      await partirPayer(page);
      await payerAvecLaCarte(page, CARTES.acceptee);
      await expect(confirmee(page)).toBeVisible();
    },
  );
  const contexte = await browser.newContext({ baseURL, locale: "fr-FR" });
  const ailleurs = await contexte.newPage();
  await etape(
    page,
    "Quand son adresse de retour est ouverte dans un autre navigateur",
    () => ailleurs.goto(page.url()),
  );
  await etape(
    page,
    "Alors la page n'affiche ni « Camille », ni le créneau, ni le lien d'annulation",
    async () => {
      const contenu = ailleurs.locator("main");
      await expect(contenu).toContainText(
        "Une réservation ne s'affiche que sur le navigateur qui l'a faite.",
      );
      await expect(contenu).not.toContainText(
        /Camille|11 mars|14 h 30|annuler/,
      );
      await expect(champDuLien(ailleurs)).toHaveCount(0);
      await montrer(ailleurs, contenu);
    },
  );
  await contexte.close();
});

test("[paiement/revenir-sans-payer] revenue sans payer, Camille retrouve le récapitulatif et le créneau est de nouveau proposé à tous", async ({
  page,
  browser,
  baseURL,
}) => {
  await etape(
    page,
    "Étant donné que Camille Roux est sur la page de paiement du prestataire",
    () => partirPayer(page),
  );
  await etape(
    page,
    "Quand elle choisit « Retour à La Bicyclerie Mirabelle »",
    // Le simulateur intitule ce lien « Retour ».
    () => page.getByRole("link", { name: "Retour", exact: true }).click(),
  );
  await etape(page, "Alors elle revient au récapitulatif", async () => {
    await expect(page).toHaveURL(/\/reserver\/coordonnees\?creneau=/);
    await expect(page.getByRole("status")).toContainText(
      "Vous êtes revenu sans payer",
    );
    const recap = page.getByRole("complementary", { name: "Récapitulatif" });
    await expect(recap).toContainText("Jeudi 11 mars 2027");
    await montrer(page, page.getByRole("status"), recap);
  });
  await etape(
    page,
    "Et le jeudi 11 mars à 14 h 30 est de nouveau proposé à tous",
    async () => {
      const ailleurs = await calendrierAilleurs(browser, baseURL);
      await expect(
        creneau(ailleurs.page, "Jeudi 11 mars à 14 h 30"),
      ).toBeVisible();
      await montrer(
        ailleurs.page,
        creneau(ailleurs.page, "Jeudi 11 mars à 14 h 30"),
      );
      await ailleurs.contexte.close();
    },
  );
});

test("[paiement/la-retenue-se-termine-pendant-le-paiement] à 13 h 22, la session de paiement a expiré chez le prestataire et le créneau est de nouveau proposé", async ({
  page,
  browser,
  baseURL,
}) => {
  await etape(
    page,
    "Étant donné que Camille Roux est sur la page de paiement depuis 13 h 07 sans avoir payé",
    () => partirPayer(page),
  );
  await etape(page, "Quand il est 13 h 22", async () => {
    await reglerHorloge(page.request, "2027-03-09T13:22:00+01:00");
    // Le passage de la minute de la tâche de fond, sans l'attendre.
    const tache = await page.request.post("/api/pilotage/tache");
    expect(tache.status()).toBe(204);
  });
  await etape(
    page,
    "Alors la page du prestataire indique « Cette session de paiement a expiré »",
    async () => {
      await page.reload();
      const titre = page.getByRole("heading", {
        name: "Cette session de paiement a expiré",
      });
      await expect(titre).toBeVisible();
      await montrer(page, titre);
    },
  );
  await etape(page, "Et le créneau est de nouveau proposé", async () => {
    const ailleurs = await calendrierAilleurs(browser, baseURL);
    await expect(
      creneau(ailleurs.page, "Jeudi 11 mars à 14 h 30"),
    ).toBeVisible();
    await montrer(
      ailleurs.page,
      creneau(ailleurs.page, "Jeudi 11 mars à 14 h 30"),
    );
    await ailleurs.contexte.close();
  });
});

test("[paiement/le-prestataire-ne-repond-pas] le prestataire en panne : Camille lit que le paiement en ligne est indisponible, avec le téléphone, et le créneau est libéré", async ({
  page,
  browser,
  baseURL,
}) => {
  await etape(
    page,
    "Étant donné que le prestataire de paiement ne répond plus",
    async () => {
      await nousSommesLe(page.request, A_13H07);
      await piloterLePrestataire(page.request, "pannes", {
        mode: "erreur",
        methode: "POST",
        chemin: "/v1/checkout/sessions",
      });
    },
  );
  await etape(page, "Quand Camille Roux part payer", async () => {
    await page.goto(
      `/reserver/coordonnees?creneau=${encodeURIComponent(JEUDI_11_MARS_14H30)}`,
    );
    await remplirCoordonnees(page, CAMILLE);
    await accepterLesConditions(page);
    await payer(page).click();
  });
  const alerte = page.getByRole("alert").filter({
    hasText: "Le paiement en ligne est momentanément indisponible.",
  });
  await etape(
    page,
    "Alors elle lit « Le paiement en ligne est momentanément indisponible » avec le téléphone de l'atelier",
    async () => {
      await expect(alerte).toBeVisible();
      await expect(alerte).toContainText("03 53 01 42 17");
      await expect(page).toHaveURL(/\/reserver\/coordonnees/);
      await montrer(page, alerte);
    },
  );
  await etape(page, "Et le créneau est libéré", async () => {
    const ailleurs = await calendrierAilleurs(browser, baseURL);
    await expect(
      creneau(ailleurs.page, "Jeudi 11 mars à 14 h 30"),
    ).toBeVisible();
    await montrer(
      ailleurs.page,
      creneau(ailleurs.page, "Jeudi 11 mars à 14 h 30"),
    );
    await ailleurs.contexte.close();
  });
});

test("[paiement/retrouver-sa-reservation-apres-avoir-ferme-l-onglet] après avoir payé et fermé l'onglet, Camille retrouve sa réservation dans « Ma réservation »", async ({
  page,
}) => {
  const contexte = page.context();
  await etape(
    page,
    "Étant donné que Camille Roux a payé sa réservation puis fermé l'onglet",
    async () => {
      await partirPayer(page);
      await payerAvecLaCarte(page, CARTES.acceptee);
      await expect(confirmee(page)).toBeVisible();
    },
  );
  await page.close();
  const onglet = await contexte.newPage();
  await etape(
    onglet,
    "Quand elle rouvre le site sur le même navigateur et va dans « Ma réservation »",
    async () => {
      await onglet.goto("/");
      await onglet.getByRole("link", { name: "Ma réservation" }).click();
    },
  );
  await etape(
    onglet,
    "Alors elle retrouve sa réservation du jeudi 11 mars à 14 h 30",
    async () => {
      await expect(onglet).toHaveURL(/\/reserver\/ma-reservation$/);
      await expect(confirmee(onglet)).toBeVisible();
      await expect(onglet.locator(".details")).toContainText(
        "Jeudi 11 mars, 14 h 30",
      );
      await expect(onglet.getByText(/Merci Camille/)).toBeVisible();
      await expect(champDuLien(onglet)).toHaveCount(0);
      await montrer(onglet, confirmee(onglet), onglet.locator(".details"));
    },
  );
});

test("[paiement/retrouver-sa-reservation-apres-avoir-ferme-l-onglet] revenue par « Précédent » sans payer, Camille reprend le paiement depuis « Ma réservation »", async ({
  page,
}) => {
  await etape(
    page,
    "Étant donné que Camille Roux a quitté la page de paiement par « Précédent », sans payer",
    async () => {
      await partirPayer(page);
      await page.goBack();
      await expect(page).toHaveURL(/\/reserver\/coordonnees/);
      await expect(
        page.getByRole("heading", { name: "Ce créneau n'est plus proposé" }),
      ).toBeVisible();
    },
  );
  await etape(page, "Quand elle va dans « Ma réservation »", () =>
    page.locator("main").getByRole("link", { name: "Ma réservation" }).click(),
  );
  await etape(
    page,
    "Alors elle reprend le paiement, et sa réservation est confirmée",
    async () => {
      const reprendre = page.getByRole("link", {
        name: "Reprendre le paiement",
      });
      await expect(
        page.getByRole("heading", { name: "Retenu jusqu'à 13 h 22" }),
      ).toBeVisible();
      await montrer(page, reprendre);
      await reprendre.click();
      await expect(page).toHaveURL(/\/pay\/cs_/);
      await payerAvecLaCarte(page, CARTES.acceptee);
      await expect(confirmee(page)).toBeVisible();
      await expect(champDuLien(page)).toHaveValue(/\/annuler#[\w-]{43}$/);
      await montrer(page, confirmee(page));
    },
  );
});
