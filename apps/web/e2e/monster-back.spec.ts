import { expect, test } from "@playwright/test";
import { soloReplay, soloState } from "./field-fixtures";
import { ids, mockApi } from "./mock-api";

test("o Esqueleto Guardião espera de costas abaixo do herói e volta de frente ao lutar", async ({ page }, info) => {
  // A rota de entrada e a posição de espera dependem da câmera.
  test.skip(info.project.name !== "desktop-1440", "Posição de espera na câmera de 1440 px.");
  const state = soloState("mist-hollow");
  const run = state.activities[0];
  if (!run) throw new Error("Sem expedição.");
  state.replay = soloReplay("mist-hollow", run.id);
  const warden = state.replay.combatants.find(({ monsterId }) => monsterId === "bone-warden");
  if (!warden) throw new Error("Falta o guardião na gravação.");
  await mockApi(page, state);
  await page.clock.install();
  await page.goto(`/equipe/${ids.warrior}/combate/${run.id}`);
  await expect(page.locator("[data-render-state]")).toHaveAttribute("data-render-state", "running");
  const field = page.locator("[data-field]");
  const pose = async () => {
    const actor = (await field.getAttribute("data-actors"))?.split(";").find(entry => entry.startsWith(`${warden.id}#`));
    if (!actor) throw new Error("Guardião ausente do mapa.");
    const [, y, alpha, , , view] = actor.split(",");
    expect(Number(alpha)).toBe(1);
    return { y: Number(y), view };
  };
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
  await page.getByRole("button", { name: "Reproduzir" }).click();
  await page.clock.runFor(4_500);
  const waiting = await pose();
  expect(waiting.view).toBe("back");
  await page.screenshot({ path: info.outputPath("espera.png") });
  // Na gravação, o guardião sai da espera aos 7 s. O replay tem mais 680 ms de entrada.
  await page.clock.runFor(3_500);
  const climbing = await pose();
  expect(climbing.y).toBeLessThan(waiting.y);
  expect(climbing.view).toBe("back");
  await page.screenshot({ path: info.outputPath("subida.png") });
  await page.clock.runFor(700);
  expect((await pose()).view).toBe("front");
  await page.screenshot({ path: info.outputPath("combate.png") });
});
