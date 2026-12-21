import type { LiveActivityScene } from "@medieval-rpg/contracts";
import { expect, test } from "@playwright/test";
import { ids, mockApi, populatedState, runningActivity, sampleReplay } from "./mock-api";

for (const simplified of [false, true]) {
  test(`fim da expedição encadeada no modo ${simplified ? "simplificado" : "animado"}`, async ({ page }, info) => {
    const state = populatedState();
    const run = runningActivity(ids.warrior, 30_000);
    state.activities = [run];
    const replay = sampleReplay(run.id, ids.warrior);
    const partial = { ...replay, durationMs: 3_400, events: [] };
    const next = { ...partial, encounterIndex: partial.encounterIndex + 1, monsterId: "wild-boar",
      combatants: partial.combatants.map(c => c.side === "enemy" ? { ...c, monsterId: "wild-boar" } : c) };
    let crossed = false;
    const requested: (string | null)[] = [];
    const encounter = String(partial.encounterIndex);
    await mockApi(page, state);
    await page.route("**/api/activities/*/scene*", route => {
      const watching = new URL(route.request().url()).searchParams.get("watchingEncounter");
      if (crossed) requested.push(watching);
      const result: LiveActivityScene = { phase: "combat", encounter: !crossed ? partial : watching === encounter
        ? { ...partial, durationMs: 3_600, completed: true,
          events: [{ kind: "attack", atMs: 3_600, sourceId: ids.warrior, targetId: "enemy", hit: true, critical: false, blocked: false, damage: 60 },
            { kind: "knockout", atMs: 3_600, combatantId: "enemy" }] } : next };
      return route.fulfill({ json: result });
    });
    await page.goto(`/expedicoes/${ids.warrior}`);
    const field = page.getByRole("figure", { name: "Campo de batalha" });
    await expect(field.getByRole("heading", { name: "Lobo Selvagem" })).toBeVisible();
    if (simplified) await field.getByLabel("Modo simplificado").check();
    else {
      await expect(field.locator("[data-render-state]")).toHaveAttribute("data-render-state", "running");
      await field.getByRole("button", { name: "PV dos combatentes" }).click();
    }
    crossed = true;
    if (!simplified) {
      // O nocaute permanece por 320 ms. O backoff do expect pode pular toda a janela;
      // observe a exibição no mesmo relógio em que o navegador pinta o quadro.
      await page.waitForFunction(() => [...document.querySelectorAll(".battle-stats strong")]
        .some(el => el.textContent?.trim() === "0 / 60 PV"), undefined, { polling: "raf" });
      await page.screenshot({ path: info.outputPath("golpe-fatal.png"), scale: "css" });
    }
    await expect(field.getByRole("heading", { name: "Javali" })).toBeVisible();
    if (!simplified) await page.screenshot({ path: info.outputPath("proximo-encontro.png"), scale: "css" });
    expect(requested[0]).toBe(simplified ? null : encounter);
    expect(requested.filter(n => n === encounter)).toHaveLength(simplified ? 0 : 1);
    expect(requested).toContain(null);
  });
}
