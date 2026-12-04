import { z } from "zod";
import { decimalString, entityId } from "./common.js";
import { enhancementLevel, equipmentRarity } from "./inventory.js";
import { professionId } from "./professions.js";

/** Unidades por compra do Mercador (experimental, D-317). */
export const merchantPurchaseQuantityLimit = 999;
/** Equipamentos por venda ao Mercador (experimental). */
export const merchantSaleEquipmentLimit = 100;
/** Pilhas diferentes por venda ao Mercador (experimental). */
export const merchantSaleStackLimit = 32;

const itemId = z.string().min(1).max(128);
const maxQuantity = 9_223_372_036_854_775_807n;

/** Quantidade positiva em string decimal canônica, dentro do limite de armazenamento (a checagem não converte texto inválido). */
const positiveQuantity = z.string().refine((value) => /^[1-9][0-9]*$/.test(value) && BigInt(value) <= maxQuantity);

const price = z.object({ itemId, priceGold: decimalString });

/**
 * Catálogo da Capital para a conta (D-317): o que o Mercador vende e compra, o preço de cada equipamento livre da
 * conta e as receitas do vendedor. Os preços são fixos e experimentais; o aprimoramento não altera o preço de compra.
 */
export const capitalCatalog = z.object({
  version: z.string(),
  gold: decimalString,
  merchant: z.object({
    /** Itens que o Mercador vende, por unidade. O pó de aprimoramento nunca é vendido. */
    sells: z.array(price),
    /** Itens empilháveis que o Mercador compra da conta, por unidade. */
    stackPurchases: z.array(price),
    /** Equipamentos da conta que o Mercador compraria agora; os equipados não entram. */
    equipmentPurchases: z.array(z.object({
      equipmentId: z.uuidv7(),
      definitionId: z.string(),
      rarity: equipmentRarity,
      enhancementLevel,
      priceGold: decimalString,
    })),
    maxPurchaseQuantity: z.literal(merchantPurchaseQuantityLimit),
  }),
  recipeVendor: z.object({
    offers: z.array(z.object({
      recipeId: z.string(),
      professionId,
      /** Nível mínimo do fabricante; comprar a receita não o dispensa. */
      minimumLevel: z.int().positive(),
      priceGold: decimalString,
      /** A conta já conhece a receita: a recompra é recusada. */
      known: z.boolean(),
      /** O conteúdo de profissões em uso por novas atividades inclui a receita; sem isso a compra é recusada. */
      available: z.boolean(),
    })),
  }),
});

/**
 * Compra do Mercador. `expectedTotalGold` é o total mostrado ao jogador (preço do catálogo × quantidade); qualquer
 * diferença com o preço atual recusa com `409`, sem efeito.
 */
export const merchantPurchaseRequest = z.strictObject({
  itemId,
  quantity: z.int().min(1).max(merchantPurchaseQuantityLimit),
  expectedTotalGold: decimalString,
});

export const merchantPurchaseResult = z.object({
  itemId: z.string(),
  quantity: z.int().positive(),
  totalGold: decimalString,
  /** Saldo de ouro depois da operação. */
  gold: decimalString,
});

export const merchantSaleRequest = z.strictObject({
  stacks: z.array(z.strictObject({ itemId, quantity: positiveQuantity })).max(merchantSaleStackLimit)
    .refine((entries) => new Set(entries.map((entry) => entry.itemId)).size === entries.length).default([]),
  equipmentIds: z.array(entityId).max(merchantSaleEquipmentLimit)
    .refine((ids) => new Set(ids).size === ids.length).default([]),
  /** Total mostrado ao jogador; qualquer diferença com o valor atual da venda recusa com `409`, sem efeito. */
  expectedTotalGold: decimalString,
}).refine(({ stacks, equipmentIds }) => stacks.length + equipmentIds.length > 0);

export const merchantSaleResult = z.object({
  stacks: z.array(z.object({ itemId: z.string(), quantity: decimalString })),
  equipmentIds: z.array(z.uuidv7()),
  totalGold: decimalString,
  gold: decimalString,
});

/** Compra de receita; `expectedPriceGold` é o preço mostrado e qualquer diferença com o atual recusa com `409`, sem efeito. */
export const recipePurchaseRequest = z.strictObject({ recipeId: itemId, expectedPriceGold: decimalString });

export const recipePurchaseResult = z.object({
  recipeId: z.string(),
  priceGold: decimalString,
  gold: decimalString,
});

export type CapitalCatalog = z.infer<typeof capitalCatalog>;
export type MerchantPurchaseRequest = z.input<typeof merchantPurchaseRequest>;
export type MerchantPurchaseResult = z.infer<typeof merchantPurchaseResult>;
export type MerchantSaleRequest = z.input<typeof merchantSaleRequest>;
export type MerchantSaleResult = z.infer<typeof merchantSaleResult>;
export type RecipePurchaseRequest = z.input<typeof recipePurchaseRequest>;
export type RecipePurchaseResult = z.infer<typeof recipePurchaseResult>;
