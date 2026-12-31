import { expect, type Locator, type Page, test } from "@playwright/test";
import { dungeonRooms, dungeonState, roomReplay, roomScene, soloReplay, soloScene, soloState, type SoloTrecho, soloTrechos,
  thirdHeroId } from "./field-fixtures";
import { expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi } from "./mock-api";

// Capturas de revisão: FIELD_SHOTS=<pasta>.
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

/** Ponto do mapa em pixels CSS da moldura. */
async function screenPoint(field: Locator, point: { x: number; y: number }) {
  const [sx = 0, sy = 0] = (await field.getAttribute("data-camera") ?? "0,0").split(",").map(Number);
  const scale = Number(await field.getAttribute("data-scale") ?? "1");
  const frame = await field.boundingBox();
  if (!frame) throw new Error("Mapa sem geometria.");
  return { x: frame.x + (point.x - sx) * scale, y: frame.y + (point.y - sy) * scale, scale };
}

const feedOf = (page: Page) => page.getByRole("figure", { name: "Campo de batalha" });

async function running(page: Page, map: string) {
  const feed = feedOf(page);
  const field = feed.locator("[data-field]");
  await expect(field).toHaveAttribute("data-field", map);
  await expect(feed.locator("[data-render-state]")).toHaveAttribute("data-render-state", "running");
  await expect(field.locator("canvas")).toBeVisible();
  await expect.poll(async () => (await staged(field)).size).toBeGreaterThan(0);
  return { feed, field };
}

const enemiesOf = async (field: Locator) => [...await staged(field)].filter(([id, actor]) => id.startsWith("encounter-enemy") && actor.alpha > 0);

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  return errors;
}

/** Instante de um quadro em que a luta está cheia: o primeiro golpe depois do engajamento da segunda onda. */
function busyAt(location: SoloTrecho): number {
  const { waves, events } = soloTrechos[location] as { waves?: { presence: readonly { wave: number; engageAtMs?: number }[] };
    events: readonly { atMs: number }[] };
  const second = waves?.presence.find(({ wave }) => wave === 1)?.engageAtMs ?? 6_000;
  return events.find(({ atMs }) => atMs >= second)?.atMs ?? second;
}

for (const location of ["eldoria-outskirts", "whispering-thicket", "mist-hollow"] as const) {
  test(`${location}: o trecho de ondas acontece no mapa do local`, async ({ page }) => {
    const errors = watchErrors(page);
    const state = soloState(location);
    let at = 200;
    state.liveSceneAt = () => soloScene(location, at);
    await mockApi(page, state);
    await page.goto(`/expedicoes/${ids.warrior}`);
    const { feed, field } = await running(page, location);
    await expect(feed.getByRole("heading", { name: /^Onda 1 de 4$/ })).toBeVisible();
    await page.waitForTimeout(900);
    await shot(page, `20-${location}-entrada`);
    at = busyAt(location);
    await expect.poll(async () => (await enemiesOf(field)).length).toBeGreaterThan(0);
    await page.waitForTimeout(2_200);
    await shot(page, `21-${location}-luta`);
    const hero = (await staged(field)).get(ids.warrior);
    if (!hero) throw new Error("Herói ausente.");
    const place = await screenPoint(field, hero);
    const viewport = page.viewportSize() ?? { width: 0, height: 0 };
    expect(place.x).toBeGreaterThan(0);
    expect(place.x).toBeLessThan(viewport.width);
    await expectNoHorizontalOverflow(page);
    expect(errors).toEqual([]);
  });
}

test("a Clareira mostra o chefe grande inteiro na vista, com nome e barra", async ({ page }) => {
  const errors = watchErrors(page);
  const state = soloState("hollow-oak-clearing");
  state.liveSceneAt = () => soloScene("hollow-oak-clearing", 12_000);
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  const { feed, field } = await running(page, "hollow-oak-clearing");
  await expect(feed.getByRole("heading", { name: "Guardião do Carvalho Oco" })).toBeVisible();
  await page.waitForTimeout(2_000);
  await shot(page, "22-clareira-chefe");
  const [[, boss] = []] = await enemiesOf(field);
  if (!boss) throw new Error("Chefe ausente.");
  expect(boss.name && boss.bar).toBe(true);
  const place = await screenPoint(field, boss);
  const viewport = page.viewportSize() ?? { width: 0, height: 0 };
  // Metade da arte do chefe de cada lado dos pés.
  expect(place.x - 55 * place.scale).toBeGreaterThanOrEqual(0);
  expect(place.x + 55 * place.scale).toBeLessThanOrEqual(viewport.width);
  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test("em janela larga e baixa, as habilidades do chefe não ficam sob os botões da câmera", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop-1440", "O tamanho da janela é definido aqui.");
  await page.setViewportSize({ width: 1_470, height: 712 });
  const state = soloState("hollow-oak-clearing");
  const startedAt = Date.now();
  state.liveSceneAt = () => soloScene("hollow-oak-clearing", 6_000 + Date.now() - startedAt);
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  await running(page, "hollow-oak-clearing");
  const seen = await page.evaluate(async () => {
    let most = 0, covered = 0;
    for (let sample = 0; sample < 80; sample++) {
      const controls = document.querySelector(".stage-controls")?.getBoundingClientRect();
      const captions = [...document.querySelectorAll(".skills li")].map(item => item.getBoundingClientRect());
      most = Math.max(most, captions.length);
      if (controls && captions.some(box => box.right > controls.left && box.left < controls.right
        && box.bottom > controls.top && box.top < controls.bottom)) covered++;
      await new Promise(done => setTimeout(done, 100));
    }
    return { most, covered };
  });
  expect(seen.most).toBeGreaterThan(1);
  expect(seen.covered).toBe(0);
});

test("Covil: o trio luta em formação, os atacantes ficam junto de quem atacam e o cartão conta salas e ondas", async ({ page }) => {
  const errors = watchErrors(page);
  const state = dungeonState();
  let at = 100;
  state.liveSceneAt = () => roomScene(0, at);
  await mockApi(page, state);
  await page.goto(`/dungeons/${state.activities[0]?.id}`);
  const { feed, field } = await running(page, "fang-den");
  await expect(feed.getByText("Sala 1 de 4")).toBeVisible();
  await expect(feed.getByRole("heading", { name: "Onda 1 de 2" })).toBeVisible();
  await expect(feed.getByText("3 inimigos em campo")).toBeVisible();
  await page.waitForTimeout(1_200);
  await shot(page, "30-covil-sala1-entrada");
  at = 8_600;
  await expect(feed.getByRole("heading", { name: "Onda 2 de 2" })).toBeVisible();
  await page.waitForTimeout(2_000);
  await shot(page, "31-covil-sala1-luta");
  const actors = await staged(field);
  const [front, middle, rear] = [ids.warrior, ids.mage, thirdHeroId].map((id) => actors.get(id));
  if (!front || !middle || !rear) throw new Error("Trio ausente.");
  const enemies = await enemiesOf(field);
  expect(enemies.length).toBeGreaterThan(0);
  const viewport = page.viewportSize() ?? { width: 0, height: 0 };
  for (const hero of [front, middle, rear]) {
    const place = await screenPoint(field, hero);
    expect(place.x).toBeGreaterThan(0);
    expect(place.x).toBeLessThan(viewport.width);
  }
  await feed.getByRole("button", { name: "PV dos combatentes" }).click();
  await expect(feed.locator(".battle-stats > span").first()).toContainText("Guerreiro");
  await expect(feed.locator(".battle-stats")).toContainText("Mago");
  await expect(feed.locator(".battle-stats")).toContainText("Clérigo");
  await shot(page, "32-covil-pv");
  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test("Covil: entre as salas o trio caminha pela passagem, sem saltar, até a sala do chefe e de volta", async ({ page }) => {
  test.slow();
  const errors = watchErrors(page);
  const state = dungeonState();
  let scene = () => roomScene(0, 9_000);
  state.liveSceneAt = () => scene();
  await mockApi(page, state);
  await page.goto(`/dungeons/${state.activities[0]?.id}`);
  const { feed, field } = await running(page, "fang-den");
  await page.waitForTimeout(600);
  const inFirst = (await staged(field)).get(ids.warrior);
  if (!inFirst) throw new Error("Herói ausente.");

  scene = () => ({ phase: "searching", remainingMs: 800, stage: { index: 1, total: 4 } });
  // A posição é amostrada a cada quadro: o trio anda, não salta.
  const steps = await field.evaluate((element, hero) => new Promise<number[]>((resolve) => {
    const read = () => {
      const found = (element.getAttribute("data-actors") ?? "").split(";").find((entry) => entry.startsWith(`${hero}#`));
      return (found?.split(":")[1] ?? "0,0").split(",").map(Number) as [number, number];
    };
    let [x, y] = read();
    const jumps: number[] = [];
    const sample = () => {
      const [nx, ny] = read();
      jumps.push(Math.hypot(nx - x, ny - y));
      [x, y] = [nx, ny];
      if (jumps.length < 150) requestAnimationFrame(sample);
      else resolve(jumps);
    };
    requestAnimationFrame(sample);
  }), ids.warrior);
  await shot(page, "33-covil-passagem");
  expect(Math.max(...steps)).toBeLessThan(40);
  const walking = (await staged(field)).get(ids.warrior);
  expect((walking?.x ?? 0) - inFirst.x).toBeGreaterThan(60);
  await expect(feed.getByText("Sala 2 de 4")).toBeVisible();

  let start = 0;
  scene = () => {
    if (!start) start = Date.now();
    return roomScene(1, Date.now() - start);
  };
  await expect(feed.getByRole("heading", { name: "Onda 1 de 2" })).toBeVisible();
  await page.waitForTimeout(6_000);
  await shot(page, "34-covil-sala2");

  scene = () => roomScene(2, 9_500);
  await expect(feed.getByText("Sala 3 de 4")).toBeVisible();
  await page.waitForTimeout(4_000);
  await shot(page, "35-covil-sala3");

  scene = () => roomScene(3, 9_000);
  await expect(feed.getByText("Sala 4 de 4 · Chefe")).toBeVisible();
  await page.waitForTimeout(5_000);
  await shot(page, "36-covil-chefe");
  const boss = dungeonRooms[3]?.combatants.find((fighter) => fighter.monsterId === "ancient-tusk")?.id ?? "";
  expect((await staged(field)).get(boss)?.alpha).toBeGreaterThan(0);

  scene = () => roomScene(3, 60_000);
  await expect(feed.getByRole("heading", { name: "Dungeon concluída" })).toBeVisible();
  await page.waitForTimeout(1_200);
  await shot(page, "37-covil-concluido");
  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test("replay de uma sala do Covil usa o mapa e conta os derrotados", async ({ page }) => {
  const errors = watchErrors(page);
  const state = dungeonState();
  const run = state.activities[0];
  if (!run) throw new Error("Sem run.");
  state.replay = roomReplay(2, run.id);
  await mockApi(page, state);
  await page.goto(`/dungeons/${run.id}/combate`);
  const field = page.locator("[data-field]");
  await expect(field).toHaveAttribute("data-field", "fang-den");
  await expect(page.locator("[data-render-state]")).toHaveAttribute("data-render-state", "running");
  await page.getByRole("button", { name: "Reproduzir" }).click();
  await page.getByRole("radio", { name: "2x" }).check({ force: true });
  await page.waitForTimeout(4_500);
  await shot(page, "38-covil-replay");
  await page.getByRole("button", { name: "Ir ao resultado" }).click();
  await expect(page.getByText("Inimigos derrotados: 6")).toBeVisible();
  await shot(page, "39-covil-replay-resultado");
  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test("replay do chefe da Clareira usa o mapa", async ({ page }) => {
  const state = soloState("hollow-oak-clearing");
  const run = state.activities[0];
  if (!run) throw new Error("Sem expedição.");
  state.replay = soloReplay("hollow-oak-clearing", run.id);
  await mockApi(page, state);
  await page.goto(`/equipe/${ids.warrior}/combate/${run.id}`);
  await expect(page.locator("[data-field]")).toHaveAttribute("data-field", "hollow-oak-clearing");
  await page.getByRole("button", { name: "Reproduzir" }).click();
  await page.getByRole("radio", { name: "2x" }).check({ force: true });
  await page.waitForTimeout(3_000);
  await shot(page, "23-clareira-replay");
  await expectNoHorizontalOverflow(page);
});

for (const location of ["eldoria-outskirts", "whispering-thicket", "mist-hollow", "hollow-oak-clearing", "fang-den"] as const) {
  test(`modo simplificado de ${location} desenha o chão e os objetos do mapa`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("medieval-rpg.replay-simplified", "1"));
    const dungeon = location === "fang-den";
    const state = dungeon ? dungeonState() : soloState(location);
    state.liveSceneAt = () => dungeon ? roomScene(1, 9_000) : soloScene(location, 9_000);
    await mockApi(page, state);
    await page.goto(dungeon ? `/dungeons/${state.activities[0]?.id}` : `/expedicoes/${ids.warrior}`);
    const still = page.locator(`[data-field-still='${location}']`);
    await expect(still).toHaveAttribute("data-drawn", "true");
    if (dungeon) await expect(still).toHaveAttribute("data-still-room", "1");
    await expect(page.locator(".combat-frame [data-field]")).toHaveCount(0);
    await shot(page, `40-simplificado-${location}`);
    await expectNoHorizontalOverflow(page);
  });
}

test("o código de um mapa só é baixado quando o local aparece", async ({ page }) => {
  const chunks: string[] = [];
  page.on("request", (request) => { if (request.resourceType() === "script") chunks.push(new URL(request.url()).pathname); });
  const state = soloState("mist-hollow");
  state.liveSceneAt = () => soloScene("mist-hollow", 5_000);
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  await running(page, "mist-hollow");
  expect(chunks.some((path) => path.includes("/mist-hollow-"))).toBe(true);
  for (const other of ["green-fields-", "fang-den-", "eldoria-outskirts-", "whispering-thicket-", "hollow-oak-clearing-"]) {
    expect(chunks.filter((path) => path.includes(`/${other}`))).toEqual([]);
  }
});
