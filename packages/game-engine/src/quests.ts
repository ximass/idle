import {
  type EnhancementItemCatalog,
  type EnhancementRules,
  type QuestCatalog,
  type QuestDefinition,
  type QuestFacts,
  type QuestObjective,
  type QuestProgress,
  type QuestReward,
  type QuestState,
  professionIds,
  questObjectiveKinds,
} from "@medieval-rpg/game-types";
import { integer, requireValue } from "./numeric.js";
import { maxProfessionQuantity, professionIdentifier } from "./validate-profession-content.js";

/** Tamanho máximo da cadeia; o tamanho de produção (7 a 10, D-332) é conferido no teste de escopo da M4.06. */
export const maxQuestCount = 10;

const questIdPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function questId(value: unknown, field: string): string {
  requireValue(typeof value === "string" && value.length <= 64 && questIdPattern.test(value), field, "esperado ID kebab-case de até 64 caracteres");
  return value;
}

function validateObjective(objective: QuestObjective, field: string): void {
  requireValue(typeof objective === "object" && objective !== null, field, "esperado objeto");
  requireValue(questObjectiveKinds.some((kind) => kind === objective.kind), `${field}.kind`, "tipo de objetivo desconhecido");
  integer(objective.target, `${field}.target`, 1);
  switch (objective.kind) {
    case "location-victories":
      professionIdentifier(objective.locationId, `${field}.locationId`);
      break;
    case "profession-level":
      requireValue(
        objective.professionId === undefined || professionIds.some((id) => id === objective.professionId),
        `${field}.professionId`,
        "profissão inexistente",
      );
      break;
    case "recipe-crafted":
      if (objective.recipeId !== undefined) professionIdentifier(objective.recipeId, `${field}.recipeId`);
      break;
    case "merchant-trade":
      requireValue(
        objective.direction === undefined || objective.direction === "buy" || objective.direction === "sell",
        `${field}.direction`,
        "esperado buy ou sell",
      );
      break;
    default:
      break;
  }
}

function validateReward(
  reward: QuestReward,
  field: string,
  stackIds: ReadonlySet<string>,
  equipmentIds: ReadonlySet<string>,
  dustItemId: string,
): void {
  requireValue(typeof reward === "object" && reward !== null, field, "esperado objeto");
  const { gold, stacks } = reward;
  requireValue(
    gold === undefined || (typeof gold === "bigint" && gold >= 1n && gold <= maxProfessionQuantity),
    `${field}.gold`,
    "esperado BigInt positivo dentro do limite de armazenamento",
  );
  requireValue(stacks === undefined || Array.isArray(stacks), `${field}.stacks`, "esperada lista");
  requireValue(gold !== undefined || (stacks !== undefined && stacks.length > 0), field, "recompensa vazia");
  const seen = new Set<string>();
  for (const [index, stack] of (stacks ?? []).entries()) {
    const path = `${field}.stacks[${index}]`;
    requireValue(typeof stack === "object" && stack !== null, path, "esperado objeto");
    const itemId = professionIdentifier(stack.itemId, `${path}.itemId`);
    requireValue(!equipmentIds.has(itemId), `${path}.itemId`, "a recompensa não pode conceder equipamento");
    requireValue(stackIds.has(itemId), `${path}.itemId`, "item fora do catálogo de inventário ou não empilhável");
    // D-315: o pó só nasce da reciclagem.
    requireValue(itemId !== dustItemId, `${path}.itemId`, "o pó de aprimoramento não pode ser recompensa");
    requireValue(!seen.has(itemId), `${path}.itemId`, "item repetido");
    seen.add(itemId);
    requireValue(
      typeof stack.quantity === "bigint" && stack.quantity >= 1n && stack.quantity <= maxProfessionQuantity,
      `${path}.quantity`,
      "esperado BigInt positivo dentro do limite de armazenamento",
    );
  }
}

/** Missões por `order`, sem alterar o catálogo. Exige IDs únicos e `order` contíguo de 1 a N. */
function orderedQuests(catalog: QuestCatalog): readonly QuestDefinition[] {
  requireValue(Array.isArray(catalog.quests), "quests", "esperada lista");
  const quests = [...catalog.quests].sort((a, b) => a.order - b.order);
  const ids = new Set<string>();
  for (const [index, quest] of quests.entries()) {
    const field = `quests[${index}]`;
    requireValue(typeof quest === "object" && quest !== null, field, "esperado objeto");
    requireValue(quest.order === index + 1, `${field}.order`, `esperada ordem contígua e única (${index + 1})`);
    requireValue(!ids.has(quest.id), `${field}.id`, "ID repetido");
    ids.add(quest.id);
  }
  return quests;
}

/**
 * Valida o catálogo de missões contra o inventário e as regras de aprimoramento declarados (D-315 e D-332). Confere
 * versão, compatibilidade do inventário, de 1 a `maxQuestCount` missões, IDs kebab-case únicos, `order` único e
 * contíguo, cadeia linear (`requires` opcional: ausente significa a anterior; ausente na primeira e, quando presente, igual
 * à missão anterior, sem referência inexistente nem ciclo), alvos inteiros positivos e recompensa não vazia, só de ouro e itens empilháveis do
 * inventário, sem equipamento e sem pó. Lança `RangeError` com o campo.
 */
export function validateQuestCatalog(
  catalog: QuestCatalog,
  inventory: EnhancementItemCatalog,
  enhancementRules: Pick<EnhancementRules, "dustItemId" | "inventoryVersion">,
): void {
  professionIdentifier(catalog.version, "version");
  requireValue(catalog.inventoryVersion === inventory.version, "inventoryVersion", "catálogo de inventário incompatível");
  requireValue(enhancementRules.inventoryVersion === inventory.version, "enhancementRules", "regras usam outro catálogo de inventário");
  requireValue(Array.isArray(catalog.quests), "quests", "esperada lista");
  requireValue(
    catalog.quests.length >= 1 && catalog.quests.length <= maxQuestCount,
    "quests",
    `esperadas de 1 a ${maxQuestCount} missões`,
  );

  const stackIds = new Set(inventory.stackIds);
  const equipmentIds = new Set(inventory.equipment.map(({ id }) => id));
  const ids = new Set<string>();
  for (const [index, quest] of catalog.quests.entries()) {
    const field = `quests[${index}]`;
    requireValue(typeof quest === "object" && quest !== null, field, "esperado objeto");
    requireValue(!ids.has(questId(quest.id, `${field}.id`)), `${field}.id`, "ID repetido");
    ids.add(quest.id);
    integer(quest.order, `${field}.order`, 1, catalog.quests.length);
    validateObjective(quest.objective, `${field}.objective`);
    validateReward(quest.reward, `${field}.reward`, stackIds, equipmentIds, enhancementRules.dustItemId);
  }

  const ordered = orderedQuests(catalog);
  for (const [index, quest] of ordered.entries()) {
    const field = `quests[${catalog.quests.indexOf(quest)}].requires`;
    if (quest.requires === undefined) continue;
    requireValue(index > 0, field, "a primeira missão da cadeia não pode exigir outra");
    requireValue(ids.has(questId(quest.requires, field)), field, "missão inexistente");
    const target = ordered.findIndex(({ id }) => id === quest.requires);
    requireValue(target !== index, field, "ciclo: a missão não pode exigir a si mesma");
    requireValue(target < index, field, "ciclo: a missão exige uma posterior da cadeia");
    requireValue(target === index - 1, field, "a cadeia é linear: a missão exige apenas a anterior");
  }
}

function count(value: unknown, field: string): number {
  return integer(value, field);
}

function countRecord(value: unknown, field: string): Readonly<Record<string, number>> {
  requireValue(typeof value === "object" && value !== null && !Array.isArray(value), field, "esperado objeto");
  for (const [key, entry] of Object.entries(value)) {
    professionIdentifier(key, `${field}.${key}`);
    count(entry, `${field}.${key}`);
  }
  return value as Readonly<Record<string, number>>;
}

function validateFacts(facts: QuestFacts): void {
  requireValue(typeof facts === "object" && facts !== null, "facts", "esperado objeto");
  count(facts.characterCount, "facts.characterCount");
  count(facts.highestCharacterLevel, "facts.highestCharacterLevel");
  count(facts.highestAllocatedAttributePoints, "facts.highestAllocatedAttributePoints");
  count(facts.highestLearnedSkillCount, "facts.highestLearnedSkillCount");
  countRecord(facts.locationVictories, "facts.locationVictories");
  count(facts.dungeonClears, "facts.dungeonClears");
  count(facts.arenaTrainingMatches, "facts.arenaTrainingMatches");
  const levels = countRecord(facts.professionLevels, "facts.professionLevels");
  for (const key of Object.keys(levels)) {
    requireValue(professionIds.some((id) => id === key), `facts.professionLevels.${key}`, "profissão inexistente");
  }
  countRecord(facts.craftedUnits, "facts.craftedUnits");
  count(facts.merchantPurchases, "facts.merchantPurchases");
  count(facts.merchantSales, "facts.merchantSales");
  count(facts.marketListings, "facts.marketListings");
}

function recordValue(record: Readonly<Record<string, number>>, key: string): number {
  return Object.hasOwn(record, key) ? (record[key] ?? 0) : 0;
}

function recordSum(record: Readonly<Record<string, number>>): number {
  return Object.values(record).reduce((total, value) => total + value, 0);
}

/** Valor do fato que o objetivo observa, antes de limitar ao alvo. */
function objectiveValue(objective: QuestObjective, facts: QuestFacts): number {
  switch (objective.kind) {
    case "character-count":
      return facts.characterCount;
    case "character-level":
      return facts.highestCharacterLevel;
    case "attribute-points-allocated":
      return facts.highestAllocatedAttributePoints;
    case "skill-learned":
      return facts.highestLearnedSkillCount;
    case "location-victories":
      return recordValue(facts.locationVictories, objective.locationId);
    case "dungeon-clears":
      return facts.dungeonClears;
    case "arena-training-matches":
      return facts.arenaTrainingMatches;
    case "profession-level":
      return objective.professionId === undefined
        ? Math.max(0, ...Object.values(facts.professionLevels))
        : recordValue(facts.professionLevels, objective.professionId);
    case "recipe-crafted":
      return objective.recipeId === undefined ? recordSum(facts.craftedUnits) : recordValue(facts.craftedUnits, objective.recipeId);
    case "merchant-trade":
      if (objective.direction === "buy") return facts.merchantPurchases;
      if (objective.direction === "sell") return facts.merchantSales;
      return facts.merchantPurchases + facts.merchantSales;
    case "market-listing":
      return facts.marketListings;
  }
}

/**
 * Estado e progresso de cada missão, na ordem da cadeia. Função pura; não altera as entradas.
 *
 * - `claimedIds` é o conjunto de missões já reivindicadas (a ordem do array não importa). Precisa ser um prefixo da
 *   cadeia: ID desconhecido, repetido ou com lacuna (missão reivindicada sem a anterior) lança `RangeError`.
 * - Missão reivindicada fica `claimed` e `current = target`, mesmo que o fato tenha regredido depois.
 * - A primeira não reivindicada fica `claimable` se o fato alcançou o alvo, senão `active`.
 * - As seguintes ficam `locked`, mas mostram o progresso já acumulado (derivado de fatos retroativos), sem permitir
 *   reivindicação: só a primeira não reivindicada pode ser `claimable`.
 * - `current` é limitado a `target`. Os fatos são validados: inteiros não negativos em faixa segura.
 * - O catálogo deve ter passado por `validateQuestCatalog`; aqui só se confere o que a avaliação exige (ordem
 *   contígua e IDs únicos).
 */
export function evaluateQuests(
  catalog: QuestCatalog,
  facts: QuestFacts,
  claimedIds: readonly string[],
): readonly QuestProgress[] {
  validateFacts(facts);
  const quests = orderedQuests(catalog);
  requireValue(Array.isArray(claimedIds), "claimedIds", "esperada lista");
  const claimed = new Set<string>();
  for (const [index, id] of claimedIds.entries()) {
    requireValue(quests.some((quest) => quest.id === id), `claimedIds[${index}]`, "missão desconhecida");
    requireValue(!claimed.has(id), `claimedIds[${index}]`, "missão repetida");
    claimed.add(id);
  }
  const claimedPrefix = quests.findIndex(({ id }) => !claimed.has(id));
  const prefixLength = claimedPrefix === -1 ? quests.length : claimedPrefix;
  requireValue(
    claimed.size === prefixLength,
    "claimedIds",
    "reivindicação fora de ordem: há missão reivindicada sem a anterior",
  );

  return quests.map((quest, index): QuestProgress => {
    const { target } = quest.objective;
    const current = Math.min(objectiveValue(quest.objective, facts), target);
    let state: QuestState;
    if (index < prefixLength) state = "claimed";
    else if (index > prefixLength) state = "locked";
    else state = current >= target ? "claimable" : "active";
    return { questId: quest.id, order: quest.order, state, current: state === "claimed" ? target : current, target };
  });
}
