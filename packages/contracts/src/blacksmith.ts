import { BPS_SCALE } from "@medieval-rpg/game-types";
import { z } from "zod";
import { equipmentSlot } from "./characters.js";
import { decimalString, entityId } from "./common.js";
import { ENHANCEMENT_MAX_LEVEL, enhancementLevel, equipmentRarity, statModifier } from "./inventory.js";

/** Itens por prévia e por confirmação de reciclagem; teto técnico do lote (experimental). */
export const recyclingBatchLimit = 100;
/** Regras salvas por conta (experimental, D-316). */
export const recyclingRuleLimit = 10;

const equippedBy = z.object({ characterId: z.uuidv7(), slot: equipmentSlot }).nullable();

/** Cotação da próxima tentativa de aprimoramento de uma instância (D-313). Não debita nada. */
export const enhancementQuote = z.object({
  equipmentId: z.uuidv7(),
  definitionId: z.string(),
  rarity: equipmentRarity,
  slot: equipmentSlot,
  minimumLevel: z.int().positive(),
  currentLevel: enhancementLevel,
  maxLevel: z.literal(ENHANCEMENT_MAX_LEVEL),
  /** Quando equipada, a tentativa conta como mudança de equipamento (D-319): expedições e dungeons do personagem encerram. */
  equipped: equippedBy,
  rulesVersion: z.string(),
  /** Ausente (`null`) quando o item já está no nível máximo. */
  next: z.object({
    targetLevel: z.int().min(1).max(ENHANCEMENT_MAX_LEVEL),
    /** Chance de sucesso em BPS (10.000 = 100%). Falhar consome ouro e pó, mas preserva item e nível. */
    successBps: z.int().min(1).max(BPS_SCALE),
    goldCost: decimalString,
    dustCost: decimalString,
    /** Atributos da instância hoje e se a tentativa der certo; já incluem raridade e aprimoramento. */
    modifiersBefore: z.array(statModifier),
    modifiersAfter: z.array(statModifier),
  }).nullable(),
  /** Ouro e pó livres da conta agora. */
  available: z.object({ gold: decimalString, dust: decimalString }),
  /** Há ouro e pó para a tentativa; sempre falso sem `next`. */
  sufficient: z.boolean(),
});

/**
 * Tentativa de aprimoramento sobre uma cotação conhecida (M1): o servidor compara, sob o lock da conta, o nível-alvo e o
 * custo em ouro e em pó com os que a tentativa teria agora e recusa com `409`, sem efeito nem sorteio, qualquer
 * diferença. Nunca é gasto mais do que o jogador viu antes de confirmar.
 */
export const enhanceRequest = z.strictObject({
  equipmentId: entityId,
  /** `next.targetLevel` da cotação exibida. */
  expectedTargetLevel: z.int().min(1).max(ENHANCEMENT_MAX_LEVEL),
  /** `next.goldCost` da cotação exibida. */
  expectedGoldCost: decimalString,
  /** `next.dustCost` da cotação exibida. */
  expectedDustCost: decimalString,
});

/** Tentativa gravada: o mesmo resultado volta em qualquer repetição com a mesma `Idempotency-Key`. */
export const enhancementAttempt = z.object({
  id: z.uuidv7(),
  equipmentId: z.uuidv7(),
  rulesVersion: z.string(),
  success: z.boolean(),
  /** Sorteio do servidor, de 0 a 9.999; sucesso quando menor que `successBps`. */
  roll: z.int().min(0).max(BPS_SCALE - 1),
  successBps: z.int().min(1).max(BPS_SCALE),
  levelBefore: enhancementLevel,
  levelAfter: enhancementLevel,
  goldSpent: decimalString,
  dustSpent: decimalString,
  createdAt: z.iso.datetime(),
});

const ruleName = z.string().trim().min(1).max(40)
  .refine((value) => value.isWellFormed() && !/[\p{Cc}]/u.test(value));

/** Critérios de uma regra de reciclagem (D-316). Itens equipados nunca casam; aprimorados só com `includeEnhanced`. */
export const recyclingRuleCriteria = z.strictObject({
  /** Raridade máxima, inclusive. */
  maxRarity: equipmentRarity,
  /** Nível mínimo do item até este valor, inclusive. */
  maxMinimumLevel: z.int().min(1).max(10_000),
  slot: equipmentSlot.optional(),
  includeEnhanced: z.boolean(),
});

export const recyclingRuleRequest = z.strictObject({ name: ruleName, rule: recyclingRuleCriteria });

export const recyclingRule = z.object({
  id: z.uuidv7(),
  name: z.string(),
  rule: recyclingRuleCriteria,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const recyclingRuleList = z.object({ rules: z.array(recyclingRule), limit: z.literal(recyclingRuleLimit) });

const uniqueIds = <T extends string>(ids: T[]) => new Set(ids).size === ids.length;
const equipmentIdList = z.array(entityId).min(1).max(recyclingBatchLimit).refine(uniqueIds);

const savedRuleSelection = z.strictObject({ kind: z.literal("saved-rule"), ruleId: entityId });
const adHocRuleSelection = z.strictObject({ kind: z.literal("rule"), rule: recyclingRuleCriteria });

/** O que reciclar: itens escolhidos, uma regra salva ou uma regra avulsa (aplicadas sob demanda, D-316). */
export const recyclingSelection = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("items"), equipmentIds: equipmentIdList }),
  savedRuleSelection,
  adHocRuleSelection,
]);

export const recyclingPreviewRequest = z.strictObject({ selection: recyclingSelection });

export const recyclingPreviewItem = z.object({
  equipmentId: z.uuidv7(),
  definitionId: z.string(),
  rarity: equipmentRarity,
  slot: equipmentSlot,
  minimumLevel: z.int().positive(),
  enhancementLevel,
  /** Pó pela raridade e pelo patamar do item. */
  baseDust: decimalString,
  /** Parte devolvida do pó investido nos sucessos (50%, arredondada para baixo). */
  returnedDust: decimalString,
  dust: decimalString,
});

export const recyclingPreview = z.object({
  rulesVersion: z.string(),
  items: z.array(recyclingPreviewItem),
  totalDust: decimalString,
  /** Itens escolhidos que não podem ser reciclados agora. Sempre vazio para regras. */
  ineligible: z.array(z.object({ equipmentId: z.uuidv7(), reason: z.enum(["not-found", "equipped", "unavailable"]) })),
  /** A regra casa com mais itens do que cabem em um lote; a prévia lista só os primeiros. */
  truncated: z.boolean(),
  batchLimit: z.literal(recyclingBatchLimit),
});

/** Confirma exatamente o que a prévia listou; o servidor revalida tudo e recusa o lote inteiro se algo mudou. */
export const recyclingConfirmRequest = z.strictObject({
  equipmentIds: equipmentIdList,
  /** Regra com que a prévia foi gerada, quando houve: cada item precisa continuar casando com ela. */
  rule: z.discriminatedUnion("kind", [savedRuleSelection, adHocRuleSelection]).optional(),
  /** Pó total mostrado na prévia; qualquer diferença (nível de aprimoramento, regras) recusa o lote. */
  expectedTotalDust: decimalString,
});

export const recyclingResult = z.object({
  items: z.array(z.object({ equipmentId: z.uuidv7(), dust: decimalString })),
  totalDust: decimalString,
});

export type EnhancementQuote = z.infer<typeof enhancementQuote>;
export type EnhanceRequest = z.input<typeof enhanceRequest>;
export type EnhancementAttempt = z.infer<typeof enhancementAttempt>;
export type RecyclingRuleCriteria = z.infer<typeof recyclingRuleCriteria>;
export type RecyclingRuleRequest = z.input<typeof recyclingRuleRequest>;
export type RecyclingRule = z.infer<typeof recyclingRule>;
export type RecyclingRuleList = z.infer<typeof recyclingRuleList>;
export type RecyclingSelection = z.input<typeof recyclingSelection>;
export type RecyclingPreviewRequest = z.input<typeof recyclingPreviewRequest>;
export type RecyclingPreviewItem = z.infer<typeof recyclingPreviewItem>;
export type RecyclingPreview = z.infer<typeof recyclingPreview>;
export type RecyclingConfirmRequest = z.input<typeof recyclingConfirmRequest>;
export type RecyclingResult = z.infer<typeof recyclingResult>;
