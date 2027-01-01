import {
  type CharacterBuild, type CharacterSkillProgress, characterBuild, skillLoadoutRequest, skillRankRequest,
} from "@medieval-rpg/contracts";
import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState, runningActivity } from "./mock-api";
import { craftingActivity, emptyProfessionsMock, gatheringActivity } from "./professions-fixture";

test("o Ladino vê as dez habilidades juntas, consulta sem gastar e reconhece o rank", async ({ page }, info) => {
  if (info.project.name === "desktop-1280") await page.setViewportSize({ width: 1280, height: 620 });
  const state = populatedState();
  const [base] = state.characters;
  if (!base) throw new Error("Falta o personagem para o Ladino.");
  const rogue = { ...base, classId: "rogue" as const, id: "019ac9f0-0000-7000-8000-000000000013", level: 10, slot: 3 };
  state.characters.push(rogue);
  const skill = (id: string, name: string, kind: "active" | "passive", specializationId: string, rank = 0) => ({
    id, name, kind, specializationId, rank, requiredLevel: 1,
    ...(id === "sneak-attack" ? { allowedWeaponFamilies: ["dagger" as const] } : {}),
  });
  const progress: CharacterSkillProgress = { availablePoints: 1, skills: [
    skill("sneak-attack", "Ataque Furtivo", "active", "assassination", 1),
    skill("deadly-blade", "Lâmina Mortal", "passive", "assassination", 1),
    skill("blade-dance", "Dança das Lâminas", "active", "assassination"),
    skill("poisoned-blade", "Lâmina Envenenada", "active", "poisons"),
    skill("weakening-toxin", "Toxina Debilitante", "active", "poisons"),
    skill("toxicology", "Toxicologia", "passive", "poisons"),
    skill("epidemic", "Epidemia", "active", "poisons"),
    skill("smoke-bomb", "Bomba de Fumaça", "active", "evasion"),
    skill("survival-instinct", "Instinto de Sobrevivência", "passive", "evasion"),
    skill("shadow-veil", "Véu das Sombras", "active", "evasion"),
  ] };
  await mockApi(page, state);
  const path = `**/api/characters/${rogue.id}`;
  const pve = characterBuild.parse({ id: ids.staff, mode: "pve", revision: 1, weaponId: "training-dagger",
    actions: [{ skillId: "sneak-attack", rank: 1, condition: { kind: "always" } }], passives: [] });
  await page.route(path, route => route.fulfill({ json: { ...rogue, builds: [pve] } }));
  await page.route(`${path}/skills`, route => route.fulfill({ json: progress }));
  let writes = 0;
  page.on("request", request => { if (request.method() === "PUT" && request.url().includes("/skills/")) writes++; });
  await page.goto(`/equipe/${rogue.id}?aba=habilidades`);
  const panel = page.getByRole("tabpanel");
  const tiles = panel.locator("button[data-skill-id]");
  await expect(tiles).toHaveCount(10);
  await expect(panel.getByRole("combobox")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  const actions = panel.getByRole("button", { name: /^(Configuração de combate|Redefinir habilidades)$/ });
  await expect(actions).toHaveCount(2);
  const viewportFit = await tiles.or(actions).evaluateAll(elements => {
    const host = elements[0]?.closest("[data-panel-scroll]");
    const panelBounds = host?.getBoundingClientRect();
    return elements.every(el => {
      const box = el.getBoundingClientRect();
      return box.height > 0 && box.width > 0 && box.x >= 0 && box.right <= innerWidth + 1 &&
        box.top >= (panelBounds?.top ?? 0) - 1 && box.bottom <= (panelBounds?.bottom ?? innerHeight) + 1;
    });
  });
  expect(viewportFit, "As dez habilidades e as ações devem caber juntas no painel sem rolar").toBe(true);
  for (const entry of progress.skills) {
    const tile = panel.locator(`button[data-skill-id="${entry.id}"]`);
    await expect(tile).toHaveAccessibleName(`Ver habilidade: ${entry.name}`);
    await expect(tile.locator(`[data-skill-art="${entry.id}"]`)).toBeVisible();
    const kind = { active: "Ativa", passive: "Passiva" }[entry.kind];
    const kindLabel = tile.locator(`[data-skill-kind="${entry.kind}"]`);
    await expect(kindLabel).toHaveText(kind);
    await expect(kindLabel).toBeVisible();
  }
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: info.outputPath("ladino-grade.png"), animations: "disabled" });
  const sneak = panel.locator('button[data-skill-id="sneak-attack"]');
  await expect(sneak).toContainText("1/5");
  const tip = page.getByRole("tooltip");
  if ((page.viewportSize()?.width ?? 0) >= 768) {
    await sneak.hover();
    await expect(tip).toContainText("retaguarda");
    await page.screenshot({ path: info.outputPath("ladino-hover.png"), animations: "disabled" });
    await page.keyboard.press("Escape");
    await expect(tip).toBeHidden();
    await page.mouse.move(0, 0);
    await sneak.focus();
    await expect(tip).toContainText("retaguarda");
    await sneak.press("Enter");
  } else {
    await sneak.tap();
  }
  const detail = page.getByRole("dialog", { name: "Ataque Furtivo", exact: true });
  await expectAdaptiveDialog(page, detail);
  await expect(detail.getByText(/prioriza inimigos posicionados na retaguarda/)).toBeVisible();
  await expect(detail.getByRole("button", { name: "Usar 1 ponto" })).toBeEnabled();
  expect(writes).toBe(0);
  await page.screenshot({ path: info.outputPath("ladino-detalhe.png"), animations: "disabled" });
  await page.keyboard.press("Escape");
  await expect(detail).toBeHidden();
  await panel.getByRole("button", { name: "Ver habilidade: Epidemia", exact: true }).click({ timeout: 4_000 });
  await page.keyboard.press("Escape");
  await sneak.click({ timeout: 4_000 });
  await expect(detail).toBeVisible();
  await page.keyboard.press("Escape");
  expect(writes).toBe(0);
});

test("habilidades: catálogo, aprendizado e prioridade da configuração", async ({ page }) => {
  const state = populatedState();
  await mockApi(page, state);
  const character = state.characters[1];
  if (character?.id !== ids.mage) throw new Error("Mago ausente na fixture.");
  character.level = 35;
  const progress: CharacterSkillProgress = {
    availablePoints: 1,
    skills: [
      { id: "fireball", name: "Bola de Fogo", kind: "active", specializationId: "fire", requiredLevel: 1, rank: 0,
        allowedWeaponIds: ["apprentice-staff", "runed-staff"], allowedWeaponFamilies: ["staff"] },
      { id: "arcane-barrier", name: "Barreira Arcana", kind: "active", specializationId: "arcane", requiredLevel: 1, rank: 1 },
      { id: "combustion", name: "Combustão", kind: "passive", specializationId: "fire", requiredLevel: 1, rank: 1 },
      { id: "arcane-flow", name: "Fluxo Arcano", kind: "passive", specializationId: "arcane", requiredLevel: 1, rank: 1 },
      { id: "ice-armor", name: "Armadura de Gelo", kind: "passive", specializationId: "ice", requiredLevel: 1, rank: 1 },
      { id: "meteor", name: "Meteoro", kind: "active", specializationId: "fire", requiredLevel: 1, rank: 1 },
      { id: "blizzard", name: "Nevasca", kind: "active", specializationId: "ice", requiredLevel: 1, rank: 1 },
      { id: "ice-lance", name: "Lança de Gelo", kind: "active", specializationId: "ice", requiredLevel: 1, rank: 1 },
      { id: "ice-prison", name: "Prisão Glacial", kind: "active", specializationId: "ice", requiredLevel: 1, rank: 0 },
      { id: "arcane-overload", name: "Sobrecarga Arcana", kind: "active", specializationId: "arcane", requiredLevel: 1, rank: 0 },
    ],
  };
  const builds: Record<"pve" | "pvp", CharacterBuild> = {
    pve: characterBuild.parse({
      id: ids.staff, mode: "pve", revision: 1, weaponId: "apprentice-staff", passives: [],
      actions: [{ skillId: "arcane-barrier", rank: 1, condition: { kind: "always" } }],
    }),
    pvp: characterBuild.parse({ id: ids.boots, mode: "pvp", revision: 0, weaponId: "apprentice-staff", actions: [], passives: [] }),
  };
  const path = `**/api/characters/${ids.mage}`;
  await page.route(path, (route) => route.fulfill({ json: { ...character, builds: Object.values(builds) } }));
  await page.route(`${path}/skills`, (route) => route.fulfill({ json: progress }));
  await page.route(`${path}/skills/fireball`, (route) => {
    expect(route.request().method()).toBe("PUT");
    expect(skillRankRequest.parse(route.request().postDataJSON()).rank).toBe(1);
    progress.availablePoints = 0;
    progress.skills = progress.skills.map((skill) => skill.id === "fireball" ? { ...skill, rank: 1 } : skill);
    return route.fulfill({ json: progress });
  });
  await page.route(`${path}/builds/pve`, (route) => {
    const payload = skillLoadoutRequest.parse(route.request().postDataJSON());
    expect(payload).toEqual({
      revision: 1, passives: ["combustion", "arcane-flow"],
      actions: [
        { skillId: "fireball", condition: { kind: "self-hp-below", thresholdBps: 4250 } },
        { skillId: "arcane-barrier", condition: { kind: "always" } },
        { skillId: "meteor", condition: { kind: "always" } },
        { skillId: "blizzard", condition: { kind: "always" } },
      ],
    });
    builds.pve = {
      ...builds.pve, revision: 2, actions: payload.actions.map((action) => ({ ...action, rank: 1 })),
      passives: payload.passives.map((skillId) => ({ skillId, rank: 1 })),
    };
    return route.fulfill({ json: builds.pve });
  });

  await page.goto(`/equipe/${ids.mage}`);
  await page.getByRole("tab", { name: "Habilidades" }).click();
  await expect(page).toHaveURL(/\?aba=habilidades$/);
  const panel = page.getByRole("tabpanel");
  const catalog = panel.getByRole("region", { name: "Habilidades da classe" });
  await expect(panel.getByRole("combobox")).toHaveCount(0);
  await expect(catalog.locator("button[data-skill-id]")).toHaveCount(progress.skills.length);
  for (const skill of progress.skills) {
    const button = catalog.getByRole("button", { name: `Ver habilidade: ${skill.name}`, exact: true });
    await expect(button).toBeVisible();
    await expect(button.locator(`[data-skill-art="${skill.id}"]`)).toBeVisible();
  }
  const fireball = catalog.locator('button[data-skill-id="fireball"]');
  await expect(panel.getByText("1 ponto de habilidade", { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "06-personagem-habilidades");

  await fireball.click();
  const learn = page.getByRole("dialog", { name: "Bola de Fogo", exact: true });
  await expectAdaptiveDialog(page, learn);
  await expect(learn.getByText(/Usa cajados/)).toBeVisible();
  await expect(learn.getByText(/causa dano mágico e queima o alvo/)).toBeVisible();
  await capture(page, "06-aprender-habilidade");
  await page.keyboard.press("Escape");
  await expect(learn).toBeHidden();
  expect(progress.availablePoints).toBe(1);
  await fireball.press("Enter");
  await learn.getByRole("button", { name: "Usar 1 ponto" }).click();
  await expect(learn).toBeHidden();
  await expect(fireball).toContainText("1/5");
  await fireball.click();
  await expect(learn.getByRole("button", { name: "Usar 1 ponto" })).toBeDisabled();
  await page.keyboard.press("Escape");

  const configuration = page.getByRole("dialog", { name: "Configuração de combate", exact: true });
  await panel.getByRole("button", { name: "Configuração de combate" }).click();
  await configuration.getByRole("button", { name: "Editar configuração PvE" }).click();
  const editor = page.getByRole("dialog", { name: "Editar configuração PvE" });
  await expectAdaptiveDialog(page, editor);
  await editor.getByRole("checkbox", { name: "Bola de Fogo", exact: true }).check();
  await editor.getByLabel("Configurar", { exact: true }).selectOption("passive");
  await editor.getByRole("checkbox", { name: "Combustão" }).check();
  await editor.getByRole("checkbox", { name: "Fluxo Arcano" }).check();
  await expect(editor.getByRole("checkbox", { name: "Armadura de Gelo" })).toBeDisabled();
  await editor.getByLabel("Configurar", { exact: true }).selectOption("active");
  await editor.getByRole("checkbox", { name: "Meteoro" }).check();
  await editor.getByRole("button", { name: "Próxima" }).click();
  await editor.getByRole("checkbox", { name: "Nevasca" }).check();
  await expect(editor.getByText("4/4 ativas · 2/2 passivas")).toBeVisible();
  await expect(editor.getByRole("checkbox", { name: "Lança de Gelo" })).toBeDisabled();
  await expect(editor.getByLabel("Configurar", { exact: true }).locator("option")).toHaveText(["Ativas", "Passivas", "Prioridade e condições"]);
  await capture(page, "06-limite-ativas");
  await editor.getByLabel("Configurar", { exact: true }).selectOption("priority");
  await editor.getByLabel("Ação para configurar").selectOption("fireball");
  await editor.getByRole("button", { name: "Aumentar prioridade de Bola de Fogo" }).click();
  await editor.getByLabel("Condição de uso").first().selectOption("self-hp-below");
  await editor.getByLabel("Limite de vida (%)").fill("42.5");
  await expect.poll(() => editor.locator("[data-dialog-body]").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await capture(page, "06-editar-configuracao-habilidades");
  await editor.getByRole("button", { name: "Salvar configuração" }).click();
  await expect(editor).toBeHidden();
  const priority = configuration.getByRole("list", { name: "Prioridade das ações" });
  await expect(priority.getByRole("listitem").first()).toContainText("Bola de Fogo");
  await expect(priority.getByText("Vida própria abaixo de 42,5%")).toBeVisible();
  await expect(priority.getByText("Meteoro", { exact: true })).toBeVisible();
  await expect(priority.getByText("Nevasca", { exact: true })).toBeVisible();
  const passives = configuration.getByRole("list", { name: "Passivas equipadas" });
  await expect(passives.getByRole("listitem")).toHaveText(["Combustão", "Fluxo Arcano"]);
  await capture(page, "06-configuracao-salva");
  await configuration.getByRole("button", { name: "PvP", exact: true }).click();
  await expect(configuration.getByText("Nenhuma ação equipada no PvP.")).toBeVisible();
  await expect(configuration.getByRole("list", { name: "Passivas equipadas" }).getByText("Espaço livre")).toHaveCount(2);
  await expectNoHorizontalOverflow(page);
});

// D-309: mudar habilidades não encerra coleta nem fabricação; expedições e dungeons continuam encerradas.
const skillScenarios = [
  { label: "coleta", closes: false, activity: () => gatheringActivity(ids.mage, "green-fields:silverleaf-meadow", 5 * 60_000) },
  { label: "fabricação", closes: false, activity: () => craftingActivity(ids.mage, [{ recipeId: "smelt-copper-ingot", quantity: 3 }], 0) },
  { label: "expedição", closes: true, activity: () => runningActivity(ids.mage, 0) },
] as const;

for (const { label, closes, activity } of skillScenarios) {
  test(`habilidades com ${label} em andamento: ${closes ? "avisam" : "não avisam"} sobre o encerramento`, async ({ page }) => {
    const state = populatedState();
    state.professions = emptyProfessionsMock();
    state.activities = [activity()];
    await mockApi(page, state);
    const character = state.characters[1];
    if (character?.id !== ids.mage) throw new Error("Mago ausente na fixture.");
    character.level = 10;
    const progress: CharacterSkillProgress = {
      availablePoints: 1,
      skills: [
        { id: "arcane-barrier", name: "Barreira Arcana", kind: "active", specializationId: "arcane", requiredLevel: 1, rank: 1 },
        { id: "combustion", name: "Combustão", kind: "passive", specializationId: "fire", requiredLevel: 1, rank: 1 },
      ],
    };
    const build = characterBuild.parse({
      id: ids.staff, mode: "pve", revision: 1, weaponId: "apprentice-staff", passives: [],
      actions: [{ skillId: "arcane-barrier", rank: 1, condition: { kind: "always" } }],
    });
    const path = `**/api/characters/${ids.mage}`;
    await page.route(path, (route) => route.fulfill({ json: { ...character, builds: [build] } }));
    await page.route(`${path}/skills`, (route) => route.fulfill({ json: progress }));
    await page.route(`${path}/skills/arcane-barrier`, (route) => {
      progress.availablePoints = 0;
      progress.skills = progress.skills.map((skill) => skill.id === "arcane-barrier" ? { ...skill, rank: 2 } : skill);
      return route.fulfill({ json: progress });
    });

    await page.goto(`/equipe/${ids.mage}?aba=habilidades`);
    const panel = page.getByRole("tabpanel");
    const barrier = panel.getByRole("button", { name: "Ver habilidade: Barreira Arcana" });
    await barrier.click();
    const rank = page.getByRole("dialog", { name: "Barreira Arcana", exact: true });
    await expectAdaptiveDialog(page, rank);
    await expect(rank.getByText("A expedição em andamento será encerrada com as recompensas já obtidas.")).toHaveCount(closes ? 1 : 0);
    await rank.getByRole("button", { name: "Usar 1 ponto" }).click();
    await expect(rank).toBeHidden();
    await expect(barrier).toContainText("2/5");
    expect(state.activities[0]?.finishedAt).toBeNull();

    await panel.getByRole("button", { name: "Configuração de combate" }).click();
    await page.getByRole("dialog", { name: "Configuração de combate", exact: true }).getByRole("button", { name: "Editar configuração PvE" }).click();
    const editor = page.getByRole("dialog", { name: "Editar configuração PvE" });
    await expectAdaptiveDialog(page, editor);
    await expect(editor.getByText(/encerra a expedição em andamento/)).toHaveCount(closes ? 1 : 0);
  });
}
