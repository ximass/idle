import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState, runningActivity } from "./mock-api";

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
  await expect(dialog.getByText("70% dos encontros", { exact: true })).toBeVisible();
  // Encontros comuns levam o chip de categoria, com texto além da cor; sem chefe, não há aviso de duração.
  await expect(dialog.getByText("Comum", { exact: true })).toHaveCount(2);
  await expect(dialog.getByText("Elite", { exact: true })).toHaveCount(0);
  await expect(dialog.getByTestId("combat-limit")).toHaveCount(0);
  await expect(dialog.getByRole("row", { name: /Botas de treino.*0,5%/ })).toBeVisible();
  await expect(dialog.getByText("Lyra", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/Em expedição: Campos Verdes/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Enviar Lyra" })).toHaveCount(0);
  await capture(page, "41-localidade");

  await dialog.getByRole("button", { name: "Enviar Aldric Pedraferro" }).click();
  await expect(dialog.getByRole("radio", { name: /Campos Verdes/ })).toBeChecked();
  // No início da atividade, cada localidade mostra as categorias dos encontros e o limite do chefe.
  const clearingOption = dialog.getByRole("radio", { name: /Clareira do Carvalho Oco/ });
  await expect(clearingOption).toBeDisabled();
  await expect(dialog.getByText("Chefe", { exact: true })).toHaveCount(1);
  await expect(dialog.getByText("Elite", { exact: true })).toHaveCount(3);
  await expect(dialog.getByText("O combate do chefe dura até 3 minutos.")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "42-localidade-envio");
  await dialog.getByRole("button", { name: "Iniciar atividade" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("link", { name: "Ver expedição de Aldric Pedraferro" })).toBeFocused();
  await expect(map.getByRole("button", { name: /^Campos Verdes: .*2 em atividade/ })).toBeVisible();

  await den.click();
  const dungeon = page.getByRole("dialog", { name: "Covil das Presas" });
  await expectAdaptiveDialog(page, dungeon);
  await expect(dungeon.getByText("Ouro e itens, sem XP")).toBeVisible();
  await expect(dungeon.getByText("Chefe", { exact: true })).toBeVisible();
  await expect(dungeon.getByText("Elite", { exact: true })).toHaveCount(2);
  await expect(dungeon.getByText("Etapa 1", { exact: true })).toBeVisible();
  await expect(dungeon.getByTestId("combat-limit")).toHaveText("O combate do chefe dura até 2 minutos.");
  await expect(dungeon.getByRole("row", { name: /Fragmento de presa ancestral ×2.*Garantido/ })).toBeVisible();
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
    name: "Irmã Ione", classId: "cleric", slot: 3 }];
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
  await expect(front).toHaveAccessibleName("Mover Irmã Ione, Linha frontal");
  await expect(rear).toHaveAccessibleName("Mover Aldric Pedraferro, Retaguarda");
  await expect(dungeon.getByLabel("Reservar Poção de vida menor")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expectNoHorizontalOverflow(page);
  await dungeon.getByRole("button", { name: "Fechar" }).click();
  await page.getByRole("button", { name: /^Covil das Presas/ }).click();
  await expect(front).toHaveAccessibleName("Mover Aldric Pedraferro, Linha frontal");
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
  await expect(outskirts.getByText("Ursos, aranhas-gigantes", { exact: false })).toBeVisible();
  await expect(outskirts.getByText("55% dos encontros", { exact: true })).toBeVisible();
  await expect(outskirts.getByText("Comum", { exact: true })).toHaveCount(2);
  await expect(outskirts.getByText("Elite", { exact: true })).toHaveCount(1);
  await expect(outskirts.getByText("Chefe", { exact: true })).toHaveCount(0);
  await expect(outskirts.getByTestId("combat-limit")).toHaveCount(0);
  await expect(outskirts.getByText("Urso do Bosque", { exact: true })).toBeVisible();
  await expect(outskirts.getByText("Tecelã Venenosa", { exact: true })).toBeVisible();
  await expect(outskirts.getByText("Requer nível 10").first()).toBeVisible();
  await expect(outskirts.getByRole("row", { name: /Pelego de urso.*30%/ })).toBeVisible();
  await expect(outskirts.getByRole("row", { name: /Seda de aranha ×2.*80%/ })).toBeVisible();
  await expect(outskirts.getByRole("row", { name: /Anel de Espinheira.*Equipamento/ }).first()).toBeVisible();
  await expect(outskirts.getByRole("button", { name: /^Enviar / })).toHaveCount(0);
  await capture(page, "45-localidade-eldoria");
  await outskirts.getByRole("button", { name: "Fechar" }).click();
  await expect(outskirts).toBeHidden();

  await markers[5]?.click();
  const clearing = page.getByRole("dialog", { name: "Clareira do Carvalho Oco" });
  await expectAdaptiveDialog(page, clearing);
  // O chefe único aparece como "Chefe", sem a parcela de 100% dos encontros, e avisa o limite do combate.
  await expect(clearing.getByText("Chefe", { exact: true })).toBeVisible();
  await expect(clearing.getByText("100% dos encontros")).toHaveCount(0);
  await expect(clearing.getByTestId("combat-limit")).toHaveText("O combate do chefe dura até 3 minutos.");
  await expect(clearing.getByRole("table", { name: "Itens de Chefe" })).toBeVisible();
  await expect(clearing.getByText("Guardião do Carvalho Oco", { exact: true })).toBeVisible();
  await expect(clearing.getByText("(nível 20)")).toBeVisible();
  await expect(clearing.getByRole("row", { name: /Fragmento do Carvalho Oco.*Garantido/ })).toBeVisible();
  await expect(clearing.getByRole("row", { name: /Amuleto de Cerne.*Equipamento/ })).toBeVisible();
  await expect(clearing.getByText("Ouro e itens, sem XP")).toHaveCount(0);
  // O cartão do chefe fica abaixo da dobra em telas estreitas: a captura o mostra.
  await clearing.getByTestId("combat-limit").scrollIntoViewIfNeeded();
  await capture(page, "46-localidade-chefe");
});
