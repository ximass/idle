import {
  type CharacterSnapshot,
  type AutoPotion,
  BPS_SCALE,
  classIds,
  type CombatAdvanceInput,
  type CombatantSnapshot,
  type SoloEncounterContinuity,
  type CombatCheckpointInput,
  type EquippedAction,
  type MonsterSnapshot,
  primaryStatNames,
  type RankedSkill,
  type RankedSkillLoadout,
  secondaryStatNames,
  type VersionRef,
} from "@medieval-rpg/game-types";
import { readWavePlan } from "./combat-waves.js";
import { chance, integer, requireValue } from "./numeric.js";

export function readRecord(value: unknown, field: string): Record<string, unknown> {
  requireValue(
    typeof value === "object" && value !== null && !Array.isArray(value),
    field,
    "esperado objeto",
  );
  return value as Record<string, unknown>;
}

export function readList(value: unknown, field: string): readonly unknown[] {
  requireValue(Array.isArray(value), field, "esperada lista");
  return value;
}

export function readIdentifier(value: unknown, field: string): string {
  requireValue(
    typeof value === "string" && value.length > 0 && value.trim() === value,
    field,
    "esperado identificador textual não vazio",
  );
  return value;
}

export function readDecimal(value: unknown, field: string): string {
  requireValue(
    typeof value === "string" && /^(0|[1-9][0-9]*)$/.test(value),
    field,
    "esperada string decimal canônica não negativa",
  );
  return value;
}

export function readAutoPotion(value: unknown): AutoPotion {
  const potion = readRecord(value, "autoPotion");
  return {
    itemId: readIdentifier(potion.itemId, "autoPotion.itemId"),
    thresholdBps: integer(potion.thresholdBps, "autoPotion.thresholdBps", 1, BPS_SCALE),
    healBps: integer(potion.healBps, "autoPotion.healBps", 1, BPS_SCALE),
  };
}

export function readSoloEncounterContinuity(value: unknown): SoloEncounterContinuity {
  const continuity = readRecord(value, "continuity");
  return {
    manaResidue: readDecimal(continuity.manaResidue, "continuity.manaResidue"),
    nextActionMs: continuity.nextActionMs === null ? null : integer(continuity.nextActionMs, "continuity.nextActionMs"),
    actionsMs: Array.from(readList(continuity.actionsMs, "continuity.actionsMs"), (ms) => integer(ms, "continuity.actionsMs")),
    triggersMs: Array.from(readList(continuity.triggersMs, "continuity.triggersMs"), (ms) => integer(ms, "continuity.triggersMs")),
  };
}

function readVersions(value: unknown): VersionRef {
  const versions = readRecord(value, "initialInput.versions");
  return {
    engineVersion: readIdentifier(versions.engineVersion, "engineVersion"),
    contentVersion: readIdentifier(versions.contentVersion, "contentVersion"),
    schemaVersion: integer(versions.schemaVersion, "schemaVersion", 1),
  };
}

function readStats<Key extends string>(
  value: unknown,
  keys: readonly Key[],
  field: string,
): Record<Key, number> {
  const stats = readRecord(value, field);
  // Cada chave do conjunto validado aparece na saída.
  return Object.fromEntries(
    keys.map((key) => [key, integer(stats[key], `${field}.${key}`) + 0]),
  ) as Record<Key, number>;
}

function readRankedSkill(value: unknown): RankedSkill {
  const skill = readRecord(value, "snapshot.build.skill");
  return {
    skillId: readIdentifier(skill.skillId, "skillId"),
    rank: integer(skill.rank, "rank", 1),
  };
}

function readAction(value: unknown): EquippedAction {
  const action = readRecord(value, "snapshot.build.action");
  const { kind, thresholdBps, count } = readRecord(action.condition, "snapshot.build.action.condition");
  if (kind === "always") return { ...readRankedSkill(action), condition: { kind } };
  if (kind === "enemies-at-least") {
    return { ...readRankedSkill(action), condition: { kind, count: integer(count, "count", 1) } };
  }
  requireValue(
    kind === "ally-hp-below" || kind === "self-hp-below",
    "condition",
    "condição desconhecida",
  );
  return {
    ...readRankedSkill(action),
    condition: { kind, thresholdBps: chance(thresholdBps, "thresholdBps") + 0 },
  };
}

export function readRankedSkillLoadout(value: unknown): RankedSkillLoadout {
  const build = readRecord(value, "build");
  return {
    actions: Array.from(readList(build.actions, "snapshot.build.actions"), readAction),
    passives: Array.from(readList(build.passives, "snapshot.build.passives"), (entry) => {
      const passive = readRecord(entry, "snapshot.build.passive");
      requireValue(!("condition" in passive), "snapshot.build.passive", "condição de ação");
      return readRankedSkill(passive);
    }),
  };
}

function readSnapshot(value: unknown): CombatantSnapshot {
  const snapshot = readRecord(value, "snapshot");
  const { position, kind } = snapshot;
  requireValue(
    position === "front" || position === "middle" || position === "rear",
    "snapshot.position",
    "posição inválida",
  );
  const { hp, mp } = readRecord(snapshot.resources, "snapshot.resources");
  const build = readRecord(snapshot.build, "snapshot.build");
  const base: Omit<CharacterSnapshot, "kind" | "classId"> = {
    id: readIdentifier(snapshot.id, "snapshot.id"),
    level: integer(snapshot.level, "snapshot.level", 1),
    position,
    primaryStats: readStats(snapshot.primaryStats, primaryStatNames, "snapshot.primaryStats"),
    secondaryStats: readStats(
      snapshot.secondaryStats,
      secondaryStatNames,
      "snapshot.secondaryStats",
    ),
    resources: { hp: integer(hp, "snapshot.hp") + 0, mp: integer(mp, "snapshot.mp") + 0 },
    build: {
      weaponId: readIdentifier(build.weaponId, "snapshot.build.weaponId"),
      ...readRankedSkillLoadout(build),
    },
  };
  if (kind === "character") {
    const classId = classIds.find((id) => id === snapshot.classId);
    requireValue(classId !== undefined, "snapshot.classId", "classe desconhecida");
    return { ...base, kind, classId };
  }
  requireValue(kind === "monster", "snapshot.kind", "combatente desconhecido");
  return { ...base, kind, monsterId: readIdentifier(snapshot.monsterId, "snapshot.monsterId") };
}

function readCharacters(value: unknown, field: string): CharacterSnapshot[] {
  return Array.from(readList(value, field), (member) => {
    const snapshot = readSnapshot(member);
    requireValue(snapshot.kind === "character", field, "esperado personagem");
    return snapshot;
  });
}

function readTrio(
  value: unknown,
  field: string,
): readonly [CharacterSnapshot, CharacterSnapshot, CharacterSnapshot] {
  const members = readCharacters(value, field);
  const [first, second, third] = members;
  requireValue(
    members.length === 3 && first !== undefined && second !== undefined && third !== undefined,
    field,
    "esperados três personagens",
  );
  return [first, second, third];
}

export function readCheckpointInput(value: unknown): CombatCheckpointInput {
  const input = readRecord(value, "initialInput");
  const { mode, seed } = input;
  requireValue(typeof seed === "string", "initialInput.seed", "esperado texto");
  const base = {
    seed,
    versions: readVersions(input.versions),
    maxDurationMs: integer(input.maxDurationMs, "initialInput.maxDurationMs", 1),
  };
  if (mode === "diagnostic-duel" || mode === "pvp-trio") {
    requireValue(!("consumables" in input || "autoPotion" in input), "initialInput.consumables", "fora do modo PvE");
    requireValue(!("waves" in input), "initialInput.waves", "fora do modo PvE");
    if (mode === "diagnostic-duel") {
      return {
        ...base,
        mode,
        attacker: readSnapshot(input.attacker),
        defender: readSnapshot(input.defender),
      };
    }
    return {
      ...base,
      mode,
      attackers: readTrio(input.attackers, "attackers"),
      defenders: readTrio(input.defenders, "defenders"),
    };
  }
  requireValue(mode === "pve-solo" || mode === "pve-trio", "initialInput.mode", "modo inválido");
  const [first, ...rest] = Array.from(readList(input.enemies, "enemies"), (member) => {
    const snapshot = readSnapshot(member);
    requireValue(snapshot.kind === "monster", "enemies", "esperado monstro");
    return snapshot;
  });
  requireValue(first !== undefined, "enemies", "esperado ao menos um monstro");
  const enemies: readonly [MonsterSnapshot, ...MonsterSnapshot[]] = [first, ...rest];
  const consumables = Array.from(readList(input.consumables, "consumables"), (entry) => {
    const { itemId, quantity } = readRecord(entry, "consumable");
    return {
      itemId: readIdentifier(itemId, "consumable.itemId"),
      quantity: readDecimal(quantity, "consumable.quantity"),
    };
  });
  const policy = {
    ...(input.autoPotion === undefined ? {} : { autoPotion: readAutoPotion(input.autoPotion) }),
    ...(input.waves === undefined ? {} : { waves: readWavePlan(input.waves) }),
  };
  if (mode === "pve-trio") return { ...base, mode, players: readTrio(input.players, "players"), enemies, consumables, ...policy };
  const players = readCharacters(input.players, "players");
  const [player] = players;
  requireValue(players.length === 1 && player !== undefined, "players", "esperado um personagem");
  return { ...base, mode, players: [player], enemies, consumables, ...policy,
    ...(input.continuity === undefined ? {} : { continuity: input.continuity === null ? null : readSoloEncounterContinuity(input.continuity) }),
  };
}

export function captureCheckpointInput(input: CombatAdvanceInput): CombatCheckpointInput {
  if (input.mode === "pve-solo" || input.mode === "pve-trio") {
    const consumables = input.consumables.map(({ itemId, quantity }) => ({
      itemId,
      quantity: quantity.toString(),
    }));
    return readCheckpointInput({ ...input, consumables });
  }
  return readCheckpointInput(input);
}

export function decodeCheckpointInput(input: CombatCheckpointInput): CombatAdvanceInput {
  if (input.mode === "pve-solo" || input.mode === "pve-trio") {
    const consumables = input.consumables.map(({ itemId, quantity }) => ({
      itemId,
      quantity: BigInt(quantity),
    }));
    return { ...input, consumables };
  }
  return input;
}
