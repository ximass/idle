import type {
  ActivityDrop, CombatContent, DungeonDefinition, GameRules, PveActivityRules, PvpMatchDefinition, PvpMatchRules, WeaponProfile,
} from "@medieval-rpg/game-types";
import { freezeFixture } from "./experimental.js";
import { classArmorIds, classWeaponIds } from "./experimental-inventory.js";
import {
  bossRarity, dungeonStageRarity, equipment, fangDenGear, mvpDungeonEntryRules, mvpExpeditionPacingRules, mvpGearArenaTrainingRules,
  mvpGearContent, mvpGearRules, tierOneArmor,
} from "./mvp-gear.js";

// Equipamentos de classe (M4.06). Perfis, níveis e chances de drop são experimentais.
const contentVersion = "0.1.0-experimental.12";

/** Armas de classe de patamar 3 (nível 10): o intervalo próximo ao das armas iniciais preserva o dano por segundo. */
const classWeaponProfiles: readonly WeaponProfile[] = [
  { id: "tuskbreaker-axe", family: "axe", basicDamageType: "physical", baseDamage: 10, baseAttackIntervalMs: 1_850 },
  { id: "oathkeeper-mace", family: "mace", basicDamageType: "physical", baseDamage: 8, baseAttackIntervalMs: 1_950 },
  { id: "oakheart-longbow", family: "bow", basicDamageType: "physical", baseDamage: 8, baseAttackIntervalMs: 1_800 },
  { id: "fang-stiletto", family: "dagger", basicDamageType: "physical", baseDamage: 6, baseAttackIntervalMs: 1_400 },
  { id: "emberheart-staff", family: "staff", basicDamageType: "magic", baseDamage: 8, baseAttackIntervalMs: 1_900 },
  { id: "pilgrim-staff", family: "staff", basicDamageType: "magic", baseDamage: 6, baseAttackIntervalMs: 2_000 },
];

/**
 * O Machado de ferro passa de 2.500 ms para 2.000 ms: com o dano da arma pesando cerca de 10% do golpe, o intervalo
 * lento deixava o machado abaixo da Espada de treino.
 */
function revise(weapon: WeaponProfile): WeaponProfile {
  return weapon.id === "iron-axe" ? { ...weapon, baseAttackIntervalMs: 2_000 } : weapon;
}

export const classGearContent = freezeFixture<CombatContent>({
  ...mvpGearContent,
  contentVersion,
  weapons: [...mvpGearContent.weapons.map(revise), ...classWeaponProfiles],
});

export const classGearRules = freezeFixture<GameRules>({
  ...mvpGearRules,
  versions: { ...mvpGearRules.versions, contentVersion },
});

/** Expedições solo com as armas novas; os drops de Campos Verdes não mudam. */
export const classGearExpeditionRules = freezeFixture<PveActivityRules>({
  ...mvpExpeditionPacingRules,
  version: "pve-activity-0.1.0-experimental.10",
});

/** Mantém a restauração de HP e MP na entrada da dungeon (`experimental.6`). */
export const classGearDungeonRules = freezeFixture<PveActivityRules>({
  ...mvpDungeonEntryRules,
  version: "pve-dungeon-0.1.0-experimental.7",
});

export const autoPotionDungeonRules = freezeFixture<PveActivityRules>({
  ...classGearDungeonRules,
  version: "pve-dungeon-0.1.0-experimental.8",
  potion: { ...classGearDungeonRules.potion, duringCombat: true },
});

const tierOne = new Set<string>(tierOneArmor);

function withoutTierOneArmor(drops: readonly ActivityDrop[]): ActivityDrop[] {
  return drops.filter((drop) => drop.kind !== "equipment" || !tierOne.has(drop.definitionId));
}

const [firstStage, secondStage, thirdStage] = fangDenGear.stages;
if (firstStage === undefined || secondStage === undefined || thirdStage === undefined) {
  throw new Error("Covil das Presas sem as três etapas esperadas.");
}

/**
 * Covil das Presas com equipamentos de classe: a terceira etapa troca as armaduras de patamar 1 pelas de classe
 * (0,2% cada) e o chefe acrescenta as armaduras de classe (0,4% cada) e as armas de patamar 3 (0,5% cada).
 */
export const fangDenClassGear = freezeFixture<DungeonDefinition>({
  ...fangDenGear,
  stages: [
    firstStage,
    secondStage,
    { ...thirdStage, drops: [...withoutTierOneArmor(thirdStage.drops), ...equipment(20, dungeonStageRarity, ...classArmorIds)] },
  ],
  boss: {
    ...fangDenGear.boss,
    drops: [
      ...fangDenGear.boss.drops,
      ...equipment(40, bossRarity, ...classArmorIds),
      ...equipment(50, bossRarity, ...classWeaponIds),
    ],
  },
});

export const classGearArenaTrainingRules = freezeFixture<PvpMatchRules>({
  ...mvpGearArenaTrainingRules,
  version: "pvp-training-0.1.0-experimental.3",
});

/** Arena de treinamento com as armas de classe. */
export const classGearArenaTraining: PvpMatchDefinition = freezeFixture({
  rules: classGearArenaTrainingRules,
  combatRules: classGearRules,
  content: classGearContent,
});
