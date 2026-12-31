import { expect, test } from "@playwright/test";
import { expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState, runningActivity, sampleReplay } from "./mock-api";

const regions = [
  ["green-fields", "wild-wolf"], ["fang-den", "ancient-tusk"], ["eldoria-outskirts", "forest-bear"],
  ["whispering-thicket", "veiled-weaver"], ["mist-hollow", "bone-warden"], ["hollow-oak-clearing", "hollow-oak-guardian"],
] as const;

for (const [locationId, monsterId] of regions) {
  test(`a luz do feitiço e a sombra acompanham o replay em ${locationId}`, async ({ page }, info) => {
    const state = populatedState();
    const run = runningActivity(ids.mage, 60_000);
    state.activities = [{ ...run, locationId }];
    const base = sampleReplay(run.id, ids.mage);
    const [hero, enemy] = base.combatants;
    if (!hero || !enemy) throw new Error("Confronto incompleto");
    const cast = { sourceId: ids.mage, targetId: enemy.id, skillId: "meteor", name: "Meteoro", ultimate: true } as const;
    state.replay = {
      ...base, durationMs: 3400, monsterId, outcome: "draw",
      combatants: [
        { ...hero, classId: "mage", equipmentAppearance: [{ slot: "main-hand", definitionId: "runed-staff", definitionVersion: "1" }] },
        { ...enemy, monsterId },
      ],
      casts: [{ ...cast, atMs: 300, stage: "start" }, { ...cast, atMs: 1700, stage: "complete" }],
      events: [{ kind: "attack", sourceId: ids.mage, targetId: enemy.id, skillId: cast.skillId, atMs: 1700,
        damage: 31, critical: false, blocked: false, hit: true }],
    };
    await mockApi(page, state);
    await page.clock.install();
    await page.goto(`/equipe/${ids.mage}/combate/${run.id}`);
    const stage = page.locator("[data-render-state]");
    await expect(stage).toHaveAttribute("data-render-state", "running");
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    const canvas = stage.locator("canvas");
    // Contar somente a máscara de silhuetas com pixels preenchidos, sem incluir o fundo pintado. Ela tem o tamanho do
    // quadro: 512 × 288 no campo fixo, o da vista no mapa.
    await canvas.evaluate((el: HTMLCanvasElement) => {
      const ctx = el.getContext("2d");
      if (!ctx) throw new Error("Campo ausente");
      const draw = ctx.drawImage;
      ctx.drawImage = (source: CanvasImageSource, ...args: number[]) => {
        if (source instanceof HTMLCanvasElement && source.width === el.width && source.height === el.height) {
          const pixels = source.getContext("2d")?.getImageData(0, 0, el.width, el.height).data;
          if (pixels?.some((v, i) => i % 4 === 3 && v > 0)) el.dataset.shadow = "yes";
        }
        Reflect.apply(draw, ctx, [source, ...args]);
      };
    });
    await page.getByRole("button", { name: "Reproduzir" }).click();
    await page.clock.runFor(680 + 1590);
    await expect(canvas).toHaveAttribute("data-shadow", "yes");
    await canvas.screenshot({ path: info.outputPath(`${locationId}.png`), scale: "css" });
    await page.clock.runFor(200);
    await canvas.screenshot({ path: info.outputPath("impacto.png"), scale: "css" });
    // O Chromium entrega a mudança de mídia fora do relógio simulado do jogo.
    await canvas.evaluate(el => {
      matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", event => {
        if (event.matches) el.dataset.reduced = "yes";
      }, { once: true });
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(canvas).toHaveAttribute("data-reduced", "yes");
    await canvas.evaluate(el => { delete el.dataset.shadow; });
    await page.clock.runFor(200);
    expect(await canvas.getAttribute("data-shadow")).toBeNull();
    await expectNoHorizontalOverflow(page);
  });
}
