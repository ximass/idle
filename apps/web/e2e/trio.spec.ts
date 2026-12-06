import { activity, combatPosition, encounterScene, startTrioRequest } from "@medieval-rpg/contracts";
import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState } from "./mock-api";

test("organiza, encerra e renova os três integrantes na mesma dungeon", async ({ page, hasTouch }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const state = populatedState();
  state.trioLocation = true;
  const [warrior] = state.characters;
  if (!warrior) throw new Error("Personagem de referência ausente.");
  const archerId = "019ac9f0-0000-7000-8000-000000000013";
  state.characters.push({ ...warrior, id: archerId, classId: "archer", slot: 3 });
  await mockApi(page, state);
  await page.goto("/expedicoes");
  await page.getByRole("button", { name: "Entrar na dungeon" }).click();
  const dialog = page.getByRole("dialog", { name: "Covil das Presas" });
  await expectAdaptiveDialog(page, dialog);
  const front = dialog.getByRole("button", { name: /Mover .*Linha frontal/ });
  const rear = dialog.getByRole("button", { name: /Mover .*Retaguarda/ });
  await rear.scrollIntoViewIfNeeded();
  const from = await rear.boundingBox();
  const to = await front.boundingBox();
  if (!from || !to) throw new Error("Posições do trio sem coordenadas.");
  const x = Math.round(from.x + from.width / 2);
  const startY = Math.round(from.y + from.height / 2);
  const endY = Math.round(to.y + to.height / 2);
  if (hasTouch) {
    const touch = await page.context().newCDPSession(page);
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: startY }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: (startY + endY) / 2 }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: endY }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await touch.detach();
  } else {
    await page.mouse.move(x, startY);
    await page.mouse.down();
    await page.mouse.move(x, endY, { steps: 5 });
    await page.mouse.up();
  }
  await expect(front).toHaveAccessibleName("Mover Arqueiro, Linha frontal");
  await expect(rear).toHaveAccessibleName("Mover Guerreiro, Retaguarda");
  const potion = dialog.getByLabel("Reservar Poção de vida menor");
  await potion.fill("999999");
  await dialog.getByRole("button", { name: "Entrar na dungeon" }).click();
  await expect(dialog.getByRole("alert")).toContainText("dentro do estoque disponível");
  await potion.fill("2");
  const threshold = dialog.getByRole("spinbutton", { name: "Limiar de vida para usar poção (%)" });
  await expect(threshold).toHaveValue("50");
  await threshold.fill("65");
  await expectNoHorizontalOverflow(page);
  await threshold.scrollIntoViewIfNeeded();
  await capture(page, "27-entrar-na-dungeon");
  const start = page.waitForResponse((response) => response.url().endsWith("/activities/trio") && response.request().method() === "POST");
  await dialog.getByRole("button", { name: "Entrar na dungeon" }).click();
  const response = await start;
  const entered = activity.parse(await response.json());
  const body = startTrioRequest.parse(response.request().postDataJSON());
  expect(body).toEqual({
    formation: { front: archerId, middle: ids.mage, rear: ids.warrior },
    locationId: "fang-den", reserved: [{ itemId: "minor-health-potion", quantity: "2" }],
    potionThresholdPercent: 65,
  });
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(`/dungeons/${entered.id}#campo-de-batalha`);
  await expect(page.getByRole("region", { name: "Covil das Presas" })).toBeFocused();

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
  await expect(page.getByRole("heading", { name: "Dungeon", exact: true, level: 1 })).toBeVisible();
  await expect(page).toHaveTitle("Dungeon | RPG Idle Medieval");
  await expect(page.getByRole("heading", { name: "Covil das Presas", level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Arqueiro", exact: true })).toHaveCount(0);
  await expect(page.getByText("Vida", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Mana", { exact: true })).toHaveCount(0);
  const formation = page.getByRole("list", { name: "Formação do trio" });
  await expect(formation.getByRole("listitem")).toHaveCount(3);
  await expect(formation.getByRole("listitem").first()).toContainText("Arqueiro");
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
  await page.goto(`/expedicoes/${ids.mage}#campo-de-batalha`);
  await expect(page).toHaveURL(`/dungeons/${entered.id}#campo-de-batalha`);
  await expect(page.getByRole("region", { name: "Covil das Presas" })).toBeFocused();
  expect(errors).toEqual([]);
  await page.getByRole("button", { name: "Parar atividade" }).click();
  const stop = page.getByRole("dialog", { name: "Parar a atividade?" });
  await expect(stop).toHaveAccessibleDescription(/libera os três/);
  await stop.getByRole("button", { name: "Parar atividade" }).click();
  await expect(stop).toBeHidden();

  await page.getByRole("main").getByRole("link", { name: "Expedições", exact: true }).click();
  await expect(page.getByText("Atividade interrompida", { exact: true })).toHaveCount(3);
  const links = page.getByRole("link", { name: /^Ver dungeon de/ });
  await expect(links).toHaveCount(3);
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute("href", `/dungeons/${entered.id}`);
  }
  await page.getByRole("button", { name: "Iniciar atividades livres" }).click();
  const renew = page.getByRole("dialog", { name: "Iniciar atividades livres" });
  await expectAdaptiveDialog(page, renew);
  await capture(page, "29-renovar-trio");
  const renewed = page.waitForRequest((request) => request.url().endsWith("/activities/trio") && request.method() === "POST");
  await renew.getByRole("button", { name: "Renovar trio" }).click();
  expect(startTrioRequest.parse((await renewed).postDataJSON())).toEqual({ formation: body.formation, locationId: body.locationId, reserved: [] });
  await expect(renew).toBeHidden();
  await expect(page).toHaveURL(/\/dungeons\/[^/]+#campo-de-batalha$/);
  await expect(page).not.toHaveURL(`/dungeons/${entered.id}#campo-de-batalha`);
  await expect(page.getByRole("region", { name: "Covil das Presas" })).toBeFocused();
  expect(new Set(state.activities.filter(({ finishedAt }) => finishedAt === null).map(({ id }) => id)).size).toBe(1);

  await page.getByRole("button", { name: "Parar atividade" }).click();
  await stop.getByRole("button", { name: "Parar atividade" }).click();
  await expect(stop).toBeHidden();
  await page.getByRole("button", { name: "Repetir dungeon" }).click();
  await expect(front).toHaveAccessibleName("Mover Arqueiro, Linha frontal");
  await expect(potion).toHaveValue("");
  await dialog.getByRole("button", { name: "Entrar na dungeon" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("region", { name: "Covil das Presas" })).toBeFocused();

  await page.goto(`/dungeons/${entered.id}`);
  await expect(page.getByRole("heading", { name: "Covil das Presas", level: 2 })).toBeVisible();
  await expect(page.getByText("Atividade interrompida", { exact: true })).toBeVisible();
});
