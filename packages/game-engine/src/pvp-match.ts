import type {
  CharacterSnapshot,
  CombatPosition,
  PvpMatchDefinition,
  PvpTeam,
  PvpTeamMember,
  PvpTrioInput,
  SimulationOptions,
  SimulationResult,
} from "@medieval-rpg/game-types";
import { calculateCharacterStats } from "./attributes.js";
import { simulate } from "./basic-combat.js";
import { getSimulationFormation, validateCombatFormation } from "./combat-input.js";
import { integer, requireValue } from "./numeric.js";

const positions = ["front", "middle", "rear"] as const satisfies readonly CombatPosition[];

export function validatePvpMatchDefinition({ rules, combatRules, content }: PvpMatchDefinition): void {
  requireValue(typeof rules.version === "string" && rules.version.length > 0 && rules.version.trim() === rules.version,
    "rules.version", "identificador inválido");
  integer(rules.maxDurationMs, "rules.maxDurationMs", 1);
  requireValue(content.contentVersion === combatRules.versions.contentVersion, "content.contentVersion", "versão incompatível");
}

/** Snapshot com HP e MP máximos: a arena não herda recursos do PvE. */
function memberSnapshot(member: PvpTeamMember, definition: PvpMatchDefinition): CharacterSnapshot {
  const classDefinition = definition.content.characters.find(({ id }) => id === member.classId);
  requireValue(classDefinition !== undefined, "member.classId", "classe ausente no catálogo");
  const { primaryStats, secondaryStats } = calculateCharacterStats(
    { definition: classDefinition, level: member.level, allocated: member.allocated },
    definition.combatRules,
    { permanent: member.modifiers },
  );
  return {
    kind: "character",
    id: member.id,
    classId: member.classId,
    level: member.level,
    position: member.position,
    primaryStats,
    secondaryStats,
    resources: { hp: secondaryStats.maxHp, mp: secondaryStats.maxMp },
    build: { weaponId: member.weaponId, actions: member.skillLoadout.actions, passives: member.skillLoadout.passives },
  };
}

function orderedTeam(team: PvpTeam, field: string, definition: PvpMatchDefinition) {
  requireValue(Array.isArray(team) && team.length === 3, field, "esperados três personagens");
  const snapshots = positions.map((position) => {
    const members = team.filter((member) => member.position === position);
    requireValue(members.length === 1, `${field}.position`, "esperada uma posição de cada");
    return memberSnapshot(members[0] as PvpTeamMember, definition);
  });
  return snapshots as unknown as PvpTrioInput["attackers"];
}

/**
 * Captura os dois trios no início da partida, sem normalização nem consumíveis, e valida a entrada
 * completa antes de devolvê-la. A entrada resultante é o snapshot imutável da partida.
 */
export function createPvpTrioInput(
  { attackers, defenders, seed }: { readonly attackers: PvpTeam; readonly defenders: PvpTeam; readonly seed: string },
  definition: PvpMatchDefinition,
): PvpTrioInput {
  validatePvpMatchDefinition(definition);
  const input: PvpTrioInput = {
    mode: "pvp-trio",
    versions: definition.combatRules.versions,
    seed,
    maxDurationMs: definition.rules.maxDurationMs,
    attackers: orderedTeam(attackers, "attackers", definition),
    defenders: orderedTeam(defenders, "defenders", definition),
  };
  validateCombatFormation(getSimulationFormation(input), definition.content);
  return input;
}

/** Resolve a partida com o prazo das regras; empate no prazo e em eliminação mútua. */
export function simulatePvpMatch(
  input: PvpTrioInput,
  definition: PvpMatchDefinition,
  options: SimulationOptions = {},
): SimulationResult {
  validatePvpMatchDefinition(definition);
  requireValue(input.maxDurationMs === definition.rules.maxDurationMs, "maxDurationMs", "prazo diferente das regras");
  return simulate(input, definition.combatRules, definition.content, options);
}
