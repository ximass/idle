import type { EquipmentDrop } from "./activity.js";
import type { EquipmentRarity } from "./equipment.js";
import type { RandomState } from "./random.js";
import type { Bps, Milliseconds } from "./stats.js";

export const PROFESSION_ACTIVITY_SCHEMA_VERSION = 1;

/** Oito profissões aprovadas (seção 12.1). Os IDs são estáveis e nunca reutilizados. */
export const professionIds = [
  "mining",
  "woodcutting",
  "herbalism",
  "blacksmithing",
  "carpentry",
  "tailoring",
  "jewelcrafting",
  "alchemy",
] as const;

export type ProfessionId = (typeof professionIds)[number];

export type ProfessionKind = "gathering" | "crafting";

/** Categoria canônica de cada profissão: três de coleta e cinco de produção. */
export const professionKinds: Readonly<Record<ProfessionId, ProfessionKind>> = Object.freeze({
  mining: "gathering",
  woodcutting: "gathering",
  herbalism: "gathering",
  blacksmithing: "crafting",
  carpentry: "crafting",
  tailoring: "crafting",
  jewelcrafting: "crafting",
  alchemy: "crafting",
});

export interface ProfessionDefinition {
  readonly id: ProfessionId;
  readonly kind: ProfessionKind;
}

/**
 * Curva polinomial de XP profissional, sem nível máximo. A XP para passar do nível L ao seguinte é
 * `Σ coefficients[k] × L^k` (inteiros exatos). `coefficients` tem de um a quatro termos não negativos e ao
 * menos um termo de grau ≥ 1, o que garante a curva estritamente crescente.
 */
export interface ProfessionExperienceCurve {
  readonly kind: "polynomial";
  readonly coefficients: readonly number[];
}

/** Quantidade inteira de um item empilhável em definições de conteúdo. */
export interface ItemAmount {
  readonly itemId: string;
  readonly quantity: number;
}

/** Quantidade persistente de um item empilhável em lotes, reservas e consumos. */
export interface ProfessionStack {
  readonly itemId: string;
  readonly quantity: bigint;
}

/** Reserva de insumos e ouro de uma atividade de fabricação. */
export interface ProfessionReservation {
  readonly stacks: readonly ProfessionStack[];
  readonly gold: bigint;
}

/** Nó de coleta: ciclo fixo, sem requisito de combate (D-115) e sem bônus de velocidade por nível. */
export interface GatheringNodeDefinition {
  readonly id: string;
  /** Localidade do mundo onde o nó existe; independente do combate. */
  readonly locationId: string;
  readonly professionId: ProfessionId;
  /** Nível mínimo na profissão, validado somente no início da atividade. */
  readonly minimumLevel: number;
  readonly cycleMs: Milliseconds;
  readonly yield: ItemAmount;
  readonly experiencePerCycle: number;
  /** Drop adicional sorteado a cada ciclo concluído pelo PRNG da atividade. */
  readonly bonusDrop?: ItemAmount & { readonly chanceBps: Bps };
}

export type RecipeProduct =
  | ({ readonly kind: "stack" } & ItemAmount)
  /** Raridade fixa na receita, sem modificadores por instância nesta versão; quantidade 1 por unidade. */
  | { readonly kind: "equipment"; readonly definitionId: string; readonly rarity: EquipmentRarity };

/**
 * Receita da conta. Exatamente um entre `starter` (conhecida desde o início), `unlockLevel` (a conta aprende
 * quando qualquer personagem atinge o nível na profissão) e `origin: "npc"` (a conta compra do vendedor de receitas
 * da Capital, D-317, pelo preço do catálogo de NPCs). O requisito de fabricação continua individual.
 */
export interface CraftingRecipeDefinition {
  readonly id: string;
  readonly professionId: ProfessionId;
  readonly minimumLevel: number;
  readonly starter?: true;
  readonly unlockLevel?: number;
  /** Receita exclusiva de NPC: sem `starter` nem `unlockLevel`; a conta só a conhece após comprá-la. */
  readonly origin?: "npc";
  readonly durationMs: Milliseconds;
  readonly ingredients: readonly ItemAmount[];
  /** Consumido a cada unidade concluída; pode ser zero. */
  readonly goldCost: bigint;
  readonly experience: number;
  readonly product: RecipeProduct;
}

export interface ProfessionRules {
  /** Limite de uma atividade produtiva ininterrupta: coleta e fila de fabricação (D-288). */
  readonly activityLimitMs: Milliseconds;
  readonly maxQueueEntries: number;
}

export interface ProfessionContent {
  /** Identifica as regras e o conteúdo; vai para os checkpoints. */
  readonly version: string;
  /** Versão do catálogo de inventário que define todos os itens citados. */
  readonly inventoryVersion: string;
  readonly rules: ProfessionRules;
  readonly experienceCurve: ProfessionExperienceCurve;
  readonly professions: readonly ProfessionDefinition[];
  readonly gatheringNodes: readonly GatheringNodeDefinition[];
  readonly recipes: readonly CraftingRecipeDefinition[];
}

/** Subconjunto estrutural do catálogo de inventário usado para validar referências a itens. */
export interface ProfessionItemCatalog {
  readonly version: string;
  readonly stackIds: readonly string[];
  readonly equipment: readonly { readonly id: string }[];
}

export type ProfessionEndReason = "completed" | "deadline" | "closed";

export type ProfessionActivityPhase =
  | { readonly kind: "running" }
  /**
   * Encerrada em `atMs`: `completed` (fila concluída), `deadline` (limite de 12 h) ou `closed` (encerramento
   * manual). Uma atividade encerrada não avança.
   */
  | { readonly kind: "ended"; readonly atMs: Milliseconds; readonly reason: ProfessionEndReason };

export interface ProfessionAdvance {
  /**
   * Corte absoluto, em ms desde o início da atividade; limitado ao prazo de `activityLimitMs`. É exclusivo, exceto no
   * prazo e no encerramento (`closing`), em que o ciclo ou a unidade que termina exatamente nele conta.
   */
  readonly untilMs: Milliseconds;
  /**
   * Encerra a atividade no corte. Na fabricação, a unidade em andamento termina sem produto. Na coleta, o corte
   * precisa ser uma fronteira de ciclo (`gatheringStopAtMs`) ou o prazo: nenhum ciclo iniciado é interrompido.
   */
  readonly closing: boolean;
}

/** Estado JSON da coleta no início de `processedMs`. BigInt usa string decimal. */
export interface GatheringActivityCheckpoint {
  readonly schemaVersion: typeof PROFESSION_ACTIVITY_SCHEMA_VERSION;
  readonly activityVersion: string;
  readonly kind: "gathering";
  readonly nodeId: string;
  readonly seed: string;
  readonly processedMs: Milliseconds;
  /** Ciclos concluídos desde o início; o ciclo corrente começou em `completedCycles × cycleMs`. */
  readonly completedCycles: number;
  readonly character: {
    readonly id: string;
    readonly professionId: ProfessionId;
    /** XP profissional total, em string decimal canônica. */
    readonly experience: string;
  };
  readonly random: RandomState;
  readonly phase: ProfessionActivityPhase;
}

export interface GatheringActivityBatch {
  readonly checkpoint: GatheringActivityCheckpoint;
  /** Ciclos concluídos neste lote. */
  readonly cycles: number;
  /** Itens produzidos, ordenados por ID. */
  readonly produced: readonly ProfessionStack[];
  /** XP profissional ganha neste lote. */
  readonly experience: bigint;
  readonly levelBefore: number;
  readonly level: number;
  /** Instante em que a atividade encerrou neste lote (prazo ou encerramento), se ocorreu. */
  readonly endedAtMs: Milliseconds | null;
  readonly endReason?: Exclude<ProfessionEndReason, "completed">;
}

export interface CraftingQueueEntry {
  readonly recipeId: string;
  readonly quantity: number;
}

export interface CraftingQueuePlan {
  /** Fila normalizada, na ordem pedida. */
  readonly queue: readonly CraftingQueueEntry[];
  readonly units: number;
  readonly durationMs: Milliseconds;
  /** Insumos e ouro de toda a fila, reservados no início (D-305). */
  readonly reservation: ProfessionReservation;
}

/** Estado JSON da fabricação no início de `processedMs`. BigInt usa string decimal. */
export interface CraftingActivityCheckpoint {
  readonly schemaVersion: typeof PROFESSION_ACTIVITY_SCHEMA_VERSION;
  readonly activityVersion: string;
  readonly kind: "crafting";
  readonly processedMs: Milliseconds;
  readonly character: {
    readonly id: string;
    /** XP total das profissões citadas pela fila, na ordem canônica de `professionIds`. */
    readonly professions: readonly { readonly professionId: ProfessionId; readonly experience: string }[];
  };
  /** Fila fixa, definida no início. */
  readonly queue: readonly CraftingQueueEntry[];
  /** Unidade em andamento: a primeira ainda não concluída. `entryIndex` igual ao tamanho da fila indica fila concluída. */
  readonly position: { readonly entryIndex: number; readonly unitIndex: number };
  readonly unitStartedAtMs: Milliseconds;
  readonly phase: ProfessionActivityPhase;
}

export interface CraftingProgressReport {
  readonly professionId: ProfessionId;
  /** XP ganha neste lote. */
  readonly experience: bigint;
  readonly levelBefore: number;
  readonly level: number;
}

export interface CraftingActivityBatch {
  readonly checkpoint: CraftingActivityCheckpoint;
  /** Unidades concluídas neste lote. */
  readonly units: number;
  readonly completed: readonly { readonly recipeId: string; readonly units: number }[];
  /** Produtos empilháveis, ordenados por ID. */
  readonly produced: readonly ProfessionStack[];
  /** Equipamentos produzidos, na ordem de conclusão. */
  readonly producedEquipment: readonly EquipmentDrop[];
  /** Insumos e ouro consumidos pelas unidades concluídas neste lote. */
  readonly consumed: ProfessionReservation;
  /** XP e níveis por profissão que recebeu XP, na ordem canônica. */
  readonly progress: readonly CraftingProgressReport[];
  /**
   * Insumos e ouro ainda reservados após o lote (unidade em andamento e unidades não iniciadas). Com a atividade
   * encerrada, a API os devolve à conta.
   */
  readonly reserved: ProfessionReservation;
  /** Fila concluída (`completed`) ou encerramento manual (`closed`); o prazo nunca interrompe uma fila planejada. */
  readonly endedAtMs: Milliseconds | null;
  readonly endReason?: Exclude<ProfessionEndReason, "deadline">;
}
