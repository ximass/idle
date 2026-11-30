import { isDeepStrictEqual } from "node:util";
import type { BuildMode, SkillLoadoutRequest } from "@medieval-rpg/contracts";
import { alphaProgression, mvpSkillCatalog } from "@medieval-rpg/game-content";
import {
  availableSkillPoints,
  rankForSkillTarget,
  rankSkillLoadout,
  skillAcceptsWeapon,
  validateCombatBuild,
} from "@medieval-rpg/game-engine";
import type { RankedSkill } from "@medieval-rpg/game-types";
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { eq, inArray, sql } from "drizzle-orm";
import { ActivitiesService } from "../activities/activities.service.js";
import { DatabaseService, type DatabaseTransaction } from "../db/database.service.js";
import { characterBuilds, characterSkills, characters } from "../db/schema.js";
import { activeCharacter } from "./active-character.js";
import {
  projectBuild,
  readBuild,
  readLearnedSkills,
  readLoadout,
} from "./character-skill-loadout.js";
import { currentCombatContent, readCombatProfile } from "./combat-profile.js";

const { initialSkillPoints } = alphaProgression;

async function readCharacter(tx: DatabaseTransaction, accountId: string, id: string) {
  const [character] = await tx.select().from(characters).where(activeCharacter(accountId, id));
  if (character === undefined) throw new NotFoundException("Personagem indisponível.");
  return character;
}

function skillProgress(character: typeof characters.$inferSelect, learned: readonly RankedSkill[]) {
  const ranks = new Map(learned.map(({ skillId, rank }) => [skillId, rank]));
  const skills = mvpSkillCatalog.skills.flatMap(({ id, name, kind, owner }) => {
    if (owner.classId !== character.classId) return [];
    const definition = currentCombatContent.skills.find((skill) => skill.id === id);
    if (definition === undefined) return [];
    const { requiredLevel, allowedWeaponFamilies } = definition;
    const restricted = definition.allowedWeaponIds !== undefined || allowedWeaponFamilies !== undefined;
    // IDs resolvidos para a interface verificar a arma atual; as famílias servem à descrição.
    const allowedWeaponIds = restricted
      ? currentCombatContent.weapons.filter((weapon) => skillAcceptsWeapon(definition, weapon)).map((weapon) => weapon.id)
      : undefined;
    return [
      {
        id,
        name,
        kind,
        specializationId: owner.specializationId,
        requiredLevel,
        ...(allowedWeaponIds === undefined ? {} : { allowedWeaponIds }),
        ...(allowedWeaponFamilies === undefined ? {} : { allowedWeaponFamilies: [...allowedWeaponFamilies] }),
        rank: ranks.get(id) ?? 0,
      },
    ];
  });
  return {
    availablePoints: availableSkillPoints(character.level, learned, initialSkillPoints),
    skills,
  };
}

function validateChoice<T>(validate: () => T): T {
  try {
    return validate();
  } catch (error) {
    if (error instanceof RangeError) throw new BadRequestException(error.message);
    throw error;
  }
}

@Injectable()
export class CharacterSkillsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(ActivitiesService) private readonly activities: ActivitiesService,
  ) {}

  async get(accountId: string, id: string) {
    return this.database.db.transaction(
      async (tx) => {
        const character = await readCharacter(tx, accountId, id);
        return skillProgress(character, await readLearnedSkills(tx, id));
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
  }

  async learn(accountId: string, id: string, skillId: string, targetRank: number) {
    return this.activities.mutateCharacter(accountId, id, async (tx, requireInactive) => {
      const character = await readCharacter(tx, accountId, id);
      const skill = currentCombatContent.skills.find((entry) => entry.id === skillId);
      if (skill?.owner.kind !== "class" || skill.owner.classId !== character.classId) {
        throw new BadRequestException("Habilidade indisponível para esta classe.");
      }
      const learned = await readLearnedSkills(tx, id);
      const current = learned.find((entry) => entry.skillId === skillId)?.rank;
      const rank = validateChoice(() =>
        rankForSkillTarget(character.level, learned, initialSkillPoints, skill, targetRank),
      );
      if (rank === current) return skillProgress(character, learned);

      const builds = await tx
        .select()
        .from(characterBuilds)
        .where(eq(characterBuilds.characterId, id));
      const affected = builds.filter((build) => {
        const { actions, passives } = readLoadout(build);
        return passives.includes(skillId) || actions.some((action) => action.skillId === skillId);
      });
      if (affected.some(({ mode }) => mode === "pve")) await requireInactive();

      await tx
        .insert(characterSkills)
        .values({ characterId: id, skillId, rank })
        .onConflictDoUpdate({
          target: [characterSkills.characterId, characterSkills.skillId],
          set: { rank },
        });
      if (affected.length > 0) {
        await tx
          .update(characterBuilds)
          .set({ revision: sql`${characterBuilds.revision} + 1`, updatedAt: sql`now()` })
          .where(
            inArray(
              characterBuilds.id,
              affected.map((build) => build.id),
            ),
          );
      }
      return skillProgress(character, [
        ...learned.filter((entry) => entry.skillId !== skillId),
        { skillId, rank },
      ]);
    });
  }

  async setBuild(
    accountId: string,
    id: string,
    mode: BuildMode,
    { revision, ...loadout }: SkillLoadoutRequest,
  ) {
    return this.activities.mutateCharacter(accountId, id, async (tx, requireInactive) => {
      const character = await readCharacter(tx, accountId, id);
      const stored = await readBuild(tx, id, mode);
      const learned = await readLearnedSkills(tx, id);
      const { weaponId } = await readCombatProfile(tx, id, character.classId);
      if (isDeepStrictEqual(readLoadout(stored), loadout))
        return projectBuild(stored, weaponId, learned);
      if (stored.revision !== revision)
        throw new ConflictException("A build foi atualizada. Recarregue antes de salvar.");

      const combatBuild = validateChoice(() => {
        const build = { weaponId, ...rankSkillLoadout(loadout, learned) };
        validateCombatBuild(build, currentCombatContent, character.level, character.classId);
        return build;
      });
      if (mode === "pve") await requireInactive();
      const nextRevision = stored.revision + 1;
      await tx
        .update(characterBuilds)
        .set({ skillLoadout: loadout, revision: nextRevision, updatedAt: sql`now()` })
        .where(eq(characterBuilds.id, stored.id));
      return { id: stored.id, mode, revision: nextRevision, ...combatBuild };
    });
  }
}
