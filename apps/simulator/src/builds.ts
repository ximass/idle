import { alphaProgression, classGrowthPerLevel, dungeonInventoryContent, soloReferenceBuilds } from "@medieval-rpg/game-content";
import { availableSkillPoints, earnedFreeAttributePoints, rankSkillLoadout } from "@medieval-rpg/game-engine";
import {
  type ClassId, type CombatContent, MAX_SKILL_RANK, type PrimaryStats, type RankedSkill, type RankedSkillLoadout,
  type StatModifier,
} from "@medieval-rpg/game-types";
import { mvpBuildLoadout } from "./scenarios.js";

/**
 * Perfis de personagem das simulações da M3.07. `reference` repete a calibração da M3.04 e da arena
 * de treinamento: três ativas em rank 1, sem pontos livres nem equipamento, em qualquer nível.
 * `planned` gasta os pontos de habilidade e de atributos disponíveis no nível. `equipped` acrescenta
 * os equipamentos de `inventory-0.1.0-experimental.3` permitidos no nível.
 */
export const buildProfiles = ["reference", "planned", "equipped"] as const;
export type BuildProfile = (typeof buildProfiles)[number];
export const buildVariants = [1, 2, 3] as const;
export type BuildVariant = (typeof buildVariants)[number];

export interface BuildOptions {
  readonly profile: BuildProfile;
  readonly variant: BuildVariant;
}

export interface SimulatedBuild {
  readonly weaponId: string;
  readonly allocated: PrimaryStats;
  readonly modifiers: readonly StatModifier[];
  readonly skillLoadout: RankedSkillLoadout;
  /** Ranks aprendidos pelo plano; vazio no perfil de referência. */
  readonly learned: readonly RankedSkill[];
}

const statOrder = ["strength", "intelligence", "vitality", "agility", "spirit"] as const;
const noAllocation: PrimaryStats = { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 };

/**
 * Distribui os pontos livres na proporção do crescimento automático da classe, por maiores restos
 * e, no empate, na ordem dos atributos. Hipótese de simulação; não é recomendação de build.
 */
export function plannedAllocation(classId: ClassId, level: number): PrimaryStats {
  const total = Number(earnedFreeAttributePoints(level));
  const growth = classGrowthPerLevel[classId];
  const weight = statOrder.reduce((sum, stat) => sum + growth[stat], 0);
  const shares = statOrder.map((stat, index) => ({
    stat, index, base: Math.floor((total * growth[stat]) / weight), remainder: (total * growth[stat]) % weight,
  }));
  let left = total - shares.reduce((sum, { base }) => sum + base, 0);
  const order = shares.toSorted((first, second) => second.remainder - first.remainder || first.index - second.index);
  const extra = new Set<string>();
  for (const { stat } of order) {
    if (left === 0) break;
    extra.add(stat);
    left -= 1;
  }
  const value = (stat: (typeof statOrder)[number]) =>
    (shares.find((share) => share.stat === stat)?.base ?? 0) + (extra.has(stat) ? 1 : 0);
  return {
    strength: value("strength"), intelligence: value("intelligence"), vitality: value("vitality"),
    agility: value("agility"), spirit: value("spirit"),
  };
}

/**
 * Modificadores dos equipamentos sem arma de `inventory-0.1.0-experimental.3` permitidos à classe no nível.
 * O catálogo fica fixo para reproduzir a M3.07: nele há no máximo um item por slot. Catálogos com várias
 * peças por slot exigem escolher uma por slot antes de somar os modificadores.
 */
export function plannedEquipment(classId: ClassId, level: number): readonly StatModifier[] {
  return dungeonInventoryContent.equipment
    .filter((item) => item.weaponId === undefined && item.minimumLevel <= level && item.classes.includes(classId))
    .flatMap((item) => item.modifiers ?? []);
}

/**
 * Plano de aprendizado: primeiro as ativas incondicionais na ordem da build, depois as ativas com
 * condição, as duas passivas da variante e a suprema assim que o nível permite. Os pontos restantes
 * sobem ativas em rodízio, depois passivas e por fim a suprema. Como a suprema entra no nível em que
 * fica disponível, os ranks nunca diminuem quando o nível sobe.
 */
export function plannedSkills(classId: ClassId, level: number, variant: BuildVariant, content: CombatContent) {
  const build = mvpBuildLoadout(classId, variant - 1);
  const [ultimate, ...actives] = build.actions;
  if (ultimate === undefined) throw new RangeError("Build sem suprema.");
  const requiredLevel = (skillId: string) => {
    const skill = content.skills.find(({ id }) => id === skillId);
    if (skill === undefined) throw new RangeError(`Habilidade ausente no conteúdo: ${skillId}`);
    return skill.requiredLevel;
  };
  const unconditional = actives.filter(({ condition }) => condition.kind === "always").map(({ skillId }) => skillId);
  const conditional = actives.filter(({ condition }) => condition.kind !== "always").map(({ skillId }) => skillId);
  const activeOrder = [...unconditional, ...conditional];
  const unlocks = [...activeOrder, ...build.passives, ultimate.skillId].filter((skillId) => requiredLevel(skillId) <= level);
  let points = alphaProgression.initialSkillPoints + level - 1;
  const ranks = new Map<string, number>();
  for (const skillId of unlocks) {
    if (points === 0) break;
    ranks.set(skillId, 1);
    points -= 1;
  }
  const rankGroups = [activeOrder, build.passives, [ultimate.skillId]].map((group) => group.filter((skillId) => ranks.has(skillId)));
  for (const group of rankGroups) {
    while (points > 0 && group.some((skillId) => (ranks.get(skillId) ?? 0) < MAX_SKILL_RANK)) {
      for (const skillId of group) {
        const rank = ranks.get(skillId) ?? 0;
        if (points === 0 || rank >= MAX_SKILL_RANK) continue;
        ranks.set(skillId, rank + 1);
        points -= 1;
      }
    }
  }
  const learned = [...ranks].map(([skillId, rank]) => ({ skillId, rank }));
  if (availableSkillPoints(level, learned, alphaProgression.initialSkillPoints) < 0) {
    throw new RangeError("Plano de habilidades excede os pontos disponíveis.");
  }
  const loadout = {
    actions: build.actions.filter(({ skillId }) => ranks.has(skillId)),
    passives: build.passives.filter((skillId) => ranks.has(skillId)),
  };
  return { learned, skillLoadout: rankSkillLoadout(loadout, learned) };
}

export function simulatedBuild(
  classId: ClassId, level: number, { profile, variant }: BuildOptions,
  content: CombatContent,
): SimulatedBuild {
  const { weaponId, actions } = soloReferenceBuilds[classId];
  if (profile === "reference") {
    return {
      weaponId, allocated: noAllocation, modifiers: [], learned: [],
      skillLoadout: { actions: actions.map((action) => ({ ...action, rank: 1 })), passives: [] },
    };
  }
  return {
    weaponId,
    allocated: plannedAllocation(classId, level),
    modifiers: profile === "equipped" ? plannedEquipment(classId, level) : [],
    ...plannedSkills(classId, level, variant, content),
  };
}
