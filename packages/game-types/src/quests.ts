import type { ProfessionId } from "./professions.js";

/**
 * Missões introdutórias (D-332): cadeia linear de 7 a 10 missões, com recompensa única por conta em ouro, poções ou
 * materiais básicos. Nunca há equipamento nem pó de aprimoramento (D-315).
 *
 * O progresso não é gravado: a API monta um `QuestFacts` com o que já foi liquidado e o motor avalia. Todo objetivo
 * é "um fato da conta alcançou o alvo" e, por isso, retroativo e sem contadores por evento.
 */

/** Alvo inteiro positivo: contagem, nível ou unidades, conforme o objetivo. */
interface QuestTarget {
  readonly target: number;
}

/**
 * Objetivos fechados e deriváveis dos fatos. Cada tipo lê o fato indicado em `QuestFacts`.
 * Para estender: acrescentar a variante aqui, o fato em `QuestFacts` e o ramo em `evaluateQuests`.
 */
export type QuestObjective =
  /** `characterCount`: personagens ativos da conta (`characters` com `deleted_at` nulo). */
  | ({ readonly kind: "character-count" } & QuestTarget)
  /** `highestCharacterLevel`: maior `characters.level` entre os personagens ativos. */
  | ({ readonly kind: "character-level" } & QuestTarget)
  /** `highestAllocatedAttributePoints`: maior soma das cinco colunas `allocated_*` de um personagem ativo. */
  | ({ readonly kind: "attribute-points-allocated" } & QuestTarget)
  /** `highestLearnedSkillCount`: maior contagem de linhas de `character_skills` (rank 1 a 5) de um personagem ativo. */
  | ({ readonly kind: "skill-learned" } & QuestTarget)
  /**
   * `locationVictories[locationId]`: soma de `activity_settlements.summary.totals.victories` das atividades da conta
   * cujo `activities.runner_id` pertence à localidade (a API mapeia executor para localidade).
   */
  | ({ readonly kind: "location-victories"; readonly locationId: string } & QuestTarget)
  /** `dungeonClears`: soma de `activity_settlements.summary.clears` das atividades da conta. */
  | ({ readonly kind: "dungeon-clears" } & QuestTarget)
  /** `arenaTrainingMatches`: linhas de `arena_training_matches` da conta (a retenção por conta limita o alvo viável). */
  | ({ readonly kind: "arena-training-matches" } & QuestTarget)
  /**
   * `professionLevels[professionId]`: maior nível, entre os personagens ativos, da profissão (nível derivado de
   * `character_professions.experience` pela curva do conteúdo). Sem `professionId`, vale o maior nível de qualquer
   * profissão.
   */
  | ({ readonly kind: "profession-level"; readonly professionId?: ProfessionId } & QuestTarget)
  /**
   * `craftedUnits[recipeId]`: soma de `activity_settlements.summary.profession.completed[].units` das fabricações da
   * conta. Sem `recipeId`, vale a soma de todas as receitas.
   */
  | ({ readonly kind: "recipe-crafted"; readonly recipeId?: string } & QuestTarget)
  /**
   * `merchantPurchases` e `merchantSales`: linhas de `economy_operations` da conta com `kind` `npc-buy` e `npc-sell`.
   * Sem `direction`, vale a soma das duas.
   */
  | ({ readonly kind: "merchant-trade"; readonly direction?: "buy" | "sell" } & QuestTarget)
  /** `marketListings`: linhas de `market_listings` com `seller_account_id` da conta, em qualquer status. */
  | ({ readonly kind: "market-listing" } & QuestTarget);

export type QuestObjectiveKind = QuestObjective["kind"];

/** Tipos de objetivo reconhecidos, para validação em tempo de execução. */
export const questObjectiveKinds = [
  "character-count",
  "character-level",
  "attribute-points-allocated",
  "skill-learned",
  "location-victories",
  "dungeon-clears",
  "arena-training-matches",
  "profession-level",
  "recipe-crafted",
  "merchant-trade",
  "market-listing",
] as const satisfies readonly QuestObjectiveKind[];

/** Quantidade de um item empilhável concedida pela recompensa. */
export interface QuestRewardStack {
  readonly itemId: string;
  readonly quantity: bigint;
}

/** Recompensa única por conta. Nunca contém equipamento; o pó de aprimoramento é proibido (D-315, D-332). */
export interface QuestReward {
  readonly gold?: bigint;
  readonly stacks?: readonly QuestRewardStack[];
}

export interface QuestDefinition {
  /** ID estável de conteúdo (kebab-case), nunca reutilizado. */
  readonly id: string;
  /** Posição na cadeia, de 1 a N, única e contígua. */
  readonly order: number;
  /** Missão anterior da cadeia, opcional (ausente equivale à anterior); nunca na primeira. Quando presente, é a missão de `order - 1`. */
  readonly requires?: string;
  readonly objective: QuestObjective;
  readonly reward: QuestReward;
}

export interface QuestCatalog {
  readonly version: string;
  /** Catálogo de inventário que define os itens das recompensas. */
  readonly inventoryVersion: string;
  readonly quests: readonly QuestDefinition[];
}

/**
 * Fatos da conta que a API deriva do estado já liquidado e entrega ao motor. Contagens são inteiros não negativos
 * em faixa segura. A origem de cada campo está documentada em `QuestObjective`.
 */
export interface QuestFacts {
  readonly characterCount: number;
  readonly highestCharacterLevel: number;
  readonly highestAllocatedAttributePoints: number;
  readonly highestLearnedSkillCount: number;
  /** Por ID de localidade; localidade ausente equivale a zero. */
  readonly locationVictories: Readonly<Record<string, number>>;
  readonly dungeonClears: number;
  readonly arenaTrainingMatches: number;
  /** Por profissão; profissão ausente equivale a zero. */
  readonly professionLevels: Readonly<Partial<Record<ProfessionId, number>>>;
  /** Unidades fabricadas por ID de receita; receita ausente equivale a zero. */
  readonly craftedUnits: Readonly<Record<string, number>>;
  readonly merchantPurchases: number;
  readonly merchantSales: number;
  readonly marketListings: number;
}

/**
 * Estado de uma missão na cadeia: `claimed` (recompensa recebida), `claimable` (primeira não reivindicada, objetivo
 * cumprido), `active` (primeira não reivindicada, objetivo pendente) ou `locked` (anterior ainda não reivindicada).
 */
export type QuestState = "locked" | "active" | "claimable" | "claimed";

export interface QuestProgress {
  readonly questId: string;
  readonly order: number;
  readonly state: QuestState;
  /** Valor atual do fato, limitado a `target`. Em missão `claimed`, sempre igual a `target`. */
  readonly current: number;
  readonly target: number;
}
