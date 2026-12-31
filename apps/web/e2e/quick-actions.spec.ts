import { type Activity, activity, combatPosition } from "@medieval-rpg/contracts";
import { expect, type Page, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow, goldBalance, isSheetLayout, panelOf } from "./helpers";
import { emptyResult, ids, type MockState, mockApi, populatedState, runningActivity, sampleResult } from "./mock-api";
import { gatheringActivity } from "./professions-fixture";
import { questsMock } from "./quests-fixture";

const hourMs = 3_600_000;
const potion = "minor-health-potion";
const rogueId = "019ac9f0-0000-7000-8000-000000000031";

const finished = (characterId: string, patch: Partial<Activity> = {}): Activity => ({
  ...runningActivity(characterId, hourMs, sampleResult), finishedAt: new Date().toISOString(), endReason: "death", ...patch,
});

/** Última configuração lembrada de um herói, como o navegador a guarda (só IDs, quantidades e limiar). */
async function remember(page: Page, state: MockState, characterId: string, config: object): Promise<void> {
  await page.addInitScript(([key, value]) => localStorage.setItem(key ?? "", value ?? ""), [
    `medieval-rpg.last-expedition.${state.account.id}.${characterId}`, JSON.stringify(config),
  ]);
}

/** Corpos e chaves dos `POST /activities` enviados pela página. */
function watchStarts(page: Page) {
  const starts: { body: Record<string, unknown>; key: string | undefined }[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/activities") {
      starts.push({ body: request.postDataJSON() as Record<string, unknown>, key: request.headers()["idempotency-key"] });
    }
  });
  return starts;
}

const potionStock = (state: MockState) => state.inventory.stacks.find(({ itemId }) => itemId === potion)?.quantity;

test("retrato do herói livre reinicia a expedição com o local, as reservas e o limiar lembrados", async ({ page }) => {
  const state = populatedState();
  state.activities = [finished(ids.warrior)];
  await remember(page, state, ids.warrior, { locationId: "green-fields", pace: "normal", reserved: [{ itemId: potion, quantity: "4" }], potionThresholdPercent: 35 });
  await mockApi(page, state);
  const starts = watchStarts(page);
  await page.goto("/");

  const restart = page.getByRole("button", { name: "Reiniciar expedição de Guerreiro" });
  await expect(restart).toBeVisible();
  const box = await restart.boundingBox();
  const viewport = page.viewportSize();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.x).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(viewport?.width ?? 0);
  await expectNoHorizontalOverflow(page);
  await capture(page, "80-reiniciar-retrato");

  await restart.click();
  await expect(page).toHaveURL(new RegExp(`/expedicoes/${ids.warrior}#campo-de-batalha$`));
  expect(starts).toHaveLength(1);
  expect(starts[0]?.body).toEqual({
    characterId: ids.warrior, locationId: "green-fields", pace: "normal", reserved: [{ itemId: potion, quantity: "4" }], potionThresholdPercent: 35,
  });
  expect(starts[0]?.key).toMatch(/^[0-9a-f-]{36}$/);
  expect(potionStock(state)).toBe("2");
  await expect(page.getByTestId("hud-notice")).toHaveText(/Guerreiro: expedição reiniciada\./);
  await expect(page.getByRole("button", { name: "Reiniciar expedição de Guerreiro" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Parar atividade" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("estoque curto: o reinício rápido inicia com o disponível e avisa", async ({ page }) => {
  const state = populatedState();
  state.activities = [finished(ids.warrior)];
  await remember(page, state, ids.warrior, { locationId: "green-fields", pace: "normal", reserved: [{ itemId: potion, quantity: "9" }], potionThresholdPercent: 70 });
  await mockApi(page, state);
  const starts = watchStarts(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Reiniciar expedição de Guerreiro" }).click();
  await expect(page.getByTestId("hud-notice")).toContainText("Reserva reduzida pelo estoque");
  expect(starts[0]?.body).toMatchObject({ reserved: [{ itemId: potion, quantity: "6" }], potionThresholdPercent: 70 });
  expect(potionStock(state)).toBe("0");
  await expectNoHorizontalOverflow(page);
});

test("sem configuração lembrada, o reinício rápido ignora entradas inválidas e leva a sugestão de poções", async ({ page }) => {
  const state = populatedState();
  state.activities = [finished(ids.warrior)];
  await remember(page, state, ids.warrior, { locationId: "green-fields", pace: "normal", reserved: [{ itemId: potion, quantity: "-3" }], potionThresholdPercent: 35 });
  await mockApi(page, state);
  const starts = watchStarts(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Reiniciar expedição de Guerreiro" }).click();
  await expect(page).toHaveURL(new RegExp(`/expedicoes/${ids.warrior}#campo-de-batalha$`));
  expect(starts[0]?.body).toEqual({
    characterId: ids.warrior, locationId: "green-fields", pace: "normal", reserved: [{ itemId: potion, quantity: "5" }], potionThresholdPercent: 50,
  });
});

test("herói sem atividade anterior: a ação do retrato abre o palco com o formulário de início", async ({ page }) => {
  await mockApi(page, populatedState());
  const starts = watchStarts(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Iniciar: abrir o palco de Mago" }).click();
  await expect(page).toHaveURL(new RegExp(`/expedicoes/${ids.mage}$`));
  await expect(page.getByRole("button", { name: "Iniciar atividade" })).toBeVisible();
  expect(starts).toHaveLength(0);
});

test("última atividade de profissão: o retrato leva às Profissões sem iniciar nada", async ({ page }) => {
  const state = populatedState();
  state.activities = [{ ...gatheringActivity(ids.warrior, "green-fields:silverleaf-meadow", 10 * 60_000), finishedAt: new Date().toISOString(), endReason: "stopped" }];
  await mockApi(page, state);
  const starts = watchStarts(page);
  await page.goto("/");
  await page.getByRole("button", { name: /Reiniciar profissão de Guerreiro/ }).click();
  await expect(page).toHaveURL(new RegExp(`/profissoes\\?personagem=${ids.warrior}$`));
  expect(starts).toHaveLength(0);
  expect(state.activities.some(({ characterId, finishedAt }) => characterId === ids.warrior && finishedAt === null)).toBe(false);
});

/** Cor de um ponto da tela, lida de uma captura de 1 px. */
async function pixel(page: Page, x: number, y: number): Promise<string> {
  const shot = await page.screenshot({ clip: { x, y, width: 1, height: 1 }, animations: "disabled", scale: "css" });
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const context = new OffscreenCanvas(1, 1).getContext("2d");
    if (!context) throw new Error("Canvas sem contexto.");
    context.drawImage(bitmap, 0, 0);
    return context.getImageData(0, 0, 1, 1).data.join(",");
  }, shot.toString("base64"));
}

test("cartão do herói livre: o fundo escuro cobre a área visível depois de rolar até o fim", async ({ page }) => {
  const state = populatedState();
  state.activities = [finished(ids.warrior)];
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error("Viewport de teste indisponível.");
  await page.setViewportSize({ width: viewport.width, height: 600 });
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  await page.getByRole("button", { name: "Alterar configuração" }).click();
  await expect(page.getByRole("button", { name: "Reiniciar atividade" })).toBeVisible();
  const card = page.locator(".free-card");
  const box = await card.boundingBox();
  if (box === null) throw new Error("Cartão sem geometria.");
  // Faixa do preenchimento lateral, sem texto: deve ter a mesma cor antes e depois de rolar.
  const points = [0.15, 0.5, 0.85, 0.97].map((ratio) => ({ x: Math.round(box.x + 6), y: Math.round(box.y + box.height * ratio) }));
  const top = points[0];
  if (top === undefined) throw new Error("Sem pontos de amostra.");
  const fill = await pixel(page, top.x, top.y);
  const scroller = card.locator(".free-scroll");
  await scroller.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  expect(await scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(100);
  expect(await card.evaluate((element) => element.scrollTop)).toBe(0);
  for (const { x, y } of points) expect(await pixel(page, x, y), `fundo em ${x},${y}`).toBe(fill);
  await expectNoHorizontalOverflow(page);
  await capture(page, "80-cartao-rolado");
});

test("cartão do herói livre: reinício visível sem rolar no desktop baixo, antes do resultado", async ({ page }) => {
  const state = populatedState();
  state.activities = [finished(ids.warrior)];
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error("Viewport de teste indisponível.");
  if (viewport.width >= 1280) await page.setViewportSize({ width: 1470, height: 656 });
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  const restart = page.getByRole("button", { name: "Reiniciar expedição", exact: true });
  await expect(restart).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("restart-card").getByText("Campos Verdes, ritmo Normal, reservando 5 × Poção de vida menor.")).toBeInViewport({ ratio: 1 });
  expect(await page.locator(".free-scroll").evaluate((element) => element.scrollTop)).toBe(0);
  const action = await restart.boundingBox();
  const last = await page.getByRole("heading", { name: "Última atividade" }).boundingBox();
  if (action === null || last === null) throw new Error("Cartão sem geometria.");
  expect(action.y + action.height).toBeLessThan(last.y);
  await expect(page.getByRole("button", { name: "Alterar configuração" })).toHaveAttribute("aria-expanded", "false");
  await expectNoHorizontalOverflow(page);
  await capture(page, "80-cartao-desktop-baixo");
});

test("renovação coletiva lista o destino e as poções de cada herói, descontando o estoque em ordem", async ({ page }) => {
  const state = populatedState();
  for (const id of [ids.warrior, ids.mage]) {
    await remember(page, state, id, { locationId: "green-fields", pace: "normal", reserved: [{ itemId: potion, quantity: "4" }], potionThresholdPercent: 45 });
  }
  await mockApi(page, state);
  const starts = watchStarts(page);
  await page.goto("/expedicoes");
  await panelOf(page).getByRole("button", { name: "Iniciar atividades livres" }).click();
  const dialog = page.getByRole("dialog", { name: "Iniciar atividades livres" });
  const items = dialog.getByRole("listitem");
  await expect(items.filter({ hasText: "Guerreiro" })).toContainText("Campos Verdes, ritmo Normal, reservando 4 × Poção de vida menor");
  await expect(items.filter({ hasText: "Mago" })).toContainText("Campos Verdes, ritmo Normal, reservando 2 × Poção de vida menor");
  await expectNoHorizontalOverflow(page);
  await capture(page, "80-renovar-destinos");
  await dialog.getByRole("button", { name: "Iniciar 2 atividades" }).click();
  await expect(dialog.getByText("atividade iniciada.")).toHaveCount(2);
  expect(starts.map(({ body }) => body.reserved)).toEqual([[{ itemId: potion, quantity: "4" }], [{ itemId: potion, quantity: "2" }]]);
});

test("cartão do herói livre no palco: Reiniciar em destaque acima do formulário", async ({ page }) => {
  const state = populatedState();
  state.activities = [finished(ids.warrior)];
  await remember(page, state, ids.warrior, { locationId: "green-fields", pace: "normal", reserved: [{ itemId: potion, quantity: "2" }], potionThresholdPercent: 40 });
  await mockApi(page, state);
  const starts = watchStarts(page);
  await page.goto(`/expedicoes/${ids.warrior}`);
  const card = page.getByTestId("restart-card");
  await expect(card).toBeVisible();
  await expect(card).toContainText("Campos Verdes, ritmo Normal, reservando 2");
  const cardBox = await card.boundingBox();
  await page.getByRole("button", { name: "Alterar configuração" }).click();
  const formBox = await page.getByRole("button", { name: "Reiniciar atividade" }).boundingBox();
  expect(cardBox?.y).toBeLessThan(formBox?.y ?? 0);
  await expectNoHorizontalOverflow(page);
  await capture(page, "80-reiniciar-cartao");
  await card.getByRole("button", { name: "Reiniciar expedição" }).click();
  await expect(page.getByRole("button", { name: "Parar atividade" })).toBeVisible();
  expect(starts[0]?.body).toMatchObject({ reserved: [{ itemId: potion, quantity: "2" }], potionThresholdPercent: 40 });
});

test("o formulário lembra o local, as reservas e o limiar do herói entre visitas", async ({ page }) => {
  const state = populatedState();
  await mockApi(page, state);
  const starts = watchStarts(page);
  await page.goto(`/expedicoes/${ids.mage}`);
  await page.getByRole("textbox", { name: "Reservar Poção de vida menor" }).fill("0");
  await page.getByRole("button", { name: "Reservar mais: Poção de vida menor" }).click();
  await page.getByRole("button", { name: "Reservar mais: Poção de vida menor" }).click();
  await page.getByRole("spinbutton", { name: "Limiar de vida para usar poção (%)" }).fill("65");
  await page.getByRole("button", { name: "Iniciar atividade" }).click();
  await expect(page.getByRole("button", { name: "Parar atividade" })).toBeVisible();
  expect(starts[0]?.body).toMatchObject({ reserved: [{ itemId: potion, quantity: "2" }], potionThresholdPercent: 65 });

  await page.getByRole("button", { name: "Parar atividade" }).click();
  await page.getByRole("dialog", { name: "Parar a atividade?" }).getByRole("button", { name: "Parar atividade" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Alterar configuração" }).click();
  await expect(page.getByRole("button", { name: "Reiniciar atividade" })).toBeVisible();
  await expect(page.getByRole("spinbutton", { name: "Limiar de vida para usar poção (%)" })).toHaveValue("65");
  await expect(page.getByRole("textbox", { name: "Reservar Poção de vida menor" })).toHaveValue("2");
});

test("Reiniciar todos no relatório de retorno informa o resultado de cada herói e mantém o reinício manual", async ({ page }) => {
  const state = populatedState();
  state.activities = [finished(ids.warrior, { endReason: "offline-limit" }), finished(ids.mage, { endReason: "offline-limit" })];
  state.report = [{ ...emptyResult, ...sampleResult, characterId: ids.warrior, finishedActivities: 1 },
    { ...emptyResult, characterId: ids.mage, finishedActivities: 1 }] as MockState["report"];
  await page.addInitScript((accountId) => localStorage.setItem(`medieval-rpg.report-seen.${accountId}`, "2026-11-28T10:00:00.000Z"), state.account.id);
  await remember(page, state, ids.warrior, { locationId: "green-fields", pace: "normal", reserved: [{ itemId: potion, quantity: "3" }], potionThresholdPercent: 45 });
  await mockApi(page, state);
  const starts = watchStarts(page);
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Resumo de atividades" });
  await expectAdaptiveDialog(page, dialog);
  // O relatório sozinho não reinicia nada (D-288).
  expect(starts).toHaveLength(0);
  const reportBody = dialog.locator("[data-dialog-body]:visible");
  expect(await reportBody.evaluate(e => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
  await capture(page, "80-relatorio-reiniciar");
  await dialog.getByRole("button", { name: "Reiniciar todos" }).click();
  await expect(dialog.getByText("atividade iniciada.")).toHaveCount(2);
  await expect(dialog.getByTestId("report-restart").getByText("Guerreiro:")).toBeVisible();
  await expect(dialog.getByTestId("report-restart").getByText("Mago:")).toBeVisible();
  await dialog.getByLabel("Resultado de").selectOption(ids.mage);
  await expect(dialog.getByTestId("report-restart")).toHaveCount(0);
  await expect(dialog.getByText("0 XP", { exact: true })).toBeVisible();
  await dialog.getByLabel("Resultado de").selectOption("restart");
  await expect(dialog.getByTestId("report-restart")).toBeVisible();
  expect(starts).toHaveLength(2);
  expect(starts.find(({ body }) => body.characterId === ids.warrior)?.body).toMatchObject({
    reserved: [{ itemId: potion, quantity: "3" }], potionThresholdPercent: 45,
  });
  // O Mago nunca escolheu: leva a sugestão, limitada às 3 que sobraram.
  expect(starts.find(({ body }) => body.characterId === ids.mage)?.body).toEqual({
    characterId: ids.mage, locationId: "green-fields", pace: "normal", reserved: [{ itemId: potion, quantity: "3" }], potionThresholdPercent: 50,
  });
  expect(new Set(starts.map(({ key }) => key)).size).toBe(2);
  await expect(dialog.getByRole("button", { name: "Reiniciar todos" })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await dialog.getByRole("button", { name: "Continuar" }).click();
  await expect(dialog).toBeHidden();
});

test("relatório: falha de um herói aparece só para ele e Ver drops abre os drops recentes", async ({ page }) => {
  const state = populatedState();
  state.activities = [finished(ids.warrior), finished(ids.mage)];
  state.report = [{ ...emptyResult, ...sampleResult, characterId: ids.warrior, finishedActivities: 1 }] as MockState["report"];
  await page.addInitScript((accountId) => localStorage.setItem(`medieval-rpg.report-seen.${accountId}`, "2026-11-28T10:00:00.000Z"), state.account.id);
  await mockApi(page, state);
  let attempts = 0;
  await page.route((url) => url.pathname === "/api/activities", (route) => {
    if (route.request().method() === "POST" && ++attempts === 1) {
      return route.fulfill({ status: 409, json: { statusCode: 409, message: "O personagem já tem uma atividade produtiva." } });
    }
    return route.fallback();
  });
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Resumo de atividades" });
  await expectAdaptiveDialog(page, dialog);
  await dialog.getByRole("button", { name: "Reiniciar todos" }).click();
  const results = dialog.getByTestId("report-restart");
  await expect(results.getByText("O personagem já tem uma atividade produtiva.")).toHaveCount(1);
  await expect(results.getByText("atividade iniciada.")).toHaveCount(1);

  await dialog.getByRole("button", { name: "Ver drops" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("dialog", { name: "Drops recentes" })).toBeVisible();
});

/** Três heróis livres cuja última atividade foi a mesma dungeon. */
function closedTrio(): MockState {
  const state = populatedState();
  const warrior = state.characters[0];
  if (warrior === undefined) throw new Error("Herói de referência ausente.");
  state.characters = [...state.characters, { ...warrior, id: rogueId, classId: "rogue", slot: 3 }];
  state.trioLocation = true;
  const party = [ids.warrior, ids.mage, rogueId].map((characterId, index) => ({
    characterId, position: combatPosition.options[index], result: { ...emptyResult, clears: 1 },
  }));
  const closed = activity.parse({
    ...runningActivity(ids.warrior, hourMs), locationId: "fang-den", runnerId: "pve-trio:fang-den:pve-dungeon-0.1.0-experimental.1",
    expiresAt: new Date(Date.now() + 12 * hourMs).toISOString(), party, finishedAt: new Date().toISOString(), endReason: "stopped",
  });
  state.activities = party.map(({ characterId, result }) => ({ ...closed, characterId, result }));
  return state;
}

/** Reserva de poções lembrada de uma dungeon, como o navegador a guarda. */
async function rememberDungeon(page: Page, state: MockState, quantity: string): Promise<string> {
  const key = `medieval-rpg.last-dungeon.${state.account.id}.fang-den`;
  await page.addInitScript(([name, value]) => localStorage.setItem(name ?? "", value ?? ""), [
    key, JSON.stringify({ reserved: [{ itemId: potion, quantity }], potionThresholdPercent: 40 }),
  ]);
  return key;
}

test("trio guardado: o retrato reinicia a dungeon com a reserva lembrada, sem encolher a preferência", async ({ page }) => {
  const state = closedTrio();
  const key = await rememberDungeon(page, state, "10");
  await mockApi(page, state);
  const trio = page.waitForRequest((request) => request.url().endsWith("/activities/trio") && request.method() === "POST");
  await page.goto("/");
  await page.getByRole("button", { name: "Reiniciar dungeon do trio (Guerreiro)" }).click();
  const request = await trio;
  expect(request.postDataJSON()).toEqual({
    formation: { front: ids.warrior, middle: ids.mage, rear: rogueId }, locationId: "fang-den",
    reserved: [{ itemId: potion, quantity: "6" }], potionThresholdPercent: 40,
  });
  expect(request.headers()["idempotency-key"]).toMatch(/^[0-9a-f-]{36}$/);
  await expect(page).toHaveURL(/\/dungeons\/[^/]+#campo-de-batalha$/);
  await expect(page.getByTestId("hud-notice")).toContainText("Trio de volta à dungeon. Reserva reduzida pelo estoque (Poção de vida menor: 6 de 10).");
  await expectNoHorizontalOverflow(page);
  const stored = await page.evaluate((name) => localStorage.getItem(name), key);
  expect(JSON.parse(stored ?? "null")).toMatchObject({ reserved: [{ itemId: potion, quantity: "10" }], potionThresholdPercent: 40 });
});

test("Resumo de atividades: o trio volta à dungeon e o aviso da reserva reduzida continua à vista", async ({ page }) => {
  const state = closedTrio();
  state.report = [{ ...emptyResult, ...sampleResult, characterId: ids.warrior, finishedActivities: 1 }] as MockState["report"];
  await page.addInitScript((accountId) => localStorage.setItem(`medieval-rpg.report-seen.${accountId}`, "2026-11-28T10:00:00.000Z"), state.account.id);
  await rememberDungeon(page, state, "10");
  await mockApi(page, state);
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Resumo de atividades" });
  await dialog.getByRole("button", { name: "Reiniciar todos" }).click();
  await expect(page).toHaveURL(/\/dungeons\/[^/]+#campo-de-batalha$/);
  await expect(dialog).toBeHidden();
  const notice = page.getByTestId("hud-notice");
  await expect(notice).toContainText("Trio de volta à dungeon. Reserva reduzida pelo estoque (Poção de vida menor: 6 de 10).");
  await expectNoHorizontalOverflow(page);
  await capture(page, "80-resumo-trio-aviso");
  await notice.getByRole("button", { name: "Dispensar aviso" }).click();
  await expect(notice).toHaveCount(0);
});

test("renovação do trio diz o que será reservado e avisa quando o estoque reduz a reserva", async ({ page }) => {
  const state = closedTrio();
  await rememberDungeon(page, state, "10");
  await mockApi(page, state);
  await page.goto("/expedicoes");
  await panelOf(page).getByRole("button", { name: "Iniciar atividades livres" }).click();
  const dialog = page.getByRole("dialog", { name: "Iniciar atividades livres" });
  await expect(dialog).toHaveAccessibleDescription(/reservando 6 × Poção de vida menor\./);
  await dialog.getByRole("button", { name: "Renovar trio" }).click();
  await expect(dialog).toHaveAccessibleDescription("O trio voltou à dungeon.");
  await expect(dialog.getByRole("status")).toHaveText("Reserva reduzida pelo estoque (Poção de vida menor: 6 de 10).");
  await expect(dialog.getByText("atividade iniciada.")).toHaveCount(3);
  await expect(page).toHaveURL(/\/dungeons\/[^/]+#campo-de-batalha$/);
  await expectNoHorizontalOverflow(page);
  await capture(page, "80-renovar-trio-aviso");
  await dialog.getByRole("button", { name: "Concluir" }).click();
  await expect(dialog).toBeHidden();
});

test("trio guardado: o retrato reinicia a dungeon com a mesma formação, sem reserva lembrada", async ({ page }) => {
  const state = closedTrio();
  await mockApi(page, state);
  await page.goto("/expedicoes");
  await panelOf(page).getByRole("button", { name: "Iniciar atividades livres" }).click();
  const renew = page.getByRole("dialog", { name: "Iniciar atividades livres" });
  await expect(renew).toHaveAccessibleDescription(/sem poções reservadas\./);
  await renew.getByRole("button", { name: "Cancelar" }).click();
  const trio = page.waitForRequest((request) => request.url().endsWith("/activities/trio") && request.method() === "POST");
  await page.goto("/");
  await page.getByRole("button", { name: "Reiniciar dungeon do trio (Guerreiro)" }).click();
  expect((await trio).postDataJSON()).toEqual({
    formation: { front: ids.warrior, middle: ids.mage, rear: rogueId }, locationId: "fang-den", reserved: [],
  });
  await expect(page).toHaveURL(/\/dungeons\/[^/]+#campo-de-batalha$/);
});

test("HUD: missão pronta é resgatada com um clique e mostra a recompensa", async ({ page }) => {
  const state = populatedState();
  state.quests = questsMock({ claimed: 2, progress: 1 });
  await mockApi(page, state);
  await page.goto("/");
  const chip = page.getByTestId("hud-quest");
  await expect(chip).toHaveAccessibleName(/Missão pronta: Pontos bem gastos/);
  const box = await chip.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  await expectNoHorizontalOverflow(page);
  await capture(page, "80-hud-missao-pronta");
  await chip.click();
  await expect(page.getByTestId("hud-notice")).toContainText("Recompensa recebida: 60 de ouro, 10 × ");
  expect(state.quests?.registered).toEqual(["spend-attribute-points"]);
  expect(state.quests?.requests[0]?.key).toMatch(/^[0-9a-f-]{36}$/);
  await expect(goldBalance(page, "12.540")).toBeVisible();
  await expect(chip).toHaveAccessibleName(/Missão: Primeira habilidade\. Abrir diário de missões/);
  await expectNoHorizontalOverflow(page);
});

test("HUD: sem recompensa pronta, o chip de missão abre o Diário de missões", async ({ page }) => {
  const state = populatedState();
  state.quests = questsMock({ claimed: 1, progress: 0 });
  await mockApi(page, state);
  await page.goto("/");
  await page.getByTestId("hud-quest").click();
  const dialog = page.getByRole("dialog", { name: "Missões" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByRole("list", { name: "Cadeia de missões" })).toBeVisible();
  expect(state.quests?.requests).toHaveLength(0);
});

test("HUD: falha ao resgatar mostra o erro e repete a mesma chave idempotente", async ({ page }) => {
  const state = populatedState();
  state.quests = questsMock({ claimed: 2, progress: 1 });
  await mockApi(page, state);
  let fail = true;
  const keys: (string | undefined)[] = [];
  await page.route((url) => /^\/api\/quests\/[^/]+\/claim$/.test(url.pathname), (route) => {
    keys.push(route.request().headers()["idempotency-key"]);
    if (fail) {
      fail = false;
      return route.fulfill({ status: 503 });
    }
    return route.fallback();
  });
  await page.goto("/");
  const chip = page.getByTestId("hud-quest");
  await chip.click();
  await expect(page.getByTestId("hud-notice")).toHaveText(/O servidor está indisponível/);
  await chip.click();
  await expect(page.getByTestId("hud-notice")).toContainText("Recompensa recebida");
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
});

const skillProgress = (availablePoints: number) => ({ availablePoints, skills: [] });

test("dock: avisos de Heróis, Arena e Profissões com texto para leitores de tela", async ({ page }) => {
  const state = populatedState();
  // Guerreiro tem 3 pontos de atributo; Mago só ponto de habilidade; Guerreiro também terminou uma coleta.
  state.activities = [{ ...gatheringActivity(ids.warrior, "green-fields:silverleaf-meadow", 10 * 60_000), finishedAt: new Date().toISOString(), endReason: "stopped" }];
  await mockApi(page, state);
  await page.route((url) => /^\/api\/characters\/[^/]+\/skills$/.test(url.pathname), (route) =>
    route.fulfill({ json: skillProgress(route.request().url().includes(ids.mage) ? 1 : 0) }));
  await page.route((url) => url.pathname === "/api/arena/ranked", (route) => route.fulfill({
    json: { rating: 1500, peakRating: 1500, remainingAttempts: 12, maxAttempts: 12, nextAttemptInMs: null, wins: 0, losses: 0, draws: 0, pendingMatchId: null },
  }));
  await page.goto("/");
  const dock = page.getByRole("navigation", { name: "Principal" });
  await expect(dock.getByTestId("nav-badge-team")).toHaveText(/^2/);
  await expect(dock.getByTestId("nav-badge-team")).toContainText("heróis com pontos para distribuir");
  await expect(dock.getByTestId("nav-badge-arena")).toHaveText(/^12/);
  await expect(dock.getByTestId("nav-badge-arena")).toContainText("tentativas ranqueadas acumuladas no máximo");
  await expect(page.getByRole("link", { name: /^Heróis 2 heróis/ })).toBeVisible();
  if (isSheetLayout(page)) {
    // Profissões fica no menu "Mais": o ponto na dock avisa e o item mostra o número.
    await expect(page.getByTestId("more-badge-dot")).toBeVisible();
    await page.getByRole("button", { name: "Mais" }).click();
    const more = page.getByRole("dialog", { name: "Mais" });
    await expect(more.getByTestId("nav-badge-professions-more")).toHaveText(/^1/);
    await expect(more.getByTestId("nav-badge-professions-more")).toContainText("coleta ou fabricação encerrada");
  } else {
    await expect(dock.getByTestId("nav-badge-professions")).toHaveText(/^1/);
    await expect(dock.getByTestId("nav-badge-professions")).toContainText("coleta ou fabricação encerrada");
  }
  await expectNoHorizontalOverflow(page);
  await capture(page, "80-dock-avisos");
});

test("dock: sem pontos, sem tentativas acumuladas e sem a leitura da arena não há avisos", async ({ page }) => {
  const state = populatedState();
  state.characters = state.characters.map((entry) => ({ ...entry, attributes: { ...entry.attributes, availablePoints: 0 } }));
  await mockApi(page, state);
  await page.route((url) => url.pathname === "/api/arena/ranked", (route) => route.fulfill({
    json: { rating: 1500, peakRating: 1500, remainingAttempts: 7, maxAttempts: 12, nextAttemptInMs: 60_000, wins: 0, losses: 0, draws: 0, pendingMatchId: null },
  }));
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Principal" })).toBeVisible();
  await expect(page.getByTestId("hud-quest")).toBeVisible();
  await expect(page.locator(".nav-badge")).toHaveCount(0);
});

test("atividade em andamento: sem botão Sincronizar, com o indicador de atualização", async ({ page }) => {
  const state = populatedState();
  state.activities = [runningActivity(ids.warrior, hourMs, sampleResult)];
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  await expect(page.getByRole("button", { name: "Parar atividade" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Sincroniz/ })).toHaveCount(0);
  const stamp = page.getByTestId("sync-stamp");
  await expect(stamp).toHaveText(/^Atualizado (agora|há \d+ s)$/);
  const requests: string[] = [];
  page.on("request", (request) => { if (request.url().endsWith("/activities/latest")) requests.push(request.url()); });
  await stamp.click();
  await expect.poll(() => requests.length).toBeGreaterThan(0);
  await expect(stamp).toHaveText(/^Atualizado /);
  await expectNoHorizontalOverflow(page);
  await capture(page, "80-indicador-atualizacao");
});

test("coleta em andamento: o indicador de atualização substitui o botão Sincronizar", async ({ page }) => {
  const state = populatedState();
  state.activities = [gatheringActivity(ids.mage, "green-fields:silverleaf-meadow", 10 * 60_000)];
  await mockApi(page, state);
  await page.goto(`/profissoes?personagem=${ids.mage}`);
  await expect(panelOf(page).getByRole("button", { name: "Parar coleta" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Sincroniz/ })).toHaveCount(0);
  await expect(page.getByTestId("sync-stamp")).toHaveText(/^Atualizado /);
});

test("Acampamento: o título da cena não é coberto pelos cartões nem pelas ações do HUD, com os cartões abertos", async ({ page }) => {
  const state = populatedState();
  state.activities = [finished(ids.warrior)];
  state.quests = questsMock({ claimed: 2, progress: 1 });
  await mockApi(page, state);
  await page.goto("/");
  await expect(page.getByTestId("hud-quest")).toBeVisible();
  // Pior caso: os dois cartões abertos.
  for (const name of ["Primeiros passos", "Diário de missões"]) await page.locator("summary", { hasText: name }).click();
  await expect(page.getByTestId("restart-card")).toHaveCount(0);

  const overlaps = await page.evaluate(() => {
    type Box = { left: number; right: number; top: number; bottom: number };
    const box = (element: Element): Box => element.getBoundingClientRect();
    const intersect = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const overlay = document.querySelector(".camp-overlay");
    if (!overlay) throw new Error("Overlay do Acampamento ausente.");
    const clip = box(overlay);
    const visible = (element: Element): Box | null => {
      const rect = box(element);
      const clipped = { left: Math.max(rect.left, clip.left), right: Math.min(rect.right, clip.right), top: Math.max(rect.top, clip.top), bottom: Math.min(rect.bottom, clip.bottom) };
      return clipped.left < clipped.right && clipped.top < clipped.bottom ? clipped : null;
    };
    const title = [...document.querySelectorAll(".stage-label > *")].map((element) => ({ name: element.textContent?.trim() ?? "", box: box(element) }));
    const covers = [
      ...[...document.querySelectorAll(".camp-overlay .camp-disclosure, .camp-overlay .camp-command")].map((element) => ({ name: "cartão", box: visible(element) })),
      ...[...document.querySelectorAll("[data-testid='restart-hero'], [data-testid='hud-quest'], .hero-chip")].map((element) => ({ name: "HUD", box: box(element) })),
    ];
    return title.flatMap(({ name, box: text }) => covers.filter(({ box: other }) => other !== null && intersect(text, other)).map((cover) => `${name} x ${cover.name}`));
  });
  expect(overlaps).toEqual([]);
  expect(await page.locator(".stage-label h3").boundingBox()).not.toBeNull();
  await expectNoHorizontalOverflow(page);
  await capture(page, "80-acampamento-titulo");
});
