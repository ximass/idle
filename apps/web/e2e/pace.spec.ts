import { expect, type Page, test } from "@playwright/test";
import { expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState, runningActivity } from "./mock-api";

// Capturas de revisão: FIELD_SHOTS=<pasta>.
const shots = process.env.FIELD_SHOTS;

async function shot(page: Page, name: string): Promise<void> {
  if (shots) await page.screenshot({ path: `${shots}/${test.info().project.name}-${name}.png`, animations: "disabled" });
}

const radio = (page: Page, name: "Cauteloso" | "Normal" | "Agressivo") => page.getByRole("radio", { name: new RegExp(`^${name}`) });
/** O rótulo é o alvo de toque; o rádio em si fica só para teclado e leitores de tela. */
const segment = (page: Page, name: string) => page.locator("label.pace", { hasText: name });
const startRequest = (page: Page) =>
  page.waitForRequest((request) => request.url().endsWith("/activities") && request.method() === "POST");

const finished = (characterId: string, pace: "cautious" | "normal" | "aggressive") => ({
  ...runningActivity(characterId, 60_000), pace, finishedAt: new Date().toISOString(), endReason: "death" as const,
});

/** Estado com o Guerreiro num nível dado. */
function stateAt(level: number) {
  const state = populatedState();
  state.characters = state.characters.map((character) => character.id === ids.warrior ? { ...character, level } : character);
  return state;
}

test("três ritmos, com o Normal marcado e o bloqueado à vista; a escolha é enviada e lembrada", async ({ page }) => {
  const state = stateAt(4);
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  await expect(page.getByRole("radio")).toHaveCount(3);
  await expect(radio(page, "Normal")).toBeChecked();
  await expect(radio(page, "Agressivo")).toBeDisabled();
  await expect(segment(page, "Agressivo")).toContainText("Nível 7");
  await expect(radio(page, "Cauteloso")).toHaveAccessibleDescription(/Cauteloso: menos inimigos/);
  for (const name of ["Cauteloso", "Normal", "Agressivo"]) {
    const box = await segment(page, name).boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
  }
  // Teclado: as setas trocam o ritmo dentro do grupo.
  await radio(page, "Normal").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(radio(page, "Cauteloso")).toBeChecked();
  await segment(page, "Cauteloso").scrollIntoViewIfNeeded();
  await shot(page, "50-ritmo-formulario");
  await expectNoHorizontalOverflow(page);

  const request = startRequest(page);
  await page.getByRole("button", { name: "Iniciar atividade" }).click();
  expect((await request).postDataJSON()).toMatchObject({ locationId: "green-fields", pace: "cautious" });
  await expect(page.getByRole("region", { name: "Campos Verdes" })).toContainText("Em expedição · Cauteloso");
  await shot(page, "51-ritmo-em-expedicao");
  await page.getByRole("button", { name: "Detalhes" }).click();
  await expect(page.getByRole("dialog", { name: "Detalhes e resultado" })).toContainText("Ritmo: Cauteloso.");

  // Encerrada: o resumo diz o ritmo, e o formulário volta com ele marcado.
  state.activities = [finished(ids.warrior, "cautious")];
  await page.reload();
  await expect(page.getByText("Ritmo: Cauteloso.")).toBeVisible();
  await expect(page.getByTestId("restart-card")).toContainText("ritmo Cauteloso");
  await shot(page, "52-ritmo-encerrada");
  await page.getByRole("button", { name: "Alterar configuração" }).click();
  await expect(radio(page, "Cauteloso")).toBeChecked();
  await expectNoHorizontalOverflow(page);
});

test("o reinício num clique repete o ritmo, que o servidor não deduz sozinho", async ({ page }) => {
  const state = stateAt(10);
  state.activities = [finished(ids.warrior, "aggressive")];
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  await expect(page.getByTestId("restart-card")).toContainText("ritmo Agressivo");
  const request = startRequest(page);
  await page.getByRole("button", { name: "Reiniciar expedição", exact: true }).click();
  expect((await request).postDataJSON()).toMatchObject({ pace: "aggressive" });
});

test("ritmo lembrado que o nível não permite volta ao Normal e avisa", async ({ page }) => {
  const state = stateAt(4);
  state.activities = [finished(ids.warrior, "aggressive")];
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  const card = page.getByTestId("restart-card");
  await expect(card).toContainText("ritmo Normal");
  await expect(card).toContainText("O ritmo Agressivo exige o nível 7 aqui: a expedição sai no Normal.");
  await shot(page, "53-ritmo-volta-ao-normal");
  const request = startRequest(page);
  await page.getByRole("button", { name: "Reiniciar expedição de Guerreiro" }).click();
  expect((await request).postDataJSON()).toMatchObject({ pace: "normal" });
  await expect(page.getByText("a expedição sai no Normal").first()).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("o chefe sozinho não tem ritmo", async ({ page }) => {
  const state = stateAt(24);
  await mockApi(page, state);
  await page.goto(`/expedicoes/${ids.warrior}`);
  await expect(page.getByRole("radio")).toHaveCount(3);
  await page.getByLabel("Destino", { exact: true }).selectOption("hollow-oak-clearing");
  await expect(page.getByRole("radio")).toHaveCount(0);
  const request = startRequest(page);
  await page.getByRole("button", { name: "Iniciar atividade" }).click();
  expect((await request).postDataJSON()).not.toHaveProperty("pace");
});

test("o reinício coletivo leva o ritmo de cada herói", async ({ page }) => {
  const state = stateAt(10);
  state.activities = [finished(ids.warrior, "aggressive"), finished(ids.mage, "cautious")];
  await mockApi(page, state);
  const sent: { characterId: string; pace?: string }[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/activities") && request.method() === "POST") sent.push(request.postDataJSON());
  });
  await page.goto("/expedicoes");
  await page.getByRole("button", { name: "Iniciar atividades livres" }).click();
  const dialog = page.getByRole("dialog", { name: "Iniciar atividades livres" });
  await expect(dialog).toContainText("ritmo Agressivo");
  await expect(dialog).toContainText("ritmo Cauteloso");
  await shot(page, "54-ritmo-coletivo");
  await dialog.getByRole("button", { name: "Iniciar 2 atividades" }).click();
  await expect.poll(() => sent.map(({ characterId, pace }) => [characterId, pace]))
    .toEqual([[ids.warrior, "aggressive"], [ids.mage, "cautious"]]);
  await expectNoHorizontalOverflow(page);
});
