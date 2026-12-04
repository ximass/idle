import {
  type RecyclingConfirmRequest, type RecyclingPreview, type RecyclingPreviewItem, type RecyclingResult, type RecyclingRule,
  type RecyclingRuleCriteria, type RecyclingRuleList, recyclingBatchLimit, recyclingRuleLimit, type RecyclingSelection,
} from "@medieval-rpg/contracts";
import { matchesRecyclingRule, quoteRecycling } from "@medieval-rpg/game-engine";
import type { RecyclingCandidate, RecyclingEntryQuote, RecyclingRule as RuleCriteria } from "@medieval-rpg/game-types";
import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { DatabaseService, type DatabaseTransaction } from "../db/database.service.js";
import { equipmentDestructions, equipmentInstances, inventoryMovements, recyclingRules } from "../db/schema.js";
import { applyStackDelta } from "../economy/asset-changes.js";
import { capitalContent } from "../economy/capital-content.js";
import { claimEconomyOperation, lockEconomyAccount } from "../economy/economy-operation.js";
import { equipmentDefinition } from "../economy/equipment-definition.js";
import { readEquippedIds } from "../economy/owned-equipment.js";

const { recycling: rules } = capitalContent;
const readOnly = { isolationLevel: "repeatable read", accessMode: "read only" } as const;

type RuleRow = typeof recyclingRules.$inferSelect;
type InstanceRow = typeof equipmentInstances.$inferSelect;
type RuleReference = Extract<RecyclingSelection, { kind: "saved-rule" | "rule" }>;

/** Instância com o que a reciclagem precisa da definição versionada. */
interface Recyclable {
  readonly row: InstanceRow;
  readonly candidate: RecyclingCandidate;
}

function criteriaOf(row: RuleRow): RecyclingRuleCriteria {
  return {
    maxRarity: row.maxRarity, maxMinimumLevel: row.maxMinimumLevel, includeEnhanced: row.includeEnhanced,
    ...(row.slot === null ? {} : { slot: row.slot }),
  };
}

function toRule(row: RuleRow): RecyclingRule {
  return {
    id: row.id, name: row.name, rule: criteriaOf(row),
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
  };
}

/** `exactOptionalPropertyTypes`: o critério do contrato nunca leva `slot: undefined` ao motor. */
function engineRule(criteria: RecyclingRuleCriteria): RuleCriteria {
  const { maxRarity, maxMinimumLevel, slot, includeEnhanced } = criteria;
  return { maxRarity, maxMinimumLevel, includeEnhanced, ...(slot === undefined ? {} : { slot }) };
}

function recyclable(row: InstanceRow): Recyclable | undefined {
  const definition = equipmentDefinition(row);
  if (definition === undefined) return undefined;
  return {
    row,
    candidate: {
      id: row.id, slot: definition.slot, rarity: row.rarity, minimumLevel: definition.minimumLevel,
      enhancementLevel: row.enhancementLevel, investedDust: row.enhancementInvestedDust, equipped: false,
    },
  };
}

function sameCriteria(first: RecyclingRuleCriteria, second: RecyclingRuleCriteria): boolean {
  return first.maxRarity === second.maxRarity && first.maxMinimumLevel === second.maxMinimumLevel
    && first.includeEnhanced === second.includeEnhanced && first.slot === second.slot;
}

/** Ferreiro (D-315 e D-316): reciclagem manual e por regra salva, sempre com prévia e confirmação sob demanda. */
@Injectable()
export class RecyclingService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async listRules(accountId: string): Promise<RecyclingRuleList> {
    const rows = await this.database.db.select().from(recyclingRules)
      .where(eq(recyclingRules.accountId, accountId)).orderBy(asc(recyclingRules.id));
    return { rules: rows.map(toRule), limit: recyclingRuleLimit };
  }

  /**
   * Criação idempotente pela chave; o limite por conta é conferido sob o lock da conta. A idempotência é da própria regra
   * salva, não de um registro de operação: vale enquanto a regra existe. A repetição compara o corpo com a regra salva e
   * devolve a mesma regra; depois de editada, repetir com o corpo original retorna `409`; depois de excluída, a chave volta
   * a ficar livre e repeti-la cria uma regra nova.
   */
  createRule(accountId: string, input: { name: string; rule: RecyclingRuleCriteria; operationKey: string }): Promise<RecyclingRule> {
    const { name, rule, operationKey } = input;
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const [existing] = await tx.select().from(recyclingRules)
        .where(and(eq(recyclingRules.accountId, accountId), eq(recyclingRules.operationKey, operationKey)));
      if (existing !== undefined) {
        if (existing.name !== name || !sameCriteria(criteriaOf(existing), rule)) throw new ConflictException("Chave de operação já utilizada.");
        return toRule(existing);
      }
      const [counted] = await tx.select({ total: sql<number>`count(*)::int` }).from(recyclingRules)
        .where(eq(recyclingRules.accountId, accountId));
      if ((counted?.total ?? 0) >= recyclingRuleLimit) throw new ConflictException("Limite de regras salvas atingido.");
      const [created] = await tx.insert(recyclingRules).values({
        accountId, operationKey, name, maxRarity: rule.maxRarity, maxMinimumLevel: rule.maxMinimumLevel,
        slot: rule.slot ?? null, includeEnhanced: rule.includeEnhanced,
      }).returning();
      if (created === undefined) throw new Error("Falha ao salvar a regra de reciclagem.");
      return toRule(created);
    });
  }

  updateRule(accountId: string, id: string, input: { name: string; rule: RecyclingRuleCriteria }): Promise<RecyclingRule> {
    const { name, rule } = input;
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const [updated] = await tx.update(recyclingRules).set({
        name, maxRarity: rule.maxRarity, maxMinimumLevel: rule.maxMinimumLevel, slot: rule.slot ?? null,
        includeEnhanced: rule.includeEnhanced, updatedAt: sql`now()`,
      }).where(and(eq(recyclingRules.accountId, accountId), eq(recyclingRules.id, id))).returning();
      if (updated === undefined) throw new NotFoundException("Regra de reciclagem indisponível.");
      return toRule(updated);
    });
  }

  deleteRule(accountId: string, id: string): Promise<void> {
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const deleted = await tx.delete(recyclingRules)
        .where(and(eq(recyclingRules.accountId, accountId), eq(recyclingRules.id, id))).returning({ id: recyclingRules.id });
      if (deleted.length === 0) throw new NotFoundException("Regra de reciclagem indisponível.");
    });
  }

  private async readRule(tx: Pick<DatabaseTransaction, "select">, accountId: string, reference: RuleReference): Promise<RuleCriteria> {
    if (reference.kind === "rule") return engineRule(reference.rule);
    const [row] = await tx.select().from(recyclingRules)
      .where(and(eq(recyclingRules.accountId, accountId), eq(recyclingRules.id, reference.ruleId)));
    if (row === undefined) throw new NotFoundException("Regra de reciclagem indisponível.");
    return engineRule(criteriaOf(row));
  }

  private toItems(found: readonly Recyclable[], entries: readonly RecyclingEntryQuote[]): RecyclingPreviewItem[] {
    const byId = new Map(found.map((item) => [item.row.id, item]));
    return entries.map(({ id, baseDust, returnedDust, dust }) => {
      const item = byId.get(id);
      if (item === undefined) throw new Error("Item da cotação de reciclagem ausente.");
      const { row, candidate } = item;
      return {
        equipmentId: id, definitionId: row.definitionId, rarity: row.rarity, slot: candidate.slot,
        minimumLevel: candidate.minimumLevel, enhancementLevel: row.enhancementLevel,
        baseDust: baseDust.toString(), returnedDust: returnedDust.toString(), dust: dust.toString(),
      };
    });
  }

  /** Prévia do que seria reciclado e do pó resultante; não altera nada. */
  preview(accountId: string, selection: RecyclingSelection): Promise<RecyclingPreview> {
    return this.database.db.transaction(async (tx) => {
      const ineligible: RecyclingPreview["ineligible"] = [];
      let found: Recyclable[] = [];
      let truncated = false;
      if (selection.kind === "items") {
        const ids = selection.equipmentIds.map((id) => id.toLowerCase());
        const rows = await tx.select().from(equipmentInstances)
          .where(and(eq(equipmentInstances.accountId, accountId), inArray(equipmentInstances.id, ids)));
        const equipped = await readEquippedIds(tx, accountId);
        const byId = new Map(rows.map((row) => [row.id, row]));
        for (const id of ids) {
          const row = byId.get(id);
          const item = row === undefined ? undefined : recyclable(row);
          if (row === undefined) ineligible.push({ equipmentId: id, reason: "not-found" });
          else if (equipped.has(id)) ineligible.push({ equipmentId: id, reason: "equipped" });
          else if (item === undefined) ineligible.push({ equipmentId: id, reason: "unavailable" });
          else found.push(item);
        }
      } else {
        const rule = await this.readRule(tx, accountId, selection);
        const rows = await tx.select().from(equipmentInstances).where(eq(equipmentInstances.accountId, accountId))
          .orderBy(asc(equipmentInstances.id));
        const equipped = await readEquippedIds(tx, accountId);
        const matching = rows.flatMap((row) => {
          const item = equipped.has(row.id) ? undefined : recyclable(row);
          return item !== undefined && matchesRecyclingRule(rule, item.candidate) ? [item] : [];
        });
        truncated = matching.length > recyclingBatchLimit;
        found = matching.slice(0, recyclingBatchLimit);
      }
      const quote = quoteRecycling(rules, found.map(({ candidate }) => candidate));
      return {
        rulesVersion: rules.version, items: this.toItems(found, quote.entries), totalDust: quote.totalDust.toString(),
        ineligible, truncated, batchLimit: recyclingBatchLimit,
      };
    }, readOnly);
  }

  /**
   * Destrói o lote confirmado e credita o pó, tudo na mesma transação. Cada item é revalidado sob o lock da conta (existe,
   * é da conta, não está equipado, ainda casa com a regra) e o pó recalculado precisa coincidir com o da prévia; qualquer
   * divergência recusa o lote inteiro sem efeitos.
   */
  confirm(accountId: string, input: RecyclingConfirmRequest & { operationKey: string }): Promise<RecyclingResult> {
    const ids = input.equipmentIds.map((id) => id.toLowerCase()).toSorted();
    const reference: RuleReference | undefined = input.rule;
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const operation = await claimEconomyOperation(tx, {
        accountId, kind: "recycle", operationKey: input.operationKey, reason: "recycling",
        payload: {
          equipmentIds: ids, expectedTotalDust: input.expectedTotalDust,
          rule: reference === undefined ? null : reference.kind === "saved-rule" ? { ruleId: reference.ruleId }
            : { maxRarity: reference.rule.maxRarity, maxMinimumLevel: reference.rule.maxMinimumLevel, slot: reference.rule.slot ?? null, includeEnhanced: reference.rule.includeEnhanced },
        },
      });
      if (operation.repeated) return this.readResult(tx, operation.id);

      const rule = reference === undefined ? undefined : await this.readRule(tx, accountId, reference);
      const rows = await tx.select().from(equipmentInstances)
        .where(and(eq(equipmentInstances.accountId, accountId), inArray(equipmentInstances.id, ids)))
        .orderBy(asc(equipmentInstances.id)).for("update");
      if (rows.length !== ids.length) throw new NotFoundException("Algum equipamento não está mais disponível. Gere uma nova prévia.");
      const equipped = await readEquippedIds(tx, accountId);
      if (ids.some((id) => equipped.has(id))) {
        throw new ConflictException("Equipamentos em uso não podem ser reciclados. Gere uma nova prévia.");
      }
      const found = rows.map((row) => {
        const item = recyclable(row);
        if (item === undefined) throw new ConflictException("Definição do equipamento indisponível.");
        if (rule !== undefined && !matchesRecyclingRule(rule, item.candidate)) {
          throw new ConflictException("Algum equipamento não casa mais com a regra. Gere uma nova prévia.");
        }
        return item;
      });
      const quote = quoteRecycling(rules, found.map(({ candidate }) => candidate));
      if (quote.totalDust.toString() !== input.expectedTotalDust) {
        throw new ConflictException("O pó mudou desde a prévia. Gere uma nova prévia.");
      }

      const dustByItem = new Map(quote.entries.map(({ id, dust }) => [id, dust]));
      await tx.insert(equipmentDestructions).values(rows.map((row) => ({
        equipmentId: row.id, accountId, operationId: operation.id, reason: "recycle", definitionId: row.definitionId,
        definitionVersion: row.definitionVersion, rarity: row.rarity, enhancementLevel: row.enhancementLevel,
        enhancementInvestedDust: row.enhancementInvestedDust, dustReturned: dustByItem.get(row.id) ?? 0n,
      })));
      await tx.insert(inventoryMovements).values(ids.map((equipmentId) => ({ operationId: operation.id, kind: "destroy" as const, equipmentId })));
      await tx.delete(equipmentInstances).where(and(eq(equipmentInstances.accountId, accountId), inArray(equipmentInstances.id, ids)));
      await applyStackDelta(tx, accountId, operation.id, rules.dustItemId, quote.totalDust);
      return {
        items: quote.entries.map(({ id, dust }) => ({ equipmentId: id, dust: dust.toString() })),
        totalDust: quote.totalDust.toString(),
      };
    });
  }

  /** Reconstrói o resultado de uma operação já aplicada a partir do registro das instâncias destruídas. */
  private async readResult(tx: DatabaseTransaction, operationId: string): Promise<RecyclingResult> {
    const rows = await tx.select({ equipmentId: equipmentDestructions.equipmentId, dust: equipmentDestructions.dustReturned })
      .from(equipmentDestructions).where(eq(equipmentDestructions.operationId, operationId)).orderBy(asc(equipmentDestructions.equipmentId));
    return {
      items: rows.map(({ equipmentId, dust }) => ({ equipmentId, dust: dust.toString() })),
      totalDust: rows.reduce((total, { dust }) => total + dust, 0n).toString(),
    };
  }
}
