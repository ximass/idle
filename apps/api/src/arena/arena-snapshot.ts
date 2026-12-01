import { equipmentAppearance } from "@medieval-rpg/contracts";
import { rankSkillLoadout } from "@medieval-rpg/game-engine";
import type { CombatPosition, PvpTeam, PvpTrioInput, SimulationResult } from "@medieval-rpg/game-types";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { characterSnapshotInput, versionsInput } from "../activities/pve-encounter-input.js";
import { readBuild, readLearnedSkills, readLoadout } from "../characters/character-skill-loadout.js";
import { allocatedPoints, readCombatProfiles } from "../characters/combat-profile.js";
import type { DatabaseTransaction } from "../db/database.service.js";
import { type arenaConfigurations, characters } from "../db/schema.js";

type ConfigurationRow = typeof arenaConfigurations.$inferSelect;
type CompletedResult = Extract<SimulationResult, { status: "completed" }>;

const snapshotTeam = z.tuple([characterSnapshotInput, characterSnapshotInput, characterSnapshotInput]);

export const storedArenaInput: z.ZodType<PvpTrioInput, unknown> = z.strictObject({
  mode: z.literal("pvp-trio"),
  versions: versionsInput,
  seed: z.string().min(1),
  maxDurationMs: z.int().positive(),
  attackers: snapshotTeam,
  defenders: snapshotTeam,
});
export const storedArenaAppearance = z.record(z.string(), equipmentAppearance);

export function formationOf({ frontCharacterId: front, middleCharacterId: middle, rearCharacterId: rear }: ConfigurationRow) {
  return { front, middle, rear };
}

export function challengerOutcome(result: CompletedResult): "victory" | "defeat" | "draw" {
  if (result.outcome.kind === "draw") return "draw";
  return result.outcome.winner === "attackers" ? "victory" : "defeat";
}

/** Ler sob o lock da conta para captar nível, equipamento e build da mesma revisão. */
export async function readArenaTeam(tx: DatabaseTransaction, accountId: string, configuration: ConfigurationRow) {
  const formation = formationOf(configuration);
  const rows = await tx.select().from(characters).where(and(
    eq(characters.accountId, accountId), inArray(characters.id, Object.values(formation)), isNull(characters.deletedAt),
  ));
  if (rows.length !== 3) return null;
  const profiles = await readCombatProfiles(tx, rows);
  const appearance: Record<string, unknown> = {};
  async function member(position: CombatPosition) {
    const character = rows.find(({ id }) => id === formation[position]);
    const profile = character && profiles.get(character.id);
    if (character === undefined || profile === undefined) throw new Error("Perfil de combate da arena indisponível.");
    const skillLoadout = rankSkillLoadout(readLoadout(await readBuild(tx, character.id, "pvp")), await readLearnedSkills(tx, character.id));
    appearance[character.id] = profile.equipmentAppearance;
    return {
      id: character.id, classId: character.classId, level: character.level, position,
      allocated: allocatedPoints(character), modifiers: profile.modifiers, weaponId: profile.weaponId, skillLoadout,
    };
  }
  const team: PvpTeam = [await member("front"), await member("middle"), await member("rear")];
  return { team, appearance };
}

export function replayCombatants(
  player: PvpTrioInput["attackers"], enemy: PvpTrioInput["defenders"], appearance: z.infer<typeof storedArenaAppearance>,
) {
  const combatant = (side: "player" | "enemy") => (snapshot: PvpTrioInput["attackers"][number]) => {
    const equipment = appearance[snapshot.id];
    return {
      id: snapshot.id, side, position: snapshot.position, classId: snapshot.classId, monsterId: null, level: snapshot.level,
      maxHp: snapshot.secondaryStats.maxHp, maxMp: snapshot.secondaryStats.maxMp, hp: snapshot.resources.hp, mp: snapshot.resources.mp,
      ...(equipment === undefined ? {} : { equipmentAppearance: equipment }),
    };
  };
  return [...player.map(combatant("player")), ...enemy.map(combatant("enemy"))];
}
