import { expect, test } from "@playwright/test";
import { ids, mockApi, populatedState } from "./mock-api";

test("equipe: distribui pontos em um clique e alterna personagens sem perder a seção", async ({ page }, info) => {
  const state = populatedState();
  await mockApi(page, state);
  const mage = state.characters.find(member => member.id === ids.mage)!;
  const api = `**/api/characters/${ids.mage}`;
  await page.route(api, route => route.fulfill({ json: { ...mage, builds: [] } }));
  await page.route(`${api}/skills`, route => route.fulfill({ json: { availablePoints: 1, skills: [
    { id: "fireball", name: "Bola de Fogo", kind: "active", specializationId: "fire", requiredLevel: 1, rank: 0 }
  ] } }));
  await page.goto("/equipe");
  const hall = page.getByRole("region", { name: "Seu grupo de aventureiros" });
  const shortcut = hall.getByRole("link", { name: "Distribuir 3 pontos de Guerreiro" });
  await expect(shortcut).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ animations: "disabled", path: info.outputPath("equipe.png") });
  for (const trigger of [/Prévia das classes/, /Recrutar personagem/]) {
    await hall.getByRole("button", { name: trigger }).click();
    const dialog = page.getByRole("dialog", { name: trigger });
    await expect(dialog).toBeVisible();
    await page.screenshot({ animations: "disabled", path: info.outputPath(`elenco-${trigger.source}.png`) });
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
  }
  await shortcut.click();
  await expect(page).toHaveURL(new RegExp(`/equipe/${ids.warrior}\\?aba=atributos$`));
  const tabs = page.getByRole("tablist", { name: "Seções do personagem" });
  await expect(tabs.getByRole("tab", { name: /Atributos/ })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("link", { name: "Ver Mago nesta aba" }).click();
  await expect(page).toHaveURL(new RegExp(`/equipe/${ids.mage}\\?aba=atributos$`));
  await expect(tabs.getByRole("tab", { name: /Atributos/ })).toHaveAttribute("aria-selected", "true");
  for (const label of ["Atributos", "Equipamento", "Habilidades", "Profissões", "Resumo"]) {
    await tabs.getByRole("tab", { name: label }).click();
    await expect(page.getByRole("tabpanel")).toBeVisible();
    if (label === "Profissões") await expect(page.getByText("Carregando profissões…")).not.toBeVisible();
    if (label === "Habilidades") await expect(page.getByRole("button", { name: "Ver habilidade: Bola de Fogo" })).toBeVisible();
    await page.screenshot({ animations: "disabled", path: info.outputPath(`ficha-${label}.png`) });
  }
  await tabs.getByRole("tab", { name: "Equipamento" }).click();
  await page.getByRole("button", { name: /Mão principal/ }).click();
  const slot = page.getByRole("dialog");
  await expect(slot).toBeVisible();
  await page.screenshot({ animations: "disabled", path: info.outputPath("slot.png") });
  await page.keyboard.press("Escape");
  await tabs.getByRole("tab", { name: "Resumo" }).click();
  await page.getByRole("button", { name: "Dispensar Mago" }).click();
  const confirm = page.getByRole("dialog", { name: "Dispensar Mago?" });
  await expect(confirm).toBeVisible();
  await expect(confirm.getByRole("button", { name: "Manter na equipe" })).toBeVisible();
  await page.screenshot({ animations: "disabled", path: info.outputPath("dispensa.png") });
  await confirm.getByRole("button", { name: "Manter na equipe" }).click();
  await expect(confirm).not.toBeVisible();
  expect(state.characters).toHaveLength(2);
});

test("companhia completa cabe no painel e oferece os dois companheiros", async ({ page }, info) => {
  const state = populatedState();
  const warrior = state.characters.find(member => member.id === ids.warrior)!;
  state.characters.push({ ...warrior, id: "0191f300-0000-7000-8000-000000000099", classId: "paladin", slot: 3 });
  await mockApi(page, state);
  await page.goto("/equipe");
  const hall = page.getByRole("region", { name: "Seu grupo de aventureiros" });
  await expect(hall.getByText("3 de 3 vagas ocupadas")).toBeVisible();
  const panel = page.locator("[data-panel-scroll]").first();
  await expect.poll(() => panel.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await page.screenshot({ animations: "disabled", path: info.outputPath("trio.png") });
  await hall.getByRole("link", { name: "Mago, nível 3" }).click();
  await expect(page.getByRole("navigation", { name: "Trocar personagem" }).getByRole("link")).toHaveCount(2);
  await expect.poll(() => panel.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await page.screenshot({ animations: "disabled", path: info.outputPath("trio-ficha.png") });
});
