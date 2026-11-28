import { experimentalBalancedContent, experimentalBalancedRules } from "@medieval-rpg/game-content";
import { calculateCharacterStats, earnedFreeAttributePoints } from "@medieval-rpg/game-engine";
import { type ClassId, type CombatBuild, type PrimaryStats, primaryStatNames } from "@medieval-rpg/game-types";
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq, isNull, sql } from "drizzle-orm";
import { ActivitiesService } from "../activities/activities.service.js";
import { DatabaseService } from "../db/database.service.js";
import { characterBuilds, characters } from "../db/schema.js";
import { releaseCharacterEquipment } from "../economy/equipment.service.js";
import { activeCharacter } from "./active-character.js";
import { allocatedPoints, initialWeapon, readCombatWeapon } from "./combat-profile.js";

interface NewCharacter {
  readonly classId: ClassId;
  readonly name: string;
  readonly slot: number;
}

type CharacterRow = typeof characters.$inferSelect;
type BuildRow = typeof characterBuilds.$inferSelect;

function totalAllocated(allocated: PrimaryStats): bigint {
  return primaryStatNames.reduce((total, name) => total + BigInt(allocated[name]), 0n);
}

function projectBuild({ id, mode, revision }: BuildRow, weaponId: string) {
  const basicBuild: CombatBuild = { weaponId, actions: [], passives: [] };
  return { id, mode, revision, ...basicBuild };
}

function projectCharacter(character: CharacterRow) {
  const { id, classId, name, slot, level, experience } = character;
  const definition = experimentalBalancedContent.characters.find((entry) => entry.id === classId);
  if (definition === undefined) throw new Error("Definição experimental da classe ausente.");

  const allocated = allocatedPoints(character);
  const stats = calculateCharacterStats({ definition, level, allocated }, experimentalBalancedRules);
  return {
    id, classId, name, slot, level,
    experience: experience.toString(),
    attributes: {
      allocated,
      availablePoints: Number(earnedFreeAttributePoints(level) - totalAllocated(allocated)),
      ...stats,
      versions: experimentalBalancedRules.versions,
    },
  };
}

@Injectable()
export class CharactersService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(ActivitiesService) private readonly activities: ActivitiesService,
  ) {}

  async create(accountId: string, input: NewCharacter) {
    const weaponId = initialWeapon(input.classId);
    if (weaponId === undefined) {
      throw new BadRequestException("Classe indisponível no Vertical Slice.");
    }
    return this.database.db.transaction(async (tx) => {
      const [character] = await tx.insert(characters).values({ ...input, accountId })
        .onConflictDoNothing().returning();
      if (character === undefined) throw new ConflictException("Slot ou classe já ocupado.");

      const builds = await tx.insert(characterBuilds).values([
        { characterId: character.id, mode: "pve" },
        { characterId: character.id, mode: "pvp" },
      ]).returning();
      return { ...projectCharacter(character), builds: builds.map((build) => projectBuild(build, weaponId)) };
    });
  }

  async list(accountId: string) {
    const rows = await this.database.db.select().from(characters)
      .where(and(eq(characters.accountId, accountId), isNull(characters.deletedAt)))
      .orderBy(characters.slot);
    return rows.map(projectCharacter);
  }

  async get(accountId: string, id: string) {
    return this.database.db.transaction(async (tx) => {
      const [character] = await tx.select().from(characters).where(activeCharacter(accountId, id));
      if (character === undefined) throw new NotFoundException("Personagem indisponível.");

      const weaponId = await readCombatWeapon(tx, id, character.classId);

      const builds = await tx.select().from(characterBuilds)
        .where(eq(characterBuilds.characterId, id)).orderBy(characterBuilds.mode);
      return { ...projectCharacter(character), builds: builds.map((build) => projectBuild(build, weaponId)) };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
  }

  async allocate(accountId: string, id: string, allocated: PrimaryStats) {
    return this.activities.mutateCharacter(accountId, id, async (tx, requireInactive) => {
      const [character] = await tx.select().from(characters).where(activeCharacter(accountId, id)).for("update");
      if (character === undefined) throw new NotFoundException("Personagem indisponível.");
      if (totalAllocated(allocated) > earnedFreeAttributePoints(character.level)) {
        throw new BadRequestException("Pontos livres insuficientes.");
      }
      if (primaryStatNames.some((stat) => allocated[stat] < character[stat])) {
        throw new BadRequestException("A distribuição deve preservar os pontos já investidos.");
      }
      if (primaryStatNames.every((stat) => allocated[stat] === character[stat])) {
        return projectCharacter(character);
      }
      await requireInactive();
      const [updated] = await tx.update(characters).set({ ...allocated, updatedAt: sql`now()` })
        .where(eq(characters.id, id)).returning();
      if (updated === undefined) throw new Error("Falha ao gravar atributos.");
      return projectCharacter(updated);
    });
  }

  async delete(accountId: string, id: string): Promise<void> {
    await this.activities.mutateCharacter(accountId, id, async (tx, requireInactive) => {
      await requireInactive();
      const [deleted] = await tx.update(characters).set({ deletedAt: sql`now()`, updatedAt: sql`now()` })
        .where(activeCharacter(accountId, id)).returning({ id: characters.id });
      if (deleted === undefined) throw new NotFoundException("Personagem indisponível.");
      await releaseCharacterEquipment(tx, accountId, id);
    });
  }
}
