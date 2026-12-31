import { activity, combatPosition, encounterScene } from "@medieval-rpg/contracts";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { expectNoHorizontalOverflow } from "./helpers";
import { emptyResult, ids, mockApi, populatedState, runningActivity, sampleReplay } from "./mock-api";

// Capturas de revisão: FIELD_SHOTS=<pasta> grava caminhada, luta e pós-abate em cada largura.
const shots = process.env.FIELD_SHOTS;
const greenFieldsWidth = 1_536;

async function shot(page: Page, name: string): Promise<void> {
  if (shots) await page.screenshot({ path: `${shots}/${test.info().project.name}-${name}.png` });
}

async function openExpedition(page: Page) {
  const state = populatedState();
  const run = runningActivity(ids.warrior, 30_000);
  state.activities = [run];
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  const feed = page.getByRole("figure", { name: "Campo de batalha" });
  const field = feed.locator("[data-field]");
  await expect(feed.locator("[data-render-state]")).toHaveAttribute("data-render-state", "running");
  await expect(field.locator("canvas")).toBeVisible();
  await expect(field).toHaveAttribute("data-following", "true");
  return { state, run, feed, field };
}

const pair = async (field: Locator, name: "data-hero" | "data-camera") =>
  (await field.getAttribute(name) ?? "0,0").split(",").map(Number) as [number, number];

function encounter(run: { id: string }, index: number) {
  return { ...sampleReplay(run.id, ids.warrior), encounterIndex: index };
}

/** O herói fica no meio da área livre: nem sob o cartão do combate, nem sob a barra de comandos. */
async function expectHeroInSight(page: Page, field: Locator): Promise<void> {
  const [x, y] = await pair(field, "data-hero");
  const viewport = page.viewportSize();
  const bar = await page.locator(".combat-bar").boundingBox();
  const card = await page.locator(".battle-hud").boundingBox();
  if (!viewport || !bar || !card) throw new Error("Palco sem geometria.");
  expect(Math.abs(x - viewport.width / 2)).toBeLessThan(viewport.width * 0.2);
  expect(y).toBeLessThan(bar.y);
  if (card.x < x && card.x + card.width > x) expect(y).toBeGreaterThan(card.y + card.height);
}

test("Campos Verdes ao vivo abre o mapa em tela cheia, com o herói em vista nas buscas, lutas e abates", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.stack ?? error.message));
  const { state, run, feed, field } = await openExpedition(page);
  const canvas = field.locator("canvas");
  const viewport = page.viewportSize() ?? { width: 0, height: 0 };
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Mapa sem canvas.");
  expect(box.x).toBeLessThanOrEqual(0);
  expect(box.y).toBeLessThanOrEqual(0);
  expect(box.width).toBeGreaterThanOrEqual(viewport.width);
  expect(box.height).toBeGreaterThanOrEqual(viewport.height);

  // Buscando: o herói caminha pelo mapa e a câmera vai junto.
  const start = await pair(field, "data-camera");
  await expect.poll(async () => {
    const [x, y] = await pair(field, "data-camera");
    return Math.hypot(x - start[0], y - start[1]);
  }).toBeGreaterThan(20);
  await expectHeroInSight(page, field);
  await shot(page, "1-caminhada");

  const fight = encounter(run, 41);
  state.liveScene = { phase: "combat", encounter: { ...fight, durationMs: 2_400, events: fight.events.filter(e => e.atMs < 2_200) } };
  await expect(feed.getByRole("heading", { name: "Lobo Selvagem" })).toBeVisible();
  await page.waitForTimeout(500);
  await shot(page, "2-surgimento");
  await page.waitForTimeout(1_600);
  await expectHeroInSight(page, field);
  await shot(page, "3-luta");

  state.liveScene = { phase: "combat", encounter: { ...fight, completed: true, durationMs: 2_600,
    events: [...fight.events.filter(e => e.atMs < 2_200), { kind: "knockout", atMs: 2_600, combatantId: "enemy" }] } };
  await page.waitForTimeout(1_200);
  await expectHeroInSight(page, field);
  await shot(page, "4-abate");

  // Vitória seguida de outro encontro, sem busca: o herói não salta para longe.
  const before = await pair(field, "data-camera");
  const next = encounter(run, 42);
  state.liveScene = { phase: "combat", encounter: { ...next, monsterId: "wild-boar", durationMs: 700, events: [],
    combatants: next.combatants.map(f => f.id === "enemy" ? { ...f, monsterId: "wild-boar" } : f) } };
  await expect(feed.getByRole("heading", { name: "Javali" })).toBeVisible();
  const after = await pair(field, "data-camera");
  expect(Math.hypot(after[0] - before[0], after[1] - before[1])).toBeLessThan(160);
  await page.waitForTimeout(350);
  await shot(page, "5-proximo");
  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test("zoom por botões, roda e limites, lembrado ao recarregar", async ({ page }) => {
  const { feed, field } = await openExpedition(page);
  const zoomIn = feed.getByRole("button", { name: "Aumentar zoom" });
  const zoomOut = feed.getByRole("button", { name: "Diminuir zoom" });
  const width = page.viewportSize()?.width ?? 0;
  const initial = width < 600 ? "1" : "2";
  await expect(field).toHaveAttribute("data-zoom", initial);
  for (const button of [zoomIn, zoomOut, feed.getByRole("button", { name: "Centralizar no herói" })]) {
    const size = await button.boundingBox();
    expect(size?.width).toBeGreaterThanOrEqual(44);
    expect(size?.height).toBeGreaterThanOrEqual(44);
  }
  const worldWidth = async () => Number((await field.getAttribute("data-view"))?.split(",")[0]);
  while (await zoomIn.isEnabled()) await zoomIn.click();
  await expect(field).toHaveAttribute("data-zoom", "3");
  const near = await worldWidth();
  await shot(page, "6-zoom-3x");
  await zoomOut.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(field).toHaveAttribute("data-zoom", "1");
  await expect(zoomOut).toBeDisabled();
  expect(await worldWidth()).toBeGreaterThan(near * 2);
  await shot(page, "7-zoom-1x");

  const free = await field.boundingBox();
  if (!free) throw new Error("Mapa sem geometria.");
  await page.mouse.move(free.width / 2, free.height / 2);
  await page.mouse.wheel(0, -120);
  await expect(field).toHaveAttribute("data-zoom", "2");
  await page.reload();
  await expect(field).toHaveAttribute("data-zoom", "2");
  await expectNoHorizontalOverflow(page);
});

test("arrastar solta a câmera e o botão recentraliza no herói", async ({ page }) => {
  const { feed, field } = await openExpedition(page);
  const recenter = feed.getByRole("button", { name: "Centralizar no herói" });
  await expect(recenter).toBeDisabled();
  const viewport = page.viewportSize() ?? { width: 0, height: 0 };
  const [x, y] = [viewport.width * 0.35, viewport.height * 0.5];
  const home = await pair(field, "data-hero");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 90, y + 70, { steps: 6 });
  await page.mouse.up();
  await expect(field).toHaveAttribute("data-following", "false");
  await expect(recenter).toBeEnabled();
  const held = await pair(field, "data-camera");
  await page.waitForTimeout(500);
  expect(await pair(field, "data-camera")).toEqual(held);
  await recenter.click();
  await expect(field).toHaveAttribute("data-following", "true");
  await expect.poll(async () => {
    const [hx, hy] = await pair(field, "data-hero");
    return Math.hypot(hx - home[0], hy - home[1]);
  }).toBeLessThan(viewport.width * 0.12 + 30);
  await expectNoHorizontalOverflow(page);
});

test("o mapa não bloqueia o HUD, a barra de comandos nem os painéis", async ({ page }) => {
  const { feed } = await openExpedition(page);
  await feed.getByLabel("Modo simplificado").check();
  await feed.getByLabel("Modo simplificado").uncheck();
  await page.getByRole("button", { name: "Detalhes", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Detalhes e resultado" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Ver drops" }).click();
  await expect(page.getByRole("dialog", { name: "Drops recentes" })).toBeVisible();
});

test("modo simplificado não monta o mapa; movimento reduzido segue sem suavização", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const state = populatedState();
  state.activities = [runningActivity(ids.warrior, 30_000)];
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  const feed = page.getByRole("figure", { name: "Campo de batalha" });
  // Movimento reduzido entra em modo simplificado até o jogador escolher o contrário.
  await expect(feed.getByLabel("Modo simplificado")).toBeChecked();
  // Sem Phaser: o único canvas é o do chão parado.
  await expect(feed.locator("[data-field] canvas, [data-render-state] canvas")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Aumentar zoom" })).toHaveCount(0);
  await feed.getByLabel("Modo simplificado").uncheck();
  const field = feed.locator("[data-field]");
  await expect(field).toHaveAttribute("data-following", "true");
  // Sem suavização, o herói fica sempre no mesmo ponto da tela enquanto anda (no eixo em que o mapa não prende a vista).
  // Perto da borda do mapa a vista fica presa e é o herói que anda pela tela: espera a câmera se soltar dela.
  await expect.poll(async () => {
    const [x] = await pair(field, "data-camera");
    const width = Number((await field.getAttribute("data-view"))?.split(",")[0]);
    return x > 0 && x < greenFieldsWidth - width;
  }).toBe(true);
  const first = await pair(field, "data-hero");
  await page.waitForTimeout(600);
  const later = await pair(field, "data-hero");
  const step = Number(await field.getAttribute("data-scale"));
  expect(Math.abs(later[0] - first[0])).toBeLessThanOrEqual(step * 1.5);
  await shot(page, "8-movimento-reduzido");
  await expectNoHorizontalOverflow(page);
});

async function expectFixedField(page: Page): Promise<void> {
  const stage = page.locator("[data-render-state]");
  await expect(stage).toHaveAttribute("data-render-state", "running");
  await expect(page.locator("[data-field]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Aumentar zoom" })).toHaveCount(0);
  expect(await stage.locator("canvas").evaluate((el: HTMLCanvasElement) => [el.width, el.height])).toEqual([512, 288]);
}

test("dungeon ao vivo continua no campo fixo de 512 × 288", async ({ page }) => {
  const state = populatedState();
  const [warrior, mage] = state.characters;
  if (!warrior || !mage) throw new Error("Faltam os heróis da fixture.");
  const rogue = { ...warrior, id: "019ac9f0-0000-7000-8000-000000000021", classId: "rogue" as const, slot: 3 };
  const run = activity.parse({ ...runningActivity(warrior.id, 30_000), locationId: "fang-den",
    party: [warrior, mage, rogue].map(({ id }, index) => ({ position: combatPosition.options[index], characterId: id, result: emptyResult })),
  });
  state.characters = [warrior, mage, rogue];
  state.trioLocation = true;
  state.activities = state.characters.map(({ id }) => ({ ...run, characterId: id }));
  state.liveScene = { phase: "combat", stage: { index: 1, total: 4 }, encounter: encounterScene.parse({
    encounterIndex: 2, monsterId: "den-wolf", startedAtMs: 0, durationMs: 3_000, events: [],
    combatants: [
      ...state.characters.map(({ id, classId }, index) => ({ id, classId, side: "player", monsterId: null,
        position: combatPosition.options[index], level: 6, hp: 100, maxHp: 100, mp: 40, maxMp: 40 })),
      { id: "wolf", classId: null, side: "enemy", position: "front", monsterId: "den-wolf", level: 6, hp: 68, maxHp: 100, mp: 0, maxMp: 0 },
    ],
  }) };
  await mockApi(page, state);
  await page.goto(`/dungeons/${run.id}#campo-de-batalha`);
  await expectFixedField(page);
});

test("replay de Campos Verdes continua no campo fixo de 512 × 288", async ({ page }) => {
  const state = populatedState();
  const run = runningActivity(ids.warrior, 30_000);
  state.activities = [run];
  state.replay = sampleReplay(run.id, ids.warrior);
  await mockApi(page, state);
  await page.goto(`/equipe/${ids.warrior}/combate/${run.id}`);
  await expectFixedField(page);
});
