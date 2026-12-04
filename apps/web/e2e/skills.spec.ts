import {
  type CharacterBuild, type CharacterSkillProgress, characterBuild, skillLoadoutRequest, skillRankRequest,
} from "@medieval-rpg/contracts";
import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState, runningActivity } from "./mock-api";
import { craftingActivity, emptyProfessionsMock, gatheringActivity } from "./professions-fixture";

test("habilidades: catálogo, aprendizado e prioridade da configuração", async ({ page }) => {
  const state = populatedState();
  await mockApi(page, state);
  const character = state.characters[1];
  if (character?.id !== ids.mage) throw new Error("Mago ausente na fixture.");
  const progress: CharacterSkillProgress = {
    availablePoints: 1,
    skills: [
      { id: "fireball", name: "Bola de Fogo", kind: "active", specializationId: "fire", requiredLevel: 1, rank: 0,
        allowedWeaponIds: ["apprentice-staff", "runed-staff"], allowedWeaponFamilies: ["staff"] },
      { id: "arcane-barrier", name: "Barreira Arcana", kind: "active", specializationId: "arcane", requiredLevel: 1, rank: 1 },
      { id: "combustion", name: "Combustão", kind: "passive", specializationId: "fire", requiredLevel: 1, rank: 1 },
      { id: "arcane-flow", name: "Fluxo Arcano", kind: "passive", specializationId: "arcane", requiredLevel: 1, rank: 1 },
      { id: "ice-armor", name: "Armadura de Gelo", kind: "passive", specializationId: "ice", requiredLevel: 1, rank: 1 },
      { id: "meteor", name: "Meteoro", kind: "ultimate", specializationId: "fire", requiredLevel: 7, rank: 1 },
      { id: "blizzard", name: "Nevasca", kind: "ultimate", specializationId: "ice", requiredLevel: 7, rank: 1 },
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
  for (const [kind, count] of [["Ativa", 2], ["Passiva", 3], ["Suprema", 2]] as const) {
    const labels = catalog.getByText(kind, { exact: true });
    await expect(labels).toHaveCount(count);
    await expect(labels.first()).toBeVisible();
  }
  const fireball = panel.getByRole("listitem").filter({ has: page.getByText("Bola de Fogo", { exact: true }) });
  await expect(fireball.getByText("Usa cajados")).toBeVisible();
  await expect(fireball.getByText(/causa dano mágico e queima o alvo/)).toBeVisible();
  await expect(fireball.locator("svg path")).toHaveAttribute("d", /^M/);
  await expect(panel.getByText("1 ponto de habilidade", { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "06-personagem-habilidades");

  await fireball.getByRole("button", { name: "Aprender Bola de Fogo" }).click();
  const learn = page.getByRole("dialog", { name: "Aprender Bola de Fogo" });
  await expectAdaptiveDialog(page, learn);
  await capture(page, "06-aprender-habilidade");
  await learn.getByRole("button", { name: "Usar 1 ponto" }).click();
  await expect(learn).toBeHidden();
  await expect(fireball.getByText(/Rank 1\/5/)).toBeVisible();
  await expect(fireball.getByRole("button", { name: "Aprimorar Bola de Fogo" })).toBeDisabled();

  await panel.getByRole("button", { name: "Editar configuração PvE" }).click();
  const editor = page.getByRole("dialog", { name: "Editar configuração PvE" });
  await expectAdaptiveDialog(page, editor);
  await editor.getByRole("checkbox", { name: "Bola de Fogo", exact: true }).check();
  await editor.getByRole("checkbox", { name: "Combustão" }).check();
  await editor.getByRole("checkbox", { name: "Fluxo Arcano" }).check();
  await expect(editor.getByRole("checkbox", { name: "Armadura de Gelo" })).toBeDisabled();
  await editor.getByRole("checkbox", { name: "Meteoro" }).check();
  await expect(editor.getByRole("checkbox", { name: "Nevasca" })).toBeDisabled();
  await editor.getByRole("button", { name: "Aumentar prioridade de Bola de Fogo" }).click();
  await editor.getByLabel("Condição de uso").first().selectOption("self-hp-below");
  await editor.getByLabel("Limite de vida (%)").fill("42.5");
  await capture(page, "06-editar-configuracao-habilidades");
  await editor.getByRole("button", { name: "Salvar configuração" }).click();
  await expect(editor).toBeHidden();
  const priority = panel.getByRole("list", { name: "Prioridade das ações" });
  await expect(priority.getByRole("listitem").first()).toContainText("Bola de Fogo");
  await expect(priority.getByText("Vida própria abaixo de 42,5%")).toBeVisible();
  await expect(priority.getByText("Meteoro", { exact: true })).toBeVisible();
  const passives = panel.getByRole("list", { name: "Passivas equipadas" });
  await expect(passives.getByRole("listitem")).toHaveText(["Combustão", "Fluxo Arcano"]);
  const fire = panel.getByRole("region", { name: "Fogo" });
  await expect(fire.getByText("3 de 3 aprendidas")).toBeVisible();
  await expect(fire.getByRole("listitem").filter({ has: page.getByText("Bola de Fogo", { exact: true }) })
    .getByText("PvE", { exact: true })).toBeVisible();
  await capture(page, "06-configuracao-salva");
  await panel.getByRole("button", { name: "PvP", exact: true }).click();
  await expect(panel.getByText("Nenhuma ação equipada no PvP.")).toBeVisible();
  await expect(panel.getByRole("list", { name: "Passivas equipadas" }).getByText("Espaço livre")).toHaveCount(2);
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
    await panel.getByRole("button", { name: "Aprimorar Barreira Arcana" }).click();
    const rank = page.getByRole("dialog", { name: "Aprimorar Barreira Arcana" });
    await expectAdaptiveDialog(page, rank);
    await expect(rank.getByText("A expedição em andamento será encerrada com as recompensas já obtidas.")).toHaveCount(closes ? 1 : 0);
    await rank.getByRole("button", { name: "Usar 1 ponto" }).click();
    await expect(rank).toBeHidden();
    await expect(panel.getByText(/Rank 2\/5/).first()).toBeVisible();
    expect(state.activities[0]?.finishedAt).toBeNull();

    await panel.getByRole("button", { name: "Editar configuração PvE" }).click();
    const editor = page.getByRole("dialog", { name: "Editar configuração PvE" });
    await expectAdaptiveDialog(page, editor);
    await expect(editor.getByText(/encerra a expedição em andamento/)).toHaveCount(closes ? 1 : 0);
  });
}
