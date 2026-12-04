import type {
  ActivityDrop,
  CombatContent,
  DungeonDefinition,
  GameRules,
  LocationDefinition,
  LocationEncounter,
  PveActivityRules,
  PvpMatchDefinition,
  PvpMatchRules,
  RarityWeights,
  SkillDefinition,
  WeaponFamily,
  WeaponProfile,
} from "@medieval-rpg/game-types";
import { greenFields } from "./experimental-vertical-slice.js";
import { freezeFixture } from "./experimental.js";
import { mvpAlphaActivityRules } from "./mvp-alpha-combat.js";
import { mvpArenaTrainingRules } from "./mvp-arena.js";
import { fangDen, mvpDungeonActivityRules, mvpDungeonContent, mvpDungeonRules } from "./mvp-dungeon.js";

// Patamar inicial de equipamentos da Alpha. Perfis, níveis e chances de drop são experimentais.
const contentVersion = "0.1.0-experimental.11";

/** Armas de patamar 2 (nível 6); cerca de 20% a 30% mais dano por segundo que as armas iniciais. */
const tierTwoWeapons: readonly WeaponProfile[] = [
  { id: "iron-axe", basicDamageType: "physical", baseDamage: 10, baseAttackIntervalMs: 2_500 },
  { id: "iron-longsword", basicDamageType: "physical", baseDamage: 7, baseAttackIntervalMs: 1_750 },
  { id: "hunter-bow", basicDamageType: "physical", baseDamage: 6, baseAttackIntervalMs: 1_850 },
  { id: "runed-staff", basicDamageType: "magic", baseDamage: 6, baseAttackIntervalMs: 2_000 },
  { id: "steel-dagger", basicDamageType: "physical", baseDamage: 5, baseAttackIntervalMs: 1_500 },
  { id: "iron-mace", basicDamageType: "physical", baseDamage: 7, baseAttackIntervalMs: 2_100 },
];

/** Família de cada arma de personagem; as armas naturais dos monstros ficam sem família. */
const weaponFamilyById: Readonly<Record<string, WeaponFamily>> = {
  "training-sword": "sword",
  "iron-longsword": "sword",
  "iron-axe": "axe",
  "acolyte-mace": "mace",
  "initiate-mace": "mace",
  "iron-mace": "mace",
  "training-dagger": "dagger",
  "steel-dagger": "dagger",
  "training-bow": "bow",
  "hunter-bow": "bow",
  "apprentice-staff": "staff",
  "runed-staff": "staff",
};

function withFamily(weapon: WeaponProfile): WeaponProfile {
  const family = weaponFamilyById[weapon.id];
  return family === undefined ? weapon : { ...weapon, family };
}

function familiesOf(weaponIds: readonly string[]): WeaponFamily[] {
  return [...new Set(weaponIds.map((id) => {
    const family = weaponFamilyById[id];
    if (family === undefined) throw new Error(`Arma sem família: ${id}.`);
    return family;
  }))];
}

/** Troca a restrição por ID da arma inicial pela família dela; armas novas da família servem sem editar a habilidade. */
function restrictByFamily(skill: SkillDefinition): SkillDefinition {
  if (skill.allowedWeaponIds === undefined) return skill;
  if (skill.kind === "passive") {
    const { allowedWeaponIds, ...rest } = skill;
    return { ...rest, allowedWeaponFamilies: familiesOf(allowedWeaponIds) };
  }
  const { allowedWeaponIds, ...rest } = skill;
  return { ...rest, allowedWeaponFamilies: familiesOf(allowedWeaponIds) };
}

export const mvpGearContent = freezeFixture<CombatContent>({
  ...mvpDungeonContent,
  contentVersion,
  weapons: [...mvpDungeonContent.weapons, ...tierTwoWeapons].map(withFamily),
  skills: mvpDungeonContent.skills.map(restrictByFamily),
});

export const mvpGearRules = freezeFixture<GameRules>({
  ...mvpDungeonRules,
  versions: { ...mvpDungeonRules.versions, contentVersion },
});

export const mvpGearActivityRules = freezeFixture<PveActivityRules>({
  ...mvpAlphaActivityRules,
  version: "pve-activity-0.1.0-experimental.8",
});

export const mvpGearDungeonActivityRules = freezeFixture<PveActivityRules>({
  ...mvpDungeonActivityRules,
  version: "pve-dungeon-0.1.0-experimental.2",
});

export const mvpExpeditionPacingRules = freezeFixture<PveActivityRules>({
  ...mvpGearActivityRules,
  version: "pve-activity-0.1.0-experimental.9",
  searchMs: 4_000,
});

export const mvpDungeonPacingRules = freezeFixture<PveActivityRules>({
  ...mvpGearDungeonActivityRules,
  version: "pve-dungeon-0.1.0-experimental.3",
  searchMs: 1_000,
});

export const mvpDungeonRecoveryRules = freezeFixture<PveActivityRules>({
  ...mvpDungeonPacingRules,
  version: "pve-dungeon-0.1.0-experimental.4",
  carryDungeonResourcesAfterVictory: true,
});

export const mvpDungeonRunResetRules = freezeFixture<PveActivityRules>({
  ...mvpDungeonRecoveryRules,
  version: "pve-dungeon-0.1.0-experimental.5",
  restoreDungeonResourcesAfterRun: true,
});

export const mvpDungeonEntryRules = freezeFixture<PveActivityRules>({
  ...mvpDungeonRunResetRules,
  version: "pve-dungeon-0.1.0-experimental.6",
  restoreDungeonResourcesOnEntry: true,
});

/** Pesos experimentais de raridade (Comum, Incomum, Raro, Épico, Lendário), por fonte. */
export const expeditionRarity: RarityWeights = [8_500, 1_300, 200, 0, 0];
export const dungeonStageRarity: RarityWeights = [7_500, 2_000, 500, 0, 0];
export const bossRarity: RarityWeights = [6_000, 2_800, 1_000, 200, 0];

export function equipment(chanceBps: number, rarityWeights: RarityWeights, ...ids: readonly string[]): ActivityDrop[] {
  return ids.map((definitionId) => ({ kind: "equipment", definitionId, chanceBps, rarityWeights }));
}

export const tierOneArmor = [
  "iron-cap", "chainmail-hauberk", "chainmail-leggings", "iron-greaves",
  "leather-hood", "leather-jerkin", "leather-trousers", "leather-boots",
  "linen-hood", "linen-robe", "linen-trousers", "linen-sandals",
] as const;

const [wolf, boar] = greenFields.encounters;

function withDrops(encounter: LocationEncounter, drops: readonly ActivityDrop[]): LocationEncounter {
  return { ...encounter, drops: [...encounter.drops, ...drops] };
}

/**
 * Campos Verdes com armaduras de patamar 1, anel e colar; o lobo dá chance menor que o javali.
 * Medição de referência: cerca de 1 equipamento por personagem-hora no nível 4 e 1,8 na dungeon no nível 8.
 */
export const greenFieldsGear = freezeFixture<LocationDefinition>({
  ...greenFields,
  encounters: [
    withDrops(wolf, equipment(3, expeditionRarity, ...tierOneArmor)),
    withDrops(boar, [
      ...equipment(4, expeditionRarity, ...tierOneArmor),
      ...equipment(10, expeditionRarity, "copper-ring"),
      ...equipment(6, expeditionRarity, "boar-tusk-pendant"),
    ]),
  ],
});

const [firstStage, secondStage, thirdStage] = fangDen.stages;
if (firstStage === undefined || secondStage === undefined || thirdStage === undefined) {
  throw new Error("Covil das Presas sem as três etapas esperadas.");
}

/** Covil das Presas: armaduras de patamar 1 na terceira etapa e armas, mãos secundárias e anel no chefe. */
export const fangDenGear = freezeFixture<DungeonDefinition>({
  ...fangDen,
  stages: [firstStage, secondStage, { ...thirdStage, drops: [...thirdStage.drops, ...equipment(30, dungeonStageRarity, ...tierOneArmor)] }],
  boss: {
    ...fangDen.boss,
    drops: [
      ...fangDen.boss.drops,
      ...equipment(250, bossRarity, ...tierTwoWeapons.map(({ id }) => id)),
      ...equipment(300, bossRarity, "wooden-shield", "leather-quiver", "enchanted-grimoire", "poison-pouch", "silver-ring"),
    ],
  },
});

export const mvpGearArenaTrainingRules = freezeFixture<PvpMatchRules>({
  ...mvpArenaTrainingRules,
  version: "pvp-training-0.1.0-experimental.2",
});

/** Arena de treinamento com as armas do patamar inicial. */
export const mvpGearArenaTraining: PvpMatchDefinition = freezeFixture({
  rules: mvpGearArenaTrainingRules,
  combatRules: mvpGearRules,
  content: mvpGearContent,
});
