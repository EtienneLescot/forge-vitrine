import type { Page } from "@playwright/test";
import { etape, expect, montrer, test } from "forge-kit/lib/demo.mjs";
import {
  accepterLesConditions,
  CAMILLE,
  client,
  creneau,
  demanderRetenue,
  HUGO,
  jour,
  largeurs,
  nousSommesLe,
  payer,
  reglerHorloge,
  remplirCoordonnees,
} from "./outils";

// Les instants des scénarios, à l'heure de Paris (UTC+1 en mars, UTC+2 en avril et en mai).
const MARDI_9_MARS_13H = "2027-03-09T13:00:00+01:00";
const JEUDI_11_MARS_14H30 = "2027-03-11T13:30:00.000Z";
const SAMEDI_13_MARS_MIDI = "2027-03-13T11:00:00.000Z";
const SEMAINE_DU_9_MARS = "/reserver?semaine=2027-03-08";

// Après chaque scénario, l'horloge du serveur revient à l'heure réelle.
test.afterEach(async ({ request }) => {
  await reglerHorloge(request, null);
});

/** Choisit un créneau dans le calendrier, puis passe aux coordonnées. */
async function choisirPuisContinuer(page: Page, nom: string) {
  await creneau(page, nom).click();
  await expect(creneau(page, nom)).toHaveAttribute("aria-current", "true");
  await page.getByRole("link", { name: "Continuer" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Vos coordonnées",
  );
}

test("[reservation/voir-les-creneaux-libres-de-la-semaine] le mardi 9 mars à 13 h, je vois la semaine du 9 au 13 mars et le jeudi 11 mars à 14 h 30", async ({
  page,
  request,
}) => {
  await etape(
    page,
    "Étant donné que nous sommes le mardi 9 mars 2027 à 13 h et que le jeudi 11 mars à 14 h 30 est libre",
    () => nousSommesLe(request, MARDI_9_MARS_13H),
  );
  await etape(page, "Quand j'ouvre « Réserver une révision »", () =>
    page.goto("/reserver"),
  );

  const titre = page.getByRole("heading", {
    name: "Semaine du 9 au 13 mars 2027",
  });
  await etape(
    page,
    "Alors je vois la semaine du 9 au 13 mars, du mardi au samedi",
    async () => {
      await expect(titre).toBeVisible();
      const jours = page.locator(".jour");
      await expect(jours).toHaveCount(5);
      for (const [i, nom] of [
        "Mardi 9 mars",
        "Mercredi 10 mars",
        "Jeudi 11 mars",
        "Vendredi 12 mars",
        "Samedi 13 mars",
      ].entries()) {
        await expect(jours.nth(i)).toHaveAccessibleName(nom);
      }
      await montrer(page, titre);
    },
  );
  await etape(page, "Et le jeudi 11 mars à 14 h 30 est proposé", async () => {
    await expect(creneau(page, "Jeudi 11 mars à 14 h 30")).toBeVisible();
    await montrer(page, creneau(page, "Jeudi 11 mars à 14 h 30"));
  });
  await etape(
    page,
    "Et le dimanche et le lundi n'apparaissent pas",
    async () => {
      await expect(
        page.getByRole("group", { name: /^(Dimanche|Lundi)/ }),
      ).toHaveCount(0);
      await expect(page.locator(".jours")).not.toContainText(/dimanche|lundi/i);
      await montrer(page, page.locator(".jours"));
    },
  );
});

test("[reservation/ne-pas-reserver-a-moins-de-2-h] à 13 h 30, le créneau de 14 h 30 n'est pas proposé, celui de 15 h 30 l'est", async ({
  page,
  request,
}) => {
  await etape(
    page,
    "Étant donné que nous sommes le mardi 9 mars 2027 à 13 h 30",
    () => nousSommesLe(request, "2027-03-09T13:30:00+01:00"),
  );
  await etape(page, "Quand je regarde les créneaux du jour", () =>
    page.goto("/reserver"),
  );
  const mardi = jour(page, "Mardi 9 mars");
  await etape(
    page,
    "Alors le créneau de 14 h 30 n'est pas proposé",
    async () => {
      await expect(
        mardi.getByRole("link", { name: "Mardi 9 mars à 14 h 30" }),
      ).toHaveCount(0);
      await expect(mardi).toContainText("14 h 30, plus réservable");
      await montrer(page, mardi.locator(".creneau-trop-tard").last());
    },
  );
  await etape(
    page,
    "Et le créneau de 15 h 30, qui commence dans 2 h pile, est proposé",
    async () => {
      await expect(creneau(page, "Mardi 9 mars à 15 h 30")).toBeVisible();
      await montrer(page, creneau(page, "Mardi 9 mars à 15 h 30"));
    },
  );
});

test("[reservation/reserver-jusqu-a-30-jours-a-l-avance] le 9 mars, le jeudi 8 avril est proposé, plus rien à partir du vendredi 9 avril", async ({
  page,
  request,
}) => {
  await etape(
    page,
    "Étant donné que nous sommes le mardi 9 mars 2027",
    async () => {
      await nousSommesLe(request, "2027-03-09T10:00:00+01:00");
      await page.goto("/reserver");
    },
  );
  await etape(
    page,
    "Quand j'avance jusqu'à la semaine du 6 au 10 avril",
    async () => {
      for (const titre of [
        "16 au 20 mars",
        "23 au 27 mars",
        "30 mars au 3 avril",
        "6 au 10 avril",
      ]) {
        await page.getByRole("link", { name: "Semaine suivante" }).click();
        await expect(
          page.getByRole("heading", { name: `Semaine du ${titre} 2027` }),
        ).toBeVisible();
      }
    },
  );
  await etape(
    page,
    "Alors les créneaux du jeudi 8 avril sont proposés",
    async () => {
      await expect(jour(page, "Jeudi 8 avril").getByRole("link")).toHaveCount(
        9,
      );
      await montrer(page, jour(page, "Jeudi 8 avril"));
    },
  );
  await etape(
    page,
    "Et aucun créneau n'est proposé à partir du vendredi 9 avril",
    async () => {
      for (const nom of ["Vendredi 9 avril", "Samedi 10 avril"]) {
        await expect(jour(page, nom).getByRole("link")).toHaveCount(0);
        await expect(jour(page, nom)).toContainText("Pas encore ouvert");
      }
      await expect(
        page.locator('[aria-label="Semaine suivante"]'),
      ).toHaveAttribute("aria-disabled", "true");
      await montrer(
        page,
        jour(page, "Vendredi 9 avril"),
        jour(page, "Samedi 10 avril"),
      );
    },
  );
});

test("[reservation/ferme-les-jours-feries] la semaine du 4 au 8 mai 2027, rien le jeudi de l'Ascension ni le samedi 8 mai", async ({
  page,
  request,
}) => {
  await etape(
    page,
    "Étant donné que nous sommes le mardi 27 avril 2027 et que le jeudi 6 mai est le jeudi de l'Ascension",
    () => nousSommesLe(request, "2027-04-27T10:00:00+02:00"),
  );
  await etape(page, "Quand j'affiche la semaine du 4 au 8 mai", async () => {
    await page.goto("/reserver");
    await page.getByRole("link", { name: "Semaine suivante" }).click();
    await expect(
      page.getByRole("heading", { name: "Semaine du 4 au 8 mai 2027" }),
    ).toBeVisible();
  });
  await etape(
    page,
    "Alors aucun créneau n'est proposé le jeudi 6 mai ni le samedi 8 mai",
    async () => {
      await expect(jour(page, "Jeudi 6 mai").getByRole("link")).toHaveCount(0);
      await expect(jour(page, "Jeudi 6 mai")).toContainText(
        "Ascension, jour férié",
      );
      await expect(jour(page, "Samedi 8 mai").getByRole("link")).toHaveCount(0);
      await expect(jour(page, "Samedi 8 mai")).toContainText(
        "Victoire 1945, jour férié",
      );
      await montrer(
        page,
        jour(page, "Jeudi 6 mai"),
        jour(page, "Samedi 8 mai"),
      );
    },
  );
  await etape(
    page,
    "Et les créneaux du mardi 4, du mercredi 5 et du vendredi 7 mai sont proposés",
    async () => {
      for (const nom of ["Mardi 4 mai", "Mercredi 5 mai", "Vendredi 7 mai"]) {
        await expect(jour(page, nom).getByRole("link")).toHaveCount(9);
      }
      await montrer(
        page,
        jour(page, "Mardi 4 mai"),
        jour(page, "Mercredi 5 mai"),
        jour(page, "Vendredi 7 mai"),
      );
    },
  );
});

test("[reservation/retenir-le-creneau-le-temps-de-payer] Camille part payer à 13 h 07 : le jeudi 11 mars à 14 h 30 lui est retenu jusqu'à 13 h 22", async ({
  page,
  request,
  browser,
  baseURL,
}) => {
  await etape(
    page,
    "Étant donné que Camille Roux a choisi le jeudi 11 mars à 14 h 30 et saisi ses coordonnées",
    async () => {
      await nousSommesLe(request, MARDI_9_MARS_13H);
      await page.goto("/reserver");
      await choisirPuisContinuer(page, "Jeudi 11 mars à 14 h 30");
      await remplirCoordonnees(page, CAMILLE);
    },
  );
  await etape(
    page,
    "Quand elle accepte les conditions et part payer à 13 h 07",
    async () => {
      await accepterLesConditions(page);
      await reglerHorloge(request, "2027-03-09T13:07:00+01:00");
      await payer(page).click();
    },
  );
  const titre = page.getByRole("heading", { name: "Retenu jusqu'à 13 h 22" });
  await etape(
    page,
    "Alors le créneau lui est retenu jusqu'à 13 h 22",
    async () => {
      await expect(page).toHaveURL(/\/reserver\/retenue$/);
      await expect(titre).toBeVisible();
      await expect(
        page.getByText("Camille, ce créneau vous est réservé jusqu'à 13 h 22"),
      ).toBeVisible();
      await expect(page.locator(".details")).toContainText(
        "Jeudi 11 mars 2027",
      );
      await montrer(page, titre, page.locator(".details"));
    },
  );
  await etape(page, "Et un autre client ne voit plus ce créneau", async () => {
    const autre = await browser.newContext({ baseURL, locale: "fr-FR" });
    const sienne = await autre.newPage();
    await sienne.goto(SEMAINE_DU_9_MARS);
    await expect(creneau(sienne, "Jeudi 11 mars à 14 h 30")).toHaveCount(0);
    await expect(jour(sienne, "Jeudi 11 mars")).toContainText(
      "14 h 30, déjà réservé",
    );
    await autre.close();
    // Et sur la page de Camille aussi, le calendrier ne le propose plus.
    await page.goto(SEMAINE_DU_9_MARS);
    await expect(creneau(page, "Jeudi 11 mars à 14 h 30")).toHaveCount(0);
    await montrer(page, jour(page, "Jeudi 11 mars").locator(".creneau-pris"));
  });
});

test("[reservation/liberer-un-creneau-qui-n-est-pas-paye] retenu à 13 h 07 et pas payé, le créneau est de nouveau proposé à 13 h 22", async ({
  page,
  request,
  baseURL,
}) => {
  await etape(
    page,
    "Étant donné que le jeudi 11 mars à 14 h 30 est retenu pour Camille Roux depuis 13 h 07 et qu'elle n'a pas payé",
    async () => {
      await nousSommesLe(request, "2027-03-09T13:07:00+01:00");
      expect(
        (
          await demanderRetenue(request, baseURL!, JEUDI_11_MARS_14H30, CAMILLE)
        ).status(),
      ).toBe(201);
      await reglerHorloge(request, "2027-03-09T13:21:00+01:00");
      await page.goto(SEMAINE_DU_9_MARS);
      await expect(creneau(page, "Jeudi 11 mars à 14 h 30")).toHaveCount(0);
      await montrer(page, jour(page, "Jeudi 11 mars").locator(".creneau-pris"));
    },
  );
  await etape(page, "Quand il est 13 h 22", async () => {
    await reglerHorloge(request, "2027-03-09T13:22:00+01:00");
    await page.reload();
  });
  await etape(
    page,
    "Alors le créneau est de nouveau proposé à tous",
    async () => {
      await expect(creneau(page, "Jeudi 11 mars à 14 h 30")).toBeVisible();
      await montrer(page, creneau(page, "Jeudi 11 mars à 14 h 30"));
    },
  );
});

test("[reservation/ouvrir-la-page-de-la-retenue-depuis-un-autre-navigateur] un autre navigateur ne lit ni le prénom ni le créneau de Camille", async ({
  page,
  browser,
  baseURL,
}) => {
  await etape(
    page,
    "Étant donné que Camille Roux vient de se faire retenir le jeudi 11 mars à 14 h 30",
    async () => {
      await nousSommesLe(page.request, "2027-03-09T13:07:00+01:00");
      // Envoyée depuis le navigateur de Camille : le cookie de réservation y est posé.
      expect(
        (
          await demanderRetenue(
            page.request,
            baseURL!,
            JEUDI_11_MARS_14H30,
            CAMILLE,
          )
        ).status(),
      ).toBe(201);
      await page.goto("/reserver/retenue");
      await expect(
        page.getByRole("heading", { name: "Retenu jusqu'à 13 h 22" }),
      ).toBeVisible();
    },
  );
  const autre = await browser.newContext({ baseURL, locale: "fr-FR" });
  const ailleurs = await autre.newPage();
  const reponse = await etape(
    page,
    "Quand quelqu'un ouvre la page de la retenue depuis un autre navigateur",
    () => ailleurs.goto("/reserver/retenue"),
  );
  await etape(
    page,
    "Alors il lit qu'aucune réservation n'est en cours sur ce navigateur",
    async () => {
      await expect(
        ailleurs.getByRole("heading", {
          name: "Aucune réservation en cours sur ce navigateur",
        }),
      ).toBeVisible();
      expect(reponse?.headers()["cache-control"]).toContain("no-store");
      expect(reponse?.headers()["referrer-policy"]).toBe("no-referrer");
    },
  );
  await etape(
    page,
    "Et il ne lit ni le prénom de Camille ni son créneau",
    async () => {
      await expect(ailleurs.locator("main")).not.toContainText("Camille");
      await expect(ailleurs.locator("main")).not.toContainText("11 mars");
      // La preuve à l'écran : la page de Camille, et celle de l'autre navigateur.
      await page.setContent(await ailleurs.content());
      await montrer(
        page,
        page.getByRole("heading", {
          name: "Aucune réservation en cours sur ce navigateur",
        }),
      );
    },
  );
  await autre.close();
});

test("[reservation/deux-clients-sur-le-meme-creneau-a-la-meme-seconde] Camille et Hugo partent payer le samedi 13 mars à midi à la même seconde : un seul l'obtient", async ({
  page,
  request,
  browser,
  baseURL,
}) => {
  const autre = await browser.newContext({ baseURL, locale: "fr-FR" });
  const pageHugo = await autre.newPage();
  await etape(
    page,
    "Étant donné que Camille Roux et Hugo Lefèvre ont tous deux choisi le samedi 13 mars à 12 h",
    async () => {
      await nousSommesLe(request, MARDI_9_MARS_13H);
      for (const [p, qui] of [
        [page, CAMILLE],
        [pageHugo, HUGO],
      ] as const) {
        await p.goto(
          `/reserver/coordonnees?creneau=${encodeURIComponent(SAMEDI_13_MARS_MIDI)}`,
        );
        await remplirCoordonnees(p, qui);
        await accepterLesConditions(p);
      }
    },
  );
  await etape(page, "Quand ils partent payer à la même seconde", () =>
    Promise.all([payer(page).click(), payer(pageHugo).click()]),
  );
  const retenu = (p: Page) =>
    p.getByRole("heading", { name: "Retenu jusqu'à 13 h 15" });
  const refus = (p: Page) =>
    p
      .getByRole("alert")
      .filter({ hasText: "Ce créneau vient d'être réservé." });
  let perdant = page;
  await etape(page, "Alors un seul des deux obtient le créneau", async () => {
    for (const p of [page, pageHugo])
      await expect(retenu(p).or(refus(p))).toBeVisible();
    const gagnants = [
      await retenu(page).isVisible(),
      await retenu(pageHugo).isVisible(),
    ];
    expect(gagnants.filter(Boolean)).toHaveLength(1);
    perdant = gagnants[0] ? pageHugo : page;
    if (perdant === pageHugo) await montrer(page, retenu(page));
  });
  await etape(
    page,
    "Et l'autre lit « Ce créneau vient d'être réservé » avec les créneaux libres les plus proches, dont le samedi 13 mars à 13 h",
    async () => {
      const treize = perdant.getByRole("button", {
        name: "Samedi 13 mars à 13 h",
      });
      await expect(refus(perdant)).toBeVisible();
      await expect(treize).toBeVisible();
      await montrer(perdant, refus(perdant));
      // Il choisit 13 h sans ressaisir ses coordonnées, et l'obtient.
      await treize.click();
      await expect(perdant.locator(".recap")).toContainText("13 h – 14 h");
      await payer(perdant).click();
      await expect(retenu(perdant)).toBeVisible();
    },
  );
  await autre.close();
});

test("[reservation/deux-clients-sur-le-meme-creneau-a-la-meme-seconde] vingt demandes simultanées du même créneau contre la base de la preview : une seule retenue", async ({
  request,
  baseURL,
}) => {
  await nousSommesLe(request, MARDI_9_MARS_13H);
  const reponses = await Promise.all(
    Array.from({ length: 20 }, (_, n) =>
      demanderRetenue(request, baseURL!, SAMEDI_13_MARS_MIDI, client(n)),
    ),
  );
  const statuts = reponses.map((r) => r.status());
  expect(statuts.filter((s) => s === 201)).toHaveLength(1);
  expect(statuts.filter((s) => s === 409)).toHaveLength(19);
  const refus = await reponses.find((r) => r.status() === 409)!.json();
  expect(refus.statut).toBe("creneau-pris");
  expect(
    refus.proches.map(
      (p: { dateCourte: string; heure: string }) =>
        `${p.dateCourte} à ${p.heure}`,
    ),
  ).toContain("samedi 13 mars à 13 h");
});

test("[reservation/prevenir-pour-un-creneau-a-moins-de-24-h] à 13 h 05, pour 16 h 30 le jour même, Camille lit l'avertissement et doit l'accepter", async ({
  page,
  request,
}) => {
  await etape(
    page,
    "Étant donné que nous sommes le mardi 9 mars 2027 à 13 h 05 et que Camille Roux choisit le jour même à 16 h 30",
    async () => {
      await nousSommesLe(request, "2027-03-09T13:05:00+01:00");
      await page.goto("/reserver");
      await creneau(page, "Mardi 9 mars à 16 h 30").click();
    },
  );
  await etape(page, "Quand elle arrive au récapitulatif", async () => {
    await page.getByRole("link", { name: "Continuer" }).click();
    await expect(page.locator(".recap")).toContainText(
      "16 h 30 – 17 h 30 · aujourd'hui",
    );
  });
  const avertissement = page.locator("#avertissement-24h");
  await etape(
    page,
    "Alors elle lit que l'acompte de 20 € ne pourra pas être remboursé en ligne",
    async () => {
      await expect(avertissement).toContainText(
        "Ce rendez-vous a lieu dans moins de 24 h",
      );
      await expect(avertissement).toContainText(
        "Il est 13 h 05 et votre créneau commence aujourd'hui à 16 h 30 : l'acompte de 20 € ne pourra pas être remboursé en ligne.",
      );
      await montrer(page, avertissement);
    },
  );
  await etape(
    page,
    "Et elle ne peut partir payer qu'après l'avoir accepté",
    async () => {
      await remplirCoordonnees(page, CAMILLE);
      await accepterLesConditions(page);
      await payer(page).click();
      const erreur = page.locator("#erreur-accordMoinsDe24h");
      await expect(erreur).toHaveText(
        "Confirmez avoir compris que l'acompte ne sera pas remboursé en ligne.",
      );
      await expect(page).toHaveURL(/\/reserver\/coordonnees/);
      await montrer(page, erreur);
      await page
        .getByLabel(/J'ai compris que l'acompte de ce rendez-vous/)
        .check();
      await payer(page).click();
      await expect(
        page.getByRole("heading", { name: "Retenu jusqu'à 13 h 20" }),
      ).toBeVisible();
    },
  );
});

test("[reservation/limiter-les-retenues-d-une-meme-personne] une troisième retenue avec le téléphone 06 39 98 12 34 est refusée", async ({
  page,
  request,
  baseURL,
}) => {
  await etape(
    page,
    "Étant donné que deux créneaux sont déjà retenus avec le téléphone 06 39 98 12 34",
    async () => {
      await nousSommesLe(request, MARDI_9_MARS_13H);
      for (const [n, debut] of [
        "2027-03-12T08:30:00.000Z",
        "2027-03-12T09:30:00.000Z",
      ].entries()) {
        const r = await demanderRetenue(request, baseURL!, debut, {
          ...CAMILLE,
          email: `camille${n}@example.com`,
        });
        expect(r.status()).toBe(201);
      }
    },
  );
  await etape(
    page,
    "Quand un troisième est demandé avec ce même téléphone",
    async () => {
      await page.goto("/reserver?semaine=2027-03-08");
      await choisirPuisContinuer(page, "Vendredi 12 mars à 14 h 30");
      await remplirCoordonnees(page, { ...HUGO, telephone: "06 39 98 12 34" });
      await accepterLesConditions(page);
      await payer(page).click();
    },
  );
  const alerte = page
    .getByRole("alert")
    .filter({ hasText: "Trop de créneaux" });
  await etape(page, "Alors il est refusé", async () => {
    await expect(alerte).toContainText(
      "Trop de créneaux sont déjà retenus ou réservés avec cet e-mail ou ce téléphone.",
    );
    await expect(page).toHaveURL(/\/reserver\/coordonnees/);
  });
  await etape(
    page,
    "Et le message invite à terminer les paiements en cours ou à appeler l'atelier au 03 53 01 42 17",
    async () => {
      await expect(alerte).toContainText(
        "Terminez les paiements en cours, ou appelez l'atelier au 03 53 01 42 17.",
      );
      await montrer(page, alerte);
    },
  );
});

test("[reservation/limiter-les-retenues-d-une-meme-personne] six demandes simultanées avec le même téléphone contre la base de la preview : deux retenues, pas plus", async ({
  request,
  baseURL,
}) => {
  await nousSommesLe(request, MARDI_9_MARS_13H);
  const heures = ["08:30", "09:30", "10:30", "11:30", "12:30", "13:30"];
  const reponses = await Promise.all(
    heures.map((h, n) =>
      demanderRetenue(request, baseURL!, `2027-03-12T${h}:00.000Z`, {
        ...CAMILLE,
        email: `camille${n}@example.com`,
      }),
    ),
  );
  const statuts = reponses.map((r) => r.status());
  expect(statuts.filter((s) => s === 201)).toHaveLength(2);
  expect(statuts.filter((s) => s === 409)).toHaveLength(4);
});

test("[reservation/limiter-le-debit-d-une-meme-adresse] passé 30 demandes en un quart d'heure, le serveur refuse la suivante de la même adresse", async ({
  request,
  baseURL,
}) => {
  await nousSommesLe(request, MARDI_9_MARS_13H);
  // Des demandes sans créneau valide : comptées par la limite de débit, sans rien retenir.
  const statuts: number[] = [];
  for (let n = 0; n < 31; n++) {
    const r = await demanderRetenue(
      request,
      baseURL!,
      "pas un créneau",
      client(n),
    );
    statuts.push(r.status());
  }
  expect(statuts.slice(0, 30).every((s) => s === 400)).toBe(true);
  expect(statuts[30]).toBe(429);
});

test("[reservation/prevenir-pour-un-creneau-a-moins-de-24-h] une page ouverte à 24 h 30 du créneau montre l'avertissement si le seuil passe avant le paiement", async ({
  page,
  request,
}) => {
  await etape(
    page,
    "Étant donné que Camille Roux ouvre à 13 h le récapitulatif du mercredi 10 mars à 13 h 30",
    async () => {
      await nousSommesLe(request, MARDI_9_MARS_13H);
      await page.goto("/reserver?semaine=2027-03-08");
      await choisirPuisContinuer(page, "Mercredi 10 mars à 13 h 30");
      await expect(page.locator("#avertissement-24h")).toHaveCount(0);
      await remplirCoordonnees(page, CAMILLE);
      await accepterLesConditions(page);
    },
  );
  await etape(
    page,
    "Quand elle part payer à 13 h 31, à moins de 24 h du créneau",
    async () => {
      await reglerHorloge(request, "2027-03-09T13:31:00+01:00");
      await payer(page).click();
    },
  );
  await etape(
    page,
    "Alors elle lit que l'acompte de 20 € ne pourra pas être remboursé en ligne",
    async () => {
      const avertissement = page.locator("#avertissement-24h");
      await expect(avertissement).toContainText(
        "Il est 13 h 31 et votre créneau commence demain à 13 h 30",
      );
      await expect(page.locator(".conditions")).not.toContainText("Jusqu'au");
      await montrer(page, avertissement);
    },
  );
  await etape(
    page,
    "Et elle ne peut partir payer qu'après l'avoir accepté",
    async () => {
      await expect(page.locator("#erreur-accordMoinsDe24h")).toBeVisible();
      await page
        .getByLabel(/J'ai compris que l'acompte de ce rendez-vous/)
        .check();
      await payer(page).click();
      await expect(
        page.getByRole("heading", { name: "Retenu jusqu'à 13 h 46" }),
      ).toBeVisible();
    },
  );
});

test("[reservation/retenir-le-creneau-le-temps-de-payer] deux créneaux retenus depuis le même navigateur s'affichent tous les deux", async ({
  page,
  baseURL,
}) => {
  await nousSommesLe(page.request, "2027-03-09T13:07:00+01:00");
  // Envoyées depuis le navigateur de Camille : elles partagent son cookie de réservation.
  expect(
    (
      await demanderRetenue(
        page.request,
        baseURL!,
        JEUDI_11_MARS_14H30,
        CAMILLE,
      )
    ).status(),
  ).toBe(201);
  await reglerHorloge(page.request, "2027-03-09T13:09:00+01:00");
  expect(
    (
      await demanderRetenue(
        page.request,
        baseURL!,
        SAMEDI_13_MARS_MIDI,
        CAMILLE,
      )
    ).status(),
  ).toBe(201);
  await page.goto("/reserver/retenue");
  await expect(page.locator(".details")).toContainText("Samedi 13 mars 2027");
  const autres = page.getByRole("region", {
    name: "Vos autres créneaux sur ce navigateur",
  });
  await expect(autres).toContainText("Jeudi 11 mars 2027, 14 h 30 – 15 h 30");
  await expect(autres).toContainText("retenu jusqu'à 13 h 22");
  const cookies = await page.context().cookies();
  expect(cookies.filter((c) => c.name === "reservation")).toHaveLength(1);
  expect(cookies.find((c) => c.name === "reservation")).toMatchObject({
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
  });
});

test("[reservation/lire-le-recapitulatif-et-les-conditions-d-annulation] Camille lit 59 €, 20 € et 39 €, et l'annulation en ligne jusqu'au mercredi 10 mars à 14 h 30", async ({
  page,
  request,
}) => {
  await etape(
    page,
    "Étant donné que nous sommes le mardi 9 mars 2027 à 13 h et que Camille Roux a choisi le jeudi 11 mars à 14 h 30",
    async () => {
      await nousSommesLe(request, MARDI_9_MARS_13H);
      await page.goto("/reserver");
      await creneau(page, "Jeudi 11 mars à 14 h 30").click();
    },
  );
  await etape(page, "Quand elle arrive au récapitulatif", async () => {
    await page.getByRole("link", { name: "Continuer" }).click();
    await expect(
      page.getByRole("heading", { name: "Récapitulatif" }),
    ).toBeVisible();
  });
  const recap = page.locator(".recap");
  await etape(
    page,
    "Alors elle lit la révision complète à 59 €, l'acompte de 20 € à payer en ligne et 39 € à régler à l'atelier",
    async () => {
      await expect(recap).toContainText("Jeudi 11 mars 2027");
      await expect(recap).toContainText("14 h 30 – 15 h 30 · un vélo");
      await expect(recap.getByRole("listitem")).toHaveText([
        /^Révision complète\s*59\s€$/,
        /^Reste à régler à l'atelier\s*39\s€$/,
        /^Acompte à payer en ligne\s*20\s€$/,
      ]);
      await montrer(page, recap.locator(".lignes"));
    },
  );
  const conditions = page.locator(".conditions");
  await etape(
    page,
    "Et elle lit qu'elle peut annuler en ligne jusqu'au mercredi 10 mars 2027 à 14 h 30",
    async () => {
      await expect(conditions).toContainText(
        "Jusqu'au mercredi 10 mars 2027 à 14 h 30",
      );
      await montrer(page, conditions.getByRole("listitem").first());
    },
  );
  await etape(
    page,
    "Et elle ne peut partir payer qu'après avoir accepté les conditions",
    async () => {
      await remplirCoordonnees(page, CAMILLE);
      await payer(page).click();
      const erreur = page.locator("#erreur-conditions");
      await expect(erreur).toHaveText(
        "Acceptez les conditions générales et les conditions d'annulation pour continuer.",
      );
      await expect(
        page.getByLabel(/J'accepte les conditions générales/),
      ).toBeFocused();
      await montrer(page, erreur);
      await accepterLesConditions(page);
      await payer(page).click();
      await expect(
        page.getByRole("heading", { name: "Retenu jusqu'à 13 h 15" }),
      ).toBeVisible();
    },
  );
});

test("[reservation/corriger-des-coordonnees-refusees] un e-mail sans arobase et un téléphone trop court sont signalés, et rien n'est retenu", async ({
  page,
  request,
}) => {
  await etape(
    page,
    "Étant donné que Camille Roux a choisi un créneau proposé",
    async () => {
      await nousSommesLe(request, MARDI_9_MARS_13H);
      await page.goto("/reserver");
      await choisirPuisContinuer(page, "Jeudi 11 mars à 14 h 30");
    },
  );
  await etape(
    page,
    "Quand elle part payer avec un e-mail sans arobase et un téléphone trop court",
    async () => {
      await remplirCoordonnees(page, {
        ...CAMILLE,
        email: "camille.roux.example.com",
        telephone: "06 39 98",
      });
      await accepterLesConditions(page);
      await payer(page).click();
    },
  );
  await etape(
    page,
    "Alors elle lit, à côté de chacun de ces champs, ce qu'il faut corriger",
    async () => {
      const email = page.getByLabel("E-mail");
      const telephone = page.getByLabel("Téléphone");
      await expect(email).toHaveAttribute("aria-invalid", "true");
      await expect(email).toHaveAccessibleDescription(
        /Indiquez une adresse e-mail complète/,
      );
      await expect(telephone).toHaveAttribute("aria-invalid", "true");
      await expect(telephone).toHaveAccessibleDescription(
        /Indiquez un numéro de téléphone à 10 chiffres/,
      );
      await expect(email).toBeFocused();
      await expect(
        page.getByRole("alert").filter({ hasText: "À corriger" }),
      ).toHaveText("À corriger : e-mail, téléphone.");
      await expect(page.getByLabel("Prénom")).not.toHaveAttribute(
        "aria-invalid",
        "true",
      );
      await montrer(
        page,
        page.locator("#erreur-email"),
        page.locator("#erreur-telephone"),
      );
    },
  );
  await etape(page, "Et le créneau n'est pas retenu", async () => {
    await page.goto(SEMAINE_DU_9_MARS);
    await expect(creneau(page, "Jeudi 11 mars à 14 h 30")).toBeVisible();
    await montrer(page, creneau(page, "Jeudi 11 mars à 14 h 30"));
  });
});

test.describe("sur un téléphone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

  test("[reservation/reserver-depuis-un-telephone] sur 375 pixels, le calendrier et le récapitulatif se lisent sans défiler de côté", async ({
    page,
    request,
  }) => {
    await etape(
      page,
      "Étant donné que le client utilise un téléphone de 375 pixels de large",
      () => nousSommesLe(request, MARDI_9_MARS_13H),
    );
    await etape(
      page,
      "Quand il ouvre « Réserver une révision » et choisit un créneau",
      async () => {
        await page.goto("/reserver");
        await creneau(page, "Jeudi 11 mars à 14 h 30").tap();
        await expect(creneau(page, "Jeudi 11 mars à 14 h 30")).toHaveAttribute(
          "aria-current",
          "true",
        );
      },
    );
    await etape(
      page,
      "Alors il lit le calendrier et le récapitulatif sans faire défiler la page de côté",
      async () => {
        const { contenu, ecran } = await largeurs(page);
        expect(ecran).toBe(375);
        expect(contenu).toBeLessThanOrEqual(ecran);
        const recap = page.locator(".recap");
        await recap.scrollIntoViewIfNeeded();
        await expect(recap).toContainText("Jeudi 11 mars 2027");
        await expect(
          page.getByRole("link", { name: "Continuer" }),
        ).toBeInViewport();
        await montrer(page, recap);
        await page.getByRole("link", { name: "Continuer" }).tap();
        await expect(page.getByLabel("Prénom")).toBeVisible();
        const formulaire = await largeurs(page);
        expect(formulaire.contenu).toBeLessThanOrEqual(formulaire.ecran);
      },
    );
    await etape(
      page,
      "Et chaque créneau proposé offre une cible d'au moins 44 pixels",
      async () => {
        await page.goto(SEMAINE_DU_9_MARS);
        const liens = page.locator("a.creneau");
        expect(await liens.count()).toBeGreaterThan(30);
        for (const boite of await liens.evaluateAll((els) =>
          els.map((e) => e.getBoundingClientRect()),
        )) {
          expect(boite.height).toBeGreaterThanOrEqual(44);
          expect(boite.width).toBeGreaterThanOrEqual(44);
        }
        await montrer(page, jour(page, "Jeudi 11 mars"));
      },
    );
  });
});

/** Appuie sur Tab jusqu'à l'élément voulu ; chaque élément atteint doit montrer un focus visible. */
async function tabulerJusqua(
  page: Page,
  voulu: (el: { id: string; texte: string }) => boolean,
) {
  for (let i = 0; i < 200; i++) {
    await page.keyboard.press("Tab");
    // Seuls comptent les éléments de la page elle-même (le serveur de développement ajoute les siens).
    const el = await page.evaluate(() => {
      const actif = document.activeElement;
      if (!actif?.closest(".parcours")) return null;
      const style = getComputedStyle(actif);
      return {
        id: actif.id,
        texte: (actif.textContent ?? "").replaceAll(/\s+/g, " ").trim(),
        visible: actif.matches(":focus-visible"),
        contour: style.outlineStyle,
        epaisseur: Number.parseFloat(style.outlineWidth),
      };
    });
    if (!el) continue;
    expect(el.visible).toBe(true);
    expect(el.contour).toBe("solid");
    expect(el.epaisseur).toBeGreaterThanOrEqual(2);
    if (voulu(el)) return;
  }
  throw new Error("Élément jamais atteint au clavier.");
}

test("[reservation/reserver-au-clavier] du créneau au départ vers le paiement, tout se fait au clavier avec un focus visible", async ({
  page,
  request,
}) => {
  await etape(
    page,
    "Étant donné que le client n'utilise que le clavier",
    async () => {
      await nousSommesLe(request, MARDI_9_MARS_13H);
      await page.goto("/reserver");
    },
  );
  await etape(
    page,
    "Quand il choisit un créneau, saisit ses coordonnées, accepte les conditions et part payer",
    async () => {
      await tabulerJusqua(page, (el) => el.texte === "Jeudi 11 mars à 14 h 30");
      await page.keyboard.press("Enter");
      await expect(creneau(page, "Jeudi 11 mars à 14 h 30")).toHaveAttribute(
        "aria-current",
        "true",
      );
      await tabulerJusqua(page, (el) => el.texte === "Continuer");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "Vos coordonnées",
      );
      for (const [id, valeur] of Object.entries(CAMILLE)) {
        await tabulerJusqua(page, (el) => el.id === id);
        await page.keyboard.type(valeur);
      }
      await tabulerJusqua(page, (el) => el.id === "conditions");
      await page.keyboard.press("Space");
      await tabulerJusqua(page, (el) => el.texte === "Payer l'acompte de 20 €");
      await montrer(page, payer(page));
      await page.keyboard.press("Enter");
    },
  );
  await etape(
    page,
    "Alors chaque élément qu'il atteint montre un focus visible",
    async () => {
      // Vérifié à chaque appui sur Tab, de l'en-tête jusqu'au bouton de paiement.
      await expect(page).toHaveURL(/\/reserver\/retenue$/);
    },
  );
  await etape(page, "Et le créneau lui est retenu", async () => {
    const titre = page.getByRole("heading", { name: "Retenu jusqu'à 13 h 15" });
    await expect(titre).toBeVisible();
    await montrer(page, titre);
  });
});

test("[reservation/aller-a-la-reservation-depuis-l-accueil] depuis l'accueil, le lien « Réserver une révision » mène à la réservation", async ({
  page,
  request,
}) => {
  await etape(
    page,
    "Étant donné que le client est sur la page d'accueil",
    async () => {
      await nousSommesLe(request, MARDI_9_MARS_13H);
      await page.goto("/");
      await expect(
        page
          .getByRole("navigation", { name: "Navigation principale" })
          .getByRole("link", { name: "Réserver une révision" }),
      ).toHaveAttribute("href", "/reserver");
    },
  );
  const lien = page
    .getByRole("main")
    .getByRole("link", { name: "Réserver une révision" });
  await etape(
    page,
    "Quand il suit le lien « Réserver une révision »",
    async () => {
      await lien.scrollIntoViewIfNeeded();
      await montrer(page, lien);
      await lien.click();
    },
  );
  await etape(
    page,
    "Alors il arrive sur la page « Réserver une révision »",
    async () => {
      await expect(page).toHaveURL(/\/reserver$/);
      const titre = page.getByRole("heading", { level: 1 });
      await expect(titre).toHaveText("Réservez votre révision complète");
      await expect(
        page.getByRole("link", { name: "Réserver une révision" }),
      ).toHaveAttribute("aria-current", "page");
      await montrer(page, titre);
    },
  );
});
