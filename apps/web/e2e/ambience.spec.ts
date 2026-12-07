import { expect, test } from "@playwright/test";
import { capture, expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState, runningActivity, sampleReplay } from "./mock-api";

test("o cenário se move no replay, congela ao pausar e respeita movimento reduzido", async ({ page }) => {
  const state = populatedState();
  const activity = runningActivity(ids.warrior, 60_000);
  state.activities = [activity];
  state.replay = { ...sampleReplay(activity.id, ids.warrior), durationMs: 12_000 };
  await mockApi(page, state);
  await page.clock.install();
  await page.goto(`/equipe/${ids.warrior}/combate/${activity.id}`);
  const stage = page.locator("[data-render-state]");
  await expect(stage).toHaveAttribute("data-render-state", "running");
  await page.clock.pauseAt(new Date(Date.now() + 500));
  const canvas = stage.locator("canvas");
  // Faixa de copas: a movimentação dos sprites no centro não pode mascarar falta de atmosfera.
  const sky = () => canvas.evaluate((element: HTMLCanvasElement) => {
    const context = element.getContext("2d");
    if (!context) throw new Error("Canvas indisponível");
    const pixels = context.getImageData(18, 11, 476, 34).data;
    let hash = 2_166_136_261;
    for (const channel of pixels) hash = Math.imul(hash ^ channel, 16_777_619);
    return hash;
  });
  const resting = await sky();
  await page.clock.runFor(500);
  expect(await sky()).toBe(resting);
  await page.getByRole("button", { name: "Reproduzir" }).click();
  await page.clock.runFor(750);
  expect(await sky()).not.toBe(resting);
  await expectNoHorizontalOverflow(page);
  await capture(page, "56-campo-atmosfera");

  await page.getByRole("button", { name: "Pausar" }).click();
  const paused = await sky();
  await page.clock.runFor(600);
  expect(await sky()).toBe(paused);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.clock.runFor(800);
  const reduced = await sky();
  expect(reduced).not.toBe(paused);
  await page.clock.runFor(650);
  expect(await sky()).toBe(reduced);
});
