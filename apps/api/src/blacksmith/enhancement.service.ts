import type { EnhanceRequest, EnhancementAttempt, EnhancementQuote } from "@medieval-rpg/contracts";
import { enhancementRulesCatalogs } from "@medieval-rpg/game-content";
import { quoteEnhancement, resolveEnhancementAttempt } from "@medieval-rpg/game-engine";
import { ENHANCEMENT_MAX_LEVEL, type EnhancementRules } from "@medieval-rpg/game-types";
import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { ActivitiesService } from "../activities/activities.service.js";
import { activeCharacter } from "../characters/active-character.js";
import { DatabaseService, type DatabaseTransaction } from "../db/database.service.js";
import { characters, enhancementAttempts, equipmentInstances } from "../db/schema.js";
import { applyStackDelta, applyWalletDelta, readGoldBalance, readStackQuantity } from "../economy/asset-changes.js";
import { capitalContent } from "../economy/capital-content.js";
import { claimEconomyOperation, lockEconomyAccount } from "../economy/economy-operation.js";
import { equipmentDefinition, instanceModifiers } from "../economy/equipment-definition.js";
import { readEquipmentAssignment } from "../economy/owned-equipment.js";
import { ENHANCEMENT_ROLL, type EnhancementRoll } from "./enhancement-roll.js";

const { enhancement: rules } = capitalContent;
const readOnly = { isolationLevel: "repeatable read", accessMode: "read only" } as const;
/** Quantas vezes uma tentativa relê a posse do equipamento quando outra operação o equipa ou desequipa no meio. */
const ownershipRetries = 3;

/** O equipamento foi equipado, trocado ou liberado entre a leitura e o lock da conta; a tentativa recomeça. */
class EquipmentMoved extends Error {}

/** Pedido de tentativa: a instância, a cotação que o jogador viu e a chave da operação. */
type AttemptInput = EnhanceRequest & { operationKey: string };

/**
 * Duas versões são intercambiáveis quando só diferem pelo catálogo de inventário que declaram: o bônus por nível, os
 * patamares, as chances e os custos são os mesmos, então os atributos da instância não mudam com a troca (M4.06.d).
 */
function sameEconomy(first: EnhancementRules, second: EnhancementRules): boolean {
  return first.dustItemId === second.dustItemId && first.bonusBpsPerLevel === second.bonusBpsPerLevel
    && first.tiers.length === second.tiers.length
    && first.tiers.every((tier, index) => tier.minimumLevel === second.tiers[index]?.minimumLevel
      && tier.costMultiplier === second.tiers[index]?.costMultiplier)
    && first.steps.length === second.steps.length
    && first.steps.every((step, index) => {
      const other = second.steps[index];
      return other !== undefined && step.targetLevel === other.targetLevel && step.successBps === other.successBps
        && step.goldCost === other.goldCost && step.dustCost === other.dustCost;
    });
}

const interchangeableVersions: ReadonlySet<string> = new Set(
  enhancementRulesCatalogs.filter((candidate) => sameEconomy(candidate, rules)).map(({ version }) => version),
);

/**
 * Regras novas nunca reinterpretam atributos já aprimorados: a instância guarda a versão que definiu o bônus e só segue
 * sendo aprimorada pelas mesmas regras, ou por uma versão de números idênticos (a que só troca o catálogo de inventário,
 * como a da região 2). Hipótese experimental da M4.02: uma instância aprimorada por regras de números diferentes fica
 * parada, ainda utilizável e reciclável, até que a tarefa que publicar as regras novas traga a migração explícita (ou uma
 * regra de conversão) dos itens existentes. Hoje as versões publicadas têm os mesmos números, então o caso é inalcançável.
 */
function requireCurrentRules(item: typeof equipmentInstances.$inferSelect): void {
  if (item.enhancementRulesVersion !== null && !interchangeableVersions.has(item.enhancementRulesVersion)) {
    throw new ConflictException("Este equipamento foi aprimorado por regras anteriores e ainda não foi migrado para as atuais.");
  }
}

/** Quem usa a instância: o personagem cuja atividade a tentativa pode encerrar (D-319). */
interface Wearer {
  readonly characterId: string;
  readonly requireInactive: () => Promise<void>;
}

function toAttempt(row: typeof enhancementAttempts.$inferSelect): EnhancementAttempt {
  return {
    id: row.id, equipmentId: row.equipmentId, rulesVersion: row.rulesVersion, success: row.success, roll: row.roll,
    successBps: row.successBps, levelBefore: row.levelBefore, levelAfter: row.levelAfter,
    goldSpent: row.goldSpent.toString(), dustSpent: row.dustSpent.toString(), createdAt: row.createdAt.toISOString(),
  };
}

/** Ferreiro (D-313 a D-315, D-319): cotação e tentativas de aprimoramento, com sorteio e débito atômicos no servidor. */
@Injectable()
export class EnhancementService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(ActivitiesService) private readonly activities: ActivitiesService,
    @Inject(ENHANCEMENT_ROLL) private readonly rolls: EnhancementRoll,
  ) {}

  quote(accountId: string, equipmentId: string): Promise<EnhancementQuote> {
    return this.database.db.transaction(async (tx) => {
      const [item] = await tx.select().from(equipmentInstances)
        .where(and(eq(equipmentInstances.accountId, accountId), eq(equipmentInstances.id, equipmentId)));
      if (item === undefined) throw new NotFoundException("Equipamento indisponível.");
      const definition = equipmentDefinition(item);
      if (definition === undefined) throw new ConflictException("Definição do equipamento indisponível.");
      if (item.enhancementLevel < ENHANCEMENT_MAX_LEVEL) requireCurrentRules(item);
      const assignment = await readEquipmentAssignment(tx, accountId, equipmentId);
      const gold = await readGoldBalance(tx, accountId);
      const dust = await readStackQuantity(tx, accountId, rules.dustItemId);
      let next: EnhancementQuote["next"] = null;
      let sufficient = false;
      if (item.enhancementLevel < ENHANCEMENT_MAX_LEVEL) {
        const quote = quoteEnhancement(rules, definition.minimumLevel, item.enhancementLevel);
        next = {
          targetLevel: quote.targetLevel, successBps: quote.successBps,
          goldCost: quote.goldCost.toString(), dustCost: quote.dustCost.toString(),
          modifiersBefore: instanceModifiers(item) ?? [],
          modifiersAfter: instanceModifiers({ ...item, enhancementLevel: quote.targetLevel, enhancementRulesVersion: rules.version }) ?? [],
        };
        sufficient = gold >= quote.goldCost && dust >= quote.dustCost;
      }
      return {
        equipmentId, definitionId: item.definitionId, rarity: item.rarity, slot: definition.slot,
        minimumLevel: definition.minimumLevel, currentLevel: item.enhancementLevel, maxLevel: ENHANCEMENT_MAX_LEVEL,
        equipped: assignment === undefined ? null : { characterId: assignment.characterId, slot: assignment.slot },
        rulesVersion: rules.version, next,
        available: { gold: gold.toString(), dust: dust.toString() }, sufficient,
      };
    }, readOnly);
  }

  /**
   * Tenta subir o equipamento ao nível seguinte sobre a cotação que o jogador viu (`expectedTargetLevel`, ouro e pó): se o
   * nível ou o custo mudaram, recusa com `409` antes de qualquer efeito. Equipado, o item segue o fluxo de equipar (D-319): a
   * atividade de combate do personagem é reconciliada e encerrada antes do efeito, pela mesma `mutateCharacter`; coleta e
   * fabricação seguem.
   */
  async enhance(accountId: string, input: AttemptInput): Promise<EnhancementAttempt> {
    for (let attempt = 0; attempt < ownershipRetries; attempt += 1) {
      const assignment = await readEquipmentAssignment(this.database.db, accountId, input.equipmentId);
      try {
        if (assignment === undefined) {
          return await this.database.db.transaction(async (tx) => {
            await lockEconomyAccount(tx, accountId);
            return this.attempt(tx, accountId, input, null);
          });
        }
        const { characterId } = assignment;
        return await this.activities.mutateCharacter(accountId, characterId, (tx, requireInactive) =>
          this.attempt(tx, accountId, input, { characterId, requireInactive }));
      } catch (error) {
        if (!(error instanceof EquipmentMoved)) throw error;
      }
    }
    throw new ConflictException("O equipamento mudou de uso durante a tentativa. Tente novamente.");
  }

  /**
   * Corpo da tentativa, sob o lock da conta: claim, validação, conferência da cotação, sorteio, débito, estado novo e
   * histórico na mesma transação. A cotação é conferida antes de encerrar a atividade do personagem e de sortear.
   */
  private async attempt(
    tx: DatabaseTransaction, accountId: string, input: AttemptInput, wearer: Wearer | null,
  ): Promise<EnhancementAttempt> {
    const { equipmentId, operationKey, expectedTargetLevel, expectedGoldCost, expectedDustCost } = input;
    const operation = await claimEconomyOperation(tx, {
      accountId, kind: "enhance", operationKey, reason: "enhancement",
      payload: { equipmentId, expectedTargetLevel, expectedGoldCost, expectedDustCost },
    });
    if (operation.repeated) {
      const [stored] = await tx.select().from(enhancementAttempts).where(eq(enhancementAttempts.operationId, operation.id));
      if (stored === undefined) throw new Error("Tentativa de aprimoramento ausente para a operação registrada.");
      return toAttempt(stored);
    }

    if (wearer !== null) {
      const [character] = await tx.select({ id: characters.id }).from(characters)
        .where(activeCharacter(accountId, wearer.characterId)).for("no key update");
      if (character === undefined) throw new EquipmentMoved();
    }
    const assignment = await readEquipmentAssignment(tx, accountId, equipmentId);
    if ((assignment?.characterId ?? null) !== (wearer?.characterId ?? null)) throw new EquipmentMoved();

    const [item] = await tx.select().from(equipmentInstances)
      .where(and(eq(equipmentInstances.accountId, accountId), eq(equipmentInstances.id, equipmentId))).for("update");
    if (item === undefined) throw new NotFoundException("Equipamento indisponível.");
    const definition = equipmentDefinition(item);
    if (definition === undefined) throw new ConflictException("Definição do equipamento indisponível.");
    if (item.enhancementLevel >= ENHANCEMENT_MAX_LEVEL) {
      throw new ConflictException("O equipamento já está no nível máximo de aprimoramento.");
    }
    requireCurrentRules(item);
    const { goldCost, dustCost, targetLevel } = quoteEnhancement(rules, definition.minimumLevel, item.enhancementLevel);
    if (targetLevel !== expectedTargetLevel || goldCost.toString() !== expectedGoldCost || dustCost.toString() !== expectedDustCost) {
      throw new ConflictException("A cotação mudou; confira o aprimoramento novamente.");
    }
    if (await readGoldBalance(tx, accountId) < goldCost) throw new ConflictException("Ouro insuficiente para o aprimoramento.");
    if (await readStackQuantity(tx, accountId, rules.dustItemId) < dustCost) {
      throw new ConflictException("Pó de aprimoramento insuficiente.");
    }

    // O encerramento da atividade vem antes de qualquer efeito, como ao equipar; o sorteio só depois dele.
    if (wearer !== null) await wearer.requireInactive();
    const resolved = resolveEnhancementAttempt(
      rules, definition.minimumLevel, { level: item.enhancementLevel, investedDust: item.enhancementInvestedDust }, this.rolls.roll(),
    );
    const { quote, state, roll, success } = resolved;

    await tx.update(equipmentInstances)
      .set({
        enhancementLevel: state.level, enhancementInvestedDust: state.investedDust,
        // Só o sucesso muda o bônus, e passa a ser definido pelas regras desta tentativa; a falha preserva a versão gravada.
        ...(success ? { enhancementRulesVersion: rules.version } : {}),
      })
      .where(eq(equipmentInstances.id, equipmentId));
    await applyWalletDelta(tx, accountId, operation.id, -quote.goldCost);
    await applyStackDelta(tx, accountId, operation.id, rules.dustItemId, -quote.dustCost);
    const [recorded] = await tx.insert(enhancementAttempts).values({
      operationId: operation.id, accountId, equipmentId, definitionId: item.definitionId, rulesVersion: rules.version,
      levelBefore: item.enhancementLevel, levelAfter: state.level, successBps: quote.successBps, roll,
      rollSource: this.rolls.source, success, goldSpent: quote.goldCost, dustSpent: quote.dustCost,
    }).returning();
    if (recorded === undefined) throw new Error("Falha ao registrar a tentativa de aprimoramento.");
    return toAttempt(recorded);
  }
}
