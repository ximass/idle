import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow, panelOf } from "./helpers";
import { ids, mockApi, populatedState, runningActivity, sampleReplay, sampleResult } from "./mock-api";

const hourMs = 3_600_000;

test("iniciar atividade com poções reservadas e acompanhar o andamento", async ({ page }) => {
  const state = await mockApi(page, populatedState());
  await page.goto(`/expedicoes/${ids.mage}`);
  const panel = page.getByRole("main");
  await expect(panel.getByLabel("Destino", { exact: true })).toHaveValue("green-fields");
  // Sem escolha anterior, a sugestão já traz 5 (D-348); o jogador fica com 2.
  await page.getByRole("textbox", { name: "Reservar Poção de vida menor" }).fill("0");
  await page.getByRole("button", { name: "Reservar mais: Poção de vida menor" }).click();
  await page.getByRole("button", { name: "Reservar mais: Poção de vida menor" }).click();
  const threshold = page.getByRole("spinbutton", { name: "Limiar de vida para usar poção (%)" });
  await expect(threshold).toHaveValue("50");
  await threshold.fill("101");
  await page.getByRole("button", { name: "Iniciar atividade" }).click();
  await expect(threshold).toBeFocused();
  await threshold.fill("65");
  await expectNoHorizontalOverflow(page);
  await threshold.scrollIntoViewIfNeeded();
  await capture(page, "20-atividade-iniciar");

  const start = page.waitForRequest((request) => request.url().endsWith("/activities") && request.method() === "POST");
  await page.getByRole("button", { name: "Iniciar atividade" }).click();
  expect((await start).postDataJSON()).toMatchObject({ potionThresholdPercent: 65 });
  await expect(panel.getByText("Em expedição", { exact: true })).toBeVisible();
  await expect(panel.getByText(/termina em/)).toHaveCount(0);
  await expect(page.getByRole("figure", { name: "Campo de batalha" }).locator("canvas")).toBeVisible();
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "minor-health-potion")?.quantity).toBe("4");
});

test("reserva de poções: campo digitável, +10 e Máx. limitados ao estoque", async ({ page }) => {
  const state = populatedState();
  state.inventory.stacks = state.inventory.stacks.map((stack) => stack.itemId === "minor-health-potion" ? { ...stack, quantity: "25" } : stack);
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.mage}`);
  await expect(page.getByRole("button", { name: "Alterar configuração" })).toHaveCount(0);
  const field = page.getByRole("textbox", { name: "Reservar Poção de vida menor" });
  const less = page.getByRole("button", { name: "Reservar menos: Poção de vida menor" });
  const more = page.getByRole("button", { name: "Reservar mais: Poção de vida menor" });
  const ten = page.getByRole("button", { name: "Somar +10 à reserva: Poção de vida menor" });
  const max = page.getByRole("button", { name: "Máx.: reservar o máximo de Poção de vida menor" });
  await expect(field).toHaveValue("5");
  await field.fill("0");
  await expect(field).toHaveAttribute("inputmode", "numeric");
  await expect(less).toBeDisabled();
  await ten.click();
  await ten.click();
  await expect(field).toHaveValue("20");
  await ten.click();
  await expect(field).toHaveValue("25");
  await expect(ten).toBeDisabled();
  await expect(more).toBeDisabled();
  await less.click();
  await expect(field).toHaveValue("24");
  await field.fill("999999999999999999999");
  await expect(field).toHaveValue("25");
  await field.fill("-3a");
  await expect(field).toHaveValue("3");
  await field.fill("");
  await field.blur();
  await expect(field).toHaveValue("0");
  await max.click();
  await expect(field).toHaveValue("25");
  for (const control of [less, field, more, ten, max]) {
    const box = await control.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
  }
  await expectNoHorizontalOverflow(page);
  await field.scrollIntoViewIfNeeded();
  await capture(page, "20-reserva-quantidade");
  const start = page.waitForRequest((request) => request.url().endsWith("/activities") && request.method() === "POST");
  await page.getByRole("button", { name: "Iniciar atividade" }).click();
  expect((await start).postDataJSON()).toMatchObject({ reserved: [{ itemId: "minor-health-potion", quantity: "25" }] });
});

test("localidade sem item reservável não oferece reserva e inicia sem itens", async ({ page }) => {
  const state = populatedState();
  state.reservableItems = [];
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.mage}`);
  await expect(page.getByText("Esta localidade não aceita itens reservados.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Reservar mais/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Iniciar atividade" }).click();
  await expect(page.getByRole("main").getByText("Em expedição", { exact: true })).toBeVisible();
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "minor-health-potion")?.quantity).toBe("6");
});

test("atividade em andamento, resultado e parada confirmada", async ({ page }) => {
  const state = populatedState();
  const current = runningActivity(ids.warrior, 13 * hourMs + 15 * 60_000, sampleResult);
  state.activities = [current];
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  await expect(page.getByRole("heading", { name: "Campos Verdes" })).toBeVisible();
  const panel = page.getByRole("main");
  await expect(panel.getByText("Em expedição", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Detalhes", exact: true }).click();
  const resultDialog = page.getByRole("dialog", { name: "Detalhes e resultado" });
  await resultDialog.getByLabel("Ver detalhes").selectOption("result");
  await expect(resultDialog.getByText("1.840 XP", { exact: true })).toBeVisible();
  await resultDialog.getByLabel("Seção do resultado").selectOption("loot");
  await expect(resultDialog.getByText("Presa de javali")).toBeVisible();
  await page.keyboard.press("Escape");
  const feed = page.getByRole("figure", { name: "Campo de batalha" });
  await expect(feed).toHaveAttribute("data-phase", "searching");
  const replay = sampleReplay(current.id, ids.warrior);
  // O limite visual retém o fim do parcial; o segundo golpe aos 1.800 ms já deve caber antes dele.
  state.liveScene = { phase: "combat", encounter: { ...replay, durationMs: 2390, events: replay.events.filter(e => e.atMs < 2200) } };
  await expect(feed.getByRole("heading", { name: "Lobo Selvagem" })).toBeVisible();
  await expect(feed.locator("[data-render-state]")).toHaveAttribute("data-render-state", "running");
  await expectNoHorizontalOverflow(page);
  await capture(page, "21-atividade-andamento");
  await feed.getByRole("button", { name: "PV dos combatentes" }).click();
  await expect(feed.getByText("38 / 60 PV")).toBeVisible();
  state.liveScene = { phase: "combat", encounter: { ...replay, completed: true, durationMs: 2400, events: [
    ...replay.events.filter(e => e.atMs < 2200),
    { kind: "knockout", atMs: 2400, combatantId: "enemy" },
  ] } };
  await expect(feed.getByText("0 / 60 PV", { exact: true })).toBeVisible();
  state.liveScene = { phase: "recovering", remainingMs: 400 };
  await expect(feed.getByRole("heading", { name: "Recuperando forças" })).toBeVisible();
  await expect(feed.locator("canvas")).toBeVisible();
  state.liveScene = { phase: "combat", encounter: { ...replay, encounterIndex: 42, monsterId: "wild-boar" } };
  await expect(feed.getByRole("heading", { name: "Javali" })).toBeVisible();
  await feed.getByLabel("Modo simplificado").check();
  // Sem Phaser: só o canvas do chão parado pode existir.
  await expect(feed.locator("[data-field] canvas, [data-render-state] canvas")).toHaveCount(0);

  await page.getByRole("button", { name: "Parar atividade" }).click();
  const dialog = page.getByRole("dialog", { name: "Parar a atividade?" });
  await expectAdaptiveDialog(page, dialog);
  await capture(page, "22-parar-atividade");
  await dialog.getByRole("button", { name: "Parar atividade" }).click();
  await expect(dialog).toBeHidden();
  await expect(feed).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Última atividade" })).toBeVisible();
  await expect(panel.getByText("Atividade interrompida", { exact: true })).toBeVisible();
  // Com o reinício de um clique à mão, o formulário completo fica recolhido.
  const change = page.getByRole("button", { name: "Alterar configuração" });
  await expect(change).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Reiniciar atividade" })).toBeHidden();
  await change.click();
  await expect(change).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Reiniciar atividade" })).toBeVisible();
});

test("renovação coletiva informa o resultado de cada personagem", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/expedicoes");
  await expect(page.getByText("Sem atividade", { exact: true })).toHaveCount(2);
  await panelOf(page).getByRole("button", { name: "Iniciar atividades livres" }).click();
  const dialog = page.getByRole("dialog", { name: "Iniciar atividades livres" });
  await expectAdaptiveDialog(page, dialog);
  await capture(page, "23-renovar");
  await dialog.getByRole("button", { name: "Iniciar 2 atividades" }).click();
  await expect(dialog.getByText("Guerreiro:")).toBeVisible();
  await expect(dialog.getByText("atividade iniciada.")).toHaveCount(2);
  await dialog.getByRole("button", { name: "Concluir" }).click();
  await expect(page.getByText("Em expedição", { exact: true }).first()).toBeAttached();
});

test("expedições permitem iniciar e reiniciar atividades pela lista", async ({ page }) => {
  const state = populatedState();
  state.activities = [{
    ...runningActivity(ids.warrior, hourMs),
    finishedAt: new Date().toISOString(),
    endReason: "death",
  }];
  await mockApi(page, state);
  await page.route(/\/api\/activities$/, (route) => route.fulfill({ status: 503 }), { times: 1 });
  await page.goto("/expedicoes");

  await page.getByRole("button", { name: "Iniciar atividade de Mago" }).click();
  const start = page.getByRole("dialog", { name: "Iniciar atividade" });
  await expectAdaptiveDialog(page, start);
  await expect(start).toHaveAccessibleDescription("Mago");
  await expect(start.getByLabel("Destino", { exact: true })).toHaveValue("green-fields");
  await start.getByRole("textbox", { name: "Reservar Poção de vida menor" }).fill("0");
  await start.getByRole("button", { name: "Reservar mais: Poção de vida menor" }).click();
  await capture(page, "20-preparar-expedicao");

  const submit = start.getByRole("button", { name: "Iniciar atividade", exact: true });
  await submit.click();
  await expect(start.getByRole("alert")).toHaveText(/O servidor está indisponível/);
  await submit.click();
  await expect(start).toBeHidden();
  await expect(page.getByRole("link", { name: "Ver expedição de Mago" })).toBeFocused();
  await expect(page).toHaveURL(/\/expedicoes$/);
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "minor-health-potion")?.quantity).toBe("5");

  await expect(panelOf(page).getByText("Personagem derrotado")).toBeVisible();
  await page.getByRole("button", { name: "Reiniciar atividade de Guerreiro" }).click();
  const restart = page.getByRole("dialog", { name: "Reiniciar atividade" });
  await expect(restart).toHaveAccessibleDescription("Guerreiro");
  await expectAdaptiveDialog(page, restart);
  await capture(page, "20-reiniciar-expedicao");
  await restart.getByRole("button", { name: "Reiniciar atividade", exact: true }).click();
  await expect(restart).toBeHidden();
  await expect(page.getByRole("link", { name: "Ver expedição de Guerreiro" })).toBeFocused();
  await expect(page.getByRole("link", { name: "Ver expedição de Mago" })).toBeVisible();
  await expect(page).toHaveURL(/\/expedicoes$/);
  await expectNoHorizontalOverflow(page);
  await capture(page, "20-expedicoes-em-andamento");
});

test("relatório offline após o retorno", async ({ page }) => {
  const state = populatedState();
  state.report = [{ ...{ ...sampleResult }, experience: "1840", gold: "312", returned: [], draws: 0, interrupted: 0,
    loot: sampleResult.loot ?? [], equipmentGrants: ["training-boots"], consumed: [], victories: 118, defeats: 1,
    level: 5, characterId: ids.warrior, finishedActivities: 1 }];
  await page.addInitScript((accountId) => localStorage.setItem(`medieval-rpg.report-seen.${accountId}`, "2026-11-28T10:00:00.000Z"), state.account.id);
  await mockApi(page, state);
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Resumo de atividades" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByText("Guerreiro")).toBeVisible();
  await expect(dialog.getByText("1 atividade encerrada")).toBeVisible();
  await capture(page, "24-relatorio");
  await dialog.getByRole("button", { name: "Continuar" }).click();
  await expect(dialog).toBeHidden();
  const seen = await page.evaluate((accountId) => localStorage.getItem(`medieval-rpg.report-seen.${accountId}`), state.account.id);
  expect(seen).not.toBe("2026-11-28T10:00:00.000Z");
});

test("reconexão sincroniza o encerramento no limite offline", async ({ page }) => {
  const state = populatedState();
  const current = { ...runningActivity(ids.warrior, 14 * hourMs, sampleResult), processedMs: 2 * hourMs };
  state.activities = [current];
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  const panel = page.getByRole("main");
  await expect(panel.getByText("Em expedição", { exact: true })).toBeVisible();
  await expect.poll(() => state.presenceSocket !== undefined).toBe(true);
  const socket = state.presenceSocket;
  if (socket === undefined) throw new Error("Presença de teste indisponível.");

  const cutoff = new Date().toISOString();
  state.activities = [{ ...current, expiresAt: cutoff, finishedAt: cutoff, processedMs: 14 * hourMs, endReason: "offline-limit" }];
  await socket.close({ code: 1001 });
  await expect(panel.getByText("Limite de 12 horas offline atingido", { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Reiniciar expedição" })).toBeVisible();
  await panel.getByRole("button", { name: "Alterar configuração" }).click();
  await expect(panel.getByRole("button", { name: "Reiniciar atividade" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "27-limite-offline");
});

test("primeira conexão recuperada sincroniza a atividade e o resumo após falha inicial", async ({ page }) => {
  const state = populatedState();
  const cutoff = new Date().toISOString();
  const finished = {
    ...runningActivity(ids.warrior, 14 * hourMs, sampleResult),
    expiresAt: cutoff, finishedAt: cutoff, endReason: "offline-limit" as const,
  };
  state.activities = [finished];
  state.report = [{ ...finished.result, characterId: ids.warrior, finishedActivities: 1 }];
  state.presenceAvailable = false;
  await page.addInitScript((accountId) => {
    localStorage.setItem(`medieval-rpg.report-seen.${accountId}`, new Date(Date.now() - 3_600_000).toISOString());
  }, state.account.id);
  await mockApi(page, state);
  await page.route("**/api/activities/latest", (route) => route.fulfill({ status: 503 }), { times: 1 });

  await page.goto(`/expedicoes/${ids.warrior}`);
  const failure = page.getByRole("alert").filter({ hasText: "O servidor está indisponível" });
  await expect(failure).toBeVisible();
  state.presenceAvailable = true;
  const report = page.getByRole("dialog", { name: "Resumo de atividades" });
  await expect(report.getByText("1 atividade encerrada")).toBeVisible();
  await report.getByRole("button", { name: "Continuar" }).click();
  await expect(failure).toHaveCount(0);
  await expect(page.getByRole("main").getByText("Limite de 12 horas offline atingido", { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("replay do último combate: escala, aba oculta e resultado", async ({ page }) => {
  const state = populatedState();
  const current = runningActivity(ids.warrior, 3 * hourMs, sampleResult);
  state.activities = [current];
  const legacyReplay = sampleReplay(current.id, ids.warrior);
  state.replay = legacyReplay;
  const historicalEquipment = state.inventory.equipment
    .filter(({ equipped }) => equipped?.characterId === ids.warrior)
    .map(({ slot, definitionId, definitionVersion }) => ({ slot, definitionId, definitionVersion }));
  state.inventory.equipment = state.inventory.equipment.map((item) => item.equipped?.characterId === ids.warrior
    ? { ...item, equipped: null }
    : item);
  await mockApi(page, state);
  await page.goto(`/equipe/${ids.warrior}/combate/${current.id}`);
  await expect(page.getByRole("heading", { name: "Guerreiro contra Lobo Selvagem" })).toBeVisible();

  const stage = page.locator("[data-render-state]");
  await expect(stage).toHaveAttribute("data-render-state", "running");
  const canvas = stage.locator("canvas");
  await expect(canvas).toBeVisible();
  const renderedFrame = () => canvas.evaluate(async (element: HTMLCanvasElement) => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return element.toDataURL();
  });
  const legacyCanvas = await renderedFrame();
  state.replay = { ...legacyReplay, combatants: legacyReplay.combatants.map((fighter) => fighter.id === ids.warrior
    ? { ...fighter, equipmentAppearance: historicalEquipment }
    : fighter) };
  await page.reload();
  await expect(stage).toHaveAttribute("data-render-state", "running");
  await expect.poll(renderedFrame).not.toBe(legacyCanvas);
  const box = await canvas.boundingBox();
  if (box === null) throw new Error("Canvas sem geometria.");
  expect(Math.abs(box.width * 9 / 16 - box.height)).toBeLessThan(1);
  await expectNoHorizontalOverflow(page);

  await page.getByRole("button", { name: "Reproduzir" }).click();
  await page.getByText("4x").click();
  await page.waitForTimeout(300);
  await capture(page, "25-replay");

  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(stage).toHaveAttribute("data-render-state", "paused");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(stage).toHaveAttribute("data-render-state", "running");

  await page.getByRole("button", { name: "Ir ao resultado" }).click();
  await expect(page.getByRole("heading", { name: "Vitória" })).toBeVisible();
  await expect(page.getByText("Lobo Selvagem: 0 / 60 de vida")).toBeVisible();
  const animated = await page.getByText(/Guerreiro: \d+ \/ 320 de vida/).textContent();

  // O modo simplificado não carrega a cena e mostra o mesmo resultado.
  await page.getByLabel("Modo simplificado").check();
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Eventos" })).toBeVisible();
  await expect(page.getByText(animated ?? "")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "26-replay-simplificado");
  await page.getByRole("link", { name: "Voltar à expedição" }).click();
  await expect(page).toHaveURL(new RegExp(`/expedicoes/${ids.warrior}$`));
  await expect(page.getByRole("heading", { name: "Campos Verdes" })).toBeVisible();
});

test("replay do Paladino e do Lobo com caminhada e ataques quadro a quadro", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const state = populatedState();
  const current = runningActivity(ids.warrior, 3 * hourMs, sampleResult);
  const replay = sampleReplay(current.id, ids.warrior);
  state.activities = [current];
  state.characters = state.characters.map((character) => character.id === ids.warrior
    ? { ...character, classId: "paladin" }
    : character);
  state.replay = {
    ...replay,
    combatants: replay.combatants.map((fighter) => fighter.id !== ids.warrior ? fighter : {
      ...fighter,
      classId: "paladin",
      equipmentAppearance: [
        { slot: "main-hand", definitionId: "initiate-mace", definitionVersion: "1" },
        { slot: "off-hand", definitionId: "wooden-shield", definitionVersion: "1" },
        { slot: "feet", definitionId: "training-boots", definitionVersion: "1" },
      ],
    }),
  };
  await mockApi(page, state);
  await page.clock.install();
  await page.goto(`/equipe/${ids.warrior}/combate/${current.id}`);
  const stage = page.locator("[data-render-state]");
  const canvas = stage.locator("canvas");
  await expect(stage).toHaveAttribute("data-render-state", "running");
  await page.clock.pauseAt(new Date(Date.now() + 1_000));
  const render = () => canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL());
  const entrance = await render();
  await page.getByRole("button", { name: "Reproduzir" }).click();
  await page.clock.runFor(225);
  expect(await render()).not.toBe(entrance);
  await capture(page, "29-paladino-lobo-caminhada");

  // 680 ms de entrada, mais 900 ms até o primeiro ataque e 30 ms de contato.
  await page.clock.runFor(1_385);
  await expect(page.getByRole("button", { name: "Pausar" })).toBeVisible();
  const paladinContact = await render();
  await capture(page, "30-paladino-impacto");
  await page.clock.runFor(450);
  expect(await render()).not.toBe(paladinContact);
  await capture(page, "31-lobo-impacto");
  await expectNoHorizontalOverflow(page);
  await page.getByRole("button", { name: "Ir ao resultado" }).click();
  await expect(page.getByText("Lobo Selvagem: 0 / 60 de vida")).toBeVisible();
  expect(errors).toEqual([]);
});

test("replay do Mago distingue preparação, impacto e dano confirmado", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const state = populatedState();
  const current = runningActivity(ids.mage, 3 * hourMs, sampleResult);
  state.activities = [current];
  const example = sampleReplay(current.id, ids.mage);
  const fireball = { sourceId: ids.mage, targetId: "enemy", skillId: "fireball", name: "Bola de Fogo" };
  state.replay = {
    ...example,
    durationMs: 1_780,
    combatants: example.combatants.map((fighter) => fighter.id === ids.mage ? {
      ...fighter, classId: "mage", equipmentAppearance: [
        { slot: "main-hand", definitionId: "apprentice-staff", definitionVersion: "1" },
        { slot: "feet", definitionId: "training-boots", definitionVersion: "1" },
      ],
    } : fighter),
    casts: [
      { ...fireball, atMs: 100, stage: "start" },
      { ...fireball, atMs: 1_700, stage: "complete" },
    ],
    events: [
      { ...fireball, kind: "attack", atMs: 1_700, hit: true, blocked: false, critical: true, damage: 60 },
      { kind: "knockout", atMs: 1_700, combatantId: "enemy" },
    ],
  };
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.mage}`);
  await page.getByRole("link", { name: "Replay do último combate" }).click();
  await expect(page).toHaveURL(new RegExp(`/expedicoes/${ids.mage}/combate/${current.id}$`));
  const stage = page.locator("[data-render-state]");
  const canvas = stage.locator("canvas");
  await expect(stage).toHaveAttribute("data-render-state", "running");
  const before = await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL());
  await page.getByRole("button", { name: "Reproduzir" }).click();
  const skills = stage.getByRole("list", { name: "Habilidades recentes" });
  await expect(skills).toContainText("Bola de Fogo · Preparando");
  await page.getByRole("button", { name: "Pausar" }).click();
  const preparing = await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL());
  expect(preparing).not.toBe(before);
  await capture(page, "27-mago-conjuracao");
  await expectNoHorizontalOverflow(page);
  await page.getByRole("button", { name: "Ir ao resultado" }).click();
  await expect(page.getByText("Lobo Selvagem: 0 / 60 de vida")).toBeVisible();
  await expect(skills).toContainText("Bola de Fogo");
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())).not.toBe(preparing);
  await capture(page, "28-mago-impacto");
  await page.getByLabel("Modo simplificado").check();
  await expect(page.getByText("Mago causou 60 de dano crítico.")).toBeVisible();
  expect(errors).toEqual([]);
});

test("trio mostra as proteções confirmadas, o gelo e os autores fora do campo", async ({ page }, info) => {
  const state = populatedState();
  const current = runningActivity(ids.mage, hourMs, sampleResult);
  state.activities = [current];
  const example = sampleReplay(current.id, ids.mage);
  const [hero, wolf] = example.combatants;
  if (!hero || !wolf) throw new Error("Formação de referência ausente.");
  const lance = { sourceId: ids.mage, targetId: wolf.id, skillId: "ice-lance", name: "Lança de Gelo" };
  const shield = { sourceId: ids.warrior, targetId: ids.mage, skillId: "holy-shield", name: "Escudo Sagrado" };
  const bastion = { sourceId: ids.warrior, targetId: ids.warrior, skillId: "holy-bastion", name: "Bastião Sagrado" };
  state.replay = {
    ...example, durationMs: 1250,
    combatants: [
      { ...hero, id: ids.warrior, classId: "paladin", position: "front" },
      { ...hero, classId: "mage", position: "middle",
        equipmentAppearance: [{ slot: "main-hand", definitionId: "apprentice-staff", definitionVersion: "1" }] },
      { ...hero, id: "cleric", classId: "cleric", position: "rear" },
      { ...wolf, position: "front" },
    ],
    casts: [
      { ...shield, atMs: 180, stage: "complete" },
      { ...bastion, atMs: 980, stage: "complete" },
      { ...lance, atMs: 1180, stage: "complete" },
      { sourceId: wolf.id, targetId: ids.warrior, skillId: "bristleback-gore", atMs: 1180, stage: "complete" },
    ],
    barriers: [
      { ...shield, atMs: 180, change: "applied" },
      ...[ids.warrior, ids.mage, "cleric"].map((targetId) => ({ ...bastion, targetId, atMs: 980, change: "applied" as const })),
    ],
    events: [
      { ...lance, kind: "attack", atMs: 1180, hit: true, critical: true, blocked: false, damage: 60 },
      { kind: "attack", atMs: 1180, sourceId: wolf.id, targetId: ids.warrior, hit: true, critical: false,
        blocked: false, damage: 0, absorbedDamage: 9 },
      { kind: "knockout", atMs: 1180, combatantId: wolf.id },
    ],
  };
  await page.clock.install({ time: new Date("2026-11-30T12:00:00Z") });
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.mage}/combate/${current.id}`);
  const stage = page.locator("[data-render-state]");
  await expect(stage).toHaveAttribute("data-render-state", "running");
  await page.clock.pauseAt(new Date("2026-11-30T12:01:00Z"));
  await page.getByRole("button", { name: "Reproduzir" }).click();
  await page.clock.runFor(1610);
  await expect(stage).toContainText("Escudo Sagrado");
  await expect(stage).not.toContainText("Bastião Sagrado");
  const lancePixels = await stage.locator("canvas").evaluate((el: HTMLCanvasElement) => {
    const context = el.getContext("2d");
    if (!context) throw new Error("Canvas de combate sem contexto.");
    const { data } = context.getImageData(0, 0, el.width, el.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] === 237 && data[i + 1] === 255 && data[i + 2] === 255) count++;
    }
    return count;
  });
  expect(lancePixels).toBeGreaterThan(3);
  await stage.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await stage.screenshot({ path: `test-results/screens/${info.project.name}/trio-lanca-escudo.png` });
  await page.getByRole("button", { name: "Ir ao resultado" }).click();
  await page.clock.runFor(50);
  const skills = stage.getByRole("list", { name: "Habilidades recentes" });
  await expect(skills).toContainText("Mago · Lança de Gelo");
  await expect(skills).toContainText("Bastião Sagrado");
  await expect(skills).toContainText("Lobo Selvagem · Investida de Presas");
  const canvas = stage.locator("canvas");
  const field = await canvas.boundingBox();
  const list = await skills.boundingBox();
  if (!field || !list) throw new Error("Campo ou histórico oculto.");
  // O histórico fica acima ou abaixo dos combatentes, sem cobrir os controles.
  const controls = await page.locator(".replay-controls").boundingBox();
  if (list.y < field.y + field.height * .5) {
    expect(list.y + list.height).toBeLessThan(field.y + field.height * .32);
  } else {
    expect(list.y).toBeGreaterThanOrEqual(field.y + field.height * .72);
  }
  expect(list.y + list.height).toBeLessThanOrEqual(controls?.y ?? 0);
  await expectNoHorizontalOverflow(page);
  // A cruz clara no centro de cada escudo aparece nas três pistas da formação.
  await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => {
    const context = el.getContext("2d");
    if (!context) throw new Error("Canvas de combate sem contexto.");
    const pixels = context.getImageData(0, 0, el.width, el.height).data;
    const columns = new Set<number>();
    for (let y = 90; y < 230; y++) for (let x = 80; x < 265; x++) {
      const offset = (y * el.width + x) * 4;
      if (pixels[offset] === 255 && pixels[offset + 1] === 237 && pixels[offset + 2] === 189) columns.add(Math.floor(x / 40));
    }
    return columns.size;
  })).toBeGreaterThanOrEqual(3);
  await stage.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await stage.screenshot({ path: `test-results/screens/${info.project.name}/trio-escudos-gelo.png` });
  await page.getByLabel("Modo simplificado").check();
  await expect(page.getByText(/absorveu 9 de dano/)).toBeVisible();
});
