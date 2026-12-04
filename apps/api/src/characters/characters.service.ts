import { soloReferenceRules } from "@medieval-rpg/game-content";
import { earnedFreeAttributePoints, reconcileCombatResources } from "@medieval-rpg/game-engine";
import { type ClassId, type CombatResources, type PrimaryStats, primaryStatNames } from "@medieval-rpg/game-types";
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { ActivitiesService } from "../activities/activities.service.js";
import { DatabaseService, type DatabaseTransaction } from "../db/database.service.js";
import { characterBuilds, characterResources, characters } from "../db/schema.js";
import { lockEconomyAccount } from "../economy/economy-operation.js";
import { grantStarterWeapon, releaseCharacterEquipment } from "../economy/equipment.service.js";
import { activeCharacter } from "./active-character.js";
import { projectBuild, readLearnedSkills } from "./character-skill-loadout.js";
import { type CombatProfile, allocatedPoints, calculateAllocatedStats, readCombatProfile, readCombatProfiles, totalAllocated } from "./combat-profile.js";

interface NewCharacter {
  readonly classId: ClassId;
  readonly name: string;
  readonly slot: number;
}

type CharacterRow = typeof characters.$inferSelect;

// Atributos efetivos com o equipamento; HP e MP ausentes valem o máximo.
function projectCharacter(character: CharacterRow, profile: Pick<CombatProfile, "modifiers">, resources: CombatResources | null) {
  const { id, classId, name, slot, level, experience } = character;
  const allocated = allocatedPoints(character);
  const stats = calculateAllocatedStats(classId, level, allocated, profile.modifiers);
  const { maxHp, maxMp } = stats.secondaryStats;
  return {
    id, classId, name, slot, level,
    experience: experience.toString(),
    resources: resources === null ? { hp: maxHp, mp: maxMp } : reconcileCombatResources(resources, stats.secondaryStats),
    attributes: {
      allocated,
      availablePoints: Number(earnedFreeAttributePoints(level) - totalAllocated(allocated)),
      ...stats,
      versions: soloReferenceRules.versions,
    },
  };
}

async function readResources(tx: DatabaseTransaction, ids: readonly string[]) {
  const rows = ids.length === 0 ? [] : await tx.select().from(characterResources)
    .where(inArray(characterResources.characterId, [...ids]));
  return new Map(rows.map(({ characterId, hp, mp }) => [characterId, { hp, mp }]));
}

async function projectStored(tx: DatabaseTransaction, character: CharacterRow) {
  const profile = await readCombatProfile(tx, character.id, character.classId);
  return { profile, projection: projectCharacter(character, profile, (await readResources(tx, [character.id])).get(character.id) ?? null) };
}

@Injectable()
export class CharactersService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(ActivitiesService) private readonly activities: ActivitiesService,
  ) {}

  async create(accountId: string, input: NewCharacter) {
    return this.database.db.transaction(async (tx) => {
      // A arma inicial é um bem da conta: segue a ordem de locks das mutações econômicas.
      await lockEconomyAccount(tx, accountId);
      const [character] = await tx.insert(characters).values({ ...input, accountId })
        .onConflictDoNothing().returning();
      if (character === undefined) throw new ConflictException("Slot ou classe já ocupado.");
      await grantStarterWeapon(tx, accountId, character.id, character.classId);

      const builds = await tx.insert(characterBuilds).values([
        { characterId: character.id, mode: "pve" },
        { characterId: character.id, mode: "pvp" },
      ]).returning();
      // O perfil lido depois da concessão inclui o ataque base da arma inicial (D-314), como as leituras seguintes.
      const profile = await readCombatProfile(tx, character.id, character.classId);
      return { ...projectCharacter(character, profile, null), builds: builds.map((build) => projectBuild(build, profile.weaponId, [])) };
    });
  }

  async list(accountId: string) {
    return this.database.db.transaction(async (tx) => {
      const rows = await tx.select().from(characters)
        .where(and(eq(characters.accountId, accountId), isNull(characters.deletedAt)))
        .orderBy(characters.slot);
      const profiles = await readCombatProfiles(tx, rows);
      const resources = await readResources(tx, rows.map(({ id }) => id));
      return rows.map((row) => {
        const profile = profiles.get(row.id);
        if (profile === undefined) throw new Error("Perfil de combate indisponível.");
        return projectCharacter(row, profile, resources.get(row.id) ?? null);
      });
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
  }

  async get(accountId: string, id: string) {
    return this.database.db.transaction(async (tx) => {
      const [character] = await tx.select().from(characters).where(activeCharacter(accountId, id));
      if (character === undefined) throw new NotFoundException("Personagem indisponível.");

      const { profile, projection } = await projectStored(tx, character);
      const builds = await tx.select().from(characterBuilds)
        .where(eq(characterBuilds.characterId, id)).orderBy(characterBuilds.mode);
      const learned = await readLearnedSkills(tx, id);
      return { ...projection, builds: builds.map((build) => projectBuild(build, profile.weaponId, learned)) };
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
        return (await projectStored(tx, character)).projection;
      }
      await requireInactive();
      const [updated] = await tx.update(characters).set({ ...allocated, updatedAt: sql`now()` })
        .where(eq(characters.id, id)).returning();
      if (updated === undefined) throw new Error("Falha ao gravar atributos.");
      return (await projectStored(tx, updated)).projection;
    });
  }

  async delete(accountId: string, id: string): Promise<void> {
    await this.activities.mutateCharacter(accountId, id, async (tx, requireInactive) => {
      // A exclusão encerra combate e fabricação e devolve suas reservas. A coleta não é cortada (D-310): enquanto a
      // parada agendada ou o prazo não chegam, a exclusão responde 409 sem agendar a parada.
      await requireInactive("any");
      const [deleted] = await tx.update(characters).set({ deletedAt: sql`now()`, updatedAt: sql`now()` })
        .where(activeCharacter(accountId, id)).returning({ id: characters.id });
      if (deleted === undefined) throw new NotFoundException("Personagem indisponível.");
      await releaseCharacterEquipment(tx, accountId, id);
    });
  }
}
