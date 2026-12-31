import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { panelOf } from "../e2e/helpers";
import { submitRegister } from "./helpers";

async function recruitAndFreeWeapon(page: Page, className: string, weapon: string): Promise<string> {
  await page.goto("/equipe");
  await panelOf(page).getByRole("button", { name: /Recrutar personagem/ }).first().click();
  const recruitment = page.getByRole("dialog", { name: "Recrutar personagem" });
  await recruitment.getByText(className, { exact: true }).click();
  await recruitment.getByRole("button", { name: "Recrutar", exact: true }).click();
  await expect(page).toHaveURL(/\/equipe\/[^/?#]+/);
  await expect(page.getByRole("heading", { name: new RegExp(`^${className} Nível \\d+`) })).toBeVisible();
  const path = new URL(page.url()).pathname;
  // Abre a ficha com o inventário atualizado após o recrutamento.
  await page.goto(`${path}?aba=equipamento`);
  const slot = page.getByRole("button", { name: new RegExp("Mão principal.*" + weapon) });
  await expect(slot).toBeVisible();
  await slot.click();
  const dialog = page.getByRole("dialog", { name: "Mão principal", exact: true });
  await dialog.getByRole("button", { name: "Remover", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: /Mão principal.*Vazio/ })).toBeVisible();
  return path;
}

test("a ficha prioriza a arma compatível e só equipa depois da ação explícita com API real", async ({ page }, info) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Criar conta" }).click();
  await page.getByLabel("E-mail").fill(`slot-${randomUUID()}@example.test`);
  await page.getByLabel("Nome de usuário").fill(`u${randomUUID().replaceAll("-", "").slice(0, 12)}`);
  await page.getByLabel("Senha", { exact: true }).fill("uma frase longa para testar a troca de um item");
  await submitRegister(page);
  await expect(page.getByRole("heading", { name: "Acampamento" })).toBeVisible();

  const warrior = await recruitAndFreeWeapon(page, "Guerreiro", "Espada de treino");
  await recruitAndFreeWeapon(page, "Arqueiro", "Arco de treino");
  await page.goto(`${warrior}?aba=equipamento`);
  const slot = page.getByRole("button", { name: /Mão principal.*Vazio/ });
  await slot.click();
  const dialog = page.getByRole("dialog", { name: "Mão principal", exact: true });
  const options = dialog.getByRole("list", { name: "Equipamentos livres" }).getByRole("listitem");
  await expect(options).toHaveCount(2);
  await expect(options.first()).toContainText("Espada de treino");
  await expect(options.last()).toContainText("Arco de treino");
  await expect(options.last()).toContainText(/Não serve para Guerreiro|Outra classe|Incompatível/);
  await page.screenshot({ path: info.outputPath("maos-lista.png"), animations: "disabled" });

  let writes = 0;
  page.on("request", request => {
    if (request.method() === "PUT" && request.url().includes("/equipment/")) writes++;
  });
  await options.first().getByRole("button", { name: /Espada de treino/ }).click();
  expect(writes).toBe(0);
  // A partir de 48rem a troca acontece na prévia; abaixo disso, no diálogo de detalhes.
  const detail = (page.viewportSize()?.width ?? 0) >= 768
    ? dialog.getByRole("region", { name: "Prévia do equipamento" })
    : page.getByRole("dialog", { name: "Espada de treino", exact: true });
  await expect(detail).toBeVisible();
  await page.screenshot({ path: info.outputPath("espada-detalhes.png"), animations: "disabled" });
  await detail.getByRole("button", { name: "Equipar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: /Mão principal.*Espada de treino/ })).toBeVisible();
  expect(writes).toBe(1);
  await page.reload();
  await expect(page.getByRole("button", { name: /Mão principal.*Espada de treino/ })).toBeVisible();
});
