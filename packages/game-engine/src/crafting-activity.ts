import {
  type CraftingActivityBatch,
  type CraftingActivityCheckpoint,
  type CraftingProgressReport,
  type CraftingQueueEntry,
  type CraftingQueuePlan,
  type CraftingRecipeDefinition,
  type EquipmentDrop,
  PROFESSION_ACTIVITY_SCHEMA_VERSION,
  type ProfessionActivityPhase,
  type ProfessionAdvance,
  type ProfessionContent,
  type ProfessionId,
  type ProfessionReservation,
  professionIds,
} from "@medieval-rpg/game-types";
import { integer, requireValue } from "./numeric.js";
import { professionLevelForExperience } from "./profession-progression.js";
import {
  addExperience,
  checkVersions,
  findRecipe,
  plainObject,
  readExperience,
  readIdentifier,
  readPhase,
  readProfessionId,
  resolveCut,
  StackTotals,
} from "./profession-shared.js";
import { maxProfessionQuantity, minProfessionStepMs } from "./validate-profession-content.js";

type ExperienceByProfession = Readonly<Partial<Record<ProfessionId, bigint>>>;

export interface CraftingQueueRequest {
  /** Fila fixa, na ordem de fabricação. Alterar a fila exige cancelar e iniciar outra (D-305). */
  readonly queue: readonly CraftingQueueEntry[];
  /** Receitas conhecidas pela conta: iniciais, desbloqueadas por nível e demais origens. */
  readonly knownRecipeIds: readonly string[];
  /** XP total do fabricante em cada profissão; ausente equivale a zero. */
  readonly experience: ExperienceByProfession;
}

function checkRecipe(recipe: CraftingRecipeDefinition): void {
  integer(recipe.durationMs, "recipe.durationMs", minProfessionStepMs);
  integer(recipe.experience, "recipe.experience", 0);
  requireValue(typeof recipe.goldCost === "bigint" && recipe.goldCost >= 0n, "recipe.goldCost", "esperado BigInt não negativo");
  for (const ingredient of recipe.ingredients) integer(ingredient.quantity, "recipe.ingredients.quantity", 1);
}

function readEntry(value: unknown, index: number, content: ProfessionContent): CraftingQueueEntry {
  const field = `queue[${index}]`;
  const record = plainObject(value, field);
  const recipeId = readIdentifier(record.recipeId, `${field}.recipeId`);
  checkRecipe(findRecipe(content, recipeId, `${field}.recipeId`));
  return { recipeId, quantity: integer(record.quantity, `${field}.quantity`, 1) };
}

function readQueue(value: unknown, content: ProfessionContent): readonly CraftingQueueEntry[] {
  requireValue(Array.isArray(value) && value.length >= 1 && value.length <= content.rules.maxQueueEntries, "queue", `esperadas de 1 a ${content.rules.maxQueueEntries} entradas`);
  return value.map((entry: unknown, index) => readEntry(entry, index, content));
}

function entryDurationMs(entry: CraftingQueueEntry, content: ProfessionContent): bigint {
  return BigInt(entry.quantity) * BigInt(findRecipe(content, entry.recipeId).durationMs);
}

function totalDurationMs(queue: readonly CraftingQueueEntry[], content: ProfessionContent): bigint {
  return queue.reduce((sum, entry) => sum + entryDurationMs(entry, content), 0n);
}

/** Insumos e ouro de `units` unidades de cada entrada, na ordem recebida. */
function reservationFor(
  entries: readonly { readonly recipeId: string; readonly units: number }[],
  content: ProfessionContent,
): ProfessionReservation {
  const stacks = new StackTotals();
  let gold = 0n;
  for (const { recipeId, units } of entries) {
    const recipe = findRecipe(content, recipeId);
    for (const { itemId, quantity } of recipe.ingredients) stacks.add(itemId, BigInt(quantity) * BigInt(units));
    gold += recipe.goldCost * BigInt(units);
  }
  const list = stacks.toList();
  requireValue(
    gold <= maxProfessionQuantity && list.every(({ quantity }) => quantity <= maxProfessionQuantity),
    "reservation",
    "reserva acima do limite de armazenamento",
  );
  return { stacks: list, gold };
}

function levelOf(experience: ExperienceByProfession, professionId: ProfessionId, content: ProfessionContent): number {
  const total = experience[professionId] ?? 0n;
  requireValue(typeof total === "bigint" && total >= 0n, `experience.${professionId}`, "esperado BigInt não negativo");
  return professionLevelForExperience(total, content.experienceCurve);
}

/**
 * Planeja a fila (D-305): confere receitas conhecidas pela conta, nível do próprio fabricante (D-307), duração
 * total dentro do limite da atividade e calcula os insumos e o ouro de toda a fila, reservados no início. Os
 * requisitos são validados só aqui; níveis ganhos durante a fila não alteram as entradas já validadas.
 */
export function planCraftingQueue(content: ProfessionContent, request: CraftingQueueRequest): CraftingQueuePlan {
  const queue = readQueue(request.queue, content);
  requireValue(Array.isArray(request.knownRecipeIds), "knownRecipeIds", "esperada lista");
  const known = new Set(request.knownRecipeIds);
  for (const [index, { recipeId }] of queue.entries()) {
    const recipe = findRecipe(content, recipeId, `queue[${index}].recipeId`);
    requireValue(known.has(recipeId), `queue[${index}].recipeId`, "receita desconhecida pela conta");
    requireValue(
      levelOf(request.experience, recipe.professionId, content) >= recipe.minimumLevel,
      `queue[${index}].recipeId`,
      "nível profissional do fabricante abaixo do mínimo da receita",
    );
  }
  const durationMs = totalDurationMs(queue, content);
  requireValue(durationMs <= BigInt(content.rules.activityLimitMs), "queue", "duração total acima do limite da atividade");
  const units = queue.reduce((sum, { quantity }) => sum + quantity, 0);
  return {
    queue,
    units,
    durationMs: Number(durationMs),
    reservation: reservationFor(queue.map(({ recipeId, quantity }) => ({ recipeId, units: quantity })), content),
  };
}

/** Profissões citadas pela fila, na ordem canônica. */
function queueProfessions(queue: readonly CraftingQueueEntry[], content: ProfessionContent): ProfessionId[] {
  const used = new Set(queue.map(({ recipeId }) => findRecipe(content, recipeId).professionId));
  return professionIds.filter((id) => used.has(id));
}

/**
 * Inicia a fabricação: valida e planeja a fila e cria o checkpoint. O chamador reserva `plan.reservation`
 * antes de persistir a atividade.
 */
export function startCraftingActivity(
  content: ProfessionContent,
  input: CraftingQueueRequest & { readonly character: { readonly id: string } },
): { readonly checkpoint: CraftingActivityCheckpoint; readonly plan: CraftingQueuePlan } {
  const plan = planCraftingQueue(content, input);
  const checkpoint: CraftingActivityCheckpoint = {
    schemaVersion: PROFESSION_ACTIVITY_SCHEMA_VERSION,
    activityVersion: content.version,
    kind: "crafting",
    processedMs: 0,
    character: {
      id: readIdentifier(input.character.id, "character.id"),
      professions: queueProfessions(plan.queue, content).map((professionId) => ({
        professionId,
        experience: (input.experience[professionId] ?? 0n).toString(),
      })),
    },
    queue: plan.queue.map((entry) => ({ ...entry })),
    position: { entryIndex: 0, unitIndex: 0 },
    unitStartedAtMs: 0,
    phase: { kind: "running" },
  };
  return { checkpoint, plan };
}

// Estado interno a partir do checkpoint

interface CraftingState {
  readonly characterId: string;
  readonly queue: readonly CraftingQueueEntry[];
  readonly experience: Map<ProfessionId, bigint>;
  processedMs: number;
  entryIndex: number;
  unitIndex: number;
  unitStartedAtMs: number;
  phase: ProfessionActivityPhase;
}

/** Instante em que a unidade `unitIndex` da entrada `entryIndex` começa, pois as unidades são contíguas. */
function unitStartMs(queue: readonly CraftingQueueEntry[], entryIndex: number, unitIndex: number, content: ProfessionContent): bigint {
  let elapsed = 0n;
  for (const [index, entry] of queue.entries()) {
    if (index >= entryIndex) break;
    elapsed += entryDurationMs(entry, content);
  }
  const entry = queue[entryIndex];
  return entry === undefined ? elapsed : elapsed + BigInt(unitIndex) * BigInt(findRecipe(content, entry.recipeId).durationMs);
}

function readCheckpoint(checkpoint: unknown, content: ProfessionContent): CraftingState {
  const record = plainObject(checkpoint, "checkpoint");
  checkVersions(record, content, PROFESSION_ACTIVITY_SCHEMA_VERSION, "crafting");
  const queue = readQueue(record.queue, content);
  requireValue(
    totalDurationMs(queue, content) <= BigInt(content.rules.activityLimitMs),
    "checkpoint.queue",
    "duração total acima do limite da atividade",
  );
  const processedMs = integer(record.processedMs, "checkpoint.processedMs", 0, content.rules.activityLimitMs);
  const phase = readPhase(record.phase, processedMs);
  requireValue(phase.kind === "running" || phase.reason !== "deadline", "checkpoint.phase.reason", "motivo incompatível com a fabricação");

  const position = plainObject(record.position, "checkpoint.position");
  const entryIndex = integer(position.entryIndex, "checkpoint.position.entryIndex", 0, queue.length);
  const unitIndex = integer(position.unitIndex, "checkpoint.position.unitIndex");
  const current = queue[entryIndex];
  requireValue(
    current === undefined ? unitIndex === 0 : unitIndex < current.quantity,
    "checkpoint.position.unitIndex",
    "unidade fora da entrada",
  );
  requireValue(
    (current === undefined) === (phase.kind === "ended" && phase.reason === "completed"),
    "checkpoint.position",
    "posição incompatível com a fase",
  );
  const unitStartedAtMs = integer(record.unitStartedAtMs, "checkpoint.unitStartedAtMs", 0, processedMs);
  requireValue(
    BigInt(unitStartedAtMs) === unitStartMs(queue, entryIndex, unitIndex, content),
    "checkpoint.unitStartedAtMs",
    "início da unidade incompatível com a posição",
  );

  const character = plainObject(record.character, "checkpoint.character");
  requireValue(Array.isArray(character.professions), "checkpoint.character.professions", "esperada lista");
  const experience = new Map<ProfessionId, bigint>();
  for (const [index, value] of character.professions.entries()) {
    const entry = plainObject(value, `checkpoint.character.professions[${index}]`);
    const professionId = readProfessionId(entry.professionId, `checkpoint.character.professions[${index}].professionId`);
    requireValue(!experience.has(professionId), "checkpoint.character.professions", "profissão repetida");
    experience.set(professionId, readExperience(entry.experience, `checkpoint.character.professions[${index}].experience`));
  }
  for (const professionId of queueProfessions(queue, content)) {
    requireValue(experience.has(professionId), "checkpoint.character.professions", `XP ausente: ${professionId}`);
  }
  return {
    characterId: readIdentifier(character.id, "checkpoint.character.id"),
    queue,
    experience,
    processedMs,
    entryIndex,
    unitIndex,
    unitStartedAtMs,
    phase,
  };
}

function writeCheckpoint(state: CraftingState, content: ProfessionContent): CraftingActivityCheckpoint {
  return {
    schemaVersion: PROFESSION_ACTIVITY_SCHEMA_VERSION,
    activityVersion: content.version,
    kind: "crafting",
    processedMs: state.processedMs,
    character: {
      id: state.characterId,
      professions: professionIds.flatMap((professionId) => {
        const experience = state.experience.get(professionId);
        return experience === undefined ? [] : [{ professionId, experience: experience.toString() }];
      }),
    },
    queue: state.queue.map((entry) => ({ ...entry })),
    position: { entryIndex: state.entryIndex, unitIndex: state.unitIndex },
    unitStartedAtMs: state.unitStartedAtMs,
    phase: state.phase.kind === "running" ? { kind: "running" } : { ...state.phase },
  };
}

function remainingReservation(state: CraftingState, content: ProfessionContent): ProfessionReservation {
  const remaining = state.queue.slice(state.entryIndex).map(({ recipeId, quantity }, offset) => ({
    recipeId,
    units: quantity - (offset === 0 ? state.unitIndex : 0),
  }));
  return reservationFor(remaining, content);
}

/**
 * Insumos e ouro ainda reservados no checkpoint: a unidade em andamento e as não iniciadas. É o que a API devolve
 * à conta ao encerrar a atividade; unidades concluídas já consumiram os seus (D-306).
 */
export function remainingCraftingReservation(checkpoint: unknown, content: ProfessionContent): ProfessionReservation {
  return remainingReservation(readCheckpoint(checkpoint, content), content);
}

/**
 * Processa as unidades concluídas em [processedMs, untilMs); a unidade que termina exatamente no corte conta quando
 * o lote encerra a atividade (`closing`) ou alcança o prazo. Os insumos e o ouro de uma unidade só são
 * consumidos na conclusão (D-306); a unidade em andamento no corte não gera produto, e seus insumos continuam
 * reservados. A fila termina quando a última unidade conclui. Não altera o checkpoint recebido.
 */
export function advanceCraftingActivity(
  checkpoint: unknown,
  content: ProfessionContent,
  input: ProfessionAdvance,
): CraftingActivityBatch {
  const state = readCheckpoint(checkpoint, content);
  requireValue(state.phase.kind === "running", "checkpoint.phase", "atividade encerrada");
  const { cutMs, reachesDeadline, occurs } = resolveCut(state.processedMs, input, content.rules.activityLimitMs);
  const levelsBefore = new Map<ProfessionId, number>();
  for (const [professionId, total] of state.experience) {
    levelsBefore.set(professionId, professionLevelForExperience(total, content.experienceCurve));
  }

  const produced = new StackTotals();
  const consumed = new StackTotals();
  const producedEquipment: EquipmentDrop[] = [];
  const completed = new Map<string, number>();
  const gained = new Map<ProfessionId, bigint>();
  let consumedGold = 0n;
  let units = 0;

  for (;;) {
    const entry = state.queue[state.entryIndex];
    if (entry === undefined) break;
    const recipe = findRecipe(content, entry.recipeId);
    const completesAtMs = state.unitStartedAtMs + recipe.durationMs;
    if (!occurs(completesAtMs)) break;

    for (const { itemId, quantity } of recipe.ingredients) consumed.add(itemId, BigInt(quantity));
    consumedGold += recipe.goldCost;
    if (recipe.product.kind === "stack") {
      produced.add(recipe.product.itemId, BigInt(recipe.product.quantity));
    } else {
      producedEquipment.push({ definitionId: recipe.product.definitionId, rarity: recipe.product.rarity });
    }
    const experience = BigInt(recipe.experience);
    state.experience.set(
      recipe.professionId,
      addExperience(state.experience.get(recipe.professionId) ?? 0n, experience, `experience.${recipe.professionId}`),
    );
    gained.set(recipe.professionId, (gained.get(recipe.professionId) ?? 0n) + experience);
    completed.set(recipe.id, (completed.get(recipe.id) ?? 0) + 1);
    units += 1;

    state.unitStartedAtMs = completesAtMs;
    state.unitIndex += 1;
    if (state.unitIndex === entry.quantity) {
      state.entryIndex += 1;
      state.unitIndex = 0;
    }
  }

  // A fila cabe no prazo (planejamento e leitura do checkpoint), então alcançar o prazo a conclui.
  requireValue(!reachesDeadline || state.entryIndex === state.queue.length, "checkpoint.queue", "fila inconsistente com o prazo");
  let endedAtMs: number | null = null;
  let endReason: CraftingActivityBatch["endReason"];
  if (state.entryIndex === state.queue.length) {
    endedAtMs = state.unitStartedAtMs;
    endReason = "completed";
  } else if (input.closing) {
    endedAtMs = cutMs;
    endReason = "closed";
  }
  state.processedMs = endedAtMs ?? cutMs;
  state.phase = endReason === undefined || endedAtMs === null ? { kind: "running" } : { kind: "ended", atMs: endedAtMs, reason: endReason };

  const progress: CraftingProgressReport[] = professionIds.flatMap((professionId) => {
    const experience = gained.get(professionId);
    const levelBefore = levelsBefore.get(professionId);
    if (experience === undefined || levelBefore === undefined) return [];
    return [{
      professionId,
      experience,
      levelBefore,
      level: professionLevelForExperience(state.experience.get(professionId) ?? 0n, content.experienceCurve),
    }];
  });

  return {
    checkpoint: writeCheckpoint(state, content),
    units,
    completed: Array.from(completed, ([recipeId, count]) => ({ recipeId, units: count })),
    produced: produced.toList(),
    producedEquipment,
    consumed: { stacks: consumed.toList(), gold: consumedGold },
    progress,
    reserved: remainingReservation(state, content),
    endedAtMs,
    ...(endReason === undefined ? {} : { endReason }),
  };
}
