import { describe, expect, test } from "vitest";
import {
  arenaReferenceMember, classGearArenaTraining, currentContent, mvpGearArenaTraining, mvpRankedArena, rankedArenaPolicy, rebalancedArenaTraining, rebalancedRankedArena,
} from "../packages/game-content/src/index.js";
import {
  advanceCombat, createPvpTrioInput, rankedEloDelta, rankedTeamPower, regenerateRankedAttempts,
  resumeCombat, simulatePvpMatch, spendRankedAttempt,
} from "../packages/game-engine/src/index.js";
import type { PvpTeam } from "../packages/game-types/src/index.js";

const policy = rankedArenaPolicy;
const interval = policy.attemptIntervalMs;

describe("tentativas ranqueadas", () => {
  test("renova nos limites exatos, preserva a fração e não acumula recarga além do teto", () => {
    const full = { remaining: 12, nextAtMs: null };
    const first = spendRankedAttempt(full, 100, policy);
    const second = spendRankedAttempt(first, 1_000, policy);
    expect(first).toEqual({ remaining: 11, nextAtMs: 100 + interval });
    expect(second).toEqual({ remaining: 10, nextAtMs: 100 + interval });
    expect(regenerateRankedAttempts(second, 99 + interval, policy)).toEqual(second);
    expect(regenerateRankedAttempts(second, 100 + interval, policy)).toEqual({ remaining: 11, nextAtMs: 100 + 2 * interval });
    expect(regenerateRankedAttempts(second, 100 + 2 * interval, policy)).toEqual(full);
    expect(spendRankedAttempt(second, 100 + 100 * interval, policy))
      .toEqual({ remaining: 11, nextAtMs: 100 + 101 * interval });
    expect(spendRankedAttempt({ remaining: 0, nextAtMs: 100 }, 100, policy))
      .toEqual({ remaining: 0, nextAtMs: 100 + interval });
    expect(() => spendRankedAttempt({ remaining: 0, nextAtMs: 100 }, 99, policy)).toThrow(/sem tentativas/);
    expect(() => regenerateRankedAttempts({ remaining: 11, nextAtMs: null }, 100, policy)).toThrow(/saldo/);
  });
});

describe("Elo ranqueado", () => {
  test("pontua vitória, surpresa e empate sem criar Elo", () => {
    expect(rankedEloDelta(1500, 1500, "victory", policy)).toBe(16);
    expect(rankedEloDelta(1500, 1500, "defeat", policy)).toBe(-16);
    expect(rankedEloDelta(1500, 1500, "draw", policy)).toBe(0);
    expect(rankedEloDelta(1400, 1600, "victory", policy)).toBe(24);
    expect(rankedEloDelta(1400, 1600, "draw", policy)).toBe(8);
    expect(rankedEloDelta(1600, 1400, "draw", policy)).toBe(-8);
    expect(rankedEloDelta(1600, 1400, "defeat", policy)).toBe(-24);
    expect(rankedEloDelta(0, 0, "defeat", policy)).toBe(0);
    expect(rankedEloDelta(1, 2, "victory", policy)).toBe(2);
    expect(rankedEloDelta(2, 1, "defeat", policy)).toBe(-2);
  });
});

const attackers: PvpTeam = [
  arenaReferenceMember("warrior", 10, "front"), arenaReferenceMember("mage", 10, "middle"), arenaReferenceMember("cleric", 10, "rear"),
];
function opponents(level: number): PvpTeam {
  return [
    { ...arenaReferenceMember("paladin", level, "front"), id: "enemy-paladin" },
    { ...arenaReferenceMember("rogue", level, "middle"), id: "enemy-rogue" },
    { ...arenaReferenceMember("archer", level, "rear"), id: "enemy-archer" },
  ];
}

test("mitigação preserva atributos, alonga a partida de referência e mantém o checkpoint reproduzível", () => {
  const { combatRules, content } = mvpRankedArena;
  const teams = { attackers, defenders: opponents(10), seed: "m4.04-mitigation" };
  const input = createPvpTrioInput(teams, mvpRankedArena);
  const training = createPvpTrioInput(teams, mvpGearArenaTraining);
  expect(input.attackers).toEqual(training.attackers);
  expect(input.defenders).toEqual(training.defenders);
  const baseline = simulatePvpMatch(training, mvpGearArenaTraining);
  const full = simulatePvpMatch(input, mvpRankedArena, { trace: true });
  if (baseline.status !== "completed" || full.status !== "completed") throw new Error("Resultados incompletos.");
  expect(full.durationMs).toBeGreaterThan(baseline.durationMs);
  const partial = advanceCombat(input, combatRules, content, 5_000);
  if (partial.status !== "in-progress") throw new Error("Precisa haver um checkpoint no corte.");
  expect(resumeCombat(JSON.parse(JSON.stringify(partial.checkpoint)), combatRules, content)).toEqual(
    simulatePvpMatch(input, mvpRankedArena),
  );
  const mirror = createPvpTrioInput({ attackers: teams.defenders, defenders: teams.attackers, seed: teams.seed }, mvpRankedArena);
  const swapped = simulatePvpMatch(mirror, mvpRankedArena);
  expect(swapped).toMatchObject({ status: "completed", durationMs: full.durationMs });
  const swappedOutcome = full.outcome.kind === "draw" ? full.outcome
    : { kind: "victory", winner: full.outcome.winner === "attackers" ? "defenders" : "attackers" };
  expect(swapped).toHaveProperty("outcome", swappedOutcome);
});

test("poder de combate responde ao nível real e ao equipamento", () => {
  const { combatRules, content } = mvpRankedArena;
  const seed = "m4.04-power";
  const low = createPvpTrioInput({ attackers, defenders: opponents(10), seed }, mvpRankedArena);
  const high = createPvpTrioInput({ attackers, defenders: opponents(30), seed }, mvpRankedArena);
  const equipment = { ...attackers[0], modifiers: [{ kind: "flat", stat: "maxHp", amount: 150 }] } as const;
  const equipped = createPvpTrioInput({ attackers: [equipment, attackers[1], attackers[2]], defenders: opponents(10), seed }, mvpRankedArena);
  expect(rankedTeamPower(high.defenders, combatRules, content)).toBeGreaterThan(rankedTeamPower(low.defenders, combatRules, content));
  expect(rankedTeamPower(equipped.attackers, combatRules, content)).toBeGreaterThan(rankedTeamPower(low.attackers, combatRules, content));
});

describe("conteúdo de combate da ranqueada (M4.07.a)", () => {
  const weaponIds = [...new Set(currentContent.inventory.equipment.flatMap(({ weaponId }) => (weaponId === undefined ? [] : [weaponId])))];
  const profile = (content: typeof mvpRankedArena.content, id: string) => content.weapons.find((weapon) => weapon.id === id);

  test("o treino tem perfil para toda arma do inventário vigente", () => {
    expect(weaponIds.length).toBeGreaterThan(0);
    for (const id of weaponIds) expect(profile(classGearArenaTraining.content, id), id).toBeDefined();
  });

  test("treino e ranqueada usam as mesmas habilidades e armas do catálogo vigente", () => {
    expect(rebalancedArenaTraining.content).toBe(rebalancedRankedArena.content);
    expect(rebalancedRankedArena.content.weapons).toEqual(currentContent.combat.weapons);
    const identities = (content: typeof mvpRankedArena.content) => content.skills.map(({ id, kind }) => ({ id, kind }));
    expect(identities(rebalancedRankedArena.content)).toEqual(identities(currentContent.combat));
    for (const id of weaponIds) expect(profile(rebalancedRankedArena.content, id), id).toBeDefined();
  });

  test("na versão histórica .1 faltam à ranqueada as seis armas de patamar 3, e o Machado de ferro difere do treino", () => {
    const missing = weaponIds.filter((id) => profile(mvpRankedArena.content, id) === undefined);
    expect(missing.sort()).toEqual(["emberheart-staff", "fang-stiletto", "oakheart-longbow", "oathkeeper-mace", "pilgrim-staff", "tuskbreaker-axe"]);
    expect(profile(mvpRankedArena.content, "iron-axe")?.baseAttackIntervalMs).toBe(2_500);
    expect(profile(classGearArenaTraining.content, "iron-axe")?.baseAttackIntervalMs).toBe(2_000);
  });
});
