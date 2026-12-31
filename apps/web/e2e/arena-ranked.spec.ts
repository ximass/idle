import { type RankedArenaOverview, type RankedMatch, rankedReplay, startRankedRequest } from "@medieval-rpg/contracts";
import { expect, type Page, test } from "@playwright/test";
import { capture, expectNoHorizontalOverflow } from "./helpers";
import { arenaRules, ids, mockApi, populatedState, sampleTrainingReplay } from "./mock-api";

const clericId = "019ac9f0-0000-7000-8000-000000000014";
const matchId = "019ad200-0000-7000-8000-000000000101";
const formation = { front: ids.warrior, middle: ids.mage, rear: clericId };
const opponent = { front: "archer", middle: "rogue", rear: "paladin" } as const;
const initial: RankedArenaOverview = {
  rating: 1500, peakRating: 1500, remainingAttempts: 12, maxAttempts: 12, nextAttemptInMs: null,
  wins: 0, losses: 0, draws: 0, pendingMatchId: null,
};

async function enableRanked(page: Page) {
  const state = populatedState();
  const [warrior] = state.characters;
  if (!warrior) throw new Error("Personagem de referência ausente.");
  state.characters.push({ ...warrior, id: clericId, classId: "cleric", slot: 3, level: 5 });
  await mockApi(page, state);
  await page.route((url) => url.pathname === "/api/arena", (route) => route.fulfill({
    json: { configuration: { formation, revision: 1 }, rules: arenaRules, trainingAvailableInMs: 0, rankedEnabled: true },
  }));
  return state;
}

test("busca adversário, preserva a tentativa sem par e mostra Elo e replay após a luta", async ({ page }) => {
  const state = await enableRanked(page);
  const match: Extract<RankedMatch, { status: "completed" }> = {
    status: "completed", side: "offense", createdAt: "2026-12-01T18:00:00.000Z",
    id: matchId, rulesVersion: "pvp-ranked-0.1.0-experimental.1", opponent,
    ratingBefore: 1500, ratingAfter: 1516, durationMs: 0, outcome: "victory",
  };
  const { combatants, events, durationMs } = sampleTrainingReplay({
    ...match, formation, opponent: { kind: "reference", composition: opponent, level: 4 },
  }, state.characters);
  const replay = rankedReplay.parse({ ...match, durationMs, combatants, events });
  let firstKey: string | undefined;
  let played = false;

  await page.route((url) => url.pathname === "/api/arena/ranked", (route) => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({
      json: played ? { ...initial, rating: 1516, peakRating: 1516, remainingAttempts: 11, wins: 1, nextAttemptInMs: 7_200_000 } : initial,
    });
    expect(startRankedRequest.parse(request.postDataJSON())).toEqual({});
    const key = request.headers()["idempotency-key"];
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
    if (firstKey === undefined) {
      firstKey = key;
      return route.fulfill({ status: 409, json: { statusCode: 409, message: "Nenhum adversário elegível agora. Sua tentativa continua disponível." } });
    }
    expect(key).toBe(firstKey);
    played = true;
    return route.fulfill({ status: 201, json: match });
  });
  await page.route("**/api/arena/ranked/history", (route) => route.fulfill({ json: played ? [match] : [] }));
  await page.route(`**/api/arena/ranked/${matchId}/replay`, (route) => route.fulfill({ json: replay }));
  await page.goto("/arena");
  await page.getByRole("navigation", { name: "Área da arena" }).getByRole("button", { name: "Ranqueada", exact: true }).click();
  const ranked = page.getByRole("region", { name: "Arena ranqueada" });
  const search = ranked.getByRole("button", { name: "Buscar adversário" });
  await expect(ranked.getByText("12 / 12")).toBeVisible();
  await search.click();
  await expect(ranked.getByRole("alert")).toContainText("Nenhum adversário elegível agora");
  await expect(ranked.getByText("12 / 12")).toBeVisible();

  await search.click();
  await expect(ranked.getByText("11 / 12")).toBeVisible();
  await expect(ranked.getByText("1516", { exact: true })).toBeVisible();
  await expect(ranked.getByRole("listitem")).toContainText("Vitória · +16 Elo");
  await expectNoHorizontalOverflow(page);
  await ranked.scrollIntoViewIfNeeded();
  await capture(page, "35-arena-ranqueada");
  expect(await page.locator("[data-panel-scroll]").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(2);
  await ranked.getByRole("link", { name: "Ver combate" }).click();
  await expect(page.getByRole("heading", { name: "Partida ranqueada", level: 2 })).toBeVisible();
  await expect(page).toHaveTitle("Replay | RPG Idle Medieval");
  await expect(page.getByText(/Ataque · Elo 1500 → 1516/)).toBeVisible();
  await page.getByLabel("Modo simplificado").check();
  await expect(page.getByText("Arqueiro caiu.")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "36-arena-ranqueada-replay");
});

test("o treino avisa que a formação a salvar também é a da ranqueada", async ({ page }) => {
  await enableRanked(page);
  await page.route("**/api/arena/ranked", (route) => route.fulfill({ json: initial }));
  await page.route("**/api/arena/ranked/history", (route) => route.fulfill({ json: [] }));
  await page.goto("/arena");
  const area = page.getByRole("navigation", { name: "Área da arena" });
  await area.getByRole("button", { name: "Treino", exact: true }).click();
  const training = page.getByRole("region", { name: "Treinar contra trio de referência" });
  await expect(training.getByRole("button", { name: "Treinar", exact: true })).toBeEnabled();
  await area.getByRole("button", { name: "Formação", exact: true }).click();
  await page.getByRole("group", { name: "Posições do trio da arena" }).getByLabel("Linha frontal").selectOption(clericId);
  await area.getByRole("button", { name: "Treino", exact: true }).click();
  await expect(training.getByRole("status")).toHaveText("Será salva: Clérigo, Mago, Guerreiro, também na ranqueada.");
  await expect(training.getByRole("button", { name: "Salvar e treinar" })).toBeEnabled();
  await expectNoHorizontalOverflow(page);
  await capture(page, "37-arena-salvar-e-treinar-ranqueada");
  expect(await page.locator("[data-panel-scroll]").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(2);
});

test("uma defesa pendente impede outro confronto", async ({ page }) => {
  await enableRanked(page);
  await page.route("**/api/arena/ranked", (route) => route.fulfill({ json: { ...initial, pendingMatchId: matchId } }));
  await page.route("**/api/arena/ranked/history", (route) => route.fulfill({
    json: [{ status: "pending", side: "defense", createdAt: "2026-12-01T18:00:00.000Z", id: matchId }],
  }));
  await page.goto("/arena");
  await page.getByRole("navigation", { name: "Área da arena" }).getByRole("button", { name: "Ranqueada", exact: true }).click();
  const ranked = page.getByRole("region", { name: "Arena ranqueada" });
  await expect(ranked.getByRole("status")).toContainText("Partida em andamento");
  await expect(ranked.getByRole("button", { name: "Buscar adversário" })).toBeDisabled();
  await expect(ranked.getByRole("listitem")).toContainText("Defesa");
  await expectNoHorizontalOverflow(page);
});
