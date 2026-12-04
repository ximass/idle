import {
  BPS_SCALE,
  type GatheringActivityBatch,
  type GatheringActivityCheckpoint,
  type GatheringNodeDefinition,
  PROFESSION_ACTIVITY_SCHEMA_VERSION,
  type ProfessionActivityPhase,
  type ProfessionAdvance,
  type ProfessionContent,
  type RandomState,
} from "@medieval-rpg/game-types";
import { integer, requireValue } from "./numeric.js";
import { professionLevelForExperience } from "./profession-progression.js";
import {
  addExperience,
  checkVersions,
  findNode,
  plainObject,
  readExperience,
  readIdentifier,
  readPhase,
  readProfessionId,
  readSeed,
  resolveCut,
  StackTotals,
} from "./profession-shared.js";
import { createRandomState, nextRandomInt, restoreRandomState } from "./random.js";
import { minProfessionStepMs } from "./validate-profession-content.js";

interface GatheringState {
  readonly node: GatheringNodeDefinition;
  readonly seed: string;
  processedMs: number;
  completedCycles: number;
  readonly characterId: string;
  experience: bigint;
  random: RandomState;
  phase: ProfessionActivityPhase;
}

function checkNode(node: GatheringNodeDefinition): void {
  integer(node.cycleMs, "node.cycleMs", minProfessionStepMs);
  integer(node.experiencePerCycle, "node.experiencePerCycle", 0);
  integer(node.yield.quantity, "node.yield.quantity", 1);
  if (node.bonusDrop !== undefined) {
    integer(node.bonusDrop.quantity, "node.bonusDrop.quantity", 1);
    integer(node.bonusDrop.chanceBps, "node.bonusDrop.chanceBps", 0, BPS_SCALE);
  }
}

function readCheckpoint(checkpoint: unknown, content: ProfessionContent): GatheringState {
  const record = plainObject(checkpoint, "checkpoint");
  checkVersions(record, content, PROFESSION_ACTIVITY_SCHEMA_VERSION, "gathering");
  const node = findNode(content, readIdentifier(record.nodeId, "checkpoint.nodeId"));
  checkNode(node);
  const processedMs = integer(record.processedMs, "checkpoint.processedMs", 0, content.rules.activityLimitMs);
  const completedCycles = integer(record.completedCycles, "checkpoint.completedCycles");
  requireValue(
    completedCycles * node.cycleMs <= processedMs && processedMs <= (completedCycles + 1) * node.cycleMs,
    "checkpoint.completedCycles",
    "ciclos incompatíveis com o cursor",
  );
  const character = plainObject(record.character, "checkpoint.character");
  requireValue(
    readProfessionId(character.professionId, "checkpoint.character.professionId") === node.professionId,
    "checkpoint.character.professionId",
    "profissão incompatível com o nó",
  );
  const phase = readPhase(record.phase, processedMs);
  requireValue(phase.kind === "running" || phase.reason !== "completed", "checkpoint.phase.reason", "motivo incompatível com a coleta");
  return {
    node,
    seed: readSeed(record.seed),
    processedMs,
    completedCycles,
    characterId: readIdentifier(character.id, "checkpoint.character.id"),
    experience: readExperience(character.experience, "checkpoint.character.experience"),
    random: restoreRandomState(record.random),
    phase,
  };
}

function writeCheckpoint(state: GatheringState, content: ProfessionContent): GatheringActivityCheckpoint {
  return {
    schemaVersion: PROFESSION_ACTIVITY_SCHEMA_VERSION,
    activityVersion: content.version,
    kind: "gathering",
    nodeId: state.node.id,
    seed: state.seed,
    processedMs: state.processedMs,
    completedCycles: state.completedCycles,
    character: {
      id: state.characterId,
      professionId: state.node.professionId,
      experience: state.experience.toString(),
    },
    random: { algorithm: state.random.algorithm, words: [...state.random.words] },
    phase: state.phase.kind === "running" ? { kind: "running" } : { ...state.phase },
  };
}

/**
 * Inicia a coleta em um nó. O nível profissional do personagem é validado aqui, e só aqui (D-115: sem requisito
 * de combate). `experience` é a XP total do personagem na profissão do nó.
 */
export function startGatheringActivity(
  content: ProfessionContent,
  input: { readonly character: { readonly id: string; readonly experience: bigint }; readonly nodeId: string; readonly seed: string },
): GatheringActivityCheckpoint {
  const node = findNode(content, input.nodeId);
  checkNode(node);
  const experience = input.character.experience;
  requireValue(typeof experience === "bigint" && experience >= 0n, "character.experience", "esperado BigInt não negativo");
  requireValue(
    professionLevelForExperience(experience, content.experienceCurve) >= node.minimumLevel,
    "character.level",
    "nível profissional abaixo do mínimo do nó",
  );
  const seed = readSeed(input.seed);
  return writeCheckpoint(
    {
      node,
      seed,
      processedMs: 0,
      completedCycles: 0,
      characterId: readIdentifier(input.character.id, "character.id"),
      experience,
      random: createRandomState(seed, "gathering", node.id),
      phase: { kind: "running" },
    },
    content,
  );
}

/**
 * Instante em que a coleta termina quando o encerramento é pedido em `requestedMs` (ms desde o início da atividade).
 * Um ciclo iniciado nunca é interrompido: os ciclos têm duração fixa e contíguos desde o instante 0, então o
 * encerramento vai até a primeira fronteira de ciclo igual ou posterior ao pedido (um pedido exatamente numa
 * fronteira encerra ali). O prazo de 12 h limita o resultado: se a próxima fronteira o ultrapassa, a coleta segue até
 * o prazo e o ciclo final incompleto não rende. O pedido nunca antecede o cursor do checkpoint. Pura; não altera o
 * checkpoint recebido.
 */
export function gatheringStopAtMs(checkpoint: unknown, content: ProfessionContent, requestedMs: number): number {
  const state = readCheckpoint(checkpoint, content);
  requireValue(state.phase.kind === "running", "checkpoint.phase", "atividade encerrada");
  integer(requestedMs, "requestedMs");
  const limitMs = content.rules.activityLimitMs;
  const fromMs = Math.max(requestedMs, state.processedMs);
  if (fromMs >= limitMs) return limitMs;
  const remainder = fromMs % state.node.cycleMs;
  return Math.min(remainder === 0 ? fromMs : fromMs + state.node.cycleMs - remainder, limitMs);
}

/**
 * Processa os ciclos concluídos em [processedMs, untilMs); o ciclo que termina exatamente no corte conta quando o
 * lote encerra a atividade (`closing`) ou alcança o prazo. O ciclo incompleto no corte não rende nada, e a
 * duração do ciclo não depende do nível. O corte é limitado ao prazo da atividade; ao alcançá-lo, ela encerra.
 * Um encerramento a pedido (`closing`) só é aceito numa fronteira de ciclo, em `gatheringStopAtMs`, para que nenhum
 * ciclo iniciado seja descartado; só o prazo pode deixar um ciclo incompleto. Não altera o checkpoint recebido.
 */
export function advanceGatheringActivity(
  checkpoint: unknown,
  content: ProfessionContent,
  input: ProfessionAdvance,
): GatheringActivityBatch {
  const state = readCheckpoint(checkpoint, content);
  requireValue(state.phase.kind === "running", "checkpoint.phase", "atividade encerrada");
  const { node } = state;
  const { cutMs, reachesDeadline, occurs } = resolveCut(state.processedMs, input, content.rules.activityLimitMs);
  requireValue(
    !input.closing || reachesDeadline || cutMs % node.cycleMs === 0,
    "untilMs",
    "encerramento no meio de um ciclo de coleta",
  );
  const levelBefore = professionLevelForExperience(state.experience, content.experienceCurve);
  const produced = new StackTotals();
  const experiencePerCycle = BigInt(node.experiencePerCycle);
  let cycles = 0;
  let gained = 0n;

  while (occurs((state.completedCycles + 1) * node.cycleMs)) {
    state.completedCycles += 1;
    cycles += 1;
    produced.add(node.yield.itemId, BigInt(node.yield.quantity));
    gained += experiencePerCycle;
    state.experience = addExperience(state.experience, experiencePerCycle, "character.experience");
    if (node.bonusDrop !== undefined) {
      const roll = nextRandomInt(state.random, BPS_SCALE);
      state.random = roll.state;
      if (roll.value < node.bonusDrop.chanceBps) produced.add(node.bonusDrop.itemId, BigInt(node.bonusDrop.quantity));
    }
  }

  let endedAtMs: number | null = null;
  let endReason: GatheringActivityBatch["endReason"];
  if (reachesDeadline) {
    endedAtMs = cutMs;
    endReason = "deadline";
  } else if (input.closing) {
    endedAtMs = cutMs;
    endReason = "closed";
  }
  state.processedMs = cutMs;
  state.phase = endReason === undefined ? { kind: "running" } : { kind: "ended", atMs: cutMs, reason: endReason };

  return {
    checkpoint: writeCheckpoint(state, content),
    cycles,
    produced: produced.toList(),
    experience: gained,
    levelBefore,
    level: professionLevelForExperience(state.experience, content.experienceCurve),
    endedAtMs,
    ...(endReason === undefined ? {} : { endReason }),
  };
}
