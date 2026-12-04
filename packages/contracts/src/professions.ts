import { BPS_SCALE, professionIds } from "@medieval-rpg/game-types";
import { z } from "zod";
import { decimalString } from "./common.js";
import { equipmentRarity } from "./inventory.js";

/** Oito profissões aprovadas (seção 12.1); os IDs são estáveis. */
export const professionId = z.enum(professionIds);
export const professionKind = z.enum(["gathering", "crafting"]);

const count = z.int().nonnegative();
const level = z.int().positive();

/** Quantidade em string decimal, como no inventário. */
export const professionStack = z.object({ itemId: z.string(), quantity: decimalString });

const itemAmount = z.object({ itemId: z.string(), quantity: z.int().positive() });

/** Nível e XP individuais do personagem em uma profissão; o nível deriva da curva do conteúdo. */
export const professionProgress = z.object({
  professionId,
  kind: professionKind,
  level,
  /** XP total acumulada. */
  experience: decimalString,
  /** XP já obtida dentro do nível atual. */
  experienceIntoLevel: decimalString,
  /** XP total do nível atual ao próximo. */
  experienceToNextLevel: decimalString,
});

export const characterProfessions = z.object({
  characterId: z.uuidv7(),
  /** As oito profissões, na ordem canônica. */
  professions: z.array(professionProgress).length(professionIds.length),
});

export const gatheringNode = z.object({
  id: z.string(),
  locationId: z.string(),
  professionId,
  /** Nível mínimo na profissão, exigido só no início da atividade. */
  minimumLevel: level,
  cycleMs: z.int().positive(),
  yield: itemAmount,
  experiencePerCycle: count,
  bonusDrop: itemAmount.extend({ chanceBps: z.int().min(0).max(BPS_SCALE) }).optional(),
});

export const recipeProduct = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("stack"), itemId: z.string(), quantity: z.int().positive() }),
  /** Raridade fixa na receita, sem modificadores por instância (D-308); uma unidade por fabricação. */
  z.object({ kind: z.literal("equipment"), definitionId: z.string(), rarity: equipmentRarity }),
]);

export const craftingRecipe = z.object({
  id: z.string(),
  professionId,
  /** Nível mínimo do próprio fabricante (D-307). */
  minimumLevel: level,
  /**
   * Conhecida desde o início, aprendida quando qualquer personagem da conta atinge o nível (D-307) ou comprada do
   * vendedor de receitas da Capital (`npc`, D-317): o preço e a compra ficam em `/capital`.
   */
  unlock: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("starter") }),
    z.object({ kind: z.literal("level"), level }),
    z.object({ kind: z.literal("npc") }),
  ]),
  /** A conta conhece a receita; fabricar ainda exige o nível do fabricante. */
  known: z.boolean(),
  durationMs: z.int().positive(),
  /** Consumidos por unidade concluída. */
  ingredients: z.array(itemAmount),
  goldCost: decimalString,
  experience: count,
  product: recipeProduct,
});

export const professionCatalog = z.object({
  /** Versão do conteúdo de profissões em uso por novas atividades. */
  version: z.string(),
  inventoryVersion: z.string(),
  /** Prazo fixo de uma coleta ou de uma fila de fabricação. */
  activityLimitMs: z.int().positive(),
  maxQueueEntries: z.int().positive(),
  nodes: z.array(gatheringNode),
  recipes: z.array(craftingRecipe),
});

export const startGatheringRequest = z.strictObject({
  characterId: z.uuidv7(),
  nodeId: z.string().min(1).max(128),
});

export const craftingQueueEntry = z.strictObject({
  recipeId: z.string().min(1).max(128),
  /** Unidades da receita; o limite superior real é o prazo de 12 h da fila. */
  quantity: z.int().min(1).max(43_200),
});

export const craftingQueueRequest = z.strictObject({
  characterId: z.uuidv7(),
  /**
   * Teto técnico do payload, como o de `quantity`: o limite real de entradas é `maxQueueEntries` do catálogo, que o
   * servidor confere com a mensagem específica (400) e que pode mudar com a versão do conteúdo sem alterar este contrato.
   */
  queue: z.array(craftingQueueEntry).min(1).max(64),
});

/** Iniciar e cotar usam a mesma fila fixa (D-305). */
export const startCraftingRequest = craftingQueueRequest;
export const craftingQuoteRequest = craftingQueueRequest;

const reservation = z.object({ stacks: z.array(professionStack), gold: decimalString });

/**
 * Cotação de uma fila: duração total, insumos e ouro reservados no início e o que a conta tem livre agora. Não reserva
 * nada.
 */
export const craftingQuote = z.object({
  queue: z.array(z.object({ recipeId: z.string(), quantity: z.int().positive() })),
  units: z.int().positive(),
  durationMs: z.int().positive(),
  reservation,
  /**
   * Estoque e ouro livres da conta para os itens e o ouro da reserva. Os insumos e o ouro já reservados no início de
   * outras atividades saem do saldo, então não entram nesta soma.
   */
  available: reservation,
  /** Há estoque e ouro livres para toda a fila. */
  sufficient: z.boolean(),
});

/** O que a atividade de profissão faz, derivado do checkpoint sem expor semente nem estado do sorteio. */
export const professionActivityInfo = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("gathering"),
    nodeId: z.string(),
    professionId,
    completedCycles: count,
    /**
     * Duração do ciclo no executor que processa a atividade. Os ciclos são contíguos desde o início e nenhum ciclo
     * iniciado é interrompido: a interface estima o fim do ciclo atual com este valor, e o servidor confirma.
     */
    cycleMs: z.int().positive(),
  }),
  z.object({
    kind: z.literal("crafting"),
    queue: z.array(z.object({ recipeId: z.string(), quantity: z.int().positive() })),
    units: z.int().positive(),
    completedUnits: count,
    /** Duração total planejada da fila. */
    durationMs: z.int().positive(),
    /**
     * Insumos e ouro que seguem reservados para as unidades ainda não concluídas, lidos das reservas persistidas.
     * Voltam à conta no encerramento; zerados depois dele.
     */
    reserved: reservation,
  }),
]);

/**
 * Resultado de profissão acumulado das liquidações; ausente em atividades de combate. O relatório soma toda a janela
 * por personagem, que pode ter coletado e fabricado nela: não há tipo único. `cycles` indica coleta e `units`,
 * fabricação, e os dois podem coexistir.
 */
export const professionResult = z.object({
  /** Ciclos de coleta concluídos. */
  cycles: count.optional(),
  /** Unidades fabricadas. */
  units: count.optional(),
  completed: z.array(z.object({ recipeId: z.string(), units: z.int().positive() })),
  /** XP ganha por profissão e o maior nível alcançado no período. */
  progress: z.array(z.object({
    professionId,
    experience: decimalString,
    levelBefore: level,
    level,
  })),
  goldConsumed: decimalString,
  /** Ouro reservado e não consumido que voltou à conta. */
  goldReturned: decimalString,
  /** Receitas que a conta aprendeu neste período (D-307). */
  learnedRecipes: z.array(z.string()),
});

export type ProfessionId = z.infer<typeof professionId>;
export type ProfessionKind = z.infer<typeof professionKind>;
export type ProfessionProgress = z.infer<typeof professionProgress>;
export type CharacterProfessions = z.infer<typeof characterProfessions>;
export type GatheringNode = z.infer<typeof gatheringNode>;
export type CraftingRecipe = z.infer<typeof craftingRecipe>;
export type ProfessionCatalog = z.infer<typeof professionCatalog>;
export type StartGatheringRequest = z.input<typeof startGatheringRequest>;
export type CraftingQueueEntry = z.input<typeof craftingQueueEntry>;
export type StartCraftingRequest = z.input<typeof startCraftingRequest>;
export type CraftingQuoteRequest = z.input<typeof craftingQuoteRequest>;
export type CraftingQuote = z.infer<typeof craftingQuote>;
export type ProfessionActivityInfo = z.infer<typeof professionActivityInfo>;
export type ProfessionResult = z.infer<typeof professionResult>;
