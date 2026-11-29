import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState, runningActivity, sampleReplay, sampleResult } from "./mock-api";

const hourMs = 3_600_000;

test("iniciar atividade com poções reservadas e acompanhar o andamento", async ({ page }) => {
  const state = await mockApi(page, populatedState());
  await page.goto(`/equipe/${ids.mage}`);
  await expect(page.getByRole("tab", { name: "Atividade" })).toHaveAttribute("aria-selected", "true");
  const panel = page.getByRole("tabpanel");
  await expect(panel.getByText("Campos Verdes")).toBeVisible();
  await page.getByRole("button", { name: "Reservar mais: Poção de vida menor" }).click();
  await page.getByRole("button", { name: "Reservar mais: Poção de vida menor" }).click();
  await expectNoHorizontalOverflow(page);
  await capture(page, "20-atividade-iniciar");

  await page.getByRole("button", { name: "Iniciar atividade" }).click();
  await expect(panel.getByText("Em expedição", { exact: true })).toBeVisible();
  await expect(panel.getByText(/termina em/)).toHaveCount(0);
  await expect(page.getByRole("figure", { name: "Campo de batalha" }).locator("canvas")).toBeVisible();
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "minor-health-potion")?.quantity).toBe("4");
});

test("localidade sem item reservável não oferece reserva e inicia sem itens", async ({ page }) => {
  const state = populatedState();
  state.reservableItems = [];
  await mockApi(page, state);
  await page.goto(`/equipe/${ids.mage}`);
  await expect(page.getByText("Esta localidade não aceita itens reservados.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Reservar mais/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Iniciar atividade" }).click();
  await expect(page.getByRole("tabpanel").getByText("Em expedição", { exact: true })).toBeVisible();
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "minor-health-potion")?.quantity).toBe("6");
});

test("atividade em andamento, resultado e parada confirmada", async ({ page }) => {
  const state = populatedState();
  const current = runningActivity(ids.warrior, 13 * hourMs + 15 * 60_000, sampleResult);
  state.activities = [current];
  await mockApi(page, state);
  await page.goto(`/equipe/${ids.warrior}`);
  await expect(page.getByRole("heading", { name: "Campos Verdes" })).toBeVisible();
  const panel = page.getByRole("tabpanel");
  await expect(panel.getByText("Em expedição", { exact: true })).toBeVisible();
  await expect(panel.getByText("1.840 XP")).toBeVisible();
  await expect(panel.getByText("Presa de javali")).toBeVisible();
  const feed = page.getByRole("figure", { name: "Campo de batalha" });
  await expect(feed).toHaveAttribute("data-phase", "searching");
  const replay = sampleReplay(current.id, ids.warrior);
  state.liveScene = { phase: "combat", encounter: { ...replay, durationMs: 2200, events: replay.events.filter(e => e.atMs < 2200) } };
  await expect(feed.getByRole("heading", { name: "Lobo Selvagem" })).toBeVisible();
  await expect(feed.locator("[data-render-state]")).toHaveAttribute("data-render-state", "running");
  await expect(feed.getByText("49 / 60 PV")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "21-atividade-andamento");
  state.liveScene = { phase: "recovering", remainingMs: 400 };
  await expect(feed.getByRole("heading", { name: "Recuperando forças" })).toBeVisible();
  await expect(feed.locator("canvas")).toBeVisible();
  state.liveScene = { phase: "combat", encounter: { ...replay, encounterIndex: 42, monsterId: "wild-boar" } };
  await expect(feed.getByRole("heading", { name: "Javali" })).toBeVisible();
  await feed.getByLabel("Modo simplificado").check();
  await expect(feed.locator("canvas")).toHaveCount(0);

  await page.getByRole("button", { name: "Parar atividade" }).click();
  const dialog = page.getByRole("dialog", { name: "Parar a atividade?" });
  await expectAdaptiveDialog(page, dialog);
  await capture(page, "22-parar-atividade");
  await dialog.getByRole("button", { name: "Parar atividade" }).click();
  await expect(dialog).toBeHidden();
  await expect(feed).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Última atividade" })).toBeVisible();
  await expect(panel.getByText("Expedição interrompida", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reiniciar atividade" })).toBeVisible();
});

test("renovação coletiva informa o resultado de cada personagem", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/");
  await expect(page.getByText("Sem atividade", { exact: true })).toHaveCount(2);
  await page.getByRole("button", { name: "Iniciar atividades livres" }).click();
  const dialog = page.getByRole("dialog", { name: "Iniciar atividades livres" });
  await expectAdaptiveDialog(page, dialog);
  await capture(page, "23-renovar");
  await dialog.getByRole("button", { name: "Iniciar 2 atividades" }).click();
  await expect(dialog.getByText("Aldric Pedraferro:")).toBeVisible();
  await expect(dialog.getByText("atividade iniciada.")).toHaveCount(2);
  await dialog.getByRole("button", { name: "Concluir" }).click();
  await expect(page.getByText("Em expedição", { exact: true }).first()).toBeAttached();
});

test("início permite iniciar e reiniciar atividades sem abrir o personagem", async ({ page }) => {
  const state = populatedState();
  state.activities = [{
    ...runningActivity(ids.warrior, hourMs),
    finishedAt: new Date().toISOString(),
    endReason: "death",
  }];
  await mockApi(page, state);
  await page.route(/\/api\/activities$/, (route) => route.fulfill({ status: 503 }), { times: 1 });
  await page.goto("/");

  await page.getByRole("button", { name: "Iniciar atividade de Lyra" }).click();
  const start = page.getByRole("dialog", { name: "Iniciar atividade" });
  await expectAdaptiveDialog(page, start);
  await expect(start).toHaveAccessibleDescription("Lyra");
  await expect(start.getByRole("radio", { name: /Campos Verdes/ })).toBeChecked();
  await start.getByRole("button", { name: "Reservar mais: Poção de vida menor" }).click();
  await capture(page, "20-inicio-preparar-expedicao");

  const submit = start.getByRole("button", { name: "Iniciar atividade", exact: true });
  await submit.click();
  await expect(start.getByRole("alert")).toHaveText(/O servidor está indisponível/);
  await submit.click();
  await expect(start).toBeHidden();
  await expect(page.getByRole("link", { name: "Ver expedição de Lyra" })).toBeFocused();
  await expect(page).toHaveURL(/\/$/);
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "minor-health-potion")?.quantity).toBe("5");

  await expect(page.getByText("Personagem derrotado")).toBeVisible();
  await page.getByRole("button", { name: "Reiniciar atividade de Aldric Pedraferro" }).click();
  const restart = page.getByRole("dialog", { name: "Reiniciar atividade" });
  await expect(restart).toHaveAccessibleDescription("Aldric Pedraferro");
  await expectAdaptiveDialog(page, restart);
  await capture(page, "20-inicio-reiniciar-expedicao");
  await restart.getByRole("button", { name: "Reiniciar atividade", exact: true }).click();
  await expect(restart).toBeHidden();
  await expect(page.getByRole("link", { name: "Ver expedição de Aldric Pedraferro" })).toBeFocused();
  await expect(page.getByRole("link", { name: "Ver expedição de Lyra" })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expectNoHorizontalOverflow(page);
  await capture(page, "20-inicio-expedicoes-em-andamento");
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
  await expect(dialog.getByText("Aldric Pedraferro")).toBeVisible();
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
  await page.goto(`/equipe/${ids.warrior}`);
  const panel = page.getByRole("tabpanel");
  await expect(panel.getByText("Em expedição", { exact: true })).toBeVisible();
  await expect.poll(() => state.presenceSocket !== undefined).toBe(true);
  const socket = state.presenceSocket;
  if (socket === undefined) throw new Error("Presença de teste indisponível.");

  const cutoff = new Date().toISOString();
  state.activities = [{ ...current, expiresAt: cutoff, finishedAt: cutoff, processedMs: 14 * hourMs, endReason: "offline-limit" }];
  await socket.close({ code: 1001 });
  await expect(panel.getByText("Limite de 12 horas offline atingido", { exact: true })).toBeVisible();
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

  await page.goto(`/equipe/${ids.warrior}`);
  const failure = page.getByRole("alert").filter({ hasText: "O servidor está indisponível" });
  await expect(failure).toBeVisible();
  state.presenceAvailable = true;
  const report = page.getByRole("dialog", { name: "Resumo de atividades" });
  await expect(report.getByText("1 atividade encerrada")).toBeVisible();
  await report.getByRole("button", { name: "Continuar" }).click();
  await expect(failure).toHaveCount(0);
  await expect(page.getByRole("tabpanel").getByText("Limite de 12 horas offline atingido", { exact: true })).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "Aldric Pedraferro contra Lobo Selvagem" })).toBeVisible();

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
  const animated = await page.getByText(/Aldric Pedraferro: \d+ \/ 320 de vida/).textContent();

  // O modo simplificado não carrega a cena e mostra o mesmo resultado.
  await page.getByLabel("Modo simplificado").check();
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Eventos" })).toBeVisible();
  await expect(page.getByText(animated ?? "")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "26-replay-simplificado");
});
