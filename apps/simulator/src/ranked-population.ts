import { currentContent, rebalancedRankedArena, rankedArenaPolicy as policy } from "@medieval-rpg/game-content";
import {
  createPvpTrioInput, createRandomState, nextRandomInt, type RankedAttempts, powersWithinRankedRange, rankedEloDelta,
  rankedTeamPower, regenerateRankedAttempts, simulatePvpMatch, spendRankedAttempt,
} from "@medieval-rpg/game-engine";
import type { ClassId, CombatContent, CombatPosition, PvpMatchDefinition, PvpTeam } from "@medieval-rpg/game-types";
import { deriveActivitySeed, trioCompositions } from "./activity.js";
import { type BuildOptions, simulatedBuild } from "./builds.js";

const compositions = trioCompositions();
const levelBands = [4, 6, 8, 10, 15, 20, 30];
const scenarios = [
  { id: "homogeneous", accounts: 32, mixed: false, burst: false },
  { id: "mixed", accounts: 64, mixed: true, burst: false },
  { id: "sparse", accounts: 12, mixed: true, burst: false },
  { id: "burst", accounts: 32, mixed: false, burst: true },
] as const;

interface SimulatedAccount {
  readonly id: number;
  readonly trio: PvpTeam;
  readonly power: number;
  readonly defenses: number[];
  attempts: RankedAttempts;
  rating: number;
}

function trio(
  id: string, [front, middle, rear]: readonly [ClassId, ClassId, ClassId], level: number, build: BuildOptions, content: CombatContent,
): PvpTeam {
  function member(classId: ClassId, position: CombatPosition) {
    const { weaponId, modifiers, allocated, skillLoadout } = simulatedBuild(classId, level, build, content);
    return { id: `${id}-${position}`, classId, level, position, weaponId, modifiers, allocated, skillLoadout };
  }
  return [member(front, "front"), member(middle, "middle"), member(rear, "rear")];
}

function runPopulation(
  baseSeed: string, scenario: typeof scenarios[number], arena: PvpMatchDefinition,
) {
  const { combatRules, content } = arena;
  let random = createRandomState(baseSeed, "ranked-population-v1", scenario.id);
  function roll(limit: number) {
    const draw = nextRandomInt(random, limit);
    random = draw.state;
    return draw.value;
  }
  const reference = trio("reference", ["warrior", "mage", "cleric"], 10, { profile: "reference", variant: 1 }, content);
  const accounts = Array.from({ length: scenario.accounts }, (_, id): SimulatedAccount => {
    const composition = compositions[roll(compositions.length)];
    const level = scenario.mixed ? levelBands[roll(levelBands.length)] : 10;
    if (composition === undefined || level === undefined) throw new Error("Perfil simulado inválido.");
    const team = trio(String(id), composition, level, {
      profile: id % 2 === 0 ? "planned" : "equipped", variant: 1, inventory: currentContent.inventory,
    }, content);
    const input = createPvpTrioInput({ attackers: team, defenders: reference, seed: baseSeed }, arena);
    return {
      id, trio: team, power: rankedTeamPower(input.attackers, combatRules, content), defenses: [],
      rating: policy.initialRating + (scenario.mixed ? roll(501) - 250 : 0),
      attempts: { remaining: policy.maxAttempts, nextAtMs: null },
    };
  });

  const blocked = { rating: 0, power: 0, repeat: 0, exposure: 0, attempts: 0 };
  const lastPair = new Map<string, number>();
  const pairKey = (a: number, b: number) => `${Math.min(a, b)}:${Math.max(a, b)}`;
  const ratingTotal = accounts.reduce((sum, account) => sum + account.rating, 0);
  let completed = 0;
  let draws = 0;
  for (let block = 0; block < policy.maxAttempts; block += 1) {
    const now = scenario.burst ? 0 : block * policy.attemptIntervalMs;
    const order = accounts.map((account) => ({ account, order: roll(2 ** 32) })).sort((a, b) => a.order - b.order);
    for (const { account: attack } of order) {
      if (regenerateRankedAttempts(attack.attempts, now, policy).remaining === 0) { blocked.attempts += 1; continue; }
      const byRating = accounts.filter((option) => option !== attack && Math.abs(attack.rating - option.rating) <= policy.maxRatingGap);
      if (byRating.length === 0) { blocked.rating += 1; continue; }
      const byPower = byRating.filter((option) => powersWithinRankedRange(attack.power, option.power, policy.maxPowerRatioBps));
      if (byPower.length === 0) { blocked.power += 1; continue; }
      const byPair = byPower.filter((option) => (lastPair.get(pairKey(attack.id, option.id)) ?? -Infinity) <= now - policy.rematchIntervalMs);
      if (byPair.length === 0) { blocked.repeat += 1; continue; }
      const defense = byPair.filter((option) => option.defenses.length < policy.defenseLimit).sort((a, b) =>
        Math.abs(attack.rating - a.rating) - Math.abs(attack.rating - b.rating) || a.defenses.length - b.defenses.length || a.id - b.id,
      )[0];
      if (defense === undefined) { blocked.exposure += 1; continue; }

      const pair = pairKey(attack.id, defense.id);
      const seed = deriveActivitySeed(baseSeed, "ranked-population-v1", `${scenario.id}:${block}:${attack.id}:${defense.id}`);
      const input = createPvpTrioInput({ attackers: attack.trio, defenders: defense.trio, seed }, arena);
      const result = simulatePvpMatch(input, arena);
      if (result.status !== "completed") throw new Error(`Falha de combate na população simulada: ${result.message}`);
      const outcome = result.outcome.kind === "draw" ? "draw" : result.outcome.winner === "attackers" ? "victory" : "defeat";
      const delta = rankedEloDelta(attack.rating, defense.rating, outcome, policy);
      attack.rating += delta;
      defense.rating -= delta;
      attack.attempts = spendRankedAttempt(attack.attempts, now, policy);
      defense.defenses.push(now);
      lastPair.set(pair, now);
      completed += 1;
      draws += Number(outcome === "draw");
    }
  }
  const ratings = accounts.map(({ rating }) => rating);
  return {
    ...scenario, demand: scenario.accounts * policy.maxAttempts, completed, draws, blocked,
    maxDefenses: Math.max(...accounts.map(({ defenses }) => defenses.length)),
    ratingDeltaSum: ratings.reduce((sum, rating) => sum + rating, 0) - ratingTotal,
    minRating: Math.min(...ratings), maxRating: Math.max(...ratings),
  };
}

/** Um dia de demanda sintética. Os trios mantêm equipamento e build constantes nesse período. */
export function simulateRankedPopulation(baseSeed: string, arena = rebalancedRankedArena) {
  return {
    baseSeed, rulesVersion: arena.rules.version, versions: arena.combatRules.versions,
    inventory: currentContent.inventory.version,
    seedDerivation: "ranked-population-v1", policy,
    scenarios: scenarios.map((scenario) => runPopulation(baseSeed, scenario, arena)),
  };
}
