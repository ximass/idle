import { expect, type Locator, type Page, test } from "@playwright/test";
import { expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState, runningActivity, waveReplay, waveScene, waveTrechoMs } from "./mock-api";

// Capturas de revisão: FIELD_SHOTS=<pasta> grava cada momento do trecho em cada largura.
const shots = process.env.FIELD_SHOTS;

async function shot(page: Page, name: string): Promise<void> {
  if (shots) await page.screenshot({ path: `${shots}/${test.info().project.name}-${name}.png` });
}

interface Staged { serial: number; x: number; y: number; alpha: number; name: boolean; bar: boolean }

async function staged(field: Locator): Promise<Map<string, Staged>> {
  const raw = await field.getAttribute("data-actors") ?? "";
  return new Map(raw.split(";").filter(Boolean).map((entry) => {
    const [head = "", tail = ""] = entry.split(":");
    const [id = "", serial] = head.split("#");
    const [x = 0, y = 0, alpha = 0, name, bar] = tail.split(",").map(Number);
    return [id, { serial: Number(serial), x, y, alpha, name: name === 1, bar: bar === 1 }];
  }));
}

const enemy = (index: number) => `encounter-enemy-0${index}`;
const visible = async (field: Locator) => [...await staged(field)]
  .filter(([id, { alpha }]) => id.startsWith("encounter-enemy") && alpha > 0).map(([id]) => id).sort();

/** Abre a expedição com o trecho em `fromMs`, avançando em tempo real como o servidor. */
async function openWaves(page: Page, fromMs: number, options: { frozen?: boolean; simplified?: boolean } = {}) {
  const state = populatedState();
  const run = runningActivity(ids.warrior, 30_000);
  state.activities = [run];
  const clock = { from: fromMs, since: 0, frozen: options.frozen ?? false };
  state.liveSceneAt = () => {
    clock.since ||= Date.now();
    return waveScene(ids.warrior, clock.from + (clock.frozen ? 0 : Date.now() - clock.since));
  };
  const settles: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/settle")) settles.push(request.url()); });
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  const feed = page.getByRole("figure", { name: "Campo de batalha" });
  const field = feed.locator("[data-field]");
  if (!options.simplified) {
    await expect(feed.locator("[data-render-state]")).toHaveAttribute("data-render-state", "running");
    await expect(field.locator("canvas")).toBeVisible();
    await expect.poll(async () => (await staged(field)).size).toBeGreaterThan(1);
  }
  return { state, feed, field, settles, clock };
}

test("a onda entra andando, um ataca, outro espera e o cartão conta a onda", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  const { feed, field } = await openWaves(page, 200);
  await expect(feed.getByRole("heading", { name: "Onda 1 de 4" })).toBeVisible();
  await expect(feed.getByText("2 inimigos em campo")).toBeVisible();
  await page.waitForTimeout(1_000);
  await shot(page, "1-primeira-onda");
  const walking = await staged(field);
  await page.waitForTimeout(3_200);
  const fighting = await staged(field);
  await shot(page, "2-um-ataca-outro-espera");
  const hero = fighting.get(ids.warrior);
  const attacker = fighting.get(enemy(1));
  const waiting = fighting.get(enemy(2));
  if (!hero || !attacker || !waiting) throw new Error("Atores ausentes.");
  // Os dois andaram desde o surgimento; quem ataca fica bem mais perto que quem espera.
  expect(Math.hypot(attacker.x - (walking.get(enemy(1))?.x ?? 0), attacker.y - (walking.get(enemy(1))?.y ?? 0))).toBeGreaterThan(30);
  expect(Math.hypot(waiting.x - attacker.x, waiting.y - attacker.y)).toBeGreaterThan(45);
  expect(attacker.bar && attacker.name).toBe(true);
  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test("a onda seguinte se soma sem refazer quem já está em cena, e o caído some", async ({ page }) => {
  const { feed, field, settles } = await openWaves(page, 6_800);
  await expect(feed.getByRole("heading", { name: "Onda 1 de 4" })).toBeVisible();
  const before = await staged(field);
  expect(await visible(field)).toEqual([enemy(1), enemy(2)]);
  await expect(feed.getByRole("heading", { name: "Onda 2 de 4" })).toBeVisible({ timeout: 6_000 });
  await expect.poll(() => visible(field)).toEqual([enemy(2), enemy(3), enemy(4)]);
  const after = await staged(field);
  for (const id of [ids.warrior, enemy(2)]) expect(after.get(id)?.serial).toBe(before.get(id)?.serial);
  // O primeiro lobo já sumiu e foi liberado.
  await expect.poll(async () => (await staged(field)).has(enemy(1))).toBe(false);
  await shot(page, "3-duas-ondas");
  // Abate novo pede a liquidação, sem esperar o fim do trecho.
  const earlier = settles.length;
  await expect.poll(() => settles.length, { timeout: 12_000 }).toBeGreaterThan(earlier);
  await expectNoHorizontalOverflow(page);
});

test("com quatro inimigos em campo todos ficam à vista, separados, e a lista de PV resume os caídos", async ({ page }) => {
  const { feed, field, clock } = await openWaves(page, 25_000, { frozen: true });
  await page.waitForTimeout(150);
  await shot(page, "4-habilidade-em-area");
  // O cursor fica 420 ms atrás: com o trecho parado em 27,5 s há quatro em campo e os novos já chegaram.
  clock.from = 27_500;
  await expect(feed.getByRole("heading", { name: "Onda 4 de 4" })).toBeVisible();
  await expect(feed.getByText("4 inimigos em campo")).toBeVisible();
  await page.waitForTimeout(3_200);
  await shot(page, "5-quatro-acumulados");
  const crowd = [...await staged(field)].filter(([id, { alpha }]) => id.startsWith("encounter-enemy") && alpha > 0.5);
  expect(crowd).toHaveLength(4);
  const viewport = page.viewportSize() ?? { width: 0, height: 0 };
  const hero = (await field.getAttribute("data-hero") ?? "0,0").split(",").map(Number);
  const bar = await page.locator(".combat-bar").boundingBox();
  const card = await page.locator(".battle-hud").boundingBox();
  if (!bar || !card) throw new Error("Palco sem geometria.");
  // O herói fica na área livre do palco, mesmo com o mapa preso na borda.
  expect(Math.abs((hero[0] ?? 0) - viewport.width / 2)).toBeLessThan(viewport.width * 0.2);
  expect(hero[1]).toBeLessThan(bar.y);
  if (card.x < (hero[0] ?? 0) && card.x + card.width > (hero[0] ?? 0)) expect(hero[1]).toBeGreaterThan(card.y + card.height);
  for (const [i, [, a]] of crowd.entries()) {
    for (const [, b] of crowd.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(40);
  }
  await feed.getByRole("button", { name: "PV dos combatentes" }).click();
  await expect(feed.getByText("Inimigos caídos")).toContainText("4");
  // Herói, quatro inimigos de pé e a contagem dos caídos.
  await expect(feed.locator(".battle-stats > span")).toHaveCount(6);
  await shot(page, "6-lista-pv");
  await expectNoHorizontalOverflow(page);
});

test("depois dos abates o trecho termina com o campo limpo", async ({ page }) => {
  const { feed, field } = await openWaves(page, 34_800);
  await expect(feed.getByText("Campo limpo")).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(600);
  await shot(page, "7-depois-dos-abates");
  await expect.poll(() => visible(field), { timeout: 8_000 }).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("o replay de um trecho de ondas usa o mapa e volta no tempo", async ({ page }) => {
  const state = populatedState();
  const run = runningActivity(ids.warrior, 30_000);
  state.activities = [run];
  state.replay = waveReplay(run.id, ids.warrior);
  await mockApi(page, state);
  await page.goto(`/equipe/${ids.warrior}/combate/${run.id}`);
  const stage = page.locator("[data-render-state]");
  await expect(stage).toHaveAttribute("data-render-state", "running");
  const field = page.locator("[data-field]");
  await expect(field.locator("canvas")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Guerreiro contra 4 ondas" })).toBeVisible();
  // Antes de reproduzir, ninguém surgiu.
  await expect.poll(async () => (await staged(field)).size).toBe(9);
  expect(await visible(field)).toEqual([]);
  await page.getByRole("button", { name: "Reproduzir" }).click();
  await expect.poll(() => visible(field), { timeout: 6_000 }).toEqual([enemy(1), enemy(2)]);
  await page.getByRole("radio", { name: "4x" }).check({ force: true });
  await page.waitForTimeout(2_600);
  await shot(page, "8-replay");
  await page.getByRole("button", { name: "Ir ao resultado" }).click();
  await expect(page.getByRole("heading", { name: "Vitória" })).toBeVisible();
  await expect(page.getByText("Inimigos derrotados: 8")).toBeVisible();
  // No último instante só resta quem acabou de cair.
  await expect.poll(() => visible(field)).toEqual([enemy(8)]);
  await shot(page, "9-replay-resultado");
  await page.getByRole("button", { name: "Repetir" }).click();
  // De volta ao começo: os caídos reaparecem e quem não surgiu fica oculto.
  await expect.poll(() => visible(field), { timeout: 8_000 }).toEqual([enemy(1), enemy(2)]);
  await expectNoHorizontalOverflow(page);
});

test("sem combate concluído, o replay mostra um aviso calmo, mesmo com abates", async ({ page }) => {
  const state = populatedState();
  const run = runningActivity(ids.warrior, 30_000, { victories: 3, gold: "24" });
  state.activities = [run];
  state.replay = null;
  await mockApi(page, state);
  await page.goto(`/equipe/${ids.warrior}/combate/${run.id}`);
  await expect(page.getByRole("heading", { name: "Nenhum combate concluído ainda" })).toBeVisible();
  state.activities = [{ ...run, stopMs: run.processedMs, finishedAt: new Date().toISOString(), endReason: "stopped" }];
  await page.reload();
  await expect(page.getByRole("heading", { name: "Sem replay desta atividade" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
});

test("modo simplificado acompanha as ondas sem o mapa", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("medieval-rpg.simplified-combat", "1"));
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { feed, clock } = await openWaves(page, 24_300, { frozen: true, simplified: true });
  await expect(feed.getByLabel("Modo simplificado")).toBeChecked();
  // Sem Phaser: só o canvas do chão parado pode existir.
  await expect(feed.locator("[data-field] canvas, [data-render-state] canvas")).toHaveCount(0);
  await expect(feed.getByRole("heading", { name: "Onda 4 de 4" })).toBeVisible();
  await expect(feed.getByText("4 inimigos em campo")).toBeVisible();
  await expect(feed.getByText("Inimigos caídos")).toContainText("4");
  clock.from = waveTrechoMs;
  await expect(feed.getByText("Campo limpo")).toBeVisible();
  await shot(page, "10-simplificado");
  await expectNoHorizontalOverflow(page);
});

test("movimento reduzido mostra as ondas no mapa", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const state = populatedState();
  state.activities = [runningActivity(ids.warrior, 30_000)];
  state.liveSceneAt = () => waveScene(ids.warrior, 30_200);
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  const feed = page.getByRole("figure", { name: "Campo de batalha" });
  await feed.getByLabel("Modo simplificado").uncheck();
  const field = feed.locator("[data-field]");
  await expect.poll(async () => (await visible(field)).length).toBe(3);
  await expect(feed.getByRole("heading", { name: "Onda 4 de 4" })).toBeVisible();
  await shot(page, "11-movimento-reduzido");
  await expectNoHorizontalOverflow(page);
});

test("o resumo da expedição acompanha os abates durante o trecho", async ({ page }) => {
  const { state, feed } = await openWaves(page, 200);
  const run = state.activities.find(({ characterId }) => characterId === ids.warrior);
  if (!run) throw new Error("Expedição ausente.");
  // O servidor já pagou os abates; a sincronização geral da conta só viria em 60 s.
  state.activities = state.activities.map((entry) => entry.id === run.id
    ? { ...entry, result: { ...entry.result, victories: 987 } } : entry);
  await feed.getByRole("button", { name: "PV dos combatentes" }).click();
  await expect(feed.getByText(/Inimigos caídos/)).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.locator("#campo-de-batalha").textContent(), { timeout: 15_000 }).toContain("987");
  // O selo conta a partir da releitura desses números, não da última sincronização da conta.
  await expect(page.getByTestId("sync-stamp")).toHaveText("Atualizado agora");
});

/** Posição de cada ator em pixels CSS da moldura, e as bordas do que o HUD deixa livre. */
async function onScreen(field: Locator) {
  const [sx = 0, sy = 0] = (await field.getAttribute("data-camera") ?? "0,0").split(",").map(Number);
  const scale = Number(await field.getAttribute("data-scale") ?? "1");
  const frame = await field.boundingBox();
  if (!frame) throw new Error("Mapa sem geometria.");
  const actors = new Map([...await staged(field)].map(([id, actor]) =>
    [id, { ...actor, left: frame.x + (actor.x - sx) * scale, feet: frame.y + (actor.y - sy) * scale }]));
  return { actors, scale };
}

test("a onda seguinte vem de fora da vista, andando, sem brotar no meio do campo", async ({ page }) => {
  const { field } = await openWaves(page, 6_800);
  // Guarda a primeira posição desenhada de cada inimigo novo, em coordenadas da vista.
  await field.evaluate((element) => {
    const host = element as HTMLElement;
    const first: Record<string, { x: number; y: number; width: number; height: number }> = {};
    (window as unknown as { firstSeen: typeof first }).firstSeen = first;
    new MutationObserver(() => {
      const [sx = 0, sy = 0] = (host.dataset.camera ?? "0,0").split(",").map(Number);
      const [width = 0, height = 0] = (host.dataset.view ?? "0,0").split(",").map(Number);
      for (const entry of (host.dataset.actors ?? "").split(";")) {
        const [head = "", tail = ""] = entry.split(":");
        const id = head.split("#")[0] ?? "";
        const [x = 0, y = 0, alpha = 0] = tail.split(",").map(Number);
        if (id.startsWith("encounter-enemy") && alpha > 0 && !first[id]) first[id] = { x: x - sx, y: y - sy, width, height };
      }
    }).observe(host, { attributes: true, attributeFilter: ["data-actors"] });
  });
  await expect.poll(() => page.evaluate(() => Object.keys((window as unknown as { firstSeen: object }).firstSeen)),
    { timeout: 8_000 }).toEqual(expect.arrayContaining([enemy(3), enemy(4)]));
  const first = await page.evaluate(() =>
    (window as unknown as { firstSeen: Record<string, { x: number; y: number; width: number; height: number }> }).firstSeen);
  for (const id of [enemy(3), enemy(4)]) {
    const seen = first[id];
    if (!seen) throw new Error("Inimigo sem registro.");
    // O caminho começa além da borda, mas com a máquina carregada o primeiro quadro pode sair já em marcha:
    // basta que os pés ainda estejam fora da vista (1 px de arredondamento). Brotar no meio do campo falha.
    const out = seen.x <= 0 || seen.x >= seen.width || seen.y <= 1 || seen.y >= seen.height;
    expect(out, `${id} surgiu em ${seen.x},${seen.y} numa vista de ${seen.width}×${seen.height}`).toBe(true);
  }
});

test("com o campo cheio, ninguém fica sob o cartão, os comandos ou a legenda, nem cortado na borda", async ({ page }) => {
  const { feed, field, clock } = await openWaves(page, 25_000, { frozen: true });
  clock.from = 27_500;
  await expect(feed.getByText("4 inimigos em campo")).toBeVisible();
  await page.waitForTimeout(3_200);
  const viewport = page.viewportSize() ?? { width: 0, height: 0 };
  const { actors, scale } = await onScreen(field);
  const card = await page.locator(".battle-hud").boundingBox();
  const controls = await page.locator(".stage-controls").boundingBox();
  if (!card || !controls) throw new Error("Palco sem geometria.");
  const skills = page.locator(".stage .skills");
  const caption = await skills.count() ? await skills.boundingBox() : null;
  const row = controls.width > controls.height;
  const floor = row ? Math.min(controls.y, caption?.y ?? Infinity) : viewport.height;
  const crowd = [...actors].filter(([id, { alpha }]) => id.startsWith("encounter-enemy") && alpha > 0.5);
  expect(crowd).toHaveLength(4);
  for (const [id, { left, feet, bar }] of crowd) {
    expect(left - 23 * scale, `${id} na borda esquerda`).toBeGreaterThanOrEqual(0);
    expect(left + 23 * scale, `${id} na borda direita`).toBeLessThanOrEqual(row ? viewport.width : controls.x + controls.width);
    expect(feet, `${id} sobre os comandos`).toBeLessThanOrEqual(floor);
    // Corpo e barra abaixo do cartão, quando ele está na mesma coluna.
    if (left > card.x && left < card.x + card.width) expect(feet - 56 * scale, `${id} sob o cartão`).toBeGreaterThanOrEqual(card.y + card.height);
    if (row) expect(bar, `${id} sem barra`).toBe(true);
  }
});
