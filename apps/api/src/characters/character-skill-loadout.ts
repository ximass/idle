import { type BuildMode, skillLoadout } from "@medieval-rpg/contracts";
import { rankSkillLoadout } from "@medieval-rpg/game-engine";
import type { RankedSkill } from "@medieval-rpg/game-types";
import { and, eq } from "drizzle-orm";
import type { DatabaseTransaction } from "../db/database.service.js";
import { characterBuilds, characterSkills } from "../db/schema.js";

export type CharacterBuildRow = typeof characterBuilds.$inferSelect;

export function readLearnedSkills(tx: DatabaseTransaction, characterId: string) {
  return tx
    .select({ skillId: characterSkills.skillId, rank: characterSkills.rank })
    .from(characterSkills)
    .where(eq(characterSkills.characterId, characterId));
}

export async function readBuild(tx: DatabaseTransaction, characterId: string, mode: BuildMode) {
  const [build] = await tx
    .select()
    .from(characterBuilds)
    .where(and(eq(characterBuilds.characterId, characterId), eq(characterBuilds.mode, mode)));
  if (build === undefined) throw new Error("Build do personagem indisponível.");
  return build;
}

export function readLoadout(row: CharacterBuildRow) {
  return skillLoadout.parse(row.skillLoadout);
}

export function projectBuild(
  row: CharacterBuildRow,
  weaponId: string,
  learned: readonly RankedSkill[],
) {
  const { id, mode, revision } = row;
  return { id, mode, revision, weaponId, ...rankSkillLoadout(readLoadout(row), learned) };
}
