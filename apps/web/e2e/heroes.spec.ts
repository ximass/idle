import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow, panelOf } from "./helpers";
import { ids, mockApi, populatedState } from "./mock-api";

test("heróis: a companhia dá acesso à ficha ilustrada e aos espaços de equipamento", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/equipe");
  const hall = page.getByRole("region", { name: "Seu grupo de aventureiros" });
  await expect(hall.getByText("2 de 3 vagas ocupadas")).toBeVisible();
  await expect(hall.getByRole("button", { name: /Recrutar personagem/ })).toHaveCount(1);
  const mage = hall.getByRole("link", { name: "Mago, nível 3" });
  await expect(mage.locator('[data-class-art="mage"]')).toBeVisible();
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

test("elenco: seis classes e quatro poses sem trocar o equipamento real", async ({ page }) => {
  const state = populatedState();
  state.characters = state.characters.map((hero) => hero.id === ids.warrior ? { ...hero, classId: "paladin" } : hero);
  state.inventory.equipment = state.inventory.equipment.map((gear) => gear.id === ids.sword
    ? { ...gear, definitionId: "initiate-mace", classes: ["paladin"] } : gear);
  await mockApi(page, state);
  await page.goto("/equipe");
  const card = panelOf(page).getByRole("link", { name: "Paladino, nível 4" });
  await expect(card.locator("[data-pose=idle]")).toBeVisible();
  await capture(page, "62-paladino-companhia");
  const trigger = page.getByRole("button", { name: "Prévia das classes" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Prévia das classes" });
  await expectAdaptiveDialog(page, dialog);
  const lineup = dialog.getByRole("group", { name: "Classes", exact: true });
  await expect(lineup.getByRole("button")).toHaveCount(6);
  const sprite = dialog.getByTestId("class-art-stage").locator("[data-pose]");
  await expect(sprite).toHaveAttribute("data-pose", "idle");
  await expect(sprite).toHaveCSS("background-image", /paladin-v2[^/]*\.png/);
  await expect(sprite).toHaveCSS("background-size", "400% 400%");
  for (const [name, pose] of [["Caminhada", "walk"], ["Ataque", "attack"], ["Defesa", "defend"]] as const) {
    const button = dialog.getByRole("button", { name });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(sprite).toHaveAttribute("data-pose", pose);
  }
  const frames = await sprite.evaluate((el) => {
    const animation = el.getAnimations()[0];
    if (!animation) return [];
    animation.pause();
    return [50, 250, 450, 650].map((time) => {
      animation.currentTime = time;
      return Number.parseFloat(getComputedStyle(el).backgroundPositionX);
    });
  });
  expect(frames.map(Math.round)).toEqual([0, 33, 67, 100]);
  for (const [label, classId] of [["Guerreiro", "warrior"], ["Arqueiro", "archer"], ["Mago", "mage"], ["Ladino", "rogue"], ["Clérigo", "cleric"]] as const) {
    const button = lineup.getByRole("button", { name: label, exact: true });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(sprite).toHaveAttribute("data-class-art", classId);
    await expect(sprite).toHaveAttribute("data-pose", "defend");
    await expect(sprite).toHaveCSS("background-image", new RegExp(`${classId}-v2[^/]*\\.png`));
  }
  await dialog.getByRole("button", { name: "Fechar" }).click();
  await expect(trigger).toBeFocused();
  await card.click();
  await expect(page.getByRole("img", { name: "Visual de Paladino" }).locator('[data-layer="initiate-mace"]')).toBeVisible();
});

test("elenco: movimento reduzido mostra a pose de impacto sem animar", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockApi(page, populatedState());
  await page.goto("/equipe");
  await page.getByRole("button", { name: "Prévia das classes" }).click();
  const dialog = page.getByRole("dialog", { name: "Prévia das classes" });
  await dialog.getByRole("button", { name: "Arqueiro", exact: true }).click();
  await dialog.getByRole("button", { name: "Ataque" }).click();
  const sprite = dialog.locator("[data-pose=attack]");
  await expect(sprite).toHaveCSS("animation-name", "none");
  await expect(sprite).toHaveCSS("background-position-x", /66\.666/);
  await expectNoHorizontalOverflow(page);
  await capture(page, "63-elenco-ataque");
});

test("atributos: +5 e Máx. distribuem muitos pontos no rascunho antes de aplicar", async ({ page }, info) => {
  // O desktop mais baixo de referência: o painel não pode rolar, mesmo com rascunho e redefinição disponíveis.
  if (info.project.name === "desktop-1280") await page.setViewportSize({ width: 1280, height: 620 });
  const state = populatedState();
  const warrior = state.characters.find(({ id }) => id === ids.warrior);
  if (!warrior) throw new Error("Guerreiro ausente na fixture.");
  warrior.attributes.availablePoints = 46;
  warrior.attributes.allocated.strength = 2;
  await mockApi(page, state);
  await page.goto(`/equipe/${ids.warrior}?aba=atributos`);
  const panel = page.getByRole("tabpanel");
  const fits = () => panelOf(page).evaluate((element) => element.scrollHeight - element.clientHeight);
  await expect(panel.getByText("46 pontos livres", { exact: true })).toBeVisible();
  await expect.poll(fits).toBeLessThanOrEqual(1);
  await expect(panel.getByRole("button", { name: "Redefinir atributos" })).toBeInViewport({ ratio: 1 });

  await panel.getByRole("button", { name: "+5 pontos em Força" }).click();
  await expect(panel.getByText("41 pontos livres", { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Adicionar ponto em Força" }).click();
  await panel.getByRole("button", { name: "Remover ponto de Força" }).click();
  await panel.getByRole("button", { name: "Máx. de pontos em Vitalidade" }).click();
  await expect(panel.getByText("0 pontos livres", { exact: true })).toBeVisible();
  for (const name of ["Adicionar ponto em Força", "+5 pontos em Força", "Máx. de pontos em Força"]) {
    await expect(panel.getByRole("button", { name })).toBeDisabled();
  }
  // Nada foi enviado: tudo é rascunho até "Aplicar".
  expect(warrior.attributes.availablePoints).toBe(46);
  await expect.poll(fits).toBeLessThanOrEqual(1);
  await expect(panel.getByRole("button", { name: "Aplicar 46 pontos" })).toBeInViewport({ ratio: 1 });
  await expectNoHorizontalOverflow(page);
  await capture(page, "64-atributos-maximo");

  await panel.getByRole("button", { name: "Aplicar 46 pontos" }).click();
  await expect(panel.getByRole("button", { name: /Aplicar/ })).toHaveCount(0);
  await expect(panel.getByText("27", { exact: true })).toBeVisible();
  await expect(panel.getByText("61", { exact: true })).toBeVisible();
});

test("atributos: +5 usa o que restar e só aparece com ao menos cinco pontos livres", async ({ page }) => {
  const state = populatedState();
  const warrior = state.characters.find(({ id }) => id === ids.warrior);
  if (!warrior) throw new Error("Guerreiro ausente na fixture.");
  warrior.attributes.availablePoints = 7;
  await mockApi(page, state);
  await page.goto(`/equipe/${ids.warrior}?aba=atributos`);
  const panel = page.getByRole("tabpanel");
  await panel.getByRole("button", { name: "+5 pontos em Força" }).click();
  await panel.getByRole("button", { name: "+5 pontos em Agilidade" }).click();
  await expect(panel.getByText("0 pontos livres", { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Aplicar 7 pontos" })).toBeVisible();
  await expect(panel.getByText("+2", { exact: true })).toBeVisible();

  warrior.attributes.availablePoints = 3;
  await page.reload();
  await expect(panel.getByRole("button", { name: "Máx. de pontos em Força" })).toBeVisible();
  await expect(panel.getByRole("button", { name: /^\+5 pontos/ })).toHaveCount(0);
});
