import {
  BPS_SCALE,
  classIds,
  type ClassId,
  type CombatantSnapshot,
  type CombatBuild,
  type CombatContent,
  type CombatReduction,
  type DirectEffect,
  type EffectDefinition,
  type GameRules,
  MAX_SKILL_RANK,
  type RankedSkill,
  type SecondaryStats,
  secondaryStatNames,
  type SkillDefinition,
  type VersionRef,
  weaponFamilies,
  type WeaponProfile,
} from "@medieval-rpg/game-types";
import {
  validateAttributeFormulas,
  validateGrowthPerLevel,
  validatePrimaryStats,
  validateStatModifier,
} from "./attributes.js";
import { supportsAdvancedSkills } from "./combat-versions.js";
import { validateDamageRules } from "./damage.js";
import { chance, integer, requireValue } from "./numeric.js";

function identifier(value: unknown, field: string): void {
  requireValue(
    typeof value === "string" && value.length > 0 && value.trim() === value,
    field,
    "esperado identificador textual não vazio",
  );
}

function uniqueIds(ids: readonly string[], field: string): void {
  for (const id of ids) {
    identifier(id, field);
  }
  requireValue(new Set(ids).size === ids.length, field, "identificador repetido");
}

function validateVersions(versions: VersionRef): void {
  identifier(versions.engineVersion, "engineVersion");
  identifier(versions.contentVersion, "contentVersion");
  integer(versions.schemaVersion, "schemaVersion", 1);
}

export class IncompatibleVersionsError extends RangeError {}

export function assertCompatibleVersions(actual: VersionRef, expected: VersionRef): void {
  validateVersions(actual);
  validateVersions(expected);
  for (const key of ["engineVersion", "contentVersion", "schemaVersion"] as const) {
    if (actual[key] !== expected[key]) {
      throw new IncompatibleVersionsError(`${key}: versão incompatível`);
    }
  }
}

function validateRules(rules: GameRules): void {
  validateVersions(rules.versions);
  integer(rules.minBasicAttackIntervalMs, "rules.minBasicAttackIntervalMs", 1);
  validateAttributeFormulas(rules.attributes);
  validateDamageRules(rules);
  if (rules.skillCombat !== undefined) {
    const resistance = rules.skillCombat.controlResistance;
    chance(resistance.stepBps, "controlResistance.stepBps");
    integer(resistance.maxBps, "controlResistance.maxBps", resistance.stepBps, BPS_SCALE);
    integer(resistance.resetAfterMs, "controlResistance.resetAfterMs", 1);
  }
}

function validateSecondaryStats(stats: SecondaryStats, field: string): void {
  for (const key of secondaryStatNames) {
    if (key.endsWith("ChanceBps")) {
      chance(stats[key], `${field}.${key}`);
    } else {
      integer(stats[key], `${field}.${key}`, key === "maxHp" ? 1 : 0);
    }
  }
}

function validateDamageTag(tag: unknown, field: string): void {
  requireValue(tag === "burn" || tag === "poison" || tag === "holy", field, "afinidade de dano inválida");
}

function validateReduction(reduction: CombatReduction, field: string): void {
  requireValue(
    ["damage-taken", "periodic-damage-taken", "healing-received", "control-duration"].includes(reduction.appliesTo),
    field,
    "redução de combate inválida",
  );
  integer(reduction.reductionBps, `${field}.reductionBps`, 1, BPS_SCALE);
}

function validateDirectEffect(effect: DirectEffect, field: string, advancedSkills: boolean): void {
  requireValue(effect.kind === "damage" || effect.kind === "heal", field, "esperado dano ou cura");
  integer(effect.powerMultiplierBps, `${field}.powerMultiplierBps`);
  if (effect.kind === "heal") {
    integer(effect.flatHealing, `${field}.flatHealing`);
  } else {
    requireValue(
      ["physical", "magic", "true"].includes(effect.damageType),
      field,
      "tipo de dano desconhecido",
    );
    integer(effect.flatDamage, `${field}.flatDamage`);
    if (effect.tag !== undefined) {
      requireValue(advancedSkills, field, "afinidade de dano incompatível com a versão");
      validateDamageTag(effect.tag, field);
    }
    if (effect.bypassEvasionBps !== undefined) chance(effect.bypassEvasionBps, `${field}.bypassEvasionBps`);
    if (effect.defensePenetrationBps !== undefined) chance(effect.defensePenetrationBps, `${field}.defensePenetrationBps`);
  }
}

function validateEffect(effect: EffectDefinition, field: string, advancedSkills: boolean): void {
  switch (effect.kind) {
    case "damage":
    case "heal":
      validateDirectEffect(effect, field, advancedSkills);
      return;
    case "interrupt":
      return;
    case "dispel":
      requireValue(
        effect.polarity === "beneficial" || effect.polarity === "harmful",
        field,
        "polaridade inválida",
      );
      integer(effect.maxEffects, `${field}.maxEffects`, 1);
      return;
    case "barrier":
      integer(effect.amount, `${field}.amount`, 1);
      break;
    case "modifier":
      requireValue(
        effect.polarity === "beneficial" || effect.polarity === "harmful",
        field,
        "polaridade inválida",
      );
      validateStatModifier(effect.modifier, field);
      break;
    case "control":
      requireValue(
        effect.control === "stun" || effect.control === "taunt",
        field,
        "controle inválido",
      );
      break;
    case "reduction":
      requireValue(advancedSkills, field, "redução de combate incompatível com a versão");
      validateReduction(effect.reduction, field);
      break;
    case "periodic":
      integer(effect.tickEveryMs, `${field}.tickEveryMs`, 1);
      if (effect.maxStacks !== undefined) integer(effect.maxStacks, `${field}.maxStacks`, 1, 8);
      validateDirectEffect(effect.effect, field, advancedSkills);
      break;
    default:
      requireValue(false, field, "tipo de efeito inválido");
  }
  integer(effect.durationMs, `${field}.durationMs`, 1);
  if (effect.kind === "periodic") {
    requireValue(
      effect.tickEveryMs < effect.durationMs,
      field,
      "efeito periódico sem ticks antes da expiração",
    );
  }
}

function validateSkill(
  skill: SkillDefinition,
  content: CombatContent,
  maxRankEntries: number,
  advancedSkills: boolean,
): void {
  const field = `skills.${skill.id}`;
  const { owner } = skill;
  if (owner.kind === "class") {
    const character = content.characters.find((entry) => entry.id === owner.classId);
    requireValue(character !== undefined, field, "classe desconhecida");
    requireValue(
      character.specializations.includes(owner.specializationId),
      field,
      "especialização desconhecida na classe",
    );
  } else {
    requireValue(owner.kind === "monster", field, "origem da habilidade inválida");
  }

  integer(skill.requiredLevel, `${field}.requiredLevel`, 1);
  if (skill.allowedWeaponFamilies !== undefined) {
    requireValue(skill.allowedWeaponIds === undefined, field, "restrição por arma e por família ao mesmo tempo");
    requireValue(skill.allowedWeaponFamilies.length > 0, field, "lista de famílias vazia");
    uniqueIds(skill.allowedWeaponFamilies, `${field}.allowedWeaponFamilies`);
    for (const family of skill.allowedWeaponFamilies) {
      requireValue(weaponFamilies.includes(family), field, "família de arma desconhecida");
      requireValue(content.weapons.some((weapon) => weapon.family === family), field, "família sem arma no catálogo");
    }
  }
  if (skill.allowedWeaponIds !== undefined) {
    requireValue(skill.allowedWeaponIds.length > 0, field, "lista de armas vazia");
    uniqueIds(skill.allowedWeaponIds, `${field}.allowedWeaponIds`);
    for (const weaponId of skill.allowedWeaponIds) {
      requireValue(
        content.weapons.some((weapon) => weapon.id === weaponId),
        field,
        "arma desconhecida",
      );
    }
  }

  requireValue(
    Array.isArray(skill.ranks) && skill.ranks.length === MAX_SKILL_RANK,
    field,
    `esperados ${MAX_SKILL_RANK} ranks`,
  );

  if (skill.kind === "passive") {
    for (const [index, rank] of skill.ranks.entries()) {
      const rankField = `${field}.ranks[${index}]`;
      requireValue(
        rank !== undefined && Array.isArray(rank.rules) && rank.rules.length > 0,
        rankField,
        "rank sem regras",
      );
      requireValue(
        rank.rules.length <= maxRankEntries,
        rankField,
        `limite de ${maxRankEntries} regras passivas por rank`,
      );
      for (const rule of rank.rules) {
        if (rule.kind !== "stat-modifier" && rule.kind !== "trigger") {
          requireValue(advancedSkills, rankField, "regra passiva incompatível com a versão");
        }
        if (rule.kind === "stat-modifier" || rule.kind === "ally-stat-modifier") {
          validateStatModifier(rule.modifier, rankField);
        } else if (rule.kind === "damage-bonus") {
          validateDamageTag(rule.tag, rankField);
          integer(rule.bonusBps, `${rankField}.bonusBps`, 1, BPS_SCALE);
        } else if (rule.kind === "reduction") {
          validateReduction(rule.reduction, rankField);
          requireValue(rule.target === undefined || rule.target === "all-allies", rankField, "alvo passivo inválido");
          if (rule.belowHpBps !== undefined) integer(rule.belowHpBps, `${rankField}.belowHpBps`, 1, BPS_SCALE);
        } else {
          requireValue(
            rule.kind === "trigger" && rule.on === "basic-hit",
            rankField,
            "gatilho passivo inválido",
          );
          requireValue(
            rule.target === "self" || rule.target === "hit-target",
            rankField,
            "alvo de gatilho inválido",
          );
          integer(rule.cooldownMs, `${rankField}.cooldownMs`, 1);
          validateDirectEffect(rule.effect, rankField, advancedSkills);
        }
      }
    }
    return;
  }

  requireValue(
    skill.kind === "active" || skill.kind === "ultimate",
    field,
    "tipo de habilidade inválido",
  );
  requireValue(
    ["self", "enemy", "rear-enemy", "all-enemies", "lowest-hp-ally", "afflicted-ally", "casting-enemy"].includes(skill.target) ||
      (advancedSkills && skill.target === "all-allies"),
    field,
    "alvo desconhecido",
  );
  for (const [index, rank] of skill.ranks.entries()) {
    const rankField = `${field}.ranks[${index}]`;
    requireValue(
      rank !== undefined && Array.isArray(rank.effects) && rank.effects.length > 0,
      rankField,
      "rank sem efeitos",
    );
    requireValue(
      rank.effects.length <= maxRankEntries,
      rankField,
      `limite de ${maxRankEntries} efeitos por rank`,
    );
    integer(rank.cooldownMs, `${rankField}.cooldownMs`, skill.kind === "ultimate" ? 1 : 0);
    integer(rank.castTimeMs, `${rankField}.castTimeMs`);
    integer(rank.manaCost.flat, `${rankField}.manaCost.flat`);
    integer(rank.manaCost.maxMpCostBps, `${rankField}.manaCost.maxMpCostBps`, 0, BPS_SCALE);
    for (const effect of rank.effects) {
      validateEffect(effect, rankField, advancedSkills);
    }
  }
}

/** A arma atende à restrição da habilidade, por ID ou por família; sem restrição, qualquer arma serve. */
export function skillAcceptsWeapon(
  skill: Pick<SkillDefinition, "allowedWeaponIds" | "allowedWeaponFamilies">,
  weapon: WeaponProfile,
): boolean {
  if (skill.allowedWeaponIds !== undefined && !skill.allowedWeaponIds.includes(weapon.id)) return false;
  if (skill.allowedWeaponFamilies === undefined) return true;
  return weapon.family !== undefined && skill.allowedWeaponFamilies.includes(weapon.family);
}

export function validateCombatBuild(
  build: CombatBuild,
  content: CombatContent,
  level: number,
  classId?: ClassId,
): void {
  const weapon = content.weapons.find(({ id }) => id === build.weaponId);
  requireValue(weapon !== undefined, "build.weaponId", "arma desconhecida");
  requireValue(Array.isArray(build.actions), "build.actions", "esperada lista de ações");
  requireValue(Array.isArray(build.passives), "build.passives", "esperada lista de passivas");
  requireValue(build.actions.length <= 4, "build.actions", "mais de quatro ações");
  requireValue(build.passives.length <= 2, "build.passives", "mais de duas passivas");
  uniqueIds(
    [...build.actions, ...build.passives].map(({ skillId }) => skillId),
    "build.skills",
  );

  function resolveSkill(equipped: RankedSkill): SkillDefinition {
    const field = `build.skills.${equipped.skillId}`;
    const skill = content.skills.find(({ id }) => id === equipped.skillId);
    requireValue(skill !== undefined, field, "habilidade desconhecida");
    requireValue(
      skill.owner.kind === "monster" ? classId === undefined : classId === skill.owner.classId,
      field,
      "habilidade incompatível com o combatente",
    );
    requireValue(level >= skill.requiredLevel, field, "nível insuficiente");
    requireValue(weapon !== undefined && skillAcceptsWeapon(skill, weapon), field, "arma incompatível");
    integer(equipped.rank, `${field}.rank`, 1, MAX_SKILL_RANK);
    return skill;
  }

  let activeCount = 0;
  let ultimateCount = 0;
  for (const action of build.actions) {
    const skill = resolveSkill(action);
    requireValue(skill.kind !== "passive", "build.actions", "passiva na lista de ações");
    if (skill.kind === "active") {
      activeCount++;
    } else {
      ultimateCount++;
    }
    if (action.condition.kind === "enemies-at-least") {
      integer(action.condition.count, "build.actions.condition.count", 1);
    } else if (action.condition.kind !== "always") {
      requireValue(
        action.condition.kind === "self-hp-below" || action.condition.kind === "ally-hp-below",
        "build.actions.condition",
        "condição desconhecida",
      );
      chance(action.condition.thresholdBps, "build.actions.condition.thresholdBps");
    }
  }
  requireValue(
    content.actionSlots === "shared" ? ultimateCount === 0 : activeCount <= 3 && ultimateCount <= 1,
    "build.actions",
    "limite de ativas ou supremas excedido",
  );
  for (const passive of build.passives) {
    requireValue(
      resolveSkill(passive).kind === "passive",
      "build.passives",
      "ação em slot passivo",
    );
    requireValue(!("condition" in passive), "build.passives", "passiva com condição de ação");
  }
}

/** Valida as regras e o catálogo injetados antes da validação de snapshots. */
export function validateCombatContent(content: CombatContent, rules: GameRules): void {
  validateRules(rules);
  identifier(content.contentVersion, "contentVersion");
  if (content.actionSlots !== undefined) {
    requireValue(content.actionSlots === "shared" && content.skills.every(({ kind }) => kind !== "ultimate"),
      "actionSlots", "catálogo incompatível com os espaços de ativas");
  }
  requireValue(
    content.contentVersion === rules.versions.contentVersion,
    "contentVersion",
    "versão incompatível",
  );

  uniqueIds(
    content.characters.map(({ id }) => id),
    "characters",
  );
  uniqueIds(
    content.weapons.map(({ id }) => id),
    "weapons",
  );
  uniqueIds(
    content.skills.map(({ id }) => id),
    "skills",
  );
  uniqueIds(
    content.monsters.map(({ id }) => id),
    "monsters",
  );

  for (const character of content.characters) {
    const field = `characters.${character.id}`;
    requireValue(classIds.includes(character.id), field, "classe desconhecida");
    requireValue(character.specializations.length === 3, field, "esperadas três especializações");
    uniqueIds(character.specializations, `${field}.specializations`);
    validatePrimaryStats(character.baseStats, `${field}.baseStats`);
    validateGrowthPerLevel(character.growthPerLevel, `${field}.growthPerLevel`);
  }

  for (const weapon of content.weapons) {
    const field = `weapons.${weapon.id}`;
    requireValue(
      weapon.basicDamageType === "physical" || weapon.basicDamageType === "magic",
      field,
      "tipo de dano básico inválido",
    );
    if (weapon.family !== undefined) {
      requireValue(weaponFamilies.includes(weapon.family), `${field}.family`, "família de arma desconhecida");
    }
    integer(weapon.baseDamage, `${field}.baseDamage`);
    integer(weapon.baseAttackIntervalMs, `${field}.baseAttackIntervalMs`, 1);
  }

  const maxRankEntries = rules.skillCombat === undefined ? Number.MAX_SAFE_INTEGER : 16;
  const advancedSkills = supportsAdvancedSkills(rules.versions.engineVersion);
  for (const skill of content.skills) {
    validateSkill(skill, content, maxRankEntries, advancedSkills);
  }

  for (const monster of content.monsters) {
    const field = `monsters.${monster.id}`;
    integer(monster.level, `${field}.level`, 1);
    validatePrimaryStats(monster.primaryStats, `${field}.primaryStats`);
    validateSecondaryStats(monster.secondaryStats, `${field}.secondaryStats`);
    validateCombatBuild(monster.build, content, monster.level);
  }
}

/** Valida um combatente contra um catálogo já validado. */
export function validateCombatantSnapshot(
  snapshot: CombatantSnapshot,
  content: CombatContent,
): void {
  identifier(snapshot.id, "snapshot.id");
  integer(snapshot.level, "snapshot.level", 1);
  requireValue(
    ["front", "middle", "rear"].includes(snapshot.position),
    "snapshot.position",
    "posição inválida",
  );
  validatePrimaryStats(snapshot.primaryStats, "snapshot.primaryStats");
  validateSecondaryStats(snapshot.secondaryStats, "snapshot.secondaryStats");
  integer(snapshot.resources.hp, "snapshot.resources.hp", 0, snapshot.secondaryStats.maxHp);
  integer(snapshot.resources.mp, "snapshot.resources.mp", 0, snapshot.secondaryStats.maxMp);

  if (snapshot.kind === "character") {
    requireValue(
      content.characters.some(({ id }) => id === snapshot.classId),
      "snapshot.classId",
      "classe desconhecida",
    );
    integer(snapshot.secondaryStats.maxMp, "snapshot.secondaryStats.maxMp", 1);
    validateCombatBuild(snapshot.build, content, snapshot.level, snapshot.classId);
  } else {
    requireValue(snapshot.kind === "monster", "snapshot.kind", "combatente desconhecido");
    const monster = content.monsters.find(({ id }) => id === snapshot.monsterId);
    requireValue(monster !== undefined, "snapshot.monsterId", "monstro desconhecido");
    requireValue(
      snapshot.level === monster.level,
      "snapshot.level",
      "nível incompatível com o monstro",
    );
    validateCombatBuild(snapshot.build, content, snapshot.level);
  }
}
