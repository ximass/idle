import {
  BPS_SCALE, type CombatContent, type EffectDefinition, type GameRules, type PveActivityRules,
  type PvpMatchDefinition, type WorldCatalog,
} from "@medieval-rpg/game-types";
import { freezeFixture } from "./experimental.js";
import {
  unifiedArenaTraining, unifiedContent, unifiedDungeonRules, unifiedExpeditionRules, unifiedRankedArena,
  unifiedRules, unifiedWaveCombatRules, unifiedWaveRules, unifiedWorldCatalog,
} from "./unified-skills.js";
import type { WavePace } from "./waves.js";

// D-351. Cada variante parte de .16, sem acumular fatores entre modos ou alterar os ranks originais.
function withDamageFactors(contentVersion: string, factors: Readonly<Record<string, number>>): CombatContent {
  return freezeFixture<CombatContent>({
    ...unifiedContent, contentVersion,
    skills: unifiedContent.skills.map((skill) => {
      const factor = factors[skill.id];
      if (skill.kind !== "active" || factor === undefined) return skill;
      const scale = (bps: number) => Math.round(bps * factor / BPS_SCALE);
      const adjust = (effect: EffectDefinition): EffectDefinition => {
        if (effect.kind === "damage") return { ...effect, powerMultiplierBps: scale(effect.powerMultiplierBps) };
        if (effect.kind === "periodic" && effect.effect.kind === "damage") {
          return { ...effect, effect: { ...effect.effect, powerMultiplierBps: scale(effect.effect.powerMultiplierBps) } };
        }
        return effect;
      };
      return { ...skill, ranks: skill.ranks.map((rank) => ({ ...rank, effects: rank.effects.map(adjust) })) };
    }),
  });
}

function withContent(rules: GameRules, { contentVersion }: CombatContent): GameRules {
  return freezeFixture({ ...rules, versions: { ...rules.versions, contentVersion } });
}

const sharedDamageFactors = {
  "holy-judgment": 12_500, "divine-flame": 18_000, "righteous-strike": 13_000, "divine-hammer": 12_500,
} as const;
export const rebalancedContent = withDamageFactors("0.1.0-experimental.18", sharedDamageFactors);
export const rebalancedRules = withContent(unifiedRules, rebalancedContent);
export const rebalancedWaveCombatRules = withContent(unifiedWaveCombatRules, rebalancedContent);
export const rebalancedWorldCatalog = freezeFixture<WorldCatalog>({
  ...unifiedWorldCatalog, version: "world-0.1.0-experimental.4", contentVersion: rebalancedContent.contentVersion,
});
export const rebalancedExpeditionRules = freezeFixture<PveActivityRules>({
  ...unifiedExpeditionRules, version: "pve-activity-0.1.0-experimental.20",
});
export function rebalancedWaveRules(pace: WavePace): PveActivityRules {
  return freezeFixture({
    ...unifiedWaveRules(pace), version: `pve-activity-0.1.0-experimental.21-${pace}`,
  });
}
export const rebalancedDungeonRules = freezeFixture<PveActivityRules>({
  ...unifiedDungeonRules, version: "pve-dungeon-0.1.0-experimental.12",
});

// D-353. Treino e ranqueada compartilham as regras de combate, inclusive a escala do dano.
const arenaContent = withDamageFactors("0.1.0-experimental.19", {
  ...sharedDamageFactors,
  "brutal-strike": 7_000, whirlwind: 4_500, meteor: 6_500, "precise-shot": 12_500,
  "sneak-attack": 14_000, "poisoned-blade": 17_500,
});
const arenaCombatRules = withContent({
  ...unifiedRankedArena.combatRules, damageDealtBps: 1_350,
  mitigation: { capBps: 4_000, halfPoint: 250 },
  critical: { ...unifiedRankedArena.combatRules.critical, baseChanceBps: 1_500, damageMultiplierBps: 21_000 },
}, arenaContent);

export const rebalancedArenaTraining = freezeFixture<PvpMatchDefinition>({
  rules: { ...unifiedArenaTraining.rules, version: "pvp-training-0.1.0-experimental.6" },
  combatRules: arenaCombatRules, content: arenaContent,
});
export const rebalancedRankedArena = freezeFixture<PvpMatchDefinition>({
  rules: { ...unifiedRankedArena.rules, version: "pvp-ranked-0.1.0-experimental.4" },
  combatRules: arenaCombatRules, content: arenaContent,
});
