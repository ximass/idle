import { expect, test } from "@playwright/test";
import { expectNoHorizontalOverflow } from "./helpers";
import { mockApi, populatedState } from "./mock-api";

test("o Acampamento dá acesso direto às três telas de jogo", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Principal" });
  for (const [label, path] of [["Heróis", "/equipe"], ["Bolsa", "/inventario"], ["Arena", "/arena"]] as const) {
    const link = nav.getByRole("link", { name: label, exact: true });
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1, name: label, exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
});
