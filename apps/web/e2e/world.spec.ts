import { activity as activitySchema, combatPosition } from "@medieval-rpg/contracts";
import { expect, test, type Locator } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState, runningActivity } from "./mock-api";

test("Mundo: mapa inteiro e ações do trio cabem no painel sem rolar", async ({ page }) => {
  const state = populatedState();
  const [warrior, mage] = state.characters;
  if (!warrior || !mage) throw new Error("Personagens de teste ausentes.");
  state.characters = [{ ...warrior, classId: "paladin", level: 7 }, { ...mage, level: 8 },
    { ...warrior, classId: "rogue", id: "019ac9f0-0000-7000-8000-000000000021", slot: 3, level: 9 }];
  state.trioLocation = true;
  const base = runningActivity(warrior.id, 30_000);
  const run = activitySchema.parse({ ...base, locationId: "fang-den", party: state.characters.map(({ id }, i) =>
    ({ position: combatPosition.options[i], characterId: id, result: base.result })) });
  state.activities = state.characters.map(({ id }) => ({ ...run, characterId: id }));
  await mockApi(page, state);
  await page.goto("/expedicoes");
  const panel = page.locator("[data-panel-scroll]");
  const map = page.getByRole("group", { name: "Expedições" });
  await expect(map.getByRole("button")).toHaveCount(6);
  await expect(map.getByRole("button", { name: /Covil das Presas:.*3 em atividade/ })).toBeVisible();
  await expect(panel.getByRole("link", { name: /Ver dungeon de/ })).toHaveCount(3);
  const valid = await map.evaluate(element => {
    const bounds = element.getBoundingClientRect();
    const badges = element.querySelector(".present")?.getBoundingClientRect();
    if (!badges || badges.top < bounds.top || badges.bottom > bounds.bottom || badges.left < bounds.left || badges.right > bounds.right) return false;
    return [...element.querySelectorAll(".marker .label")].every(label => {
      const box = label.getBoundingClientRect();
      return box.bottom <= badges.top || box.top >= badges.bottom || box.right <= badges.left || box.left >= badges.right;
    });
  });
  expect(valid, "Os emblemas do trio cabem no mapa sem esconder nomes").toBe(true);
  await fits(panel);
  const b = await map.boundingBox();
  const c = await panel.boundingBox();
  if (!b || !c) throw new Error("Área do mapa ausente.");
  expect(b.y + b.height).toBeLessThanOrEqual(c.y + c.height + 1);
  await capture(page, "mundo-trio-sem-rolagem");
  state.activities = [];
  await page.reload();
  await expect(panel.getByRole("button", {name: "Iniciar atividades livres"})).toBeVisible();
  await fits(panel);
});

async function findDrop(dialog: Locator, name: RegExp) {
  const row = dialog.getByRole("row", { name }).first();
  const next = dialog.getByRole("navigation", { name: "Itens do encontro" }).getByRole("button", { name: "Próxima" });
  while (!(await row.isVisible()) && await next.isVisible() && await next.isEnabled()) await next.click();
  await expect(row).toBeVisible();
}

async function fits(element: Locator) {
  await expect.poll(() => element.evaluate(el => Math.max(el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth))).toBeLessThanOrEqual(1);
}

test("Mundo: em celular baixo alterna o atlas inteiro com a equipe, sem rolagem", async ({ page }) => {
  test.skip(page.viewportSize()?.width !== 320, "A variante de altura curta roda uma vez no projeto de 320 px.");
  await page.setViewportSize({ width: 320, height: 568 });
  const state = populatedState();
  state.trioLocation = true;
  const [first] = state.characters;
  if (!first) throw new Error("Equipe sem base.");
  state.characters.push({ ...first, id: "019ac9f0-0000-7000-8000-000000000021", classId: "rogue", slot: 3 });
  await mockApi(page, state);
  await page.goto("/expedicoes");
  const panel = page.locator("[data-panel-scroll]");
  await expect(panel.getByRole("group", { name: "Expedições" }).getByRole("button")).toHaveCount(6);
  await fits(panel);
  await capture(page, "mundo-celular-baixo-mapa");
  await panel.getByRole("button", { name: "Equipe e destinos" }).click();
  await expect(panel.getByRole("button", { name: "Iniciar atividades livres" })).toBeVisible();
  await fits(panel);
  await capture(page, "mundo-celular-baixo-equipe");
});

test("mapa: localidades, encontros e envio de personagem", async ({ page }) => {
  const state = populatedState();
  state.trioLocation = true;
  state.dungeonMinimumLevel = 6;
  state.activities = [runningActivity(ids.mage, 60_000)];
  await mockApi(page, state);
  await page.goto("/expedicoes");

  const map = page.getByRole("group", { name: "Expedições" });
  const field = map.getByRole("button", { name: /^Campos Verdes: Expedição solo, nível 1\+, 1 em atividade/ });
  const den = map.getByRole("button", { name: /^Covil das Presas: Dungeon em trio, nível 6\+/ });
  await expect(field).toBeVisible();
  await expect(den).toBeVisible();
  // Marcadores tocáveis e inteiros dentro do mapa, inclusive em 320 px.
  const mapBox = await map.boundingBox();
  for (const marker of [field, den]) {
    const box = await marker.boundingBox();
    if (box === null || mapBox === null) throw new Error("Mapa sem geometria.");
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(mapBox.x);
    expect(box.x + box.width).toBeLessThanOrEqual(mapBox.x + mapBox.width);
  }
  await expectNoHorizontalOverflow(page);
  await capture(page, "40-mapa");

  await field.click();
  const dialog = page.getByRole("dialog", { name: "Campos Verdes" });
  await expectAdaptiveDialog(page, dialog);
  await dialog.getByRole("button", { name: "Encontros", exact: true }).click();
  await expect(dialog.getByText("70% dos inimigos", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Comum", { exact: true })).toHaveCount(1);
  await expect(dialog.getByText("Elite", { exact: true })).toHaveCount(0);
  await expect(dialog.getByTestId("combat-limit")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Encontro anterior" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Próximo encontro" }).click();
  await expect(dialog.getByLabel("Escolher encontro")).toHaveValue("1");
  await capture(page, "41a-encontro-navegacao");
  await findDrop(dialog, /Botas de treino.*0,5%/);
  await fits(dialog.locator(".body"));
  await dialog.getByRole("button", { name: "Equipe", exact: true }).click();
  await expect(dialog.getByText("Mago", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/Em expedição: Campos Verdes/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Enviar Mago" })).toHaveCount(0);
  await capture(page, "41-localidade");

  await dialog.getByRole("button", { name: "Enviar Guerreiro" }).click();
  await expect(dialog.getByLabel("Destino", { exact: true })).toHaveValue("green-fields");
  await expect(dialog.getByRole("option", { name: /Clareira do Carvalho Oco/ })).toBeDisabled();
  await expect(dialog.getByText("Comum", { exact: true })).toBeVisible();
  await fits(dialog.locator(".body"));
  await expectNoHorizontalOverflow(page);
  await capture(page, "42-localidade-envio");
  await dialog.getByRole("button", { name: "Iniciar atividade" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("link", { name: "Ver expedição de Guerreiro" })).toBeFocused();
  await expect(map.getByRole("button", { name: /^Campos Verdes: .*2 em atividade/ })).toBeVisible();

  await den.click();
  const dungeon = page.getByRole("dialog", { name: "Covil das Presas" });
  await expectAdaptiveDialog(page, dungeon);
  await dungeon.getByRole("button", { name: "Região" }).click();
  await expect(dungeon.getByText("Ouro e itens, sem XP")).toBeVisible();
  await dungeon.getByRole("button", { name: "Salas", exact: true }).click();
  const stages = dungeon.getByRole("combobox", { name: "Escolher encontro" });
  await expect(dungeon.getByText("Sala 1", { exact: true })).toBeVisible();
  // Os repetidos aparecem contados, com o número de ondas da sala.
  await expect(dungeon.getByTestId("encounter-monsters")).toHaveText(/2 ondas\s*5× Lobo do Covil \(nível 6\)/);
  await stages.selectOption({ index: (await stages.locator("option").count()) - 1 });
  await expect(dungeon.getByTestId("combat-limit")).toHaveText("O combate do chefe dura até 2 minutos.");
  await findDrop(dungeon, /Fragmento de presa ancestral ×2.*Garantido/);
  await dungeon.getByRole("button", { name: "Equipe", exact: true }).click();
  await expect(dungeon.getByRole("button", { name: "Entrar na dungeon" })).toBeDisabled();
  await expect(dungeon.getByText(/Prontos: 0 de 3/)).toBeVisible();
  await capture(page, "43-dungeon");
});

test("mapa: troca a formação por teclado no painel da dungeon", async ({ page }) => {
  const state = populatedState();
  state.trioLocation = true;
  const [warrior] = state.characters;
  if (warrior === undefined) throw new Error("Guerreiro ausente na fixture.");
  state.characters = [...state.characters, { ...warrior, id: "019ac9f0-0000-7000-8000-000000000013",
    classId: "cleric", slot: 3 }];
  await mockApi(page, state);
  await page.goto("/expedicoes");
  await page.getByRole("button", { name: /^Covil das Presas/ }).click();
  const dungeon = page.getByRole("dialog", { name: "Covil das Presas" });
  await expectAdaptiveDialog(page, dungeon);
  const front = dungeon.getByRole("button", { name: /Mover .*Linha frontal/ });
  const rear = dungeon.getByRole("button", { name: /Mover .*Retaguarda/ });
  await front.press("Space");
  await expect(front).toHaveAttribute("aria-pressed", "true");
  await rear.press("Enter");
  await expect(front).toHaveAccessibleName("Mover Clérigo, Linha frontal");
  await expect(rear).toHaveAccessibleName("Mover Guerreiro, Retaguarda");
  await dungeon.getByRole("button", { name: "Poções", exact: true }).click();
  await expect(dungeon.getByLabel("Reservar Poção de vida menor")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expectNoHorizontalOverflow(page);
  await dungeon.getByRole("button", { name: "Fechar" }).click();
  await page.getByRole("button", { name: /^Covil das Presas/ }).click();
  await expect(front).toHaveAccessibleName("Mover Guerreiro, Linha frontal");
});

test("mapa: Bosque de Eldoria tem quatro marcadores legíveis e diálogos próprios", async ({ page }) => {
  const state = populatedState();
  state.trioLocation = true;
  await mockApi(page, state);
  await page.goto("/expedicoes");

  const map = page.getByRole("group", { name: "Expedições" });
  const places = [
    { name: "Orla do Bosque", level: 10 },
    { name: "Matagal Sussurrante", level: 14 },
    { name: "Vale das Brumas", level: 17 },
    { name: "Clareira do Carvalho Oco", level: 20 },
  ];
  const markers = [
    map.getByRole("button", { name: /^Campos Verdes:/ }),
    map.getByRole("button", { name: /^Covil das Presas:/ }),
    ...places.map(({ name, level }) => map.getByRole("button", { name: new RegExp(`^${name}: Expedição solo, nível ${level}\\+`) })),
  ];
  const mapBox = await map.boundingBox();
  if (mapBox === null) throw new Error("Mapa sem geometria.");
  const boxes: { name: string; x: number; y: number; width: number; height: number }[] = [];
  for (const marker of markers) {
    await expect(marker).toBeVisible();
    const box = await marker.boundingBox();
    if (box === null) throw new Error("Marcador sem geometria.");
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(mapBox.x);
    expect(box.x + box.width).toBeLessThanOrEqual(mapBox.x + mapBox.width);
    expect(box.y).toBeGreaterThanOrEqual(mapBox.y);
    expect(box.y + box.height).toBeLessThanOrEqual(mapBox.y + mapBox.height);
    boxes.push({ name: (await marker.getAttribute("aria-label")) ?? "", ...box });
  }
  // Nenhum marcador cobre outro: os cliques sempre chegam ao botão certo.
  for (const [index, a] of boxes.entries()) {
    for (const b of boxes.slice(index + 1)) {
      const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
      expect(overlap, `${a.name} cobre ${b.name}: ${JSON.stringify([a, b])}`).toBe(false);
    }
  }
  await expectNoHorizontalOverflow(page);
  await capture(page, "44-mapa-eldoria");

  await markers[2]?.click();
  const outskirts = page.getByRole("dialog", { name: "Orla do Bosque" });
  await expectAdaptiveDialog(page, outskirts);
  await expect(outskirts.getByText("Requer nível 10").first()).toBeVisible();
  await expect(outskirts.getByRole("button", { name: /^Enviar / })).toHaveCount(0);
  await outskirts.getByRole("button", { name: "Região" }).click();
  await expect(outskirts.getByText("Ursos, aranhas-gigantes", { exact: false })).toBeVisible();
  await outskirts.getByRole("button", { name: "Encontros", exact: true }).click();
  await expect(outskirts.getByText("55% dos inimigos", { exact: true })).toBeVisible();
  await expect(outskirts.getByText("Comum", { exact: true })).toHaveCount(1);
  await expect(outskirts.getByText("Urso do Bosque", { exact: true })).toBeVisible();
  await findDrop(outskirts, /Pelego de urso.*30%/);
  await outskirts.getByLabel("Escolher encontro").selectOption({index: 2});
  await expect(outskirts.getByText("Elite", { exact: true })).toBeVisible();
  await expect(outskirts.getByText("Tecelã Venenosa", { exact: true })).toBeVisible();
  await findDrop(outskirts, /Seda de aranha ×2.*80%/);
  await findDrop(outskirts, /Anel de Espinheira.*Equipamento/);
  await capture(page, "45-localidade-eldoria");
  await outskirts.getByRole("button", { name: "Fechar" }).click();
  await expect(outskirts).toBeHidden();

  await markers[5]?.click();
  const clearing = page.getByRole("dialog", { name: "Clareira do Carvalho Oco" });
  await expectAdaptiveDialog(page, clearing);
  await clearing.getByRole("button", { name: "Encontros", exact: true }).click();
  // O chefe único aparece como "Chefe", sem a parcela de 100% dos encontros, e avisa o limite do combate.
  await expect(clearing.getByText("Chefe", { exact: true })).toBeVisible();
  await expect(clearing.getByText(/^100% dos/)).toHaveCount(0);
  await expect(clearing.getByTestId("combat-limit")).toHaveText("O combate do chefe dura até 3 minutos.");
  await expect(clearing.getByRole("table", { name: "Itens de Chefe" })).toBeVisible();
  await expect(clearing.getByText("Guardião do Carvalho Oco", { exact: true })).toBeVisible();
  await expect(clearing.getByText("(nível 20)")).toBeVisible();
  await expect(clearing.getByRole("row", { name: /Fragmento do Carvalho Oco.*Garantido/ })).toBeVisible();
  const jump = clearing.getByRole("combobox", { name: "Página de itens" });
  await jump.selectOption({ index: (await jump.locator("option").count()) - 1 });
  await expect(clearing.getByRole("row", { name: /Amuleto de Cerne.*Equipamento/ })).toBeVisible();
  await expect(clearing.getByText("Ouro e itens, sem XP")).toHaveCount(0);
  await fits(clearing.locator(".body"));
  await capture(page, "46-localidade-chefe");
});
