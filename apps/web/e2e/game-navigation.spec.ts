import { expect, type Locator, type Page, test } from "@playwright/test";
import { expectNoHorizontalOverflow, isSheetLayout, panelOf } from "./helpers";
import { ids, mockApi, populatedState, runningActivity, sampleReplay } from "./mock-api";

const dock = (page: Page) => page.getByRole("navigation", { name: "Principal" });
/** O nome do link pode trazer o texto do aviso numérico depois do rótulo ("Heróis 1 herói com pontos…"). */
const dockLink = (nav: Locator, label: string) => nav.getByRole("link", { name: new RegExp(`^${label}(\\s|$)`) });

async function combatState() {
  const state = populatedState();
  const run = runningActivity(ids.warrior, 3_600_000);
  state.activities = [run];
  const replay = sampleReplay(run.id, ids.warrior);
  state.liveScene = { phase: "combat", encounter: { ...replay, durationMs: 2200, events: replay.events.filter(({ atMs }) => atMs < 2200) } };
  return state;
}

test("o Acampamento dá acesso direto às três telas de jogo", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/");
  const nav = dock(page);
  for (const [label, path] of [["Heróis", "/equipe"], ["Bolsa", "/inventario"], ["Arena", "/arena"]] as const) {
    const link = dockLink(nav, label);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1, name: label, exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
});

test("dock: um item por vez marcado com aria-current e todos os rótulos cabem inteiros", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/");
  const nav = dock(page);
  const links = nav.getByRole("link").filter({ visible: true });
  await expect(dockLink(nav, "Acampamento")).toHaveAttribute("aria-current", "page");
  for (const label of ["Mundo", "Heróis", "Bolsa", "Arena"]) {
    await dockLink(nav, label).click();
    await expect(dockLink(nav, label)).toHaveAttribute("aria-current", "page");
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
  }
  await dockLink(nav, "Acampamento").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(dockLink(nav, "Acampamento")).toHaveAttribute("aria-current", "page");
  await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);

  // Nenhum rótulo é cortado: o texto cabe na própria caixa e dentro do item (320 px inclusive).
  const items = await nav.locator(".dock-item").filter({ visible: true }).evaluateAll((elements) => elements.map((element) => {
    const label = element.querySelector(".dock-label");
    if (label === null) return null;
    const own = label.getBoundingClientRect();
    const item = element.getBoundingClientRect();
    return { text: label.textContent, overflow: label.scrollWidth - label.clientWidth, left: own.left - item.left, right: item.right - own.right };
  }));
  expect(items.length).toBe(await links.count() + (isSheetLayout(page) ? 1 : 0));
  for (const item of items) {
    if (item === null) continue;
    expect(item.overflow, item.text ?? "").toBeLessThanOrEqual(0);
    expect(item.left, item.text ?? "").toBeGreaterThanOrEqual(-0.5);
    expect(item.right, item.text ?? "").toBeGreaterThanOrEqual(-0.5);
  }
  await expectNoHorizontalOverflow(page);
});

test("painel: modal sobre o palco a partir de 48rem e tela cheia abaixo, com HUD e dock acessíveis conforme a largura", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/");
  await dockLink(dock(page), "Heróis").click();
  const panel = page.getByRole("region", { name: "Heróis", exact: true });
  await expect(panel).toBeVisible();
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error("Viewport sem geometria.");
  const box = await panel.boundingBox();
  const dockBox = await dock(page).boundingBox();
  if (box === null || dockBox === null) throw new Error("Painel ou dock sem geometria.");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  if (isSheetLayout(page)) {
    // Tela cheia própria: ocupa toda a largura e termina onde o dock começa; o palco fica fora da árvore de acessibilidade.
    expect(Math.round(box.x)).toBe(0);
    expect(Math.round(box.width)).toBe(viewport.width);
    expect(Math.round(box.y)).toBe(0);
    expect(Math.abs(box.y + box.height - dockBox.y)).toBeLessThanOrEqual(1);
    await expect(page.getByRole("banner").getByRole("link", { name: /^Guerreiro, nível/ })).toBeHidden();
  } else {
    // Modal grande: centralizado, menor que a viewport, e o palco permanece visível ao redor, inerte.
    expect(box.width).toBeLessThan(viewport.width);
    expect(box.x).toBeGreaterThan(0);
    expect(Math.abs(box.x - (viewport.width - box.x - box.width))).toBeLessThanOrEqual(1);
    expect(box.y + box.height).toBeLessThanOrEqual(dockBox.y + 1);
    await expect(page.locator(".stage-host")).toHaveAttribute("inert", "");
    await expect(page.getByRole("banner").getByRole("link", { name: /^Guerreiro, nível/ })).toBeVisible();
  }
  await expect(dock(page)).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("painel: Voltar ao jogo e Esc retornam à rota do palco", async ({ page }) => {
  const state = await combatState();
  await mockApi(page, state);
  const stagePath = `/expedicoes/${ids.warrior}`;
  await page.goto(stagePath);
  const nav = dock(page);

  await nav.getByRole("link", { name: "Bolsa", exact: true }).click();
  await expect(page).toHaveURL(/\/inventario$/);
  await page.getByRole("button", { name: "Voltar ao jogo" }).click();
  await expect(page).toHaveURL(new RegExp(`${stagePath}$`));
  await expect(panelOf(page)).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Mundo", exact: true })).toHaveAttribute("aria-current", "page");

  await dockLink(nav, "Heróis").click();
  await expect(page).toHaveURL(/\/equipe$/);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(new RegExp(`${stagePath}$`));
  await expect(panelOf(page)).toHaveCount(0);

  // Esc com um diálogo aberto fecha só o diálogo, não o painel.
  await nav.getByRole("link", { name: "Bolsa", exact: true }).click();
  await panelOf(page).getByRole("button", { name: /Botas de treino.*Pés, livre/ }).click();
  const dialog = page.getByRole("dialog", { name: "Botas de treino" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/inventario$/);
  await expect(panelOf(page)).toBeVisible();
});

test("painel: o canvas do combate é o mesmo elemento depois de abrir e fechar um painel", async ({ page }) => {
  await mockApi(page, await combatState());
  await page.goto(`/expedicoes/${ids.warrior}#campo-de-batalha`);
  const canvas = page.locator("figure[aria-label='Campo de batalha'] canvas");
  await expect(canvas).toHaveCount(1);
  await canvas.evaluate((element) => { (window as unknown as { __canvas: Element }).__canvas = element; });
  const same = () => page.evaluate(() => {
    const kept = (window as unknown as { __canvas?: Element }).__canvas;
    const current = document.querySelector("figure[aria-label='Campo de batalha'] canvas");
    return kept !== undefined && kept === current && kept.isConnected;
  });
  expect(await same()).toBe(true);

  await dock(page).getByRole("link", { name: "Bolsa", exact: true }).click();
  await expect(panelOf(page)).toBeVisible();
  expect(await same()).toBe(true);
  await dockLink(dock(page), "Arena").click();
  await expect(page).toHaveURL(/\/arena$/);
  expect(await same()).toBe(true);
  await page.keyboard.press("Escape");
  await expect(panelOf(page)).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/expedicoes/${ids.warrior}`));
  expect(await same()).toBe(true);
});

test("HUD: os retratos trocam o herói em foco no palco, um por vez", async ({ page }) => {
  const state = populatedState();
  state.activities = [runningActivity(ids.warrior, 3_600_000), runningActivity(ids.mage, 3_600_000)];
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  const hud = page.getByRole("banner");
  const warrior = hud.getByRole("link", { name: /^Guerreiro, nível/ });
  const mage = hud.getByRole("link", { name: /^Mago, nível/ });
  await expect(warrior).toHaveAttribute("aria-current", "true");
  await expect(mage).not.toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("figure", { name: "Campo de batalha" })).toHaveCount(1);
  const overview = page.locator(".hud-overview");
  await expect(overview).toContainText("Guerreiro");

  await mage.click();
  await expect(page).toHaveURL(new RegExp(`/expedicoes/${ids.mage}$`));
  await expect(mage).toHaveAttribute("aria-current", "true");
  await expect(warrior).not.toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("figure", { name: "Campo de batalha" })).toHaveCount(1);
  await expect(overview).toContainText("Mago");
  await expect(overview).not.toContainText("Guerreiro");
  await expectNoHorizontalOverflow(page);

  // Com um painel aberto, a troca de foco (desktop) mantém o painel e atualiza o palco por baixo.
  if (!isSheetLayout(page)) {
    await dock(page).getByRole("link", { name: "Bolsa", exact: true }).click();
    await warrior.click();
    await expect(warrior).toHaveAttribute("aria-current", "true");
  }
});
