import { combatPosition, encounterScene, startTrioRequest } from "@medieval-rpg/contracts";
import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState } from "./mock-api";

test("organiza, encerra e renova os três integrantes na mesma expedição", async ({ page }) => {
  const state = populatedState();
  state.trioLocation = true;
  const [warrior] = state.characters;
  if (!warrior) throw new Error("Personagem de referência ausente.");
  const archerId = "019ac9f0-0000-7000-8000-000000000013";
  state.characters.push({ ...warrior, id: archerId, classId: "archer", slot: 3, name: "Dara do Bosque" });
  await mockApi(page, state);
  await page.goto("/expedicoes");
  await page.getByRole("button", { name: "Montar trio" }).click();
  const dialog = page.getByRole("dialog", { name: "Expedição em trio" });
  await expectAdaptiveDialog(page, dialog);
  await dialog.getByLabel("Linha frontal").selectOption(archerId);
  await expect(dialog.getByLabel("Retaguarda")).toHaveValue(ids.warrior);
  await dialog.getByLabel("Reservar Poção de vida menor").fill("2");
  await expectNoHorizontalOverflow(page);
  await capture(page, "27-montar-trio");
  const start = page.waitForRequest((request) => request.url().endsWith("/activities/trio") && request.method() === "POST");
  await dialog.getByRole("button", { name: "Iniciar trio" }).click();
  const body = startTrioRequest.parse((await start).postDataJSON());
  expect(body).toEqual({
    formation: { front: archerId, middle: ids.mage, rear: ids.warrior },
    locationId: "green-fields-trio", reserved: [{ itemId: "minor-health-potion", quantity: "2" }],
  });
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Em expedição", { exact: true })).toHaveCount(3);

  state.liveScene = { phase: "combat", encounter: encounterScene.parse({
    encounterIndex: 0, monsterId: "wild-boar", startedAtMs: 5000, durationMs: 2100, events: [],
    combatants: [
      ...combatPosition.options.map((position) => {
        const character = state.characters.find(({ id }) => id === body.formation[position]);
        if (character === undefined) throw new Error("Integrante ausente.");
        const { id, classId, level, resources, attributes: { secondaryStats: { maxHp, maxMp } } } = character;
        return { id, classId, level, position, side: "player", monsterId: null, ...resources, maxHp, maxMp };
      }),
      ...combatPosition.options.map((position) => ({
        id: `enemy-${position}`, position, side: "enemy", classId: null,
        monsterId: position === "front" ? "wild-boar" : "wild-wolf", level: 1, hp: 100, maxHp: 125, mp: 0, maxMp: 0,
      })),
    ],
  }) };
  await page.getByRole("link", { name: "Ver expedição de Lyra" }).click();
  const formation = page.getByRole("list", { name: "Formação do trio" });
  await expect(formation.getByRole("listitem")).toHaveCount(3);
  await expect(formation.getByRole("listitem").first()).toContainText("Dara do Bosque");
  const field = page.getByRole("figure", { name: "Campo de batalha" });
  await expect(field.locator("[data-render-state]")).toHaveAttribute("data-render-state", "running");
  await expect(field.getByText("Javali")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "28-expedicao-em-trio");
  await page.getByRole("button", { name: "Parar atividade" }).click();
  const stop = page.getByRole("dialog", { name: "Parar a atividade?" });
  await expect(stop).toHaveAccessibleDescription(/libera os três/);
  await stop.getByRole("button", { name: "Parar atividade" }).click();
  await expect(stop).toBeHidden();

  await page.getByRole("main").getByRole("link", { name: "Expedições", exact: true }).click();
  await expect(page.getByText("Expedição interrompida", { exact: true })).toHaveCount(3);
  await page.getByRole("button", { name: "Iniciar atividades livres" }).click();
  const renew = page.getByRole("dialog", { name: "Iniciar atividades livres" });
  await expectAdaptiveDialog(page, renew);
  await capture(page, "29-renovar-trio");
  const renewed = page.waitForRequest((request) => request.url().endsWith("/activities/trio") && request.method() === "POST");
  await renew.getByRole("button", { name: "Renovar trio" }).click();
  expect(startTrioRequest.parse((await renewed).postDataJSON())).toEqual({ ...body, reserved: [] });
  await expect(renew).toBeHidden();
  await expect(page.getByText("Em expedição", { exact: true })).toHaveCount(3);
  expect(new Set(state.activities.filter(({ finishedAt }) => finishedAt === null).map(({ id }) => id)).size).toBe(1);
});
