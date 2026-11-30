import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  type ArenaConfigurationRequest, arenaConfigurationRequest, combatPosition, equipmentAppearance, type TrainingOpponent,
  trainingOpponent,
} from "@medieval-rpg/contracts";
import { arenaReferenceLevels, arenaReferenceMember, mvpArenaTraining, mvpGearArenaTraining } from "@medieval-rpg/game-content";
import { createPvpTrioInput, rankSkillLoadout, simulatePvpMatch } from "@medieval-rpg/game-engine";
import type { PvpMatchDefinition, PvpTeam, PvpTeamMember, PvpTrioInput, SimulationResult } from "@medieval-rpg/game-types";
import {
  BadRequestException, ConflictException, HttpException, HttpStatus, NotFoundException, ServiceUnavailableException,
} from "@nestjs/common";
import { and, desc, eq, inArray, isNull, notInArray } from "drizzle-orm";
import { z } from "zod";
import { characterSnapshotInput, versionsInput } from "../activities/pve-encounter-input.js";
import { publicTrace } from "../activities/pve-runner.js";
import { readBuild, readLearnedSkills, readLoadout } from "../characters/character-skill-loadout.js";
import { allocatedPoints, readCombatProfiles } from "../characters/combat-profile.js";
import type { DatabaseService, DatabaseTransaction } from "../db/database.service.js";
import { arenaConfigurations, arenaTrainingMatches, characters } from "../db/schema.js";
import { lockEconomyAccount } from "../economy/economy-operation.js";

/** Parâmetros experimentais da M3.05. */
export const trainingIntervalMs = 10_000;
export const trainingHistoryLimit = 20;

/** Regras de treinamento por versão; a última é usada por novas partidas e as demais só reproduzem. */
const trainingDefinitions: ReadonlyMap<string, PvpMatchDefinition> = new Map([
  [mvpArenaTraining.rules.version, mvpArenaTraining],
  [mvpGearArenaTraining.rules.version, mvpGearArenaTraining],
]);
const currentTraining = mvpGearArenaTraining;

const storedInput: z.ZodType<PvpTrioInput, unknown> = z.strictObject({
  mode: z.literal("pvp-trio"),
  versions: versionsInput,
  seed: z.string().min(1),
  maxDurationMs: z.int().positive(),
  attackers: z.tuple([characterSnapshotInput, characterSnapshotInput, characterSnapshotInput]),
  defenders: z.tuple([characterSnapshotInput, characterSnapshotInput, characterSnapshotInput]),
});
const storedAppearance = z.record(z.string(), equipmentAppearance);

type MatchRow = typeof arenaTrainingMatches.$inferSelect;
type ConfigurationRow = typeof arenaConfigurations.$inferSelect;
type CompletedResult = Extract<SimulationResult, { status: "completed" }>;

function technicalFailure() {
  return new ServiceUnavailableException("Não foi possível processar o treino. Tente novamente.");
}

function formationOf({ frontCharacterId: front, middleCharacterId: middle, rearCharacterId: rear }: ConfigurationRow) {
  return { front, middle, rear };
}

function outcomeOf(result: CompletedResult): MatchRow["outcome"] {
  if (result.outcome.kind === "draw") return "draw";
  return result.outcome.winner === "attackers" ? "victory" : "defeat";
}

function readStoredInput(row: MatchRow): PvpTrioInput {
  const parsed = storedInput.safeParse(row.input);
  if (!parsed.success) throw technicalFailure();
  return parsed.data;
}

function referenceTeam({ composition, level }: TrainingOpponent): PvpTeam {
  return combatPosition.options.map((position) => arenaReferenceMember(composition[position], level, position)) as unknown as PvpTeam;
}

function lockConfiguration(tx: DatabaseTransaction, accountId: string) {
  return tx.select().from(arenaConfigurations).where(eq(arenaConfigurations.accountId, accountId)).for("update");
}

function findByKey(tx: DatabaseTransaction, accountId: string, operationKey: string) {
  return tx.select().from(arenaTrainingMatches)
    .where(and(eq(arenaTrainingMatches.accountId, accountId), eq(arenaTrainingMatches.operationKey, operationKey)));
}

export class ArenaService {
  constructor(private readonly database: DatabaseService, private readonly now: () => number = Date.now) {}

  private projectMatch(row: MatchRow) {
    const input = readStoredInput(row);
    const opponent = trainingOpponent.safeParse(row.opponent);
    if (!opponent.success) throw technicalFailure();
    const [front, middle, rear] = input.attackers.map(({ id }) => id);
    if (front === undefined || middle === undefined || rear === undefined) throw technicalFailure();
    return {
      id: row.id, createdAt: row.createdAt.toISOString(), rulesVersion: row.rulesVersion, opponent: opponent.data,
      formation: { front, middle, rear }, outcome: row.outcome, durationMs: row.durationMs,
    };
  }

  private async lastTrainingAt(tx: DatabaseTransaction | DatabaseService["db"], accountId: string) {
    const [last] = await tx.select({ createdAt: arenaTrainingMatches.createdAt }).from(arenaTrainingMatches)
      .where(eq(arenaTrainingMatches.accountId, accountId)).orderBy(desc(arenaTrainingMatches.createdAt)).limit(1);
    return last?.createdAt.getTime() ?? null;
  }

  private async requireInterval(tx: DatabaseTransaction, accountId: string) {
    const last = await this.lastTrainingAt(tx, accountId);
    if (last !== null && this.now() < last + trainingIntervalMs) {
      throw new HttpException("Aguarde alguns segundos antes do próximo treino.", HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  async overview(accountId: string) {
    const db = this.database.db;
    const [[configuration], last] = await Promise.all([
      db.select().from(arenaConfigurations).where(eq(arenaConfigurations.accountId, accountId)),
      this.lastTrainingAt(db, accountId),
    ]);
    const remaining = last === null ? 0 : last + trainingIntervalMs - this.now();
    return {
      configuration: configuration === undefined ? null
        : { formation: formationOf(configuration), revision: configuration.revision },
      rules: {
        version: currentTraining.rules.version, maxDurationMs: currentTraining.rules.maxDurationMs,
        trainingIntervalMs, historyLimit: trainingHistoryLimit, referenceLevels: { ...arenaReferenceLevels },
      },
      trainingAvailableInMs: Math.max(0, remaining),
    };
  }

  async setConfiguration(accountId: string, input: ArenaConfigurationRequest) {
    const parsed = arenaConfigurationRequest.safeParse(input);
    if (!parsed.success) throw new BadRequestException("Escolha três personagens diferentes, um em cada posição.");
    const formation = {
      front: parsed.data.formation.front.toLowerCase(), middle: parsed.data.formation.middle.toLowerCase(),
      rear: parsed.data.formation.rear.toLowerCase(),
    };
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const owned = await tx.select({ id: characters.id }).from(characters).where(and(
        eq(characters.accountId, accountId), inArray(characters.id, Object.values(formation)), isNull(characters.deletedAt),
      ));
      if (owned.length !== 3) throw new NotFoundException("Personagem indisponível.");
      const [stored] = await lockConfiguration(tx, accountId);
      if ((stored?.revision ?? 0) !== parsed.data.revision) {
        throw new ConflictException("A formação da arena foi atualizada. Recarregue antes de salvar.");
      }
      if (stored !== undefined && isDeepStrictEqual(formationOf(stored), formation)) {
        return { formation, revision: stored.revision };
      }
      const revision = parsed.data.revision + 1;
      const values = {
        frontCharacterId: formation.front, middleCharacterId: formation.middle, rearCharacterId: formation.rear,
        revision, updatedAt: new Date(this.now()),
      };
      await tx.insert(arenaConfigurations).values({ accountId, ...values })
        .onConflictDoUpdate({ target: arenaConfigurations.accountId, set: values });
      return { formation, revision };
    });
  }

  /** Personagens reais da formação com a build PvP e o equipamento atuais. */
  private async readTeam(tx: DatabaseTransaction, accountId: string, configuration: ConfigurationRow) {
    const formation = formationOf(configuration);
    const rows = await tx.select().from(characters).where(and(
      eq(characters.accountId, accountId), inArray(characters.id, Object.values(formation)), isNull(characters.deletedAt),
    ));
    if (rows.length !== 3) throw new ConflictException("Um personagem da formação não está mais disponível. Atualize a formação.");
    const profiles = await readCombatProfiles(tx, rows);
    const appearance: Record<string, unknown> = {};
    const members: PvpTeamMember[] = [];
    for (const position of combatPosition.options) {
      const character = rows.find(({ id }) => id === formation[position]);
      const profile = character && profiles.get(character.id);
      if (character === undefined || profile === undefined) throw technicalFailure();
      const skillLoadout = rankSkillLoadout(readLoadout(await readBuild(tx, character.id, "pvp")), await readLearnedSkills(tx, character.id));
      appearance[character.id] = profile.equipmentAppearance;
      members.push({
        id: character.id, classId: character.classId, level: character.level, position,
        allocated: allocatedPoints(character), modifiers: profile.modifiers, weaponId: profile.weaponId, skillLoadout,
      });
    }
    return { team: members as unknown as PvpTeam, appearance };
  }

  async startTraining(accountId: string, operationKey: string, request: TrainingOpponent) {
    const opponent = trainingOpponent.safeParse(request);
    if (!opponent.success || opponent.data.level < arenaReferenceLevels.min || opponent.data.level > arenaReferenceLevels.max) {
      throw new BadRequestException("Adversário de treino inválido.");
    }
    const repeated = (row: MatchRow) => {
      if (!isDeepStrictEqual(row.opponent, opponent.data)) throw new ConflictException("Chave de operação já utilizada.");
      return this.projectMatch(row);
    };

    // Captura os snapshots sob o lock da conta, para não ler equipamento ou build no meio de outra mutação.
    const prepared = await this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const [configuration] = await lockConfiguration(tx, accountId);
      if (configuration === undefined) throw new ConflictException("Defina a formação da arena antes de treinar.");
      const [existing] = await findByKey(tx, accountId, operationKey);
      if (existing !== undefined) return { existing };
      await this.requireInterval(tx, accountId);
      return { snapshot: await this.readTeam(tx, accountId, configuration) };
    });
    if (prepared.existing !== undefined) return repeated(prepared.existing);

    let input: PvpTrioInput;
    try {
      input = createPvpTrioInput({
        attackers: prepared.snapshot.team, defenders: referenceTeam(opponent.data), seed: randomBytes(16).toString("hex"),
      }, currentTraining);
    } catch (error) {
      if (error instanceof RangeError) {
        throw new ConflictException("A build PvP de um personagem não é válida com o equipamento atual.");
      }
      throw error;
    }
    // Simulação fora da transação; falha técnica não é derrota e não grava partida.
    const result = simulatePvpMatch(input, currentTraining);
    if (result.status !== "completed") throw technicalFailure();

    return this.database.db.transaction(async (tx) => {
      const [configuration] = await lockConfiguration(tx, accountId);
      if (configuration === undefined) throw new ConflictException("Defina a formação da arena antes de treinar.");
      const [existing] = await findByKey(tx, accountId, operationKey);
      if (existing !== undefined) return repeated(existing);
      await this.requireInterval(tx, accountId);
      const { engineVersion, contentVersion, schemaVersion } = input.versions;
      const [row] = await tx.insert(arenaTrainingMatches).values({
        accountId, operationKey, rulesVersion: currentTraining.rules.version, engineVersion, contentVersion, schemaVersion,
        opponent: opponent.data, input, equipmentAppearance: prepared.snapshot.appearance,
        outcome: outcomeOf(result), durationMs: result.durationMs, createdAt: new Date(this.now()),
      }).returning();
      if (row === undefined) throw technicalFailure();
      const kept = tx.select({ id: arenaTrainingMatches.id }).from(arenaTrainingMatches)
        .where(eq(arenaTrainingMatches.accountId, accountId))
        .orderBy(desc(arenaTrainingMatches.createdAt), desc(arenaTrainingMatches.id)).limit(trainingHistoryLimit);
      await tx.delete(arenaTrainingMatches)
        .where(and(eq(arenaTrainingMatches.accountId, accountId), notInArray(arenaTrainingMatches.id, kept)));
      return this.projectMatch(row);
    });
  }

  async listTraining(accountId: string) {
    const rows = await this.database.db.select().from(arenaTrainingMatches)
      .where(eq(arenaTrainingMatches.accountId, accountId))
      .orderBy(desc(arenaTrainingMatches.createdAt), desc(arenaTrainingMatches.id)).limit(trainingHistoryLimit);
    return rows.map((row) => this.projectMatch(row));
  }

  /** Reproduz a partida gravada no servidor e confere o desfecho antes de expor os eventos. */
  async replay(accountId: string, matchId: string) {
    const [row] = await this.database.db.select().from(arenaTrainingMatches)
      .where(and(eq(arenaTrainingMatches.accountId, accountId), eq(arenaTrainingMatches.id, matchId)));
    if (row === undefined) throw new NotFoundException("Treino indisponível.");
    const definition = trainingDefinitions.get(row.rulesVersion);
    const appearance = storedAppearance.safeParse(row.equipmentAppearance);
    if (definition === undefined || !appearance.success) throw technicalFailure();
    const input = readStoredInput(row);
    let result: SimulationResult;
    try {
      result = simulatePvpMatch(input, definition, { trace: true });
    } catch {
      throw technicalFailure();
    }
    if (result.status !== "completed" || result.durationMs !== row.durationMs || outcomeOf(result) !== row.outcome) {
      throw technicalFailure();
    }
    const combatant = (side: "player" | "enemy") => (snapshot: PvpTrioInput["attackers"][number]) => {
      const equipment = side === "player" ? appearance.data[snapshot.id] : undefined;
      return {
        id: snapshot.id, side, position: snapshot.position, classId: snapshot.classId, monsterId: null, level: snapshot.level,
        maxHp: snapshot.secondaryStats.maxHp, maxMp: snapshot.secondaryStats.maxMp, hp: snapshot.resources.hp, mp: snapshot.resources.mp,
        ...(equipment === undefined ? {} : { equipmentAppearance: equipment }),
      };
    };
    return {
      ...this.projectMatch(row),
      combatants: [...input.attackers.map(combatant("player")), ...input.defenders.map(combatant("enemy"))],
      ...publicTrace(result.trace),
    };
  }
}
