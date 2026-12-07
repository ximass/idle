import { expect, test } from "@playwright/test";
import { capture, expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState } from "./mock-api";

test("heróis: a companhia dá acesso à ficha ilustrada e aos espaços de equipamento", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/equipe");
  const hall = page.getByRole("region", { name: "Seu grupo de aventureiros" });
  await expect(hall.getByText("2 de 3 vagas ocupadas")).toBeVisible();
  await expect(hall.getByRole("button", { name: /Recrutar personagem/ })).toHaveCount(1);
  const mage = hall.getByRole("link", { name: "Mago, nível 3" });
  await expect(mage.locator('[data-layer="mage"]')).toBeVisible();
  await expect(mage.getByRole("meter", { name: "Vida" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "54-herois-companhia");

  await mage.click();
  await expect(page).toHaveURL(new RegExp(`/equipe/${ids.mage}\\?aba=equipamento$`));
  const portrait = page.getByRole("img", { name: "Visual de Mago" });
  await expect(portrait).toBeVisible();
  const tabs = page.getByRole("tablist", { name: "Seções do personagem" });
  const equipmentTab = tabs.getByRole("tab", { name: "Equipamento" });
  const attributes = tabs.getByRole("tab", { name: "Atributos" });
  await expect(equipmentTab).toHaveAttribute("aria-selected", "true");
  await equipmentTab.press("ArrowRight");
  await expect(attributes).toBeFocused();
  await expect(attributes).toHaveAttribute("aria-selected", "true");
  await attributes.press("ArrowLeft");
  await expect(equipmentTab).toBeFocused();
  await expect(page).toHaveURL(/aba=equipamento$/);
  const equipment = page.getByRole("list", { name: "Espaços de equipamento" });
  await expect(equipment.getByRole("button")).toHaveCount(8);
  await expect(portrait.locator('[data-layer="apprentice-staff"]')).toBeVisible();

  const layout = page.getByTestId("equipment-layout");
  const left = await equipment.getByRole("button", { name: /Cabeça/ }).boundingBox();
  const right = await equipment.getByRole("button", { name: /Mão principal/ }).boundingBox();
  const hero = await portrait.boundingBox();
  const size = await layout.boundingBox();
  if (!left || !right || !hero || !size) throw new Error("Geometria da ficha não disponível.");
  if (size.width >= 42 * 16) {
    expect(left.x + left.width).toBeLessThan(hero.x + hero.width / 2);
    expect(right.x).toBeGreaterThan(hero.x + hero.width / 2);
  } else {
    expect(left.y).toBeGreaterThan(hero.y);
  }
  await expectNoHorizontalOverflow(page);
  await capture(page, "55-herois-ficha");
  await page.getByRole("main").getByRole("link", { name: "Heróis" }).click();
  await expect(hall).toBeVisible();
});
