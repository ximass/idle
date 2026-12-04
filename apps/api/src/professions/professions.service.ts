import { randomBytes } from "node:crypto";
import type { CharacterProfessions, CraftingQuote, ProfessionCatalog } from "@medieval-rpg/contracts";
import {
  planCraftingQueue, professionLevelForExperience, professionProgress, startCraftingActivity, startGatheringActivity, starterRecipeIds,
  unlockedRecipeIds,
} from "@medieval-rpg/game-engine";
import {
  type CraftingQueueEntry, type CraftingRecipeDefinition, type ProfessionContent, type ProfessionId, professionIds, professionKinds,
} from "@medieval-rpg/game-types";
import {
  BadRequestException, ConflictException, Inject, Injectable, NotFoundException, ServiceUnavailableException,
} from "@nestjs/common";
import { and, eq, inArray, max } from "drizzle-orm";
import { ActivitiesService, findParticipation } from "../activities/activities.service.js";
import { type ProfessionActivityRunner, startRunner } from "../activities/activity-runner.js";
import { activeCharacter } from "../characters/active-character.js";
import { DatabaseService, type DatabaseTransaction } from "../db/database.service.js";
import {
  accountRecipes, accountWallets, activities, activityGoldReservations, activityParticipants, characterProfessions, characters,
  economyOperations, inventoryReservations, inventoryStacks,
} from "../db/schema.js";
import { applyAssetChanges } from "../economy/asset-changes.js";
import { claimEconomyOperation, lockEconomyAccount } from "../economy/economy-operation.js";

type Experience = Map<ProfessionId, bigint>;

const readOnly = { isolationLevel: "repeatable read", accessMode: "read only" } as const;

function mapPlanningError(error: unknown): never {
  if (error instanceof RangeError) {
    throw new BadRequestException(error.message.includes("duração total")
      ? "A fila excede o limite de 12 horas." : "Fila de fabricação inválida.");
  }
  throw error;
}

async function readExperience(tx: Pick<DatabaseTransaction, "select">, characterId: string): Promise<Experience> {
  const rows = await tx.select({ professionId: characterProfessions.professionId, experience: characterProfessions.experience })
    .from(characterProfessions).where(eq(characterProfessions.characterId, characterId));
  return new Map(rows.map(({ professionId, experience }) => [professionId, experience]));
}

/**
 * Receitas conhecidas pela conta (D-307): as iniciais do conteúdo, as gravadas e as liberadas até o maior nível que
 * algum personagem da conta já atingiu em cada profissão, inclusive personagens excluídos. Derivar na leitura cobre
 * receitas que uma versão nova do conteúdo libera em níveis já alcançados, sem esperar outro ganho de XP.
 */
async function readKnownRecipes(tx: Pick<DatabaseTransaction, "select">, accountId: string, content: ProfessionContent) {
  const [rows, levels] = await Promise.all([
    tx.select({ recipeId: accountRecipes.recipeId }).from(accountRecipes).where(eq(accountRecipes.accountId, accountId)),
    tx.select({ professionId: characterProfessions.professionId, experience: max(characterProfessions.experience) })
      .from(characterProfessions).innerJoin(characters, eq(characters.id, characterProfessions.characterId))
      .where(eq(characters.accountId, accountId)).groupBy(characterProfessions.professionId),
  ]);
  const reached = levels.flatMap(({ professionId, experience }) => experience === null ? []
    : unlockedRecipeIds(content, professionId, 0, professionLevelForExperience(experience, content.experienceCurve)));
  return new Set([...starterRecipeIds(content), ...rows.map(({ recipeId }) => recipeId), ...reached]);
}

function projectRecipe(recipe: CraftingRecipeDefinition, known: boolean): ProfessionCatalog["recipes"][number] {
  const { product } = recipe;
  return {
    id: recipe.id, professionId: recipe.professionId, minimumLevel: recipe.minimumLevel,
    unlock: recipe.origin === "npc" ? { kind: "npc" }
      : recipe.unlockLevel === undefined ? { kind: "starter" } : { kind: "level", level: recipe.unlockLevel },
    known, durationMs: recipe.durationMs,
    ingredients: recipe.ingredients.map(({ itemId, quantity }) => ({ itemId, quantity })),
    goldCost: recipe.goldCost.toString(), experience: recipe.experience,
    product: product.kind === "stack"
      ? { kind: "stack", itemId: product.itemId, quantity: product.quantity }
      : { kind: "equipment", definitionId: product.definitionId, rarity: product.rarity },
  };
}

/** Coleta e fabricação (M4.01): catálogo, progresso individual, cotação e início das atividades. */
@Injectable()
export class ProfessionsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(ActivitiesService) private readonly activities: ActivitiesService,
  ) {}

  /** Conteúdo atual: os executores de coleta e fabricação precisam existir e partilhar a versão. */
  private current() {
    const gathering = this.activities.professionRunner("gathering");
    const crafting = this.activities.professionRunner("crafting");
    if (gathering === undefined || crafting === undefined || gathering.content.version !== crafting.content.version) {
      throw new ServiceUnavailableException("Profissões indisponíveis.");
    }
    return { gathering, crafting, content: crafting.content };
  }

  async catalog(accountId: string): Promise<ProfessionCatalog> {
    const { content } = this.current();
    const known = await readKnownRecipes(this.database.db, accountId, content);
    return {
      version: content.version, inventoryVersion: content.inventoryVersion,
      activityLimitMs: content.rules.activityLimitMs, maxQueueEntries: content.rules.maxQueueEntries,
      nodes: content.gatheringNodes.map(({ id, locationId, professionId, minimumLevel, cycleMs, yield: output, experiencePerCycle, bonusDrop }) => ({
        id, locationId, professionId, minimumLevel, cycleMs, yield: { ...output }, experiencePerCycle,
        ...(bonusDrop === undefined ? {} : { bonusDrop: { ...bonusDrop } }),
      })),
      recipes: content.recipes.map((recipe) => projectRecipe(recipe, known.has(recipe.id))),
    };
  }

  progress(accountId: string, characterId: string): Promise<CharacterProfessions> {
    const { content } = this.current();
    return this.database.db.transaction(async (tx) => {
      const [character] = await tx.select({ id: characters.id }).from(characters)
        .where(activeCharacter(accountId, characterId));
      if (character === undefined) throw new NotFoundException("Personagem indisponível.");
      const experience = await readExperience(tx, characterId);
      return {
        characterId,
        professions: professionIds.map((professionId) => {
          const total = experience.get(professionId) ?? 0n;
          const { level, experienceIntoLevel, experienceToNextLevel } = professionProgress(total, content.experienceCurve);
          return {
            professionId, kind: professionKinds[professionId], level, experience: total.toString(),
            experienceIntoLevel: experienceIntoLevel.toString(), experienceToNextLevel: experienceToNextLevel.toString(),
          };
        }),
      };
    }, readOnly);
  }

  /**
   * Confere receitas, conhecimento da conta e nível do fabricante com os códigos HTTP corretos antes de o motor
   * planejar a fila; o motor repete as validações. `experience` é a XP individual do fabricante.
   */
  private checkQueue(content: ProfessionContent, queue: readonly CraftingQueueEntry[], known: ReadonlySet<string>, experience: Experience) {
    if (queue.length > content.rules.maxQueueEntries) throw new BadRequestException("A fila excede o limite de entradas.");
    for (const { recipeId } of queue) {
      const recipe = content.recipes.find(({ id }) => id === recipeId);
      if (recipe === undefined) throw new BadRequestException("Receita inexistente.");
      if (!known.has(recipeId)) throw new ConflictException("Receita desconhecida pela conta.");
      const level = professionLevelForExperience(experience.get(recipe.professionId) ?? 0n, content.experienceCurve);
      if (level < recipe.minimumLevel) throw new ConflictException("Nível profissional do fabricante insuficiente para a receita.");
    }
  }

  async quote(accountId: string, input: { characterId: string; queue: readonly CraftingQueueEntry[] }): Promise<CraftingQuote> {
    const { content } = this.current();
    const characterId = input.characterId.toLowerCase();
    return this.database.db.transaction(async (tx) => {
      await this.requireCharacter(tx, accountId, characterId);
      const known = await readKnownRecipes(tx, accountId, content);
      const experience = await readExperience(tx, characterId);
      this.checkQueue(content, input.queue, known, experience);
      let plan: ReturnType<typeof planCraftingQueue>;
      try {
        plan = planCraftingQueue(content, {
          queue: input.queue, knownRecipeIds: [...known], experience: Object.fromEntries(experience),
        });
      } catch (error) {
        return mapPlanningError(error);
      }
      const { reservation } = plan;
      const stocked = reservation.stacks.length === 0 ? [] : await tx.select({ itemId: inventoryStacks.itemId, quantity: inventoryStacks.quantity })
        .from(inventoryStacks).where(and(eq(inventoryStacks.accountId, accountId),
          inArray(inventoryStacks.itemId, reservation.stacks.map(({ itemId }) => itemId))));
      const stock = new Map(stocked.map(({ itemId, quantity }) => [itemId, quantity]));
      const [wallet] = await tx.select({ balance: accountWallets.goldBalance }).from(accountWallets).where(eq(accountWallets.accountId, accountId));
      const gold = wallet?.balance ?? 0n;
      const sufficient = gold >= reservation.gold && reservation.stacks.every(({ itemId, quantity }) => (stock.get(itemId) ?? 0n) >= quantity);
      return {
        queue: plan.queue.map(({ recipeId, quantity }) => ({ recipeId, quantity })),
        units: plan.units, durationMs: plan.durationMs,
        reservation: {
          stacks: reservation.stacks.map(({ itemId, quantity }) => ({ itemId, quantity: quantity.toString() })),
          gold: reservation.gold.toString(),
        },
        available: {
          stacks: reservation.stacks.map(({ itemId }) => ({ itemId, quantity: (stock.get(itemId) ?? 0n).toString() })),
          gold: gold.toString(),
        },
        sufficient,
      };
    }, readOnly);
  }

  private async requireCharacter(tx: DatabaseTransaction, accountId: string, characterId: string) {
    const [character] = await tx.select({ id: characters.id }).from(characters)
      .where(activeCharacter(accountId, characterId));
    if (character === undefined) throw new NotFoundException("Personagem indisponível.");
  }

  /**
   * Uma repetição HTTP depois de uma nova versão do conteúdo deve validar a mesma operação: usa o executor gravado na
   * atividade já criada com a chave. Só o ID entra na impressão digital, então a repetição não depende de o executor
   * antigo continuar registrado; chave reutilizada para outro tipo de operação diverge pelo motivo (409).
   */
  private async recordedRunnerId(tx: DatabaseTransaction, accountId: string, operationKey: string) {
    const [previous] = await tx.select({ runnerId: activities.runnerId }).from(economyOperations)
      .innerJoin(activities, eq(activities.id, economyOperations.id))
      .where(and(eq(economyOperations.accountId, accountId), eq(economyOperations.kind, "activity-start"),
        eq(economyOperations.operationKey, operationKey)));
    return previous?.runnerId;
  }

  private async existing(tx: DatabaseTransaction, accountId: string, id: string) {
    const [row] = await tx.select().from(activities).where(and(eq(activities.accountId, accountId), eq(activities.id, id)));
    if (row === undefined) throw new ServiceUnavailableException("Não foi possível processar a atividade. Tente novamente.");
    return row;
  }

  /** Cria a atividade de profissão e ocupa o personagem; o chamador mantém o lock da conta. */
  private async insertActivity(
    tx: DatabaseTransaction, accountId: string, operationId: string, runner: ProfessionActivityRunner, characterId: string, checkpoint: unknown,
    seed: string,
  ) {
    const startedAt = new Date(this.activities.now());
    const [row] = await tx.insert(activities).values({
      id: operationId, accountId, runnerId: runner.id, ...runner.versions, seed, startedAt, continuous: false,
      expiresAt: new Date(startedAt.getTime() + runner.content.rules.activityLimitMs), checkpoint,
    }).returning();
    if (row === undefined) throw new Error("Falha ao criar a atividade de profissão.");
    await tx.insert(activityParticipants).values({ activityId: row.id, accountId, characterId, position: "front" });
    return row;
  }

  async startGathering(accountId: string, input: { characterId: string; nodeId: string; operationKey: string }) {
    const { gathering: runner } = this.current();
    const characterId = input.characterId.toLowerCase();
    const row = await this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const runnerId = await this.recordedRunnerId(tx, accountId, input.operationKey) ?? runner.id;
      const operation = await claimEconomyOperation(tx, {
        accountId, kind: "activity-start", operationKey: input.operationKey, reason: "gathering-start",
        payload: { characterId, nodeId: input.nodeId, runnerId },
      });
      if (operation.repeated) return this.existing(tx, accountId, operation.id);

      const { content } = runner;
      const node = content.gatheringNodes.find(({ id }) => id === input.nodeId);
      if (node === undefined) throw new NotFoundException("Nó de coleta indisponível.");
      await this.requireCharacter(tx, accountId, characterId);
      const [active] = await findParticipation(tx, accountId, characterId);
      if (active !== undefined) throw new ConflictException("O personagem já tem uma atividade produtiva.");
      const experience = (await readExperience(tx, characterId)).get(node.professionId) ?? 0n;
      if (professionLevelForExperience(experience, content.experienceCurve) < node.minimumLevel) {
        throw new ConflictException("Nível profissional insuficiente para o nó de coleta.");
      }
      const seed = randomBytes(32).toString("hex");
      const checkpoint = startRunner(() => startGatheringActivity(content, { character: { id: characterId, experience }, nodeId: node.id, seed }));
      return this.insertActivity(tx, accountId, operation.id, runner, characterId, checkpoint, seed);
    });
    return this.activities.present(row, characterId);
  }

  /**
   * Inicia a fila fixa (D-305): reserva os insumos e o ouro de toda a fila na mesma transação que cria a atividade.
   * Estoque ou ouro insuficiente recusam o início sem efeitos.
   */
  async startCrafting(accountId: string, input: { characterId: string; queue: readonly CraftingQueueEntry[]; operationKey: string }) {
    const { crafting: runner } = this.current();
    const characterId = input.characterId.toLowerCase();
    const row = await this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const runnerId = await this.recordedRunnerId(tx, accountId, input.operationKey) ?? runner.id;
      const operation = await claimEconomyOperation(tx, {
        accountId, kind: "activity-start", operationKey: input.operationKey, reason: "crafting-start",
        payload: { characterId, runnerId, queue: input.queue.map(({ recipeId, quantity }) => [recipeId, quantity]) },
      });
      if (operation.repeated) return this.existing(tx, accountId, operation.id);

      const { content } = runner;
      await this.requireCharacter(tx, accountId, characterId);
      const [active] = await findParticipation(tx, accountId, characterId);
      if (active !== undefined) throw new ConflictException("O personagem já tem uma atividade produtiva.");
      const known = await readKnownRecipes(tx, accountId, content);
      const experience = await readExperience(tx, characterId);
      this.checkQueue(content, input.queue, known, experience);
      let started: ReturnType<typeof startCraftingActivity>;
      try {
        started = startCraftingActivity(content, {
          character: { id: characterId }, queue: input.queue, knownRecipeIds: [...known], experience: Object.fromEntries(experience),
        });
      } catch (error) {
        return mapPlanningError(error);
      }
      const { reservation } = started.plan;
      const created = await this.insertActivity(tx, accountId, operation.id, runner, characterId, started.checkpoint, randomBytes(32).toString("hex"));

      // Debita o disponível e registra a reserva por atividade; falta de estoque ou ouro cancela toda a transação.
      await applyAssetChanges(tx, accountId, {
        operationKey: created.id, reason: "activity-reserve",
        gold: -reservation.gold, stacks: reservation.stacks.map(({ itemId, quantity }) => ({ itemId, quantity: -quantity })),
      });
      await tx.insert(inventoryReservations).values(reservation.stacks.map(({ itemId, quantity }) => ({
        activityId: created.id, itemId, remaining: quantity,
      })));
      if (reservation.gold > 0n) {
        await tx.insert(activityGoldReservations).values({ activityId: created.id, reserved: reservation.gold, remaining: reservation.gold });
      }
      return created;
    });
    return this.activities.present(row, characterId);
  }
}
