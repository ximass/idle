import type {
  CombatantSnapshot,
  CombatContent,
  CombatSide,
  DiagnosticDuelInput,
  ReservedConsumable,
  SimulationInput,
} from "@medieval-rpg/game-types";
import { requireValue } from "./numeric.js";
import { validateCombatantSnapshot } from "./validate-combat-data.js";

interface CombatTeam {
  readonly side: CombatSide;
  readonly members: readonly CombatantSnapshot[];
}

export interface CombatFormation {
  readonly teams: readonly [CombatTeam, CombatTeam];
  readonly startFull: boolean;
}

function requireTeamSize(
  members: readonly CombatantSnapshot[],
  field: string,
  count: number,
): void {
  requireValue(
    Array.isArray(members) && members.length === count,
    field,
    `esperados ${count} combatentes`,
  );
}

function requireNoConsumables(input: object): void {
  requireValue(!("consumables" in input || "autoPotion" in input), "consumables", "fora do modo PvE");
  requireValue(!("waves" in input), "waves", "fora do modo PvE");
}

function validateConsumables(consumables: readonly ReservedConsumable[]): void {
  requireValue(Array.isArray(consumables), "consumables", "esperada lista de reservas");
  const ids = new Set<string>();
  for (const { itemId, quantity } of consumables) {
    requireValue(
      typeof itemId === "string" && itemId.length > 0 && itemId.trim() === itemId,
      "consumables.itemId",
      "identificador inválido",
    );
    requireValue(!ids.has(itemId), "consumables.itemId", "identificador repetido");
    requireValue(
      typeof quantity === "bigint" && quantity >= 0n,
      "consumables.quantity",
      "esperado BigInt não negativo",
    );
    ids.add(itemId);
  }
}

export function getSimulationFormation(input: SimulationInput): CombatFormation {
  if (input.mode === "pvp-trio") {
    requireNoConsumables(input);
    requireTeamSize(input.attackers, "attackers", 3);
    requireTeamSize(input.defenders, "defenders", 3);
    return {
      teams: [
        { side: "attackers", members: input.attackers },
        { side: "defenders", members: input.defenders },
      ],
      startFull: true,
    };
  }

  requireValue(input.mode === "pve-solo" || input.mode === "pve-trio", "mode", "modo inválido");
  requireTeamSize(input.players, "players", input.mode === "pve-solo" ? 1 : 3);
  requireValue(
    Array.isArray(input.enemies) && input.enemies.length > 0,
    "enemies",
    "esperados um ou mais monstros",
  );
  validateConsumables(input.consumables);
  return {
    teams: [
      { side: "players", members: input.players },
      { side: "enemies", members: input.enemies },
    ],
    startFull: false,
  };
}

export function getDuelFormation(input: DiagnosticDuelInput): CombatFormation {
  requireNoConsumables(input);
  return {
    teams: [
      { side: "attackers", members: [input.attacker] },
      { side: "defenders", members: [input.defender] },
    ],
    startFull: false,
  };
}

export function validateCombatFormation(formation: CombatFormation, content: CombatContent): void {
  const ids = new Set<string>();
  for (const { side, members } of formation.teams) {
    const classes = new Set<string>();
    for (const member of members) {
      validateCombatantSnapshot(member, content);
      requireValue(!ids.has(member.id), "snapshot.id", "identificador repetido no encontro");
      ids.add(member.id);
      if (side === "enemies") {
        requireValue(member.kind === "monster", side, "esperado monstro");
      } else if (side === "players" || formation.startFull) {
        requireValue(member.kind === "character", side, "esperado personagem");
        requireValue(!classes.has(member.classId), side, "classe repetida na equipe");
        classes.add(member.classId);
      }
    }
  }
}
