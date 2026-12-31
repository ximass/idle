import { readFileSync } from "node:fs";
import { activity, combatPosition, encounterScene, startTrioRequest } from "@medieval-rpg/contracts";
import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow, panelOf } from "./helpers";
import { emptyResult, ids, mockApi, populatedState, runningActivity } from "./mock-api";

test("Covil v2 carrega Paladino, Mago e Ladino equipados no combate ao vivo", async ({ page }, info) => {
  const bodies = ["paladin", "mage", "rogue"].map((id) => ({
    id, bytes: readFileSync(new URL(`../src/assets/characters/hero-game/${id}.png`, import.meta.url)).toString("base64"),
  }));
  await page.addInitScript((arts) => {
    const paint = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text.startsWith("Absorvido")) document.documentElement.dataset.absorption = text;
      paint.call(this, text, x, y, maxWidth);
    };
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    const seen = new Set<string>();
    const inspected = new WeakSet<HTMLImageElement>();
    const probes = new Set<string>();
    const fingerprints = new Map<string, string>();
    const probe = document.createElement("canvas");
    probe.width = probe.height = 64;
    const context = probe.getContext("2d", { willReadFrequently: true });
    const fingerprint = (source: HTMLImageElement) => {
      if (!context) return "";
      context.clearRect(0,0,64,64);
      Reflect.apply(draw, context, [source,0,0]);
      return context.getImageData(0,0,64,64).data.join(",");
    };
    const report = () => {
      for (const [id, pixels] of fingerprints) if (probes.has(pixels)) seen.add(id);
      if (seen.size) document.documentElement.dataset.drawnHeroes = [...seen].sort().join(",");
    };
    for (const { id, bytes } of arts) {
      const sample = new Image();
      sample.onload = () => {
        fingerprints.set(id, fingerprint(sample));
        report();
      };
      sample.src = `data:image/png;base64,${bytes}`;
    }
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, source: CanvasImageSource, ...args: number[]) {
      // No impacto só o Ladino está virado para a esquerda. O lobo atingido
      // fica no centro, mesmo durante o bote simultâneo dos três.
      if (this.canvas.width === 512 && document.documentElement.dataset.absorption) {
        const { a, e, f } = this.getTransform();
        if (source instanceof HTMLCanvasElement && source.width === 80 && source.height === 64 && a < 0) {
          this.canvas.dataset.rogueX = String(e);
          this.canvas.dataset.rogueY = String(f);
        }
        if (source instanceof HTMLImageElement && args[2] && source.naturalWidth === args[2] * 23 && Math.abs(f - 178) < 3) {
          this.canvas.dataset.wolfX = String(e);
          this.canvas.dataset.wolfY = String(f);
        }
      }
      if (source instanceof HTMLImageElement && source.naturalWidth === 64 && source.naturalHeight === 64 && !inspected.has(source)) {
        inspected.add(source);
        probes.add(fingerprint(source));
        report();
      }
      Reflect.apply(draw, this, [source, ...args]);
    } as typeof draw;
  }, bodies);
  const state = populatedState();
  const warrior = state.characters.find(({ id }) => id === ids.warrior);
  const mage = state.characters.find(({ id }) => id === ids.mage);
  if (!warrior || !mage) throw new Error("Trio sem bases.");
  const paladin = { ...warrior, classId: "paladin" as const };
  const rogue = { ...warrior, id: "019ac9f0-0000-7000-8000-000000000021", classId: "rogue" as const, slot: 3 };
  state.characters = [paladin, mage, rogue];
  state.trioLocation = true;
  const run = activity.parse({ ...runningActivity(paladin.id, 30_000), locationId: "fang-den",
    party: [paladin, mage, rogue].map(({ id }, index) => ({ position: combatPosition.options[index], characterId: id, result: emptyResult })) });
  state.activities = state.characters.map(({ id }) => ({ ...run, characterId: id }));
  state.liveScene = { phase: "combat", stage: { index: 0, total: 4 }, encounter: encounterScene.parse({
    encounterIndex: 1, monsterId: "den-wolf", startedAtMs: 0, durationMs: 2400,
    events: [
      ...combatPosition.options.map((position) => ({
        kind: "attack", sourceId: `wolf-${position}`, targetId: paladin.id, atMs: 900,
        hit: true, critical: false, blocked: false, damage: 0, absorbedDamage: 7,
      })),
      { kind: "attack", sourceId: rogue.id, targetId: "wolf-front", atMs: 900,
        hit: true, critical: false, blocked: false, damage: 21 },
    ],
    combatants: [
      ...[paladin, mage, rogue].map(({ id, classId }, index) => ({ id, classId, side: "player", monsterId: null,
        position: combatPosition.options[index], level: 6, hp: 100, maxHp: 100, mp: 40, maxMp: 40,
        equipmentAppearance: [
          { slot: "main-hand", definitionId: ["iron-mace", "runed-staff", "steel-dagger"][index], definitionVersion: "1" },
          { slot: "off-hand", definitionId: ["wooden-shield", "enchanted-grimoire", "poison-pouch"][index], definitionVersion: "1" },
        ],
      })),
      ...combatPosition.options.map((position) => ({ id: `wolf-${position}`, classId: null, side: "enemy",
        position, monsterId: "den-wolf", level: 6, hp: 68, maxHp: 100, mp: 0, maxMp: 0 })),
    ],
  }) };
  await mockApi(page, state);
  await page.clock.install();
  await page.goto(`/dungeons/${run.id}#campo-de-batalha`);
  const field = page.getByRole("figure", { name: "Campo de batalha" });
  await field.getByRole("checkbox", { name: "Modo simplificado" }).uncheck();
  const canvas = field.locator("canvas");
  await expect(canvas).toBeVisible();
  await expect(field.locator("[data-render-state]")).toHaveAttribute("data-render-state", "running");
  await expect(page.locator("html")).toHaveAttribute("data-drawn-heroes", "mage,paladin,rogue");
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 2000)));
  for (let elapsed = 0; elapsed < 1600 && !(await page.locator("html").getAttribute("data-absorption")); elapsed += 32) {
    await page.clock.runFor(32);
  }
  await expect(page.locator("html")).toHaveAttribute("data-absorption", "Absorvido ×3");
  await page.clock.runFor(16);
  const { dx, dy } = await canvas.evaluate(({ dataset }) => ({
    dx: Number(dataset.rogueX) - Number(dataset.wolfX),
    dy: Number(dataset.wolfY) - Number(dataset.rogueY),
  }));
  expect(dx).toBeGreaterThanOrEqual(40);
  expect(dx).toBeLessThanOrEqual(52);
  expect(Math.abs(dy)).toBeLessThanOrEqual(15);
  await expectNoHorizontalOverflow(page);
  await canvas.screenshot({ path: info.outputPath("covil-v2-trio-equipado.png"), scale: "css" });
  await capture(page, "28-covil-hud");
  const viewport = page.viewportSize();
  const box = await canvas.boundingBox();
  if (!viewport || !box) throw new Error("Campo sem geometria.");
  expect(Math.abs(box.width * 9 / 16 - box.height)).toBeLessThan(1);
  expect(box.width).toBeGreaterThanOrEqual(Math.min(viewport.width, viewport.height * 16 / 9) - 1);
  // A formação vai de x=127 a x=385 no campo de 512 px. Reservar também a largura dos sprites.
  expect(box.x + box.width * .16).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width * .84).toBeLessThanOrEqual(viewport.width);
  const hud = await field.locator("figcaption").boundingBox();
  const bar = await page.locator(".combat-actions").boundingBox();
  if (!hud || !bar) throw new Error("HUD sem geometria.");
  expect(hud.y + hud.height).toBeLessThan(box.y + box.height * .3);
  // Na investida pela linha inferior, os pés chegam a y=251, perto do centro.
  expect(bar.x > viewport.width * .65 || bar.y > box.y + box.height * .88).toBe(true);
  const dock = await page.getByRole("navigation", { name: "Principal" }).boundingBox();
  if (!dock) throw new Error("Navegação ausente.");
  expect(bar.y + bar.height <= dock.y || bar.x >= dock.x + dock.width).toBe(true);
  if (info.project.name === "desktop-1440") {
    await page.setViewportSize({ width: 1470, height: 716 });
    await capture(page, "28-covil-panoramico");
  }
});

test("balanço da dungeon distingue etapa máxima, primeira queda e potes realmente reservados", async ({ page }) => {
  const state = populatedState();
  const [warrior] = state.characters;
  if (!warrior) throw new Error("Guerreiro ausente.");
  const paladinId = "019ac9f0-0000-7000-8000-000000000014";
  state.characters.push({ ...warrior, id: paladinId, classId: "paladin", slot: 3 });
  const members = [ids.warrior, ids.mage, paladinId];
  const result = { ...emptyResult, clears: 1, equipmentGrants: ["training-boots", "copper-ring"], equipmentDrops: [
    { definitionId: "training-boots", definitionVersion: null, rarity: "common", quantity: 1, details: null },
    { definitionId: "copper-ring", definitionVersion: null, rarity: "rare", quantity: 1, details: null },
  ] };
  const current = activity.parse({
    ...runningActivity(ids.warrior, 90_000), locationId: "fang-den",
    finishedAt: "2026-12-01T00:01:30.000Z", endReason: "stopped", result,
    party: combatPosition.options.map((position, index) => ({ position, characterId: members[index], result })),
  });
  state.activities = [current];
  await mockApi(page, state);
  await page.route(`**/activities/${current.id}/dungeon-debrief`, (route) => route.fulfill({ json: {
    totalStages: 4, furthestStage: 4, progressComplete: true, lastRun: { stage: 2, outcome: "defeat" },
    firstFall: { scope: "last-run", stage: 1, characters: [{ id: ids.mage, classId: "mage", position: "middle" }] },
    potions: { used: "3", reserved: "7" },
  } }));
  await page.goto(`/dungeons/${current.id}`);
  const debrief = page.getByRole("region", { name: "Balanço da dungeon" });
  await expect(debrief.getByText("4 de 4")).toBeVisible();
  await expect(debrief.getByText("Derrota · sala 2")).toBeVisible();
  await expect(debrief.getByText("3 / 7")).toBeVisible();
  await expect(debrief.getByText(/Anel de cobre · Raro/)).toBeVisible();
  await expect(debrief.getByText(/Na última tentativa concluída\s*·\s*sala 1/)).toBeVisible();
  await expect(debrief.getByRole("link", { name: "Revisar build de Mago" }))
    .toHaveAttribute("href", `/equipe/${ids.mage}?aba=habilidades`);
  await expectNoHorizontalOverflow(page);
  await capture(page, "29-balanco-dungeon");
});

test("o trio muda a pose dos pés ao caminhar e planta os pés quando toma posição", async ({ page }, info) => {
  const state = populatedState();
  const [warrior] = state.characters;
  if (!warrior) throw new Error("Guerreiro ausente.");
  const rogueId = "019ac9f0-0000-7000-8000-000000000016";
  state.characters.push({ ...warrior, id: rogueId, classId: "rogue", slot: 3 });
  const members = [ids.warrior, rogueId, ids.mage];
  const run = activity.parse({
    ...runningActivity(ids.warrior, 30_000), locationId: "fang-den",
    party: combatPosition.options.map((position, i) => ({ position, characterId: members[i], result: emptyResult })),
  });
  state.activities = [run];
  state.trioLocation = true;
  state.liveScene = { phase: "searching", remainingMs: 1800, stage: { index: 0, total: 4 } };

  // Na cena real, registra só as operações de composição das pernas, sem confundir
  // o efeito de andar com mover o PNG inteiro para o lado.
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, source: CanvasImageSource, ...args: number[]) {
      if (source instanceof HTMLCanvasElement && source.width === 80 && source.height === 64 && args.length === 8) {
        const [sx, sy, , sh, dx, dy] = args;
        if (sy !== undefined && sy > 52 && sh === 1 && dx !== undefined && dy !== undefined && (sx !== dx || sy !== dy)) {
          const key = `${dx - (sx ?? 0)}:${sy - dy}`;
          const offsets = new Set((document.documentElement.dataset.walkOffsets ?? "").split(",").filter(Boolean));
          offsets.add(key);
          document.documentElement.dataset.walkOffsets = [...offsets].join(",");
        }
      }
      Reflect.apply(draw, this, [source, ...args]);
    } as typeof draw;
  });
  await mockApi(page, state);
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/dungeons/${run.id}#campo-de-batalha`);
  const field = page.getByRole("figure", { name: "Campo de batalha" });
  const canvas = field.locator("canvas");
  await expect(field.getByText("Procurando inimigos")).toBeVisible();
  await field.getByRole("checkbox", { name: "Modo simplificado" }).uncheck();
  await expect(field.locator("[data-render-state]")).toHaveAttribute("data-render-state", "running");
  await page.clock.pauseAt(new Date(Date.now() + 800));
  for (let i = 0; i < 12; i++) {
    await page.clock.runFor(75);
    if (info.project.name === "desktop-1280") {
      await canvas.screenshot({ path: info.outputPath(`passo-${String(i).padStart(2, "0")}.png`), scale: "css" });
    }
  }
  const offsets = await page.locator("html").getAttribute("data-walk-offsets");
  expect(offsets?.split(",").length).toBeGreaterThan(8);
  expect(offsets?.split(",").some((offset) => !offset.endsWith(":0"))).toBe(true);
  const still = () => canvas.evaluate((image: HTMLCanvasElement) => image.toDataURL());
  state.liveScene = {
    phase: "combat", stage: { index: 0, total: 4 },
    encounter: encounterScene.parse({
      encounterIndex: 1, monsterId: "den-wolf", startedAtMs: 0, durationMs: 2200, events: [],
      waves: { total: 1, presence: [{ combatantId: "enemy-front", wave: 0, spawnAtMs: 0, arriveAtMs: 500, engageAtMs: 500 }] },
      combatants: [
        ...members.map((id, i) => ({
          id, position: combatPosition.options[i], side: "player", monsterId: null,
          classId: state.characters.find((member) => member.id === id)?.classId, level: 6, hp: 100, maxHp: 100, mp: 40, maxMp: 40,
        })),
        { id: "enemy-front", position: "front", side: "enemy", classId: null, monsterId: "den-wolf", level: 6, hp: 100, maxHp: 100, mp: 0, maxMp: 0 },
      ],
    }),
  };
  await page.clock.runFor(1500);
  await expect(field.getByText("Onda 1 de 1")).toBeVisible();
  // O lobo surge e anda até o lugar, a partir da consulta que trouxe o combate; só depois disso o quadro para.
  const wolfShown = async () => {
    const actors = await field.locator("[data-field]").getAttribute("data-actors") ?? "";
    const wolf = actors.split(";").find((entry) => entry.startsWith("enemy-front#"));
    return Number(wolf?.split(":")[1]?.split(",")[2] ?? 0) === 1;
  };
  let standing = "", settled = false;
  for (let step = 0; step < 20 && !settled; step++) {
    await page.clock.runFor(320);
    const next = await still();
    settled = await wolfShown() && next === standing;
    standing = next;
  }
  expect(settled).toBe(true);
  await page.clock.runFor(320);
  expect(await still()).toBe(standing);
});

test("organiza, encerra e renova os três integrantes na mesma dungeon", async ({ page, hasTouch }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const state = populatedState();
  state.trioLocation = true;
  const [warrior] = state.characters;
  if (!warrior) throw new Error("Personagem de referência ausente.");
  const archerId = "019ac9f0-0000-7000-8000-000000000013";
  state.characters.push({ ...warrior, id: archerId, classId: "archer", slot: 3 });
  await mockApi(page, state);
  await page.route("**/activities/*/dungeon-debrief", (route) => route.fulfill({ json: {
    totalStages: 4, furthestStage: 4, progressComplete: true, lastRun: null, firstFall: null,
    potions: { used: "0", reserved: "2" },
  } }));
  await page.goto("/expedicoes");
  await page.getByRole("button", { name: "Entrar na dungeon" }).click();
  const dialog = page.getByRole("dialog", { name: "Covil das Presas" });
  await expectAdaptiveDialog(page, dialog);
  const front = dialog.getByRole("button", { name: /Mover .*Linha frontal/ });
  const rear = dialog.getByRole("button", { name: /Mover .*Retaguarda/ });
  await rear.scrollIntoViewIfNeeded();
  const from = await rear.boundingBox();
  const to = await front.boundingBox();
  if (!from || !to) throw new Error("Posições do trio sem coordenadas.");
  const x = Math.round(from.x + from.width / 2);
  const startY = Math.round(from.y + from.height / 2);
  const endY = Math.round(to.y + to.height / 2);
  if (hasTouch) {
    const touch = await page.context().newCDPSession(page);
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: startY }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: (startY + endY) / 2 }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: endY }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await touch.detach();
  } else {
    await page.mouse.move(x, startY);
    await page.mouse.down();
    await page.mouse.move(x, endY, { steps: 5 });
    await page.mouse.up();
  }
  await expect(front).toHaveAccessibleName("Mover Arqueiro, Linha frontal");
  await expect(rear).toHaveAccessibleName("Mover Guerreiro, Retaguarda");
  await dialog.getByRole("button", { name: "Poções", exact: true }).click();
  const potion = dialog.getByLabel("Reservar Poção de vida menor");
  await potion.fill("999999");
  await dialog.getByRole("button", { name: "Entrar na dungeon" }).click();
  await expect(dialog.getByRole("alert")).toContainText("dentro do estoque disponível");
  await potion.fill("2");
  const threshold = dialog.getByRole("spinbutton", { name: "Limiar de vida para usar poção (%)" });
  await expect(threshold).toHaveValue("50");
  await threshold.fill("65");
  await expectNoHorizontalOverflow(page);
  await threshold.scrollIntoViewIfNeeded();
  await capture(page, "27-entrar-na-dungeon");
  const start = page.waitForResponse((response) => response.url().endsWith("/activities/trio") && response.request().method() === "POST");
  await dialog.getByRole("button", { name: "Entrar na dungeon" }).click();
  const response = await start;
  const entered = activity.parse(await response.json());
  const body = startTrioRequest.parse(response.request().postDataJSON());
  expect(body).toEqual({
    formation: { front: archerId, middle: ids.mage, rear: ids.warrior },
    locationId: "fang-den", reserved: [{ itemId: "minor-health-potion", quantity: "2" }],
    potionThresholdPercent: 65,
  });
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(`/dungeons/${entered.id}#campo-de-batalha`);
  await expect(page.getByRole("region", { name: "Covil das Presas" })).toBeFocused();

  const boss = encounterScene.parse({
    encounterIndex: 3, monsterId: "ancient-tusk", startedAtMs: 5000, durationMs: 1600,
    casts: [
      { atMs: 160, sourceId: ids.mage, targetId: ids.mage, skillId: "arcane-barrier", name: "Barreira Arcana", stage: "complete" },
      { atMs: 520, sourceId: archerId, targetId: "enemy-front", skillId: "precise-shot", name: "Disparo Preciso", stage: "complete" },
      { atMs: 920, sourceId: ids.warrior, targetId: "enemy-front", skillId: "brutal-strike", name: "Golpe Brutal", stage: "complete" },
    ],
    events: [
      { kind: "attack", atMs: 360, sourceId: "enemy-front", targetId: archerId,
        hit: true, critical: false, blocked: true, damage: 0 },
      { kind: "attack", atMs: 520, sourceId: archerId, targetId: "enemy-front", skillId: "precise-shot",
        hit: true, critical: false, blocked: false, damage: 22 },
      { kind: "attack", atMs: 920, sourceId: ids.warrior, targetId: "enemy-front", skillId: "brutal-strike",
        hit: true, critical: true, blocked: false, damage: 36 },
      { kind: "attack", atMs: 1120, sourceId: "enemy-front", targetId: archerId,
        hit: true, critical: false, blocked: false, damage: 20 },
    ],
    combatants: [
      ...combatPosition.options.map((position) => {
        const character = state.characters.find(({ id }) => id === body.formation[position]);
        if (character === undefined) throw new Error("Integrante ausente.");
        const { id, classId, level, resources, attributes: { secondaryStats: { maxHp, maxMp } } } = character;
        return { id, classId, level, position, side: "player", monsterId: null, ...resources, maxHp, maxMp };
      }),
      ...combatPosition.options.map((position) => ({
        id: `enemy-${position}`, position, side: "enemy", classId: null,
        monsterId: position === "front" ? "ancient-tusk" : "den-wolf", level: 6, hp: 100, maxHp: 130, mp: 0, maxMp: 0,
      })),
    ],
  });
  state.liveScene = { phase: "combat", encounter: boss, stage: { index: 3, total: 4 } };
  await expect(page.getByRole("heading", { name: "Dungeon", exact: true, level: 1 })).toBeVisible();
  await expect(page).toHaveTitle("Dungeon | RPG Idle Medieval");
  await expect(page.getByRole("heading", { name: "Covil das Presas", level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Arqueiro", exact: true })).toHaveCount(0);
  await expect(page.getByText("Vida", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Mana", { exact: true })).toHaveCount(0);
  const details = page.getByRole("dialog", { name: "Detalhes e resultado" });
  await expect(details).toBeHidden();
  // Sem ondas, o combate antigo vai para o campo fixo: mede só depois da troca.
  await expect(page.getByRole("figure", { name: "Campo de batalha" }).getByRole("heading", { name: "Combate em trio" })).toBeVisible();
  await expect(page.locator("[data-field]")).toHaveCount(0);
  await expect(page.locator("figure canvas")).toBeVisible();
  const before = await page.locator("figure canvas").boundingBox();
  await page.getByRole("button", { name: "Detalhes", exact: true }).click();
  await expectAdaptiveDialog(page, details);
  const formation = details.getByRole("list", { name: "Formação do trio" });
  await expect(formation.getByRole("listitem")).toHaveCount(3);
  await expect(formation.getByRole("listitem").first()).toContainText("Arqueiro");
  await details.getByRole("combobox", { name: "Ver detalhes" }).selectOption("result");
  await expect(page.getByText("A dungeon não concede experiência.")).toBeVisible();
  await expect(page.getByText("Runs concluídas")).toBeVisible();
  await details.getByRole("combobox", { name: "Ver detalhes" }).selectOption("debrief");
  const balance = details.getByRole("region", { name: "Balanço da dungeon" });
  await expect(balance.getByText("0 / 2")).toBeVisible();
  expect(await details.locator("[data-dialog-body]").evaluate(e => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
  await capture(page, "28-detalhes-dungeon");
  await balance.scrollIntoViewIfNeeded();
  await expect(balance).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(details).toBeHidden();
  expect(await page.locator("figure canvas").boundingBox()).toEqual(before);
  const field = page.getByRole("figure", { name: "Campo de batalha" });
  await expect(field.locator("[data-render-state]")).toHaveAttribute("data-render-state", "running");
  const loadedArt = await page.evaluate(() => performance.getEntriesByType("resource").map(({ name }) => new URL(name).pathname));
  for (const sprite of ["battlefield-fang-den"]) {
    expect(loadedArt.some((path) => path.split("/").at(-1)?.startsWith(sprite)), sprite).toBe(true);
  }
  await expect(field.getByText("Sala 4 de 4 · Chefe")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  const skills = field.getByRole("list", { name: "Habilidades recentes" });
  await expect(skills).toContainText("Barreira Arcana");
  await expect(skills).toContainText("Disparo Preciso");
  await expect(skills).toContainText("Golpe Brutal");
  await capture(page, "28-dungeon-em-trio");
  await field.getByRole("button", { name: "PV dos combatentes" }).click();
  await expect(field.getByText("Presa Ancestral")).toBeVisible();
  await expect(field.getByText("42 / 130 PV")).toBeVisible();
  state.liveScene = { phase: "combat", encounter: { ...boss, completed: true, events: [
    ...boss.events, { kind: "knockout", atMs: 1600, combatantId: "enemy-front" },
  ] }, stage: { index: 3, total: 4 } };
  await expect(field.getByText("0 / 130 PV", { exact: true })).toBeVisible();
  state.liveScene = { phase: "combat", encounter: {
    ...boss, encounterIndex: 4, monsterId: "den-wolf", startedAtMs: 7600, durationMs: 100, events: [], casts: [],
    combatants: boss.combatants.map((fighter) => fighter.monsterId === "ancient-tusk" ? { ...fighter, monsterId: "den-wolf" } : fighter),
  }, stage: { index: 0, total: 4 } };
  await expect(field.getByText("Sala 1 de 4")).toBeVisible({ timeout: 1500 });
  await expect(field.getByText("Presa Ancestral")).toHaveCount(0);
  await page.goto(`/expedicoes/${ids.mage}#campo-de-batalha`);
  await expect(page).toHaveURL(`/dungeons/${entered.id}#campo-de-batalha`);
  await expect(page.getByRole("region", { name: "Covil das Presas" })).toBeFocused();
  expect(errors).toEqual([]);
  await page.getByRole("button", { name: "Parar atividade" }).click();
  const stop = page.getByRole("dialog", { name: "Parar a atividade?" });
  await expect(stop).toHaveAccessibleDescription(/libera os três/);
  await stop.getByRole("button", { name: "Parar atividade" }).click();
  await expect(stop).toBeHidden();

  await page.getByRole("navigation", { name: "Principal" }).filter({ visible: true }).getByRole("link", { name: "Mundo" }).click();
  const expeditions = panelOf(page);
  await expect(expeditions.getByText("Atividade interrompida", { exact: true })).toHaveCount(3);
  const links = expeditions.getByRole("link", { name: /^Ver dungeon de/ });
  await expect(links).toHaveCount(3);
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute("href", `/dungeons/${entered.id}`);
  }
  await expeditions.getByRole("button", { name: "Iniciar atividades livres" }).click();
  const renew = page.getByRole("dialog", { name: "Iniciar atividades livres" });
  await expectAdaptiveDialog(page, renew);
  await capture(page, "29-renovar-trio");
  const renewed = page.waitForRequest((request) => request.url().endsWith("/activities/trio") && request.method() === "POST");
  await renew.getByRole("button", { name: "Renovar trio" }).click();
  // A renovação repete a reserva de poções lembrada desta dungeon.
  expect(startTrioRequest.parse((await renewed).postDataJSON())).toEqual(body);
  await expect(renew).toBeHidden();
  await expect(page).toHaveURL(/\/dungeons\/[^/]+#campo-de-batalha$/);
  await expect(page).not.toHaveURL(`/dungeons/${entered.id}#campo-de-batalha`);
  await expect(page.getByRole("region", { name: "Covil das Presas" })).toBeFocused();
  expect(new Set(state.activities.filter(({ finishedAt }) => finishedAt === null).map(({ id }) => id)).size).toBe(1);

  await page.getByRole("button", { name: "Parar atividade" }).click();
  await stop.getByRole("button", { name: "Parar atividade" }).click();
  await expect(stop).toBeHidden();
  await page.getByRole("button", { name: "Repetir dungeon" }).click();
  await expect(front).toHaveAccessibleName("Mover Arqueiro, Linha frontal");
  await dialog.getByRole("button", { name: "Poções: 2 reservadas" }).click();
  await expect(potion).toHaveValue("2");
  await expect(dialog.getByRole("spinbutton", { name: "Limiar de vida para usar poção (%)" })).toHaveValue("65");
  await dialog.getByRole("button", { name: "Entrar na dungeon" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("region", { name: "Covil das Presas" })).toBeFocused();

  await page.goto(`/dungeons/${entered.id}`);
  await expect(page.getByRole("heading", { name: "Covil das Presas", level: 2 })).toBeVisible();
  await expect(page.getByText("Atividade interrompida", { exact: true })).toBeVisible();
});

test("dungeon lembra a reserva de poções: preenche limitada ao estoque e só grava após o início", async ({ page }) => {
  const state = populatedState();
  state.trioLocation = true;
  const [warrior] = state.characters;
  if (!warrior) throw new Error("Personagem de referência ausente.");
  state.characters.push({ ...warrior, id: "019ac9f0-0000-7000-8000-000000000013", classId: "archer", slot: 3 });
  const key = `medieval-rpg.last-dungeon.${state.account.id}.fang-den`;
  await page.addInitScript(([name, value]) => {
    if (localStorage.getItem(name ?? "") === null) localStorage.setItem(name ?? "", value ?? "");
  }, [key, JSON.stringify({ reserved: [{ itemId: "minor-health-potion", quantity: "10" }], potionThresholdPercent: 40 })]);
  await mockApi(page, state);
  let fail = true;
  await page.route("**/activities/trio", (route) => {
    if (!fail) return route.fallback();
    fail = false;
    return route.fulfill({ status: 409, json: { statusCode: 409, message: "O personagem já tem uma atividade produtiva." } });
  });
  await page.goto("/expedicoes");
  await page.getByRole("button", { name: "Entrar na dungeon" }).click();
  const dialog = page.getByRole("dialog", { name: "Covil das Presas" });
  const summary = dialog.getByRole("button", { name: /^Poções: / });
  await expect(summary).toHaveText(/Poções: 6 reservadas/);
  await expectNoHorizontalOverflow(page);
  await capture(page, "27-formacao-com-reserva");
  await summary.click();
  const potion = dialog.getByLabel("Reservar Poção de vida menor");
  await expect(potion).toHaveValue("6");
  await expect(dialog.getByRole("spinbutton", { name: "Limiar de vida para usar poção (%)" })).toHaveValue("40");

  const stored = async () => JSON.parse(await page.evaluate((name) => localStorage.getItem(name), key) ?? "null") as unknown;
  await potion.fill("3");
  await dialog.getByRole("button", { name: "Entrar na dungeon" }).click();
  await expect(dialog.getByRole("alert")).toContainText("atividade produtiva");
  expect(await stored()).toMatchObject({ reserved: [{ itemId: "minor-health-potion", quantity: "10" }] });

  // Sem edição, o estoque curto não encolhe a preferência lembrada.
  await dialog.getByRole("button", { name: "Fechar" }).click();
  await page.getByRole("button", { name: "Entrar na dungeon" }).click();
  await expect(summary).toHaveText(/Poções: 6 reservadas/);
  const request = page.waitForRequest((entry) => entry.url().endsWith("/activities/trio") && entry.method() === "POST");
  await dialog.getByRole("button", { name: "Entrar na dungeon" }).click();
  expect(startTrioRequest.parse((await request).postDataJSON())).toMatchObject({
    reserved: [{ itemId: "minor-health-potion", quantity: "6" }], potionThresholdPercent: 40,
  });
  await expect(dialog).toBeHidden();
  expect(await stored()).toEqual({ reserved: [{ itemId: "minor-health-potion", quantity: "10" }], potionThresholdPercent: 40 });

  // Zerar de propósito é uma escolha: passa a valer "nenhuma reservada".
  await page.getByRole("button", { name: "Parar atividade" }).click();
  await page.getByRole("dialog", { name: "Parar a atividade?" }).getByRole("button", { name: "Parar atividade" }).click();
  await page.getByRole("button", { name: "Repetir dungeon" }).click();
  await summary.click();
  await potion.fill("0");
  await dialog.getByRole("button", { name: "Entrar na dungeon" }).click();
  await expect(dialog).toBeHidden();
  expect(await stored()).toEqual({ reserved: [], potionThresholdPercent: 40 });
  await page.getByRole("button", { name: "Parar atividade" }).click();
  await page.getByRole("dialog", { name: "Parar a atividade?" }).getByRole("button", { name: "Parar atividade" }).click();
  await page.getByRole("button", { name: "Repetir dungeon" }).click();
  await expect(summary).toHaveText(/Poções: nenhuma reservada/);
});
