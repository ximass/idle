import { expect, type Page, test } from "@playwright/test";
import { expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState, runningActivity } from "./mock-api";

// Capturas de revisão: FIELD_SHOTS=<pasta>.
const shots = process.env.FIELD_SHOTS;
const potion = "minor-health-potion";

async function shot(page: Page, name: string): Promise<void> {
  if (shots) await page.screenshot({ path: `${shots}/${test.info().project.name}-${name}.png`, animations: "disabled" });
}

const field = (page: Page) => page.getByRole("textbox", { name: "Reservar Poção de vida menor" });
const suggestion = (page: Page) => page.getByText("Sugestão: até 5 poções.");
const start = (page: Page) => page.waitForRequest((request) => request.url().endsWith("/activities") && request.method() === "POST");
/** A escolha só é guardada quando a resposta do início chega: recarregar antes disso a perderia. */
const remembered = (page: Page) => expect.poll(() => page.evaluate(() => JSON.stringify({ ...localStorage }))).toContain("green-fields");

test("modo simplificado desenha o mapa parado e sem Phaser, também ao trocar de local", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("medieval-rpg.replay-simplified", "1"));
  const state = populatedState();
  state.activities = [runningActivity(ids.warrior, 30_000)];
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  const feed = page.getByRole("figure", { name: "Campo de batalha" });
  await expect(feed.getByLabel("Modo simplificado")).toBeChecked();
  const ground = page.locator("[data-field-still='green-fields']");
  await expect(ground).toBeVisible();
  // O único canvas é o do chão e dos objetos parados.
  await expect(ground).toHaveAttribute("data-drawn", "true");
  await expect(page.locator(".combat-frame canvas")).toHaveCount(1);
  const [box, frame] = await Promise.all([ground.boundingBox(), page.locator(".combat-frame").boundingBox()]);
  expect(box).toEqual(frame);
  await shot(page, "12-simplificado-chao");
  await expectNoHorizontalOverflow(page);
  // Voltar à animação troca o chão parado pelo mapa.
  await feed.getByLabel("Modo simplificado").uncheck();
  await expect(ground).toHaveCount(0);
  await expect(feed.locator("[data-field] canvas")).toBeVisible();

  state.activities = [{ ...runningActivity(ids.warrior, 30_000), locationId: "whispering-thicket" }];
  await page.evaluate(() => localStorage.setItem("medieval-rpg.replay-simplified", "1"));
  await page.reload();
  await expect(feed.getByLabel("Modo simplificado")).toBeChecked();
  await expect(page.locator("[data-field-still='whispering-thicket']")).toHaveAttribute("data-drawn", "true");
});

test("sem escolha guardada, a expedição sugere até 5 poções; o zero escolhido é respeitado", async ({ page }) => {
  const state = populatedState();
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.mage}`);
  await expect(field(page)).toHaveValue("5");
  await expect(suggestion(page)).toBeVisible();
  await suggestion(page).scrollIntoViewIfNeeded();
  await shot(page, "13-sugestao-pocoes");
  await expectNoHorizontalOverflow(page);
  await field(page).fill("0");
  await field(page).blur();
  const request = start(page);
  await page.getByRole("button", { name: "Iniciar atividade" }).click();
  expect((await request).postDataJSON()).toMatchObject({ reserved: [] });
  await remembered(page);

  state.activities = [];
  await page.reload();
  await expect(field(page)).toHaveValue("0");
  await expect(suggestion(page)).toHaveCount(0);
});

test("aceitar a sugestão não vira escolha: ela volta a oferecer até 5", async ({ page }) => {
  const state = populatedState();
  state.inventory.stacks = state.inventory.stacks.map((stack) => stack.itemId === potion ? { ...stack, quantity: "2" } : stack);
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.mage}`);
  await expect(field(page)).toHaveValue("2");
  const request = start(page);
  await page.getByRole("button", { name: "Iniciar atividade" }).click();
  expect((await request).postDataJSON()).toMatchObject({ reserved: [{ itemId: potion, quantity: "2" }] });
  await remembered(page);

  state.activities = [];
  state.inventory.stacks = state.inventory.stacks.filter(({ itemId }) => itemId !== potion).concat({ itemId: potion, quantity: "9" });
  await page.reload();
  await expect(field(page)).toHaveValue("5");
});

test("o reinício de um clique sem escolha guardada também leva a sugestão, à vista antes do toque", async ({ page }) => {
  const state = populatedState();
  const run = runningActivity(ids.warrior, 30_000);
  state.activities = [{ ...run, finishedAt: new Date().toISOString(), stopMs: run.processedMs, endReason: "stopped" }];
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  const card = page.getByTestId("restart-card");
  await expect(card).toContainText("reservando 5 × Poção de vida menor");
  await shot(page, "14-reinicio-sugestao");
  const request = start(page);
  await card.getByRole("button", { name: "Reiniciar expedição" }).click();
  expect((await request).postDataJSON()).toMatchObject({ reserved: [{ itemId: potion, quantity: "5" }] });
});
