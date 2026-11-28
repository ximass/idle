export {
  calculateCharacterStats,
  calculatePrimaryStats,
  calculateSecondaryStats,
  type CharacterModifiers,
  type CharacterProgression,
  earnedFreeAttributePoints,
} from "./attributes.js";
export {
  calculateBasicAttackIntervalMs,
  calculateMitigationBps,
  DAMAGE_RESIDUE_SCALE,
  type DamagePower,
  type DamageResult,
  type DamageRolls,
  resolveDamage,
} from "./damage.js";
export {
  calculateManaCost,
  MANA_REGEN_RESIDUE_SCALE,
  reconcileCombatResources,
  regenerateMana,
} from "./resources.js";
export {
  assertCompatibleVersions,
  validateCombatantSnapshot,
  validateCombatContent,
} from "./validate-combat-data.js";
