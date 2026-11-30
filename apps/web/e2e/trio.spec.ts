import { combatPosition, encounterScene, startTrioRequest } from "@medieval-rpg/contracts";
import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState } from "./mock-api";

test("organiza, encerra e renova os três integrantes na mesma dungeon", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const state = populatedState();
  state.trioLocation = true;
  const [warrior] = state.characters;
  if (!warrior) throw new Error("Personagem de referência ausente.");
  const archerId = "019ac9f0-0000-7000-8000-000000000013";
  state.characters.push({ ...warrior, id: archerId, classId: "archer", slot: 3, name: "Dara do Bosque" });
  await mockApi(page, state);
  await page.goto("/expedicoes");
  await page.getByRole("button", { name: "Entrar na dungeon" }).click();
  const dialog = page.getByRole("dialog", { name: "Dungeon em trio" });
  await expectAdaptiveDialog(page, dialog);
  await dialog.getByLabel("Linha frontal").selectOption(archerId);
  await expect(dialog.getByLabel("Retaguarda")).toHaveValue(ids.warrior);
  await expect(dialog).toContainText("Cada run tem 4 etapas e termina no chefe.");
  await expect(dialog).toContainText("sem experiência");
  await dialog.getByLabel("Reservar Poção de vida menor").fill("2");
  await expectNoHorizontalOverflow(page);
  await capture(page, "27-entrar-na-dungeon");
  const start = page.waitForRequest((request) => request.url().endsWith("/activities/trio") && request.method() === "POST");
  await dialog.getByRole("button", { name: "Entrar na dungeon" }).click();
  const body = startTrioRequest.parse((await start).postDataJSON());
  expect(body).toEqual({
    formation: { front: archerId, middle: ids.mage, rear: ids.warrior },
    locationId: "fang-den", reserved: [{ itemId: "minor-health-potion", quantity: "2" }],
  });
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Na dungeon", { exact: true })).toHaveCount(3);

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
  await page.getByRole("link", { name: "Ver dungeon de Lyra" }).click();
  await expect(page.getByRole("heading", { name: "Dungeon", exact: true, level: 1 })).toBeVisible();
  await expect(page).toHaveTitle("Dungeon | RPG Idle Medieval");
  const formation = page.getByRole("list", { name: "Formação do trio" });
  await expect(formation.getByRole("listitem")).toHaveCount(3);
  await expect(formation.getByRole("listitem").first()).toContainText("Dara do Bosque");
  const field = page.getByRole("figure", { name: "Campo de batalha" });
  await expect(field.locator("[data-render-state]")).toHaveAttribute("data-render-state", "running");
  await expect(field.getByText("Presa Ancestral")).toBeVisible();
  await expect(field.getByText("Chefe · etapa 4 de 4")).toBeVisible();
  await expect(page.getByText("A dungeon não concede experiência.")).toBeVisible();
  await expect(page.getByText("Runs concluídas")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  const skills = field.getByRole("list", { name: "Habilidades recentes" });
  await expect(skills).toContainText("Barreira Arcana");
  await expect(skills).toContainText("Disparo Preciso");
  await expect(skills).toContainText("Golpe Brutal");
  await expect(field.getByText("42 / 130 PV")).toBeVisible();
  await capture(page, "28-dungeon-em-trio");
  state.liveScene = { phase: "combat", encounter: { ...boss, completed: true, events: [
    ...boss.events, { kind: "knockout", atMs: 1600, combatantId: "enemy-front" },
  ] }, stage: { index: 3, total: 4 } };
  await expect(field.getByText("0 / 130 PV", { exact: true })).toBeVisible();
  state.liveScene = { phase: "combat", encounter: {
    ...boss, encounterIndex: 4, monsterId: "den-wolf", startedAtMs: 7600, durationMs: 100, events: [], casts: [],
    combatants: boss.combatants.map((fighter) => fighter.monsterId === "ancient-tusk" ? { ...fighter, monsterId: "den-wolf" } : fighter),
  }, stage: { index: 0, total: 4 } };
  await expect(field.getByText("Etapa 1 de 4")).toBeVisible({ timeout: 1500 });
  await expect(field.getByText("Presa Ancestral")).toHaveCount(0);
  expect(errors).toEqual([]);
  await page.getByRole("button", { name: "Parar atividade" }).click();
  const stop = page.getByRole("dialog", { name: "Parar a atividade?" });
  await expect(stop).toHaveAccessibleDescription(/libera os três/);
  await stop.getByRole("button", { name: "Parar atividade" }).click();
  await expect(stop).toBeHidden();

  await page.getByRole("main").getByRole("link", { name: "Expedições", exact: true }).click();
  await expect(page.getByText("Atividade interrompida", { exact: true })).toHaveCount(3);
  await page.getByRole("button", { name: "Iniciar atividades livres" }).click();
  const renew = page.getByRole("dialog", { name: "Iniciar atividades livres" });
  await expectAdaptiveDialog(page, renew);
  await capture(page, "29-renovar-trio");
  const renewed = page.waitForRequest((request) => request.url().endsWith("/activities/trio") && request.method() === "POST");
  await renew.getByRole("button", { name: "Renovar trio" }).click();
  expect(startTrioRequest.parse((await renewed).postDataJSON())).toEqual({ ...body, reserved: [] });
  await expect(renew).toBeHidden();
  await expect(page.getByText("Na dungeon", { exact: true })).toHaveCount(3);
  expect(new Set(state.activities.filter(({ finishedAt }) => finishedAt === null).map(({ id }) => id)).size).toBe(1);
});
