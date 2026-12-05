import type { Quest, QuestClaimResult, QuestList } from "@medieval-rpg/contracts";
import { evaluateQuests } from "@medieval-rpg/game-engine";
import type { QuestDefinition, QuestProgress, QuestReward } from "@medieval-rpg/game-types";
import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { asc, eq } from "drizzle-orm";
import { ActivitiesService } from "../activities/activities.service.js";
import { DatabaseService, type DatabaseTransaction } from "../db/database.service.js";
import { accountQuestClaims, inventoryMovements, walletTransactions } from "../db/schema.js";
import { applyStackDelta, applyWalletDelta } from "../economy/asset-changes.js";
import { capitalContent } from "../economy/capital-content.js";
import { claimEconomyOperation, lockEconomyAccount } from "../economy/economy-operation.js";
import { questContent } from "./quest-content.js";
import { readQuestFacts } from "./quest-facts.js";

const { catalog, texts } = questContent;
const readOnly = { isolationLevel: "repeatable read", accessMode: "read only" } as const;

function projectReward(reward: QuestReward): Quest["reward"] {
  return {
    gold: (reward.gold ?? 0n).toString(),
    stacks: (reward.stacks ?? []).map(({ itemId, quantity }) => ({ itemId, quantity: quantity.toString() })),
  };
}

function projectObjective(objective: QuestDefinition["objective"]): Quest["objective"] {
  // O alvo e o progresso ficam em `target` e `current`; aqui só o que identifica o fato observado.
  switch (objective.kind) {
    case "location-victories":
      return { kind: objective.kind, locationId: objective.locationId };
    case "profession-level":
      return { kind: objective.kind, ...(objective.professionId === undefined ? {} : { professionId: objective.professionId }) };
    case "recipe-crafted":
      return { kind: objective.kind, ...(objective.recipeId === undefined ? {} : { recipeId: objective.recipeId }) };
    case "merchant-trade":
      return { kind: objective.kind, ...(objective.direction === undefined ? {} : { direction: objective.direction }) };
    default:
      return { kind: objective.kind };
  }
}

function projectQuest(definition: QuestDefinition, progress: QuestProgress): Quest {
  const text = texts[definition.id];
  if (text === undefined) throw new Error(`Texto ausente para a missão ${definition.id}.`);
  return {
    id: definition.id, order: definition.order, title: text.title, description: text.description,
    objective: projectObjective(definition.objective), target: progress.target, current: progress.current, state: progress.state,
    reward: projectReward(definition.reward),
  };
}

/** Recompensa que o ledger registrou na operação, na ordem estável dos itens: é a resposta da reivindicação e da repetição. */
async function readLedgerReward(tx: DatabaseTransaction, operationId: string): Promise<Quest["reward"]> {
  const [gold] = await tx.select({ amount: walletTransactions.amount }).from(walletTransactions)
    .where(eq(walletTransactions.operationId, operationId));
  const stacks = await tx.select({ itemId: inventoryMovements.itemId, quantity: inventoryMovements.quantity })
    .from(inventoryMovements).where(eq(inventoryMovements.operationId, operationId)).orderBy(asc(inventoryMovements.itemId));
  return {
    gold: (gold?.amount ?? 0n).toString(),
    stacks: stacks.flatMap(({ itemId, quantity }) => (itemId === null || quantity === null ? [] : [{ itemId, quantity: quantity.toString() }])),
  };
}

/**
 * Missões introdutórias (M4.06.e2, D-332): o progresso nunca é gravado. Cada leitura deriva os fatos da conta do estado já
 * liquidado e o motor avalia; só a reivindicação grava (a linha única por conta e missão e o pagamento no ledger).
 */
@Injectable()
export class QuestsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(ActivitiesService) private readonly activities: ActivitiesService,
  ) {}

  /** Avalia a cadeia sobre o estado corrente da transação, ignorando reivindicações de missões que o catálogo vigente já não tem. */
  private async evaluate(tx: DatabaseTransaction, accountId: string): Promise<readonly QuestProgress[]> {
    const facts = await readQuestFacts(tx, accountId, {
      runnerLocation: (runnerId) => this.activities.runnerLocation(runnerId),
      professionExperienceCurve: (this.activities.professionRunner("crafting")?.content ?? capitalContent.professions).experienceCurve,
    });
    const known = new Set(catalog.quests.map(({ id }) => id));
    const claims = await tx.select({ questId: accountQuestClaims.questId }).from(accountQuestClaims)
      .where(eq(accountQuestClaims.accountId, accountId));
    return evaluateQuests(catalog, facts, claims.map(({ questId }) => questId).filter((id) => known.has(id)));
  }

  list(accountId: string): Promise<QuestList> {
    return this.database.db.transaction(async (tx) => {
      const progress = await this.evaluate(tx, accountId);
      const quests = progress.map((entry) => {
        const definition = catalog.quests.find(({ id }) => id === entry.questId);
        if (definition === undefined) throw new Error(`Missão ${entry.questId} fora do catálogo.`);
        return projectQuest(definition, entry);
      });
      return { version: catalog.version, quests };
    }, readOnly);
  }

  /**
   * Paga a recompensa única da missão. Na mesma transação e sob o lock econômico da conta: reserva a operação
   * (`Idempotency-Key`), recalcula os fatos, exige `claimable`, grava a reivindicação e lança ouro e itens no ledger.
   * Repetir a chave devolve o que o ledger registrou; missão já reivindicada, bloqueada ou não cumprida recusa com 409 sem
   * efeito (a transação inteira, inclusive a operação, é desfeita).
   */
  claim(accountId: string, questId: string, operationKey: string): Promise<QuestClaimResult> {
    const definition = catalog.quests.find(({ id }) => id === questId);
    if (definition === undefined) throw new NotFoundException("Missão inexistente.");
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const operation = await claimEconomyOperation(tx, {
        accountId, kind: "quest-claim", operationKey, reason: "quest-claim", payload: { questId },
      });
      if (operation.repeated) return { questId, reward: await readLedgerReward(tx, operation.id) };

      const progress = (await this.evaluate(tx, accountId)).find((entry) => entry.questId === questId);
      if (progress === undefined) throw new NotFoundException("Missão inexistente.");
      if (progress.state === "claimed") throw new ConflictException("Esta missão já foi reivindicada.");
      if (progress.state === "locked") throw new ConflictException("Reivindique a missão anterior da cadeia primeiro.");
      if (progress.state !== "claimable") throw new ConflictException("O objetivo desta missão ainda não foi cumprido.");

      // A chave primária é a segunda barreira contra o pagamento em duplicidade, depois do lock da conta.
      const recorded = await tx.insert(accountQuestClaims)
        .values({ accountId, questId, catalogVersion: catalog.version, operationId: operation.id })
        .onConflictDoNothing().returning({ questId: accountQuestClaims.questId });
      if (recorded.length === 0) throw new ConflictException("Esta missão já foi reivindicada.");

      const { gold, stacks } = definition.reward;
      if (gold !== undefined) await applyWalletDelta(tx, accountId, operation.id, gold);
      for (const { itemId, quantity } of (stacks ?? []).toSorted((a, b) => a.itemId.localeCompare(b.itemId, "en"))) {
        await applyStackDelta(tx, accountId, operation.id, itemId, quantity);
      }
      return { questId, reward: await readLedgerReward(tx, operation.id) };
    });
  }
}
