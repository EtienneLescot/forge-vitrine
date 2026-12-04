import { expect, test } from "@playwright/test";

test("la page d'accueil répond", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "La Bicyclerie Mirabelle",
  );
});
