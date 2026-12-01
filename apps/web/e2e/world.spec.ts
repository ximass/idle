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
  await expect(dialog.getByRole("row", { name: /Botas de treino.*0,5%/ })).toBeVisible();
  await expect(dialog.getByText("Lyra", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/Em expedição: Campos Verdes/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Enviar Lyra" })).toHaveCount(0);
  await capture(page, "41-localidade");

  await dialog.getByRole("button", { name: "Enviar Aldric Pedraferro" }).click();
  await expect(dialog.getByRole("radio", { name: /Campos Verdes/ })).toBeChecked();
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
