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
  await expect(page.getByRole("progressbar", { name: "Andamento da atividade" })).toBeVisible();
  await expect(page.getByText(/termina em 1[12] h/).first()).toBeVisible();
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
  await expect(page.getByRole("progressbar", { name: "Andamento da atividade" })).toBeVisible();
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "minor-health-potion")?.quantity).toBe("6");
});

test("atividade em andamento, resultado e parada confirmada", async ({ page }) => {
  const state = populatedState();
  state.activities = [runningActivity(ids.warrior, 2 * hourMs + 15 * 60_000, sampleResult)];
  await mockApi(page, state);
  await page.goto(`/equipe/${ids.warrior}`);
  await expect(page.getByRole("heading", { name: "Campos Verdes" })).toBeVisible();
  const panel = page.getByRole("tabpanel");
  await expect(panel.getByText("1.840 XP")).toBeVisible();
  await expect(panel.getByText("Presa de javali")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "21-atividade-andamento");

  await page.getByRole("button", { name: "Parar atividade" }).click();
  const dialog = page.getByRole("dialog", { name: "Parar a atividade?" });
  await expectAdaptiveDialog(page, dialog);
  await capture(page, "22-parar-atividade");
  await dialog.getByRole("button", { name: "Parar atividade" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { name: "Última atividade" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reiniciar atividade" })).toBeVisible();
});

test("renovação coletiva informa o resultado de cada personagem", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/equipe");
  await expect(page.getByText("Sem atividade.").first()).toBeAttached();
  await page.getByRole("button", { name: "Iniciar atividades livres" }).click();
  const dialog = page.getByRole("dialog", { name: "Iniciar atividades livres" });
  await expectAdaptiveDialog(page, dialog);
  await capture(page, "23-renovar");
  await dialog.getByRole("button", { name: "Iniciar 2 atividades" }).click();
  await expect(dialog.getByText("Aldric Pedraferro:")).toBeVisible();
  await expect(dialog.getByText("atividade iniciada.")).toHaveCount(2);
  await dialog.getByRole("button", { name: "Concluir" }).click();
  await expect(page.getByText(/termina em/).first()).toBeAttached();
});

test("relatório offline após o retorno", async ({ page }) => {
  const state = populatedState();
  state.report = [{ ...{ ...sampleResult }, experience: "1840", gold: "312", returned: [], draws: 0, interrupted: 0,
    loot: sampleResult.loot ?? [], equipmentGrants: ["training-boots"], consumed: [], victories: 118, defeats: 1,
    level: 5, characterId: ids.warrior, finishedActivities: 1 }];
  await page.addInitScript((accountId) => localStorage.setItem(`medieval-rpg.report-seen.${accountId}`, "2026-11-28T10:00:00.000Z"), state.account.id);
  await mockApi(page, state);
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Enquanto você esteve fora" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByText("Aldric Pedraferro")).toBeVisible();
  await expect(dialog.getByText("1 atividade encerrada")).toBeVisible();
  await capture(page, "24-relatorio");
  await dialog.getByRole("button", { name: "Continuar" }).click();
  await expect(dialog).toBeHidden();
  const seen = await page.evaluate((accountId) => localStorage.getItem(`medieval-rpg.report-seen.${accountId}`), state.account.id);
  expect(seen).not.toBe("2026-11-28T10:00:00.000Z");
});

test("replay do último combate: escala, aba oculta e resultado", async ({ page }) => {
  const state = populatedState();
  const current = runningActivity(ids.warrior, 3 * hourMs, sampleResult);
  state.activities = [current];
  state.replay = sampleReplay(current.id, ids.warrior);
  await mockApi(page, state);
  await page.goto(`/equipe/${ids.warrior}/combate/${current.id}`);
  await expect(page.getByRole("heading", { name: "Aldric Pedraferro contra Lobo Selvagem" })).toBeVisible();

  const stage = page.locator("[data-render-state]");
  await expect(stage).toHaveAttribute("data-render-state", "running");
  const canvas = stage.locator("canvas");
  await expect(canvas).toBeVisible();
  // Escala: zoom inteiro da cena lógica de 256×144, sem frações que borrem os pixels.
  const box = await canvas.boundingBox();
  if (box === null) throw new Error("Canvas sem geometria.");
  const zoom = box.width / 256;
  expect(Number.isInteger(zoom)).toBe(true);
  expect(box.height).toBe(144 * zoom);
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
