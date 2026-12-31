import { arenaConfigurationRequest, startTrainingRequest } from "@medieval-rpg/contracts";
import { expect, type Page, test } from "@playwright/test";
import { capture, expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState } from "./mock-api";

const clericId = "019ac9f0-0000-7000-8000-000000000014";

async function openArena(page: Page): Promise<void> {
  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Arena" }).click();
  await expect(page.getByRole("heading", { name: "Arena", level: 1 })).toBeVisible();
}

test("salva o trio da arena, treina contra a referência e reproduz o combate", async ({ page }) => {
  const state = populatedState();
  const [warrior] = state.characters;
  if (!warrior) throw new Error("Personagem de referência ausente.");
  state.characters.push({ ...warrior, id: clericId, classId: "cleric", slot: 3, level: 5 });
  await mockApi(page, state);
  await page.goto("/");
  await openArena(page);
  await expect(page).toHaveTitle("Arena | RPG Idle Medieval");

  const area = page.getByRole("navigation", { name: "Área da arena" });
  const formation = page.getByRole("group", { name: "Posições do trio da arena" });
  const train = page.getByRole("button", { name: "Treinar", exact: true });
  await expect(formation.locator(".slot-front [data-layer='warrior']")).toBeVisible();
  await expect(formation.locator(".slot-middle [data-layer='mage']")).toBeVisible();
  await expect(formation.locator(".slot-rear [data-layer='cleric']")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "30-arena-tabuleiro");
  expect(await page.locator("[data-panel-scroll]").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(2);
  await area.getByRole("button", { name: "Treino", exact: true }).click();
  await expect(page.getByText("Será salva: Guerreiro, Mago, Clérigo.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar e treinar" })).toBeEnabled();
  await expect(train).toHaveCount(0);
  await area.getByRole("button", { name: "Formação", exact: true }).click();
  await formation.getByLabel("Linha frontal").selectOption(clericId);
  await expect(formation.getByLabel("Retaguarda")).toHaveValue(ids.warrior);
  await expect(formation.locator(".slot-front [data-layer='cleric']")).toBeVisible();
  await expect(formation.locator(".slot-rear [data-layer='warrior']")).toBeVisible();
  await expect(formation.getByRole("link", { name: "Build PvP de Clérigo" }))
    .toHaveAttribute("href", `/equipe/${clericId}?aba=habilidades`);

  const save = page.waitForRequest((request) => request.url().endsWith("/arena/configuration") && request.method() === "PUT");
  await page.getByRole("button", { name: "Salvar formação" }).click();
  expect(arenaConfigurationRequest.parse((await save).postDataJSON())).toEqual({
    formation: { front: clericId, middle: ids.mage, rear: ids.warrior }, revision: 0,
  });
  await expect(page.getByText("Formação salva.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar formação" })).toBeDisabled();

  await area.getByRole("button", { name: "Treino", exact: true }).click();
  const opponent = page.getByRole("group", { name: "Trio adversário" });
  await expect(opponent.getByLabel("Nível dos adversários")).toHaveValue("4");
  await opponent.getByLabel("Linha frontal").selectOption("archer");
  await expect(opponent.getByLabel("Retaguarda")).toHaveValue("paladin");
  await expect(opponent.locator(".slot-front [data-layer='archer']")).toBeVisible();
  await opponent.getByLabel("Nível dos adversários").fill("0");
  await expect(page.getByText("Informe um nível válido.")).toBeVisible();
  await expect(train).toBeDisabled();
  await opponent.getByLabel("Nível dos adversários").fill("6");
  await expectNoHorizontalOverflow(page);
  await capture(page, "30-arena-formacao");
  expect(await page.locator("[data-panel-scroll]").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(2);

  const started = page.waitForRequest((request) => request.url().endsWith("/arena/training") && request.method() === "POST");
  await train.click();
  const request = await started;
  expect(request.headers()["idempotency-key"]).toMatch(/^[0-9a-f-]{36}$/);
  expect(startTrainingRequest.parse(request.postDataJSON())).toEqual({
    opponent: { kind: "reference", composition: { front: "archer", middle: "rogue", rear: "paladin" }, level: 6 },
  });
  const result = page.locator(".result");
  await expect(result.getByText("Vitória")).toBeVisible();
  await expect(result).toContainText("Contra Arqueiro, Ladino, Paladino, nível 6");
  await area.getByRole("button", { name: "Treino", exact: true }).click();
  await expect(page.getByText(/Próximo treino em \d+ s\./)).toBeVisible();
  await expect(train).toBeDisabled();
  await area.getByRole("button", { name: "Histórico", exact: true }).click();
  const history = page.getByRole("region", { name: "Treinos recentes" });
  await expect(history.getByRole("listitem")).toHaveCount(1);
  await expectNoHorizontalOverflow(page);
  await capture(page, "31-arena-treino");

  await result.getByRole("link", { name: "Ver combate" }).click();
  await expect(page.getByRole("heading", { name: "Treino contra trio de referência" })).toBeVisible();
  await expect(page).toHaveTitle("Treino | RPG Idle Medieval");
  await expect(page.locator("[data-render-state]")).toHaveAttribute("data-render-state", /running|paused/);
  await expectNoHorizontalOverflow(page);
  await capture(page, "32-arena-replay");
  await page.getByLabel("Modo simplificado").check();
  await expect(page.getByRole("heading", { name: "Vitória" })).toBeVisible();
  await expect(page.getByText("Arqueiro de referência caiu.")).toBeVisible();
  await expect(page.getByText("Clérigo: 284 / 320 de vida")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.getByLabel("Modo simplificado").uncheck();
  await page.getByRole("link", { name: "Voltar à arena" }).click();
  await area.getByRole("button", { name: "Histórico", exact: true }).click();
  await expect(page.getByRole("region", { name: "Treinos recentes" }).getByRole("listitem")).toHaveCount(1);
});

test("salva a formação e treina no mesmo botão, sem treinar quando o salvamento falha", async ({ page }) => {
  const state = populatedState();
  const [warrior] = state.characters;
  if (!warrior) throw new Error("Personagem de referência ausente.");
  state.characters.push({ ...warrior, id: clericId, classId: "cleric", slot: 3, level: 5 });
  await mockApi(page, state);
  let fail = true;
  await page.route("**/api/arena/configuration", (route) => fail
    ? route.fulfill({ status: 409, json: { statusCode: 409, message: "A formação da arena foi atualizada." } })
    : route.fallback());
  const calls: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/arena") && request.method() !== "GET") calls.push(`${request.method()} ${path}`);
  });
  await page.goto("/arena");
  await page.getByRole("navigation", { name: "Área da arena" }).getByRole("button", { name: "Treino", exact: true }).click();
  const training = page.getByRole("region", { name: "Treinar contra trio de referência" });
  const submit = training.getByRole("button", { name: "Salvar e treinar" });

  await submit.click();
  await expect(training.getByRole("alert")).toContainText("A formação da arena foi atualizada.");
  expect(calls).toEqual(["PUT /api/arena/configuration"]);
  await expect(submit).toBeEnabled();
  await expectNoHorizontalOverflow(page);
  await capture(page, "34-arena-salvar-e-treinar");
  expect(await page.locator("[data-panel-scroll]").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(2);

  fail = false;
  await submit.click();
  await expect(page.locator(".result").getByText("Vitória")).toBeVisible();
  expect(calls.slice(1)).toEqual(["PUT /api/arena/configuration", "POST /api/arena/training"]);
  expect(state.arena?.configuration?.formation).toEqual({ front: ids.warrior, middle: ids.mage, rear: clericId });
});

test("pede três personagens antes de montar o trio da arena", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/arena");
  await expect(page.getByRole("heading", { name: "A arena pede um trio" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Recrutar personagem" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "33-arena-sem-trio");
});

test("treino removido do histórico mostra aviso", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/arena/treinos/019ad200-0000-7000-8000-000000000099");
  await expect(page.getByRole("heading", { name: "Treino indisponível" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Arena", exact: true })).toHaveAttribute("aria-current", "page");
  await expectNoHorizontalOverflow(page);
});
