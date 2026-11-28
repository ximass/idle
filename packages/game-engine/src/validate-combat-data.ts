import {
  BPS_SCALE,
  classIds,
  type ClassId,
  type CombatantSnapshot,
  type CombatBuild,
  type CombatContent,
  type GameRules,
  MAX_SKILL_RANK,
  type RankedSkill,
  type SecondaryStats,
  secondaryStatNames,
  type SkillDefinition,
  type VersionRef,
} from "@medieval-rpg/game-types";
import {
  validateAttributeFormulas,
  validateGrowthPerLevel,
  validatePrimaryStats,
  validateStatModifier,
} from "./attributes.js";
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

export function assertCompatibleVersions(actual: VersionRef, expected: VersionRef): void {
  validateVersions(actual);
  validateVersions(expected);
  for (const key of ["engineVersion", "contentVersion", "schemaVersion"] as const) {
    requireValue(actual[key] === expected[key], key, "versão incompatível");
  }
}

function validateRules(rules: GameRules): void {
  validateVersions(rules.versions);
  integer(rules.minBasicAttackIntervalMs, "rules.minBasicAttackIntervalMs", 1);
  validateAttributeFormulas(rules.attributes);
  validateDamageRules(rules);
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

function validateSkill(skill: SkillDefinition, content: CombatContent): void {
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

  requireValue(skill.ranks.length === MAX_SKILL_RANK, field, `esperados ${MAX_SKILL_RANK} ranks`);

  if (skill.kind === "passive") {
    for (const [index, rank] of skill.ranks.entries()) {
      const rankField = `${field}.ranks[${index}]`;
      requireValue(rank !== undefined && rank.rules.length > 0, rankField, "rank sem regras");
      for (const rule of rank.rules) {
        requireValue(rule.kind === "stat-modifier", rankField, "regra passiva inválida");
        validateStatModifier(rule.modifier, rankField);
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
    ["self", "enemy", "lowest-hp-ally"].includes(skill.target),
    field,
    "alvo desconhecido",
  );
  for (const [index, rank] of skill.ranks.entries()) {
    const rankField = `${field}.ranks[${index}]`;
    requireValue(rank !== undefined && rank.effects.length > 0, rankField, "rank sem efeitos");
    integer(rank.cooldownMs, `${rankField}.cooldownMs`, skill.kind === "ultimate" ? 1 : 0);
    integer(rank.castTimeMs, `${rankField}.castTimeMs`);
    integer(rank.manaCost.flat, `${rankField}.manaCost.flat`);
    integer(rank.manaCost.maxMpCostBps, `${rankField}.manaCost.maxMpCostBps`, 0, BPS_SCALE);
    for (const effect of rank.effects) {
      integer(effect.powerMultiplierBps, `${rankField}.powerMultiplierBps`);
      if (effect.kind === "damage") {
        requireValue(
          ["physical", "magic", "true"].includes(effect.damageType),
          rankField,
          "tipo de dano desconhecido",
        );
        integer(effect.flatDamage, `${rankField}.flatDamage`);
      } else {
        requireValue(effect.kind === "heal", rankField, "tipo de efeito inválido");
        integer(effect.flatHealing, `${rankField}.flatHealing`);
      }
    }
  }
}

function validateBuild(
  build: CombatBuild,
  content: CombatContent,
  level: number,
  classId?: ClassId,
): void {
  requireValue(
    content.weapons.some(({ id }) => id === build.weaponId),
    "build.weaponId",
    "arma desconhecida",
  );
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
    requireValue(
      skill.allowedWeaponIds?.includes(build.weaponId) ?? true,
      field,
      "arma incompatível",
    );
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
    if (action.condition.kind !== "always") {
      requireValue(
        action.condition.kind === "self-hp-below" || action.condition.kind === "ally-hp-below",
        "build.actions.condition",
        "condição desconhecida",
      );
      chance(action.condition.thresholdBps, "build.actions.condition.thresholdBps");
    }
  }
  requireValue(
    activeCount <= 3 && ultimateCount <= 1,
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
    integer(weapon.baseDamage, `${field}.baseDamage`);
    integer(weapon.baseAttackIntervalMs, `${field}.baseAttackIntervalMs`, 1);
  }

  for (const skill of content.skills) {
    validateSkill(skill, content);
  }

  for (const monster of content.monsters) {
    const field = `monsters.${monster.id}`;
    integer(monster.level, `${field}.level`, 1);
    validatePrimaryStats(monster.primaryStats, `${field}.primaryStats`);
    validateSecondaryStats(monster.secondaryStats, `${field}.secondaryStats`);
    validateBuild(monster.build, content, monster.level);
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
    validateBuild(snapshot.build, content, snapshot.level, snapshot.classId);
  } else {
    requireValue(snapshot.kind === "monster", "snapshot.kind", "combatente desconhecido");
    const monster = content.monsters.find(({ id }) => id === snapshot.monsterId);
    requireValue(monster !== undefined, "snapshot.monsterId", "monstro desconhecido");
    requireValue(
      snapshot.level === monster.level,
      "snapshot.level",
      "nível incompatível com o monstro",
    );
    validateBuild(snapshot.build, content, snapshot.level);
  }
}
