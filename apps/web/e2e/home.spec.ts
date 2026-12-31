import { type Activity, activity, combatPosition } from "@medieval-rpg/contracts";
import { expect, type Page, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow } from "./helpers";
import { emptyResult, emptyState, ids, type MockState, mockApi, populatedState, runningActivity, sampleResult } from "./mock-api";

const rogueId = "019ac9f0-0000-7000-8000-000000000031";
const potion = "minor-health-potion";

const finished = (characterId: string): Activity => ({
  ...runningActivity(characterId, 3_600_000, sampleResult), finishedAt: new Date().toISOString(), endReason: "offline-limit",
});

/** Conta com três heróis (o primeiro é o Paladino) e a última atividade de cada um encerrada. */
function trioState(): MockState {
  const state = populatedState();
  const [first, second] = state.characters;
  if (!first || !second) throw new Error("Heróis de referência ausentes.");
  state.characters = [{ ...first, classId: "paladin" }, second, { ...first, id: rogueId, classId: "rogue", slot: 3 }];
  state.activities = [ids.warrior, ids.mage, rogueId].map(finished);
  return state;
}

/** A chama visível não cobre a arte de nenhum herói e fica apoiada na linha dos pés. */
async function expectFireClear(page: Page): Promise<void> {
  const { fire, heroes } = await page.evaluate(async () => {
    const flame = document.querySelector(".scene-actors .campfire i");
    if (!flame) throw new Error("Fogueira ausente.");
    const images = [...document.querySelectorAll<HTMLImageElement>(".scene-actors .sprite img")];
    await Promise.all(images.map((image) => image.decode()));
    // A animação muda a altura da chama; a medida usa a caixa sem a transformação.
    (flame as HTMLElement).style.animation = "none";
    const box = flame.getBoundingClientRect();
    return {
      fire: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
      heroes: [...document.querySelectorAll(".scene-actors .sprite")].map((sprite) => {
        const art = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
        for (const image of sprite.querySelectorAll("img")) {
          const canvas = document.createElement("canvas");
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          const context = canvas.getContext("2d");
          if (!context) throw new Error("Canvas indisponível.");
          context.drawImage(image, 0, 0);
          const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
          const rect = image.getBoundingClientRect();
          const width = rect.width / canvas.width;
          const height = rect.height / canvas.height;
          for (let index = 0; index < canvas.width * canvas.height; index++) {
            if ((data[index * 4 + 3] ?? 0) < 32) continue;
            const x = rect.left + (index % canvas.width) * width;
            const y = rect.top + Math.floor(index / canvas.width) * height;
            art.left = Math.min(art.left, x);
            art.right = Math.max(art.right, x + width);
            art.top = Math.min(art.top, y);
            art.bottom = Math.max(art.bottom, y + height);
          }
        }
        return art;
      }),
    };
  });
  expect(heroes.length).toBeGreaterThan(0);
  for (const hero of heroes) {
    expect(fire.right <= hero.left || fire.left >= hero.right, `chama ${fire.left}-${fire.right}, herói ${hero.left}-${hero.right}`).toBe(true);
    expect(Math.abs(fire.bottom - hero.bottom)).toBeLessThanOrEqual(4);
  }
}

/** Corpos dos pedidos de início de atividade solo enviados pela página. */
function watchStarts(page: Page): unknown[] {
  const starts: unknown[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/activities") starts.push(request.postDataJSON());
  });
  return starts;
}

test("tutorial: conta nova começa pelo recrutamento", async ({ page }) => {
  await mockApi(page, emptyState());
  await page.goto("/");
  const guide = page.getByRole("region", { name: "Primeiros passos" });
  await expect(page.getByRole("region", { name: "Sua equipe agora" }).getByRole("button", { name: "Recrutar personagem" })).toBeInViewport();
  await expect(guide.getByRole("progressbar", { name: "Progresso do guia" })).toHaveAttribute("aria-valuenow", "0");
  await expect(guide.getByText("0 de 7")).toBeVisible();
  const current = guide.locator('[aria-current="step"]');
  await expect(current).toContainText("Recrute seu primeiro personagem");
  await expect(guide.getByRole("listitem")).toHaveCount(7);
  await expectNoHorizontalOverflow(page);
  await capture(page, "50-tutorial-inicio");

  await current.getByRole("button", { name: "Recrutar personagem" }).click();
  await expectAdaptiveDialog(page, page.getByRole("dialog", { name: "Recrutar personagem" }));
});

test("tutorial: progresso derivado da conta, próximo passo e ocultação", async ({ page }) => {
  const state = populatedState();
  state.activities = [runningActivity(ids.mage, 60_000)];
  await mockApi(page, state);
  await page.goto("/");
  const guide = page.getByRole("region", { name: "Primeiros passos" });
  const tutorial = page.locator("summary").filter({ hasText: "Primeiros passos" });
  await expect(guide).toBeHidden();
  const battle = page.getByRole("link", { name: "Ver batalha" });
  await expect(battle).toBeInViewport();
  await expect(battle).toHaveAttribute("href", `/expedicoes/${ids.mage}#campo-de-batalha`);
  await tutorial.click();
  await expect(guide.getByText("2 de 7")).toBeVisible();
  await expect(guide.getByRole("listitem").filter({ hasText: "Envie-o a uma expedição (concluído)" })).toBeVisible();
  const current = guide.locator('[aria-current="step"]');
  await expect(current).toContainText("Distribua pontos de atributo");
  await expect(current).toContainText("Guerreiro tem pontos livres");
  const team = page.getByRole("region", { name: "Sua equipe agora" });
  await expect(team.getByRole("link", { name: /Mago, nível 3/ })).toContainText("Campos Verdes");
  await expectNoHorizontalOverflow(page);
  await capture(page, "51-tutorial-progresso");

  await guide.getByRole("button", { name: "Ocultar guia" }).click();
  await expect(guide).toBeHidden();
  await page.reload();
  await expect(team).toBeVisible();
  await expect(page.getByRole("region", { name: "Primeiros passos" })).toBeHidden();
  await capture(page, "52-inicio-sem-guia");
  await page.getByRole("button", { name: "Mostrar primeiros passos" }).click();
  await tutorial.click();
  await expect(guide).toBeVisible();

  await current.getByRole("link", { name: "Distribuir pontos" }).click();
  await expect(page).toHaveURL(new RegExp(`/equipe/${ids.warrior}\\?aba=atributos$`));
  await page.getByRole("button", { name: "Adicionar ponto em Força" }).click();
  await page.getByRole("button", { name: "Aplicar 1 ponto" }).click();
  await expect(page.getByRole("button", { name: /Aplicar/ })).toHaveCount(0);
  await page.getByRole("navigation", { name: "Principal" }).filter({ visible: true }).getByRole("link", { name: "Acampamento" }).click();
  // O palco do Acampamento continua montado atrás do painel: o guia segue aberto e já reflete o ponto aplicado.
  await expect(guide.getByText("3 de 7")).toBeVisible();
  await expect(guide.locator('[aria-current="step"]')).toContainText("Aprenda uma habilidade");
});

test("acampamento: limite offline e resultado aparecem acima do diário", async ({ page }) => {
  const state = populatedState();
  state.activities = [{
    ...runningActivity(ids.warrior, 43_200_000),
    finishedAt: "2026-12-03T10:00:00.000Z",
    endReason: "offline-limit",
  }];
  await mockApi(page, state);
  await page.goto("/");
  const camp = page.getByRole("region", { name: "Sua equipe agora" });
  await expect(camp.getByText("Limite de 12 horas offline atingido", { exact: true })).toBeInViewport();
  await expect(camp.getByRole("link", { name: "Ver resultado" })).toHaveAttribute("href", `/expedicoes/${ids.warrior}`);
  // Há heróis livres sem atividade anterior: o reinício em um clique não é oferecido.
  await expect(camp.getByRole("button", { name: "Iniciar atividades livres" })).toBeVisible();
  await expect(camp.getByRole("button", { name: "Reiniciar todos" })).toHaveCount(0);
  await expect(camp.getByRole("link", { name: "Ver resultado" })).toHaveClass(/btn-primary/);
  await expect(page.getByRole("region", { name: "Missões" })).toBeHidden();
  await expectNoHorizontalOverflow(page);
  await capture(page, "53-acampamento-limite");
});

test("acampamento: Reiniciar todos é a ação principal, age em um clique e avisa a reserva reduzida", async ({ page }) => {
  const state = populatedState();
  state.activities = [finished(ids.warrior), finished(ids.mage)];
  await page.addInitScript(([key, value]) => localStorage.setItem(key ?? "", value ?? ""), [
    `medieval-rpg.last-expedition.${state.account.id}.${ids.warrior}`,
    JSON.stringify({ locationId: "green-fields", reserved: [{ itemId: potion, quantity: "10" }], potionThresholdPercent: 45 }),
  ]);
  await mockApi(page, state);
  const starts = watchStarts(page);
  await page.goto("/");
  const camp = page.getByRole("region", { name: "Sua equipe agora" });
  const restart = camp.getByRole("button", { name: "Reiniciar todos" });
  await expect(restart).toHaveClass(/btn-primary/);
  await expect(restart).toBeInViewport();
  await expect(restart).toHaveAccessibleDescription("Repete a última atividade de cada herói livre.");
  await expect(camp.getByRole("link", { name: "Ver resultado" })).toHaveClass(/btn-secondary/);
  await expect(camp.getByRole("button", { name: "Iniciar atividades livres" })).toHaveCount(0);
  // O reinício continua manual (D-288).
  expect(starts).toHaveLength(0);
  await expectNoHorizontalOverflow(page);
  await capture(page, "53-acampamento-reiniciar");

  await restart.dblclick();
  const notice = page.getByTestId("hud-notice");
  await expect(notice).toContainText("2 atividades reiniciadas.");
  await expect(notice).toContainText("Guerreiro: Reserva reduzida pelo estoque (Poção de vida menor: 6 de 10).");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(camp.getByRole("button", { name: "Reiniciar todos" })).toHaveCount(0);
  await expect(camp.getByRole("link", { name: "Ver batalha" })).toHaveClass(/btn-primary/);
  expect(starts).toHaveLength(2);
});

test("acampamento: o aviso do reinício cita quem não pôde começar", async ({ page }) => {
  const state = populatedState();
  state.activities = [finished(ids.warrior), finished(ids.mage)];
  await mockApi(page, state);
  let attempts = 0;
  await page.route((url) => url.pathname === "/api/activities", (route) => {
    if (route.request().method() === "POST" && ++attempts === 1) {
      return route.fulfill({ status: 409, json: { statusCode: 409, message: "O personagem já tem uma atividade produtiva." } });
    }
    return route.fallback();
  });
  await page.goto("/");
  await page.getByRole("region", { name: "Sua equipe agora" }).getByRole("button", { name: "Reiniciar todos" }).click();
  const notice = page.getByRole("alert").filter({ hasText: "1 atividade reiniciada." });
  await expect(notice).toContainText("Guerreiro não começou: O personagem já tem uma atividade produtiva.");
  await expectNoHorizontalOverflow(page);
});

test("acampamento: com batalha ativa, Ver batalha continua principal e o reinício fica ao lado", async ({ page }) => {
  const state = trioState();
  state.activities = [runningActivity(ids.warrior, 60_000), finished(ids.mage), finished(rogueId)];
  await mockApi(page, state);
  await page.goto("/");
  const camp = page.getByRole("region", { name: "Sua equipe agora" });
  await expect(camp.getByRole("link", { name: "Ver batalha" })).toHaveClass(/btn-primary/);
  await expect(camp.getByRole("button", { name: "Reiniciar todos" })).toHaveClass(/btn-secondary/);
  await expect(camp.getByRole("link", { name: "Ver resultado" })).toHaveCount(0);
});

test("acampamento: Reiniciar todos devolve o trio guardado à dungeon", async ({ page }) => {
  const state = trioState();
  state.trioLocation = true;
  const party = [ids.warrior, ids.mage, rogueId].map((characterId, index) => ({
    characterId, position: combatPosition.options[index], result: { ...emptyResult, clears: 1 },
  }));
  const closed = activity.parse({
    ...runningActivity(ids.warrior, 3_600_000), locationId: "fang-den", runnerId: "pve-trio:fang-den:pve-dungeon-0.1.0-experimental.1",
    expiresAt: new Date(Date.now() + 43_200_000).toISOString(), party, finishedAt: new Date().toISOString(), endReason: "stopped",
  });
  state.activities = party.map(({ characterId, result }) => ({ ...closed, characterId, result }));
  await mockApi(page, state);
  await page.goto("/");
  const trio = page.waitForRequest((request) => request.url().endsWith("/activities/trio") && request.method() === "POST");
  await page.getByRole("region", { name: "Sua equipe agora" }).getByRole("button", { name: "Reiniciar todos" }).click();
  expect((await trio).postDataJSON()).toMatchObject({
    formation: { front: ids.warrior, middle: ids.mage, rear: rogueId }, locationId: "fang-den",
  });
  await expect(page).toHaveURL(/\/dungeons\/[^/]+#campo-de-batalha$/);
});

test("acampamento: no desktop os três heróis ficam ao lado do cartão e a lista cabe sobre a dock", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1280", "Geometria do desktop.");
  await mockApi(page, trioState());
  for (const [width, height] of [[1470, 656], [1280, 800], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.locator(".camp-roster li")).toHaveCount(3);
    await page.evaluate(() => document.fonts.ready);
    const card = await page.locator(".camp-command").boundingBox();
    const dock = await page.getByRole("navigation", { name: "Principal" }).filter({ visible: true }).boundingBox();
    if (!card || !dock) throw new Error("Geometria do Acampamento indisponível.");
    const sprites = page.locator(".scene-actors .sprite");
    await expect(sprites).toHaveCount(3);
    for (const sprite of await sprites.all()) {
      const box = await sprite.boundingBox();
      if (!box) throw new Error("Sprite sem geometria.");
      expect(box.x, `${width}x${height}`).toBeGreaterThanOrEqual(card.x + card.width);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    const clipped = await page.locator(".camp-left").evaluate((element) => element.scrollHeight - element.clientHeight);
    expect(clipped, `${width}x${height}`).toBeLessThanOrEqual(1);
    expect(card.y + card.height, `${width}x${height}`).toBeLessThanOrEqual(dock.y);
    await expectFireClear(page);
    await expectNoHorizontalOverflow(page);
    await capture(page, `53-acampamento-trio-${width}`);
  }
});

test("acampamento: no celular os heróis ficam à vista entre o título e os cartões", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile-320", "Geometria do celular.");
  await page.setViewportSize({ width: 320, height: 640 });
  await mockApi(page, trioState());
  await page.goto("/");
  await expect(page.locator(".camp-roster li")).toHaveCount(3);
  await page.evaluate(() => document.fonts.ready);
  const label = await page.locator(".stage-label").boundingBox();
  const card = await page.locator(".camp-command").boundingBox();
  if (!label || !card) throw new Error("Geometria do Acampamento indisponível.");
  for (const sprite of await page.locator(".scene-actors .sprite").all()) {
    const box = await sprite.boundingBox();
    if (!box) throw new Error("Sprite sem geometria.");
    // A caixa do quadro tem margem transparente em cima, então só o pé e o topo do cartão são comparados.
    expect(box.y + box.height).toBeLessThanOrEqual(card.y);
    expect(box.y + box.height / 2).toBeGreaterThan(label.y + label.height);
  }
  await expect(page.getByRole("button", { name: "Reiniciar todos" })).toBeInViewport({ ratio: 1 });
  await expectFireClear(page);
  await expectNoHorizontalOverflow(page);
  await capture(page, "53-acampamento-trio-320");
});

test("acampamento: a fogueira não cobre os heróis em equipes de um, dois e três", async ({ page }, info) => {
  const state = trioState();
  await mockApi(page, state);
  const [first, second, third] = state.characters;
  if (!first || !second || !third) throw new Error("Trio de referência incompleto.");
  const sizes = info.project.name === "mobile-320" ? [[320, 640], [390, 844]] as const : [[768, 1024], [1280, 800]] as const;
  for (const team of [[first], [first, second], [first, second, third]]) {
    state.characters = team;
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.goto("/");
      await expect(page.locator(".scene-actors .sprite")).toHaveCount(team.length);
      await expectFireClear(page);
      await capture(page, `53-acampamento-fogueira-${team.length}-${width}`);
    }
  }
  // Tela de herói único: a mesma cena, com o formulário de início sobre ela.
  state.characters = [first];
  state.activities = [];
  await page.goto(`/expedicoes/${first.id}`);
  await expect(page.locator(".scene-actors .sprite")).toHaveCount(1);
  await expectFireClear(page);
  await capture(page, "53-fogueira-heroi-unico");
});
