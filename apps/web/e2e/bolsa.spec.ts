import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow } from "./helpers";
import { mockApi, populatedState } from "./mock-api";

test("bolsa: grade de espaços compactos, quantidade e detalhes acessíveis", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/inventario");

  const bag = page.getByRole("list", { name: "Itens na bolsa" });
  const sword = bag.getByRole("button", { name: /Espada de treino Comum.*Com Guerreiro/ });
  const tusks = bag.getByRole("button", { name: /Presa de javali 14 unidades/ });
  await expect(bag.getByRole("button")).toHaveCount(8);
  await expect(sword.getByText("Comum")).toBeVisible();
  await expect(sword.getByText("Equipado", { exact: true })).toBeVisible();
  await expect(tusks.getByText("×14", { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);

  const boxes = await Promise.all(
    (await bag.getByRole("button").all()).slice(0, 3).map((button) => button.boundingBox()),
  );
  const [first, second, third] = boxes;
  if (!first || !second || !third) throw new Error("Espaços da bolsa não foram desenhados.");
  expect(second.y).toBe(first.y);
  expect(third.y).toBe(first.y);
  expect(first.height).toBeLessThan(144);
  await capture(page, "bolsa-espacos");

  await sword.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Espada de treino" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog).toContainText("Guerreiro");
});
