import type {
  CombatContent,
  GameRules,
  LocationDefinition,
  LocationEncounter,
  MonsterDefinition,
  PveActivityRules,
} from "@medieval-rpg/game-types";
import { experimentalBalancedContent, experimentalBalancedRules } from "./experimental-balance.js";
import { freezeFixture } from "./experimental.js";

// Valores experimentais aprovados em D-287 para o Vertical Slice. Não são parâmetros finais.
const contentVersion = "0.1.0-experimental.4";

const wildBoar: MonsterDefinition = {
  id: "wild-boar",
  level: 3,
  primaryStats: { strength: 10, intelligence: 0, vitality: 8, agility: 3, spirit: 1 },
  secondaryStats: {
    maxHp: 160,
    maxMp: 0,
    physicalAttack: 24,
    magicAttack: 0,
    physicalDefense: 14,
    magicDefense: 6,
    attackSpeedBonusBps: 0,
    evasionChanceBps: 0,
    healingPower: 0,
    manaRegenBpsPerSecond: 0,
    criticalChanceBps: 500,
    blockChanceBps: 0,
  },
  build: { weaponId: "boar-tusk", actions: [], passives: [] },
};

export const verticalSliceRules = freezeFixture<GameRules>({
  ...experimentalBalancedRules,
  versions: { ...experimentalBalancedRules.versions, contentVersion },
});

export const verticalSliceContent = freezeFixture<CombatContent>({
  ...experimentalBalancedContent,
  contentVersion,
  weapons: [
    ...experimentalBalancedContent.weapons,
    { id: "boar-tusk", basicDamageType: "physical", baseDamage: 6, baseAttackIntervalMs: 2_200 },
  ],
  monsters: [...experimentalBalancedContent.monsters, wildBoar],
});

export const verticalSliceActivityRules = freezeFixture<PveActivityRules>({
  version: "pve-activity-0.1.0-experimental.1",
  experienceCurve: { kind: "quadratic", coefficient: 50 },
  searchMs: 5_000,
  encounterMaxMs: 60_000,
  defeatRecoveryMs: 120_000,
  maxConsecutiveFailures: 3,
  rest: { hpBelowBps: 7_000, mpBelowBps: 3_000, regenBpsPerSecond: 200 },
  potion: { itemId: "minor-health-potion", hpBelowBps: 5_000, healBps: 4_000 },
});

export const expeditionActivityRules = freezeFixture<PveActivityRules>({
  ...verticalSliceActivityRules,
  version: "pve-activity-0.1.0-experimental.2",
  termination: "death-or-supplies",
});

export const greenFields = freezeFixture<LocationDefinition & { encounters: readonly [LocationEncounter, LocationEncounter] }>({
  id: "green-fields",
  mode: "solo",
  minimumLevel: 1,
  encounters: [
    {
      monsterId: "wild-wolf",
      weight: 7_000,
      experience: 10,
      gold: { min: 1, max: 3 },
      drops: [
        { kind: "stack", itemId: "wolf-pelt", chanceBps: 2_500, quantity: 1 },
        { kind: "stack", itemId: "minor-health-potion", chanceBps: 300, quantity: 1 },
      ],
    },
    {
      monsterId: "wild-boar",
      weight: 3_000,
      experience: 16,
      gold: { min: 2, max: 5 },
      drops: [
        { kind: "stack", itemId: "boar-tusk", chanceBps: 2_000, quantity: 1 },
        { kind: "stack", itemId: "minor-health-potion", chanceBps: 600, quantity: 1 },
        { kind: "equipment", definitionId: "training-boots", chanceBps: 50 },
      ],
    },
  ],
});
