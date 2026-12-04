import { describe, expect, test } from "vitest";
import { professionsContent } from "../packages/game-content/src/index.js";
import {
  advanceCraftingActivity,
  advanceGatheringActivity,
  createRandomState,
  gatheringStopAtMs,
  nextRandomInt,
  planCraftingQueue,
  professionExperienceForLevel,
  professionExperienceToNextLevel,
  professionLevelForExperience,
  professionProgress,
  remainingCraftingReservation,
  startCraftingActivity,
  startGatheringActivity,
  starterRecipeIds,
  unlockedRecipeIds,
  validateProfessionExperienceCurve,
} from "../packages/game-engine/src/index.js";
import {
  BPS_SCALE,
  type CraftingActivityBatch,
  type CraftingActivityCheckpoint,
  type CraftingQueueEntry,
  type GatheringActivityBatch,
  type GatheringActivityCheckpoint,
  type ProfessionContent,
  type ProfessionExperienceCurve,
  type ProfessionId,
  type ProfessionReservation,
  type ProfessionStack,
} from "../packages/game-types/src/index.js";

const content = professionsContent;
const curve = content.experienceCurve;
const limit = content.rules.activityLimitMs;
const characterId = "018f0000-0000-7000-8000-000000000001";
const seed = "professions-seed";

const xpFor = (level: number) => professionExperienceForLevel(level, curve);

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

/** Passa o valor pelo JSON, como na persistência; falha se houver BigInt ou valor não serializável. */
function viaJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Cortes arbitrários e reproduzíveis em (0, max), em ordem crescente e sem repetição. */
function arbitraryCuts(label: number, count: number, max: number): number[] {
  let state = label * 2_654_435_761 + 1;
  const values = new Set<number>();
  while (values.size < count) {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    values.add(1 + (state % (max - 1)));
  }
  return [...values].toSorted((a, b) => a - b);
}

function totals(stacks: readonly ProfessionStack[]): Record<string, bigint> {
  const result: Record<string, bigint> = {};
  for (const { itemId, quantity } of stacks) result[itemId] = (result[itemId] ?? 0n) + quantity;
  return Object.fromEntries(Object.entries(result).toSorted(([a], [b]) => (a < b ? -1 : 1)));
}

function addReservations(...parts: readonly ProfessionReservation[]): { stacks: Record<string, bigint>; gold: bigint } {
  return {
    stacks: totals(parts.flatMap(({ stacks }) => stacks)),
    gold: parts.reduce((sum, { gold }) => sum + gold, 0n),
  };
}

// Curva de XP

describe("curva de XP profissional", () => {
  test("calcula os marcos da curva experimental sem usar ponto flutuante", () => {
    expect([1, 2, 3, 4].map((level) => professionExperienceToNextLevel(level, curve))).toEqual([85n, 140n, 215n, 310n]);
    expect([1, 2, 3, 4, 5].map((level) => xpFor(level))).toEqual([0n, 85n, 225n, 440n, 750n]);
  });

  test("a soma fechada coincide com a soma direta dos custos por nível", () => {
    for (const coefficients of [[50, 25, 10], [0, 3], [1, 0, 0, 2], [3, 1, 4, 1]]) {
      const custom: ProfessionExperienceCurve = { kind: "polynomial", coefficients };
      let accumulated = 0n;
      for (let level = 1; level <= 150; level += 1) {
        expect(professionExperienceForLevel(level, custom)).toBe(accumulated);
        accumulated += professionExperienceToNextLevel(level, custom);
      }
    }
  });

  test("aceita curvas de grau 3 e recusa curvas fora do contrato", () => {
    const cubic: ProfessionExperienceCurve = { kind: "polynomial", coefficients: [0, 0, 0, 1] };
    expect(professionExperienceForLevel(11, cubic)).toBe(3_025n);
    expect(() => validateProfessionExperienceCurve(cubic)).not.toThrow();
    for (const coefficients of [[], [4], [1, 1, 1, 1, 1], [1, -1], [1, 0.5], [0, 0]]) {
      expect(() => validateProfessionExperienceCurve({ kind: "polynomial", coefficients })).toThrow(/experienceCurve/);
    }
    expect(() => professionExperienceToNextLevel(0, curve)).toThrow(/level/);
    expect(() => professionExperienceForLevel(1.5, curve)).toThrow(/level/);
    expect(() => professionLevelForExperience(-1n, curve)).toThrow(/experience/);
  });

  test("encontra o nível nos limites exatos e não tem teto", () => {
    expect(professionLevelForExperience(0n, curve)).toBe(1);
    expect(professionLevelForExperience(84n, curve)).toBe(1);
    expect(professionLevelForExperience(85n, curve)).toBe(2);
    for (const level of [2, 3, 10, 57, 1_000, 123_456]) {
      const start = xpFor(level);
      expect(professionLevelForExperience(start - 1n, curve)).toBe(level - 1);
      expect(professionLevelForExperience(start, curve)).toBe(level);
      expect(professionLevelForExperience(xpFor(level + 1) - 1n, curve)).toBe(level);
    }
    const huge = 9_000_000_000_000_000_000n;
    const level = professionLevelForExperience(huge, curve);
    expect(level).toBeGreaterThan(1_000_000);
    expect(xpFor(level)).toBeLessThanOrEqual(huge);
    expect(xpFor(level + 1)).toBeGreaterThan(huge);
  });

  test("descreve o progresso dentro do nível", () => {
    expect(professionProgress(100n, curve)).toEqual({ level: 2, experienceIntoLevel: 15n, experienceToNextLevel: 140n });
    expect(professionProgress(0n, curve)).toEqual({ level: 1, experienceIntoLevel: 0n, experienceToNextLevel: 85n });
  });
});

// Desbloqueio de receitas

describe("desbloqueio de receitas pela conta", () => {
  test("informa as receitas liberadas ao passar de nível, em ordem de catálogo", () => {
    expect(unlockedRecipeIds(content, "blacksmithing", 1, 2)).toEqual([]);
    expect(unlockedRecipeIds(content, "blacksmithing", 2, 3)).toEqual(["smelt-iron-ingot"]);
    expect(unlockedRecipeIds(content, "blacksmithing", 1, 5)).toEqual(["smelt-iron-ingot", "forge-iron-greaves"]);
    expect(unlockedRecipeIds(content, "blacksmithing", 3, 5)).toEqual(["forge-iron-greaves"]);
    expect(unlockedRecipeIds(content, "blacksmithing", 5, 5)).toEqual([]);
    expect(unlockedRecipeIds(content, "carpentry", 1, 6)).toEqual(["saw-oak-plank", "craft-wooden-shield", "craft-hunter-bow"]);
    expect(unlockedRecipeIds(content, "tailoring", 1, 2)).toEqual(["tan-wolf-leather"]);
  });

  test("com nível anterior zero devolve tudo o que o nível libera, para gravar de forma idempotente", () => {
    expect(unlockedRecipeIds(content, "blacksmithing", 0, 4)).toEqual(["smelt-iron-ingot"]);
    expect(unlockedRecipeIds(content, "mining", 0, 100)).toEqual([]);
  });

  test("não libera receitas iniciais e valida os níveis", () => {
    const starters = new Set(starterRecipeIds(content));
    for (const professionId of ["blacksmithing", "carpentry", "tailoring", "jewelcrafting", "alchemy"] as const) {
      for (const id of unlockedRecipeIds(content, professionId, 0, 50)) expect(starters.has(id)).toBe(false);
    }
    expect(() => unlockedRecipeIds(content, "carpentry", 3, 2)).toThrow(/currentLevel/);
    expect(() => unlockedRecipeIds(content, "carpentry", -1, 2)).toThrow(/previousLevel/);
  });
});

// Coleta

const copperVein = "green-fields:copper-vein";
const ironOutcrop = "green-fields:iron-outcrop";
const flaxField = "green-fields:flax-field";

function startGathering(nodeId: string, experience = 0n, runSeed = seed): GatheringActivityCheckpoint {
  return startGatheringActivity(content, { character: { id: characterId, experience }, nodeId, seed: runSeed });
}

function runGathering(initial: GatheringActivityCheckpoint, cutsMs: readonly number[], closeAtLast: boolean): GatheringActivityBatch[] {
  const batches: GatheringActivityBatch[] = [];
  let current: GatheringActivityCheckpoint = initial;
  for (const [index, untilMs] of cutsMs.entries()) {
    const batch = advanceGatheringActivity(viaJson(current), content, { untilMs, closing: closeAtLast && index === cutsMs.length - 1 });
    batches.push(batch);
    current = batch.checkpoint;
  }
  return batches;
}

function gatheringSummary(batches: readonly GatheringActivityBatch[]) {
  const last = batches.at(-1);
  if (last === undefined) throw new Error("Sem lotes.");
  return {
    cycles: batches.reduce((sum, { cycles }) => sum + cycles, 0),
    produced: totals(batches.flatMap(({ produced }) => produced)),
    experience: batches.reduce((sum, { experience }) => sum + experience, 0n),
    level: last.level,
    checkpoint: last.checkpoint,
    endedAtMs: last.endedAtMs,
  };
}

describe("coleta", () => {
  test("valida nó, nível profissional, semente e personagem no início", () => {
    expect(() => startGathering("green-fields:missing")).toThrow(/nó de coleta inexistente/);
    expect(() => startGathering(ironOutcrop)).toThrow(/nível profissional abaixo do mínimo/);
    expect(() => startGathering(ironOutcrop, xpFor(5) - 1n)).toThrow(/nível profissional abaixo do mínimo/);
    expect(() => startGathering(ironOutcrop, xpFor(5))).not.toThrow();
    expect(() => startGathering(copperVein, -1n)).toThrow(/character\.experience/);
    expect(() => startGathering(copperVein, 0n, "")).toThrow(/seed/);
    expect(() => startGatheringActivity(content, { character: { id: "", experience: 0n }, nodeId: copperVein, seed })).toThrow(/character\.id/);
  });

  test("o checkpoint inicial é JSON, sem BigInt, com XP em string decimal", () => {
    const checkpoint = startGathering(copperVein, 1_234n);
    expect(viaJson(checkpoint)).toEqual(checkpoint);
    expect(checkpoint).toMatchObject({
      schemaVersion: 1, activityVersion: content.version, kind: "gathering", nodeId: copperVein, processedMs: 0,
      completedCycles: 0, phase: { kind: "running" }, character: { id: characterId, professionId: "mining", experience: "1234" },
    });
  });

  test("é determinística e produz um ciclo completo por intervalo, com XP individual", () => {
    const first = runGathering(startGathering(copperVein), [600_001], false);
    const second = runGathering(startGathering(copperVein), [600_001], false);
    expect(first).toEqual(second);
    const [batch] = first;
    expect(batch).toMatchObject({ cycles: 20, experience: 80n, endedAtMs: null, levelBefore: 1, level: 1 });
    expect(batch?.produced).toEqual([{ itemId: "copper-ore", quantity: 20n }]);
    expect(batch?.checkpoint.character.experience).toBe("80");
    expect(batch?.checkpoint.processedMs).toBe(600_001);
  });

  test("ciclo incompleto no corte não rende nada e o corte é exclusivo", () => {
    const at = (untilMs: number, closing = false) =>
      advanceGatheringActivity(startGathering(copperVein), content, { untilMs, closing });
    expect(at(29_999).cycles).toBe(0);
    expect(at(30_000).cycles).toBe(0);
    expect(at(30_001).cycles).toBe(1);
    // No encerramento, o ciclo que termina exatamente no corte já foi concluído e conta.
    expect(at(60_000, true)).toMatchObject({ cycles: 2, endedAtMs: 60_000, endReason: "closed" });
    expect(at(30_000, true)).toMatchObject({ cycles: 1, endedAtMs: 30_000, endReason: "closed" });
    // O progresso do ciclo corrente atravessa os cortes: nada se perde nem se duplica.
    const [a, b] = runGathering(startGathering(copperVein), [29_999, 60_001], false);
    expect([a?.cycles, b?.cycles]).toEqual([0, 2]);
  });

  test("encerrar a pedido entrega o ciclo em andamento na fronteira e bloqueia novos avanços", () => {
    const initial = startGathering(copperVein);
    // Pedido no meio do ciclo (100 s, ciclos de 30 s): a coleta segue até a fronteira de 120 s.
    const stopAtMs = gatheringStopAtMs(initial, content, 100_000);
    expect(stopAtMs).toBe(120_000);
    const [batch] = runGathering(initial, [stopAtMs], true);
    expect(batch).toMatchObject({ cycles: 4, experience: 16n, endedAtMs: 120_000, endReason: "closed" });
    expect(batch?.produced).toEqual([{ itemId: "copper-ore", quantity: 4n }]);
    expect(batch?.checkpoint.phase).toEqual({ kind: "ended", atMs: 120_000, reason: "closed" });
    expect(batch?.checkpoint.completedCycles).toBe(4);
    expect(() => advanceGatheringActivity(batch?.checkpoint, content, { untilMs: 200_000, closing: false })).toThrow(/atividade encerrada/);
  });

  test("um encerramento a pedido no meio de um ciclo é recusado: nenhum ciclo iniciado é interrompido", () => {
    const initial = startGathering(copperVein);
    for (const untilMs of [1, 29_999, 30_001, 100_000, limit - 1]) {
      expect(() => advanceGatheringActivity(initial, content, { untilMs, closing: true }), `${untilMs}`).toThrow(/meio de um ciclo/);
    }
    // Também vale com o cursor fora da fronteira e o corte vazio.
    const { checkpoint } = advanceGatheringActivity(initial, content, { untilMs: 50_000, closing: false });
    expect(() => advanceGatheringActivity(checkpoint, content, { untilMs: 50_000, closing: true })).toThrow(/meio de um ciclo/);
    // Fronteiras e o prazo são aceitos.
    expect(advanceGatheringActivity(initial, content, { untilMs: 90_000, closing: true })).toMatchObject({ cycles: 3, endReason: "closed" });
    expect(advanceGatheringActivity(initial, content, { untilMs: limit, closing: true })).toMatchObject({ cycles: 1_440, endReason: "deadline" });
  });

  describe("instante de encerramento agendado", () => {
    const initial = startGathering(copperVein);

    test("vai até a primeira fronteira de ciclo igual ou posterior ao pedido", () => {
      expect(gatheringStopAtMs(initial, content, 0)).toBe(0);
      expect(gatheringStopAtMs(initial, content, 1)).toBe(30_000);
      expect(gatheringStopAtMs(initial, content, 29_999)).toBe(30_000);
      // Um pedido exatamente numa fronteira encerra ali.
      expect(gatheringStopAtMs(initial, content, 30_000)).toBe(30_000);
      expect(gatheringStopAtMs(initial, content, 30_001)).toBe(60_000);
      expect(gatheringStopAtMs(initial, content, 100_000)).toBe(120_000);
      expect(gatheringStopAtMs(startGathering(ironOutcrop, xpFor(5)), content, 100_000)).toBe(135_000);
      expect(gatheringStopAtMs(startGathering(flaxField, xpFor(3)), content, 100_000)).toBe(120_000);
    });

    test("nunca antecede o cursor e vale a partir do checkpoint liquidado", () => {
      const { checkpoint } = advanceGatheringActivity(initial, content, { untilMs: 50_000, closing: false });
      expect(gatheringStopAtMs(checkpoint, content, 0)).toBe(60_000);
      expect(gatheringStopAtMs(checkpoint, content, 50_000)).toBe(60_000);
      expect(gatheringStopAtMs(checkpoint, content, 60_000)).toBe(60_000);
      const onBoundary = advanceGatheringActivity(initial, content, { untilMs: 60_000, closing: false });
      expect(gatheringStopAtMs(onBoundary.checkpoint, content, 10_000)).toBe(60_000);
    });

    test("o prazo de 12 horas limita o instante, e o ciclo final incompleto não rende", () => {
      expect(gatheringStopAtMs(initial, content, limit - 1)).toBe(limit);
      expect(gatheringStopAtMs(initial, content, limit)).toBe(limit);
      expect(gatheringStopAtMs(initial, content, limit + 123_456)).toBe(limit);
      expect(gatheringStopAtMs(initial, content, Number.MAX_SAFE_INTEGER)).toBe(limit);
      // Ciclo de 7 s não divide 12 h (6.171 ciclos mais 3 s): a próxima fronteira após 11:59:55 é o prazo.
      const odd: ProfessionContent = {
        ...content,
        gatheringNodes: content.gatheringNodes.map((node) => (node.id === copperVein ? { ...node, cycleMs: 7_000 } : node)),
      };
      const oddStart = startGatheringActivity(odd, { character: { id: characterId, experience: 0n }, nodeId: copperVein, seed });
      const lastBoundary = 6_171 * 7_000;
      expect(lastBoundary).toBeLessThan(limit);
      expect(gatheringStopAtMs(oddStart, odd, lastBoundary - 1)).toBe(lastBoundary);
      expect(gatheringStopAtMs(oddStart, odd, lastBoundary)).toBe(lastBoundary);
      expect(gatheringStopAtMs(oddStart, odd, lastBoundary + 1)).toBe(limit);
      const batch = advanceGatheringActivity(oddStart, odd, { untilMs: gatheringStopAtMs(oddStart, odd, lastBoundary + 1), closing: true });
      expect(batch).toMatchObject({ cycles: 6_171, endedAtMs: limit, endReason: "deadline" });
      expect(batch.checkpoint.processedMs).toBe(limit);
      expect(batch.checkpoint.completedCycles).toBe(6_171);
    });

    test("recusa checkpoint encerrado ou inválido e pedido inválido", () => {
      const ended = advanceGatheringActivity(initial, content, { untilMs: 60_000, closing: true });
      expect(() => gatheringStopAtMs(ended.checkpoint, content, 60_000)).toThrow(/atividade encerrada/);
      expect(() => gatheringStopAtMs(initial, content, -1)).toThrow(/requestedMs/);
      expect(() => gatheringStopAtMs(initial, content, 1.5)).toThrow(/requestedMs/);
      expect(() => gatheringStopAtMs({ ...initial, schemaVersion: 2 }, content, 10)).toThrow(/versão incompatível/);
      expect(() => gatheringStopAtMs(null, content, 10)).toThrow(/checkpoint/);
    });

    test("não altera o checkpoint e é determinística", () => {
      const frozen = deepFreeze(startGathering(copperVein));
      const before = structuredClone(frozen);
      expect(gatheringStopAtMs(frozen, content, 100_000)).toBe(gatheringStopAtMs(viaJson(frozen), content, 100_000));
      expect(frozen).toEqual(before);
    });

    test("o ciclo que termina no instante agendado conta, e o seguinte nunca é iniciado em vão", () => {
      for (const [requested, cycles] of [[1, 1], [29_999, 1], [30_000, 1], [30_001, 2], [89_999, 3], [90_000, 3]] as const) {
        const stopAtMs = gatheringStopAtMs(initial, content, requested);
        const batch = advanceGatheringActivity(initial, content, { untilMs: stopAtMs, closing: true });
        expect(batch, `${requested}`).toMatchObject({ cycles, endedAtMs: stopAtMs, endReason: "closed" });
        expect(batch.checkpoint.completedCycles).toBe(cycles);
      }
    });
  });

  test("o prazo de 12 horas limita o corte, inclui o ciclo que fecha o prazo e encerra a atividade", () => {
    const initial = startGathering(copperVein);
    const justBefore = advanceGatheringActivity(initial, content, { untilMs: limit - 1, closing: false });
    expect(justBefore).toMatchObject({ cycles: 1_439, endedAtMs: null });
    const atLimit = advanceGatheringActivity(initial, content, { untilMs: limit, closing: false });
    expect(atLimit).toMatchObject({ cycles: 1_440, endedAtMs: limit, endReason: "deadline" });
    const beyond = advanceGatheringActivity(initial, content, { untilMs: limit * 3, closing: false });
    expect(beyond).toEqual(atLimit);
    expect(beyond.checkpoint.processedMs).toBe(limit);
    // Continuar após o corte quase final fecha o último ciclo e o prazo.
    const rest = advanceGatheringActivity(justBefore.checkpoint, content, { untilMs: limit, closing: false });
    expect(rest).toMatchObject({ cycles: 1, endedAtMs: limit, endReason: "deadline" });
    expect(rest.checkpoint).toEqual(atLimit.checkpoint);
    expect(() => advanceGatheringActivity(atLimit.checkpoint, content, { untilMs: limit, closing: true })).toThrow(/atividade encerrada/);
  });

  test("exige intervalo não vazio sem encerramento e cortes crescentes", () => {
    const { checkpoint } = advanceGatheringActivity(startGathering(copperVein), content, { untilMs: 50_000, closing: false });
    expect(() => advanceGatheringActivity(checkpoint, content, { untilMs: 50_000, closing: false })).toThrow(/intervalo vazio/);
    expect(() => advanceGatheringActivity(checkpoint, content, { untilMs: 49_999, closing: false })).toThrow(/untilMs/);
    expect(() => advanceGatheringActivity(checkpoint, content, { untilMs: 1.5e5 + 0.5, closing: false })).toThrow(/untilMs/);
    // Um encerramento vazio na fronteira entrega o ciclo que termina exatamente ali, excluído do lote intermediário.
    const atBoundary = advanceGatheringActivity(startGathering(copperVein), content, { untilMs: 60_000, closing: false });
    expect(atBoundary).toMatchObject({ cycles: 1, endedAtMs: null });
    const closed = advanceGatheringActivity(atBoundary.checkpoint, content, { untilMs: 60_000, closing: true });
    expect(closed).toMatchObject({ cycles: 1, endedAtMs: 60_000, endReason: "closed" });
    expect(closed.checkpoint.completedCycles).toBe(2);
    expect(closed.checkpoint.processedMs).toBe(60_000);
  });

  test("a subida de nível não altera a duração do ciclo nem o rendimento", () => {
    const [batch] = runGathering(startGathering(copperVein), [limit], false);
    // 1.440 ciclos × 4 XP = 5.760 XP: várias subidas no mesmo lote.
    expect(batch).toMatchObject({ cycles: 1_440, experience: 5_760n, levelBefore: 1 });
    expect(batch?.level).toBe(professionLevelForExperience(5_760n, curve));
    expect(batch?.level).toBeGreaterThan(8);
    expect(batch?.produced).toEqual([{ itemId: "copper-ore", quantity: 1_440n }]);
    const veteran = runGathering(startGathering(copperVein, xpFor(40)), [limit], false)[0];
    expect(veteran).toMatchObject({ cycles: 1_440, levelBefore: 40 });
    expect(veteran?.produced).toEqual(batch?.produced);
  });

  test("o drop secundário usa o PRNG da atividade com a semente e o fluxo do nó", () => {
    const initial = startGathering(ironOutcrop, xpFor(5));
    const [batch] = runGathering(initial, [limit], false);
    // Reproduz os sorteios fora do motor: um por ciclo concluído, em BPS.
    let random = createRandomState(seed, "gathering", ironOutcrop);
    let bonus = 0n;
    for (let cycle = 0; cycle < 960; cycle += 1) {
      const roll = nextRandomInt(random, BPS_SCALE);
      random = roll.state;
      if (roll.value < 1_500) bonus += 1n;
    }
    expect(batch?.cycles).toBe(960);
    expect(bonus).toBeGreaterThan(0n);
    expect(batch?.produced).toEqual([{ itemId: "iron-ore", quantity: 960n + bonus }]);
    expect(batch?.checkpoint.random).toEqual(random);
    const other = runGathering(startGathering(ironOutcrop, xpFor(5), "outra-semente"), [limit], false)[0];
    expect(other?.produced).not.toEqual(batch?.produced);
  });

  test("nós sem drop secundário não consomem o PRNG", () => {
    const initial = startGathering(copperVein);
    const [batch] = runGathering(initial, [3_600_000], false);
    expect(batch?.checkpoint.random).toEqual(initial.random);
    const flax = runGathering(startGathering(flaxField, xpFor(3)), [3_600_001], false)[0];
    expect(flax).toMatchObject({ cycles: 90, experience: 540n });
    expect(flax?.produced).toEqual([{ itemId: "flax-fiber", quantity: 180n }]);
  });

  test("execução contínua e segmentada em cortes arbitrários são equivalentes, com e sem encerramento", () => {
    for (const [nodeId, experience] of [[copperVein, 0n], [ironOutcrop, xpFor(5)], [flaxField, xpFor(3)]] as const) {
      const initial = startGathering(nodeId, experience);
      for (const closing of [false, true]) {
        // Encerrar a pedido só vale numa fronteira de ciclo (ou no prazo): o pedido no meio do ciclo vai à fronteira.
        const stopAtMs = gatheringStopAtMs(initial, content, limit - 777);
        expect(stopAtMs % (content.gatheringNodes.find((node) => node.id === nodeId)?.cycleMs ?? 0)).toBe(0);
        for (const final of closing ? [stopAtMs, limit] : [limit]) {
          const continuous = gatheringSummary(runGathering(initial, [final], closing));
          for (const label of [1, 2, 3, 4, 5]) {
            const cutsMs = [...arbitraryCuts(label, 7 + label, final), final];
            const segmented = gatheringSummary(runGathering(initial, cutsMs, closing));
            expect(segmented, `${nodeId} #${label} closing=${closing} final=${final}`).toEqual(continuous);
          }
        }
      }
    }
  });

  test("não altera as entradas e o checkpoint sobrevive à ida e volta por JSON", () => {
    const initial = deepFreeze(startGathering(ironOutcrop, xpFor(5)));
    const before = structuredClone(initial);
    const beforeContent = structuredClone(content);
    const direct = advanceGatheringActivity(initial, content, { untilMs: 3_600_000, closing: false });
    const viaStorage = advanceGatheringActivity(viaJson(initial), content, { untilMs: 3_600_000, closing: false });
    expect(initial).toEqual(before);
    expect(content).toEqual(beforeContent);
    expect(direct).toEqual(viaStorage);
    expect(viaJson(direct.checkpoint)).toEqual(direct.checkpoint);
    expect(direct.checkpoint).not.toBe(initial);
    expect(direct.checkpoint.random).not.toBe(initial.random);
    const next = advanceGatheringActivity(direct.checkpoint, content, { untilMs: 7_200_000, closing: false });
    expect(next.checkpoint.processedMs).toBe(7_200_000);
  });

  test("recusa checkpoints incompatíveis ou adulterados", () => {
    const { checkpoint } = advanceGatheringActivity(startGathering(copperVein), content, { untilMs: 100_000, closing: false });
    const advance = (value: unknown) => advanceGatheringActivity(value, content, { untilMs: 200_000, closing: false });
    expect(() => advance({ ...checkpoint, schemaVersion: 2 })).toThrow(/versão incompatível/);
    expect(() => advance({ ...checkpoint, activityVersion: "professions-0.0.0" })).toThrow(/versão incompatível/);
    expect(() => advance({ ...checkpoint, kind: "crafting" })).toThrow(/checkpoint\.kind/);
    expect(() => advance({ ...checkpoint, nodeId: "green-fields:missing" })).toThrow(/nó de coleta inexistente/);
    expect(() => advance({ ...checkpoint, completedCycles: 9 })).toThrow(/ciclos incompatíveis/);
    expect(() => advance({ ...checkpoint, processedMs: limit + 1 })).toThrow(/processedMs/);
    expect(() => advance({ ...checkpoint, character: { ...checkpoint.character, experience: "012" } })).toThrow(/string decimal canônica/);
    expect(() => advance({ ...checkpoint, character: { ...checkpoint.character, experience: 12 } })).toThrow(/string decimal canônica/);
    expect(() => advance({ ...checkpoint, character: { ...checkpoint.character, professionId: "herbalism" } })).toThrow(/incompatível com o nó/);
    expect(() => advance({ ...checkpoint, character: { ...checkpoint.character, professionId: "fishing" } })).toThrow(/profissão desconhecida/);
    expect(() => advance({ ...checkpoint, random: { algorithm: "outro", words: [1, 2, 3, 4] } })).toThrow(/randomState/);
    expect(() => advance({ ...checkpoint, phase: { kind: "ended", atMs: 5, reason: "closed" } })).toThrow(/phase\.atMs/);
    expect(() => advance({ ...checkpoint, phase: { kind: "ended", atMs: 100_000, reason: "completed" } })).toThrow(/motivo incompatível/);
    expect(() => advance(null)).toThrow(/checkpoint/);
    expect(() => advance("texto")).toThrow(/checkpoint/);
  });
});

// Fabricação

const allKnown = content.recipes.map(({ id }) => id);

function entries(...pairs: readonly (readonly [string, number])[]): CraftingQueueEntry[] {
  return pairs.map(([recipeId, quantity]) => ({ recipeId, quantity }));
}

interface CraftingOptions {
  known?: readonly string[];
  experience?: Partial<Record<ProfessionId, bigint>>;
}

function startCrafting(queue: readonly CraftingQueueEntry[], options: CraftingOptions = {}) {
  return startCraftingActivity(content, {
    character: { id: characterId },
    queue,
    knownRecipeIds: options.known ?? starterRecipeIds(content),
    experience: options.experience ?? {},
  });
}

function runCrafting(initial: CraftingActivityCheckpoint, cutsMs: readonly number[], closeAtLast: boolean): CraftingActivityBatch[] {
  const batches: CraftingActivityBatch[] = [];
  let current: CraftingActivityCheckpoint = initial;
  for (const [index, untilMs] of cutsMs.entries()) {
    const batch = advanceCraftingActivity(viaJson(current), content, { untilMs, closing: closeAtLast && index === cutsMs.length - 1 });
    batches.push(batch);
    current = batch.checkpoint;
  }
  return batches;
}

function craftingSummary(batches: readonly CraftingActivityBatch[]) {
  const last = batches.at(-1);
  if (last === undefined) throw new Error("Sem lotes.");
  const gained = new Map<string, bigint>();
  for (const { progress } of batches) {
    for (const { professionId, experience } of progress) gained.set(professionId, (gained.get(professionId) ?? 0n) + experience);
  }
  const completed = new Map<string, number>();
  for (const { completed: list } of batches) for (const { recipeId, units } of list) completed.set(recipeId, (completed.get(recipeId) ?? 0) + units);
  return {
    units: batches.reduce((sum, { units }) => sum + units, 0),
    completed: Object.fromEntries([...completed].toSorted(([a], [b]) => (a < b ? -1 : 1))),
    produced: totals(batches.flatMap(({ produced }) => produced)),
    equipment: batches.flatMap(({ producedEquipment }) => producedEquipment),
    consumed: addReservations(...batches.map(({ consumed }) => consumed)),
    gained: Object.fromEntries([...gained].toSorted(([a], [b]) => (a < b ? -1 : 1))),
    checkpoint: last.checkpoint,
    reserved: addReservations(last.reserved),
    endedAtMs: last.endedAtMs,
    endReason: last.endReason,
  };
}

const starterQueue = entries(
  ["saw-pine-plank", 40], ["weave-linen-cloth", 10], ["cast-copper-ring", 6], ["brew-minor-health-potion", 25], ["saw-pine-plank", 3],
);
const starterQueueMs = 40 * 20_000 + 10 * 25_000 + 6 * 45_000 + 25 * 20_000 + 3 * 20_000;

const veteranExperience = {
  blacksmithing: xpFor(5), carpentry: xpFor(6), tailoring: xpFor(4), jewelcrafting: xpFor(4), alchemy: xpFor(1),
} as const;
const equipmentQueue = entries(
  ["forge-iron-greaves", 2], ["craft-wooden-shield", 1], ["craft-hunter-bow", 1], ["sew-leather-boots", 1],
  ["carve-boar-tusk-pendant", 1], ["sew-linen-sandals", 1],
);

describe("planejamento da fila de fabricação", () => {
  test("calcula duração e reserva toda a fila, somando insumos repetidos", () => {
    const plan = planCraftingQueue(content, { queue: starterQueue, knownRecipeIds: starterRecipeIds(content), experience: {} });
    expect(plan.units).toBe(84);
    expect(plan.durationMs).toBe(starterQueueMs);
    expect(plan.queue).toEqual(starterQueue);
    expect(plan.reservation).toEqual({
      stacks: [
        { itemId: "copper-ingot", quantity: 12n },
        { itemId: "flax-fiber", quantity: 30n },
        { itemId: "pine-log", quantity: 86n },
        { itemId: "silverleaf", quantity: 75n },
      ],
      gold: 110n,
    });
  });

  test("reserva ingredientes e ouro de receitas desbloqueadas quando conta e fabricante cumprem os requisitos", () => {
    const plan = planCraftingQueue(content, { queue: equipmentQueue, knownRecipeIds: allKnown, experience: veteranExperience });
    expect(plan.reservation).toEqual({
      stacks: [
        { itemId: "boar-tusk", quantity: 3n },
        { itemId: "copper-ingot", quantity: 2n },
        { itemId: "flax-fiber", quantity: 2n },
        { itemId: "iron-ingot", quantity: 8n },
        { itemId: "linen-cloth", quantity: 5n },
        { itemId: "oak-plank", quantity: 3n },
        { itemId: "pine-plank", quantity: 4n },
        { itemId: "tanned-leather", quantity: 3n },
      ],
      gold: 2n * 25n + 20n + 40n + 15n + 25n + 10n,
    });
  });

  test("recusa receitas inexistentes ou desconhecidas pela conta", () => {
    expect(() => planCraftingQueue(content, { queue: entries(["inexistente", 1]), knownRecipeIds: allKnown, experience: {} })).toThrow(/receita inexistente/);
    expect(() => planCraftingQueue(content, {
      queue: entries(["smelt-iron-ingot", 1]), knownRecipeIds: starterRecipeIds(content), experience: { blacksmithing: xpFor(10) },
    })).toThrow(/receita desconhecida pela conta/);
  });

  test("o nível mínimo é individual, mesmo com a receita aprendida pela conta", () => {
    const queue = entries(["smelt-iron-ingot", 1]);
    expect(() => planCraftingQueue(content, { queue, knownRecipeIds: allKnown, experience: { blacksmithing: xpFor(3) - 1n } })).toThrow(/abaixo do mínimo da receita/);
    expect(() => planCraftingQueue(content, { queue, knownRecipeIds: allKnown, experience: { mining: xpFor(50) } })).toThrow(/abaixo do mínimo/);
    expect(() => planCraftingQueue(content, { queue, knownRecipeIds: allKnown, experience: { blacksmithing: xpFor(3) } })).not.toThrow();
    // Cada profissão da fila é conferida com o nível do próprio fabricante.
    expect(() => planCraftingQueue(content, {
      queue: entries(["smelt-iron-ingot", 1], ["craft-hunter-bow", 1]), knownRecipeIds: allKnown, experience: { blacksmithing: xpFor(3) },
    })).toThrow(/queue\[1\]\.recipeId/);
  });

  test("a subida de nível durante a fila não altera requisitos já validados", () => {
    // 10 fundições de cobre dão 50 XP, e 80 dão 400 XP (nível 4), mas a fundição de ferro exige nível 3 no início.
    const queue = entries(["smelt-copper-ingot", 80], ["smelt-iron-ingot", 1]);
    expect(() => planCraftingQueue(content, { queue, knownRecipeIds: allKnown, experience: {} })).toThrow(/queue\[1\]\.recipeId.*nível/);
  });

  test("limita a fila a 12 horas e a quantidades inteiras positivas", () => {
    const exact = entries(["smelt-copper-ingot", 2_160]);
    expect(planCraftingQueue(content, { queue: exact, knownRecipeIds: allKnown, experience: {} }).durationMs).toBe(limit);
    expect(() => planCraftingQueue(content, { queue: entries(["smelt-copper-ingot", 2_161]), knownRecipeIds: allKnown, experience: {} })).toThrow(/duração total acima do limite/);
    expect(() => planCraftingQueue(content, { queue: entries(["smelt-copper-ingot", 2_160], ["saw-pine-plank", 1]), knownRecipeIds: allKnown, experience: {} })).toThrow(/duração total acima do limite/);
    expect(() => planCraftingQueue(content, { queue: entries(["smelt-copper-ingot", Number.MAX_SAFE_INTEGER]), knownRecipeIds: allKnown, experience: {} })).toThrow(/duração total/);
    for (const quantity of [0, -1, 1.5, Number.NaN]) {
      expect(() => planCraftingQueue(content, { queue: entries(["smelt-copper-ingot", quantity]), knownRecipeIds: allKnown, experience: {} })).toThrow(/quantity/);
    }
  });

  test("recusa filas vazias, grandes demais ou malformadas", () => {
    const request = { knownRecipeIds: allKnown, experience: {} };
    expect(() => planCraftingQueue(content, { ...request, queue: [] })).toThrow(/queue/);
    const tooMany = Array.from({ length: content.rules.maxQueueEntries + 1 }, () => ({ recipeId: "saw-pine-plank", quantity: 1 }));
    expect(() => planCraftingQueue(content, { ...request, queue: tooMany })).toThrow(/entradas/);
    expect(() => planCraftingQueue(content, { ...request, queue: tooMany.slice(0, content.rules.maxQueueEntries) })).not.toThrow();
    expect(() => planCraftingQueue(content, { ...request, queue: [null as unknown as CraftingQueueEntry] })).toThrow(/queue\[0\]/);
    expect(() => planCraftingQueue(content, { ...request, queue: [{ recipeId: 7 as unknown as string, quantity: 1 }] })).toThrow(/recipeId/);
  });

  test("não altera as entradas", () => {
    const request = deepFreeze({ queue: entries(["saw-pine-plank", 2]), knownRecipeIds: [...allKnown], experience: { carpentry: 5n } });
    const before = structuredClone(request);
    const plan = planCraftingQueue(content, request);
    expect(request).toEqual(before);
    expect(plan.queue[0]).not.toBe(request.queue[0]);
  });
});

describe("fabricação", () => {
  test("o checkpoint inicial é JSON, com a fila fixa, XP das profissões citadas e a posição inicial", () => {
    const { checkpoint, plan } = startCrafting(starterQueue, { experience: { carpentry: 123n, mining: 9n } });
    expect(viaJson(checkpoint)).toEqual(checkpoint);
    expect(checkpoint).toMatchObject({
      schemaVersion: 1, activityVersion: content.version, kind: "crafting", processedMs: 0, unitStartedAtMs: 0,
      position: { entryIndex: 0, unitIndex: 0 }, phase: { kind: "running" }, queue: starterQueue,
      character: { id: characterId },
    });
    expect(checkpoint.character.professions).toEqual([
      { professionId: "carpentry", experience: "123" },
      { professionId: "tailoring", experience: "0" },
      { professionId: "jewelcrafting", experience: "0" },
      { professionId: "alchemy", experience: "0" },
    ]);
    expect(plan.reservation.gold).toBe(110n);
    expect(() => startCrafting(entries(["smelt-iron-ingot", 1]))).toThrow(/receita desconhecida/);
  });

  test("só consome os insumos quando a unidade termina e o corte é exclusivo", () => {
    const { checkpoint, plan } = startCrafting(entries(["smelt-copper-ingot", 3]));
    const at = (untilMs: number) => advanceCraftingActivity(checkpoint, content, { untilMs, closing: false });
    for (const untilMs of [1, 19_999, 20_000]) {
      const batch = at(untilMs);
      expect(batch.units, `${untilMs}`).toBe(0);
      expect(batch.consumed).toEqual({ stacks: [], gold: 0n });
      expect(batch.produced).toEqual([]);
      expect(batch.reserved).toEqual(plan.reservation);
    }
    const batch = at(20_001);
    expect(batch).toMatchObject({ units: 1, endedAtMs: null });
    expect(batch.consumed).toEqual({ stacks: [{ itemId: "copper-ore", quantity: 3n }], gold: 0n });
    expect(batch.produced).toEqual([{ itemId: "copper-ingot", quantity: 1n }]);
    expect(batch.reserved).toEqual({ stacks: [{ itemId: "copper-ore", quantity: 6n }], gold: 0n });
    expect(batch.progress).toEqual([{ professionId: "blacksmithing", experience: 5n, levelBefore: 1, level: 1 }]);
    expect(batch.checkpoint).toMatchObject({ position: { entryIndex: 0, unitIndex: 1 }, unitStartedAtMs: 20_000, processedMs: 20_001 });
  });

  test("o cancelamento no meio de uma unidade devolve os insumos dela e das não iniciadas, sem produto parcial", () => {
    const { checkpoint, plan } = startCrafting(entries(["cast-copper-ring", 3]));
    // A primeira unidade termina em 45 s e a segunda estaria na metade em 67,5 s.
    const batch = advanceCraftingActivity(checkpoint, content, { untilMs: 67_500, closing: true });
    expect(batch).toMatchObject({ units: 1, endedAtMs: 67_500, endReason: "closed" });
    expect(batch.consumed).toEqual({ stacks: [{ itemId: "copper-ingot", quantity: 2n }], gold: 10n });
    expect(batch.producedEquipment).toEqual([{ definitionId: "copper-ring", rarity: "common" }]);
    expect(batch.produced).toEqual([]);
    expect(batch.reserved).toEqual({ stacks: [{ itemId: "copper-ingot", quantity: 4n }], gold: 20n });
    expect(batch.checkpoint.phase).toEqual({ kind: "ended", atMs: 67_500, reason: "closed" });
    expect(remainingCraftingReservation(batch.checkpoint, content)).toEqual(batch.reserved);
    // Consumido mais devolvido é exatamente o que foi reservado.
    expect(addReservations(batch.consumed, batch.reserved)).toEqual(addReservations(plan.reservation));
    expect(() => advanceCraftingActivity(batch.checkpoint, content, { untilMs: 100_000, closing: false })).toThrow(/atividade encerrada/);
  });

  test("a unidade que termina exatamente no encerramento conta; o corte intermediário a deixa para o lote seguinte", () => {
    const { checkpoint } = startCrafting(entries(["cast-copper-ring", 2]));
    const closing = advanceCraftingActivity(checkpoint, content, { untilMs: 45_000, closing: true });
    expect(closing).toMatchObject({ units: 1, endedAtMs: 45_000, endReason: "closed" });
    expect(closing.producedEquipment).toEqual([{ definitionId: "copper-ring", rarity: "common" }]);
    expect(closing.consumed).toEqual({ stacks: [{ itemId: "copper-ingot", quantity: 2n }], gold: 10n });
    expect(closing.reserved).toEqual({ stacks: [{ itemId: "copper-ingot", quantity: 2n }], gold: 10n });
    const intermediate = advanceCraftingActivity(checkpoint, content, { untilMs: 45_000, closing: false });
    expect(intermediate).toMatchObject({ units: 0, endedAtMs: null });
    // Contínuo e segmentado coincidem: o evento no corte vai para o lote que encerra.
    const segmented = advanceCraftingActivity(intermediate.checkpoint, content, { untilMs: 45_000, closing: true });
    expect(segmented).toMatchObject({ units: 1, endedAtMs: 45_000, endReason: "closed" });
    expect(segmented.checkpoint).toEqual(closing.checkpoint);
    expect(segmented.reserved).toEqual(closing.reserved);
  });

  test("cancelar antes da primeira conclusão devolve tudo", () => {
    const { checkpoint, plan } = startCrafting(entries(["cast-copper-ring", 2]));
    for (const untilMs of [0, 1, 44_999]) {
      const batch = advanceCraftingActivity(checkpoint, content, { untilMs, closing: true });
      expect(batch.units, `${untilMs}`).toBe(0);
      expect(batch.consumed).toEqual({ stacks: [], gold: 0n });
      expect(batch.producedEquipment).toEqual([]);
      expect(batch.reserved).toEqual(plan.reservation);
      expect(batch).toMatchObject({ endedAtMs: untilMs, endReason: "closed" });
    }
  });

  test("a fila termina quando a última unidade conclui, sem reserva remanescente", () => {
    const { checkpoint } = startCrafting(entries(["saw-pine-plank", 2], ["weave-linen-cloth", 1]));
    const batch = advanceCraftingActivity(checkpoint, content, { untilMs: 3_600_000, closing: false });
    expect(batch).toMatchObject({ units: 3, endedAtMs: 65_000, endReason: "completed" });
    expect(batch.checkpoint).toMatchObject({ processedMs: 65_000, unitStartedAtMs: 65_000, position: { entryIndex: 2, unitIndex: 0 } });
    expect(batch.checkpoint.phase).toEqual({ kind: "ended", atMs: 65_000, reason: "completed" });
    expect(batch.reserved).toEqual({ stacks: [], gold: 0n });
    expect(batch.completed).toEqual([{ recipeId: "saw-pine-plank", units: 2 }, { recipeId: "weave-linen-cloth", units: 1 }]);
    expect(batch.produced).toEqual([{ itemId: "linen-cloth", quantity: 1n }, { itemId: "pine-plank", quantity: 2n }]);
    expect(remainingCraftingReservation(batch.checkpoint, content)).toEqual({ stacks: [], gold: 0n });
  });

  test("uma fila de exatamente 12 horas conclui por inteiro quando o corte alcança o prazo", () => {
    const { checkpoint } = startCrafting(entries(["smelt-copper-ingot", 2_160]));
    const early = advanceCraftingActivity(checkpoint, content, { untilMs: limit - 1, closing: false });
    expect(early).toMatchObject({ units: 2_159, endedAtMs: null });
    const rest = advanceCraftingActivity(early.checkpoint, content, { untilMs: limit, closing: false });
    expect(rest).toMatchObject({ units: 1, endedAtMs: limit, endReason: "completed" });
    const beyond = advanceCraftingActivity(checkpoint, content, { untilMs: limit * 2, closing: false });
    expect(beyond).toMatchObject({ units: 2_160, endedAtMs: limit, endReason: "completed" });
    expect(beyond.consumed.stacks).toEqual([{ itemId: "copper-ore", quantity: 6_480n }]);
    expect(beyond.reserved).toEqual({ stacks: [], gold: 0n });
  });

  test("fila com várias receitas e profissões produz stacks, equipamentos com raridade fixa e XP por profissão", () => {
    const { checkpoint, plan } = startCrafting(equipmentQueue, { known: allKnown, experience: veteranExperience });
    const [batch] = runCrafting(checkpoint, [plan.durationMs + 1], false);
    expect(batch).toMatchObject({ units: 7, endedAtMs: plan.durationMs, endReason: "completed" });
    expect(batch?.producedEquipment).toEqual([
      { definitionId: "iron-greaves", rarity: "uncommon" },
      { definitionId: "iron-greaves", rarity: "uncommon" },
      { definitionId: "wooden-shield", rarity: "common" },
      { definitionId: "hunter-bow", rarity: "uncommon" },
      { definitionId: "leather-boots", rarity: "common" },
      { definitionId: "boar-tusk-pendant", rarity: "uncommon" },
      { definitionId: "linen-sandals", rarity: "common" },
    ]);
    expect(batch?.produced).toEqual([]);
    expect(batch && addReservations(batch.consumed)).toEqual(addReservations(plan.reservation));
    expect(batch?.progress.map(({ professionId, experience }) => [professionId, experience])).toEqual([
      ["blacksmithing", 60n], ["carpentry", 70n], ["tailoring", 40n], ["jewelcrafting", 28n],
    ]);
    // A mesma XP e o mesmo conteúdo valem para qualquer fabricante: o XP é individual, não da conta.
    const novice = startCrafting(entries(["saw-pine-plank", 1]), { experience: { carpentry: 0n } });
    const other = startCrafting(entries(["saw-pine-plank", 1]), { experience: { carpentry: xpFor(9) } });
    const first = advanceCraftingActivity(novice.checkpoint, content, { untilMs: 60_000, closing: false });
    const second = advanceCraftingActivity(other.checkpoint, content, { untilMs: 60_000, closing: false });
    expect(first.progress[0]).toMatchObject({ experience: 5n, levelBefore: 1 });
    expect(second.progress[0]).toMatchObject({ experience: 5n, levelBefore: 9 });
  });

  test("várias subidas de nível em um lote são informadas com o nível final", () => {
    const { checkpoint } = startCrafting(entries(["smelt-copper-ingot", 720]));
    const batch = advanceCraftingActivity(checkpoint, content, { untilMs: 720 * 20_000 + 1, closing: false });
    // 720 × 5 XP = 3.600 XP.
    expect(batch.progress).toEqual([{
      professionId: "blacksmithing", experience: 3_600n, levelBefore: 1, level: professionLevelForExperience(3_600n, curve),
    }]);
    expect(batch.progress[0]?.level).toBeGreaterThan(8);
    expect(batch.checkpoint.character.professions).toEqual([{ professionId: "blacksmithing", experience: "3600" }]);
    expect(unlockedRecipeIds(content, "blacksmithing", batch.progress[0]?.levelBefore ?? 1, batch.progress[0]?.level ?? 1)).toEqual([
      "smelt-iron-ingot", "forge-iron-greaves",
    ]);
  });

  test("consumido e reservado somam sempre a reserva inicial em qualquer corte, inclusive cancelando", () => {
    const { checkpoint, plan } = startCrafting(starterQueue);
    const reservation = addReservations(plan.reservation);
    for (const label of [1, 2, 3]) {
      const cutsMs = arbitraryCuts(label, 12, starterQueueMs);
      const batches = runCrafting(checkpoint, cutsMs, false);
      let consumedSoFar: ProfessionReservation[] = [];
      for (const batch of batches) {
        consumedSoFar = [...consumedSoFar, batch.consumed];
        expect(addReservations(...consumedSoFar, batch.reserved), `#${label}`).toEqual(reservation);
        expect(batch.reserved).toEqual(remainingCraftingReservation(batch.checkpoint, content));
      }
      const canceled = runCrafting(checkpoint, [...cutsMs, starterQueueMs - 1], true);
      expect(craftingSummary(canceled).endReason).toBe("closed");
      expect(addReservations(...canceled.map(({ consumed }) => consumed), canceled.at(-1)?.reserved ?? { stacks: [], gold: 0n })).toEqual(reservation);
    }
  });

  test("execução contínua e segmentada em cortes arbitrários são equivalentes", () => {
    const scenarios: { queue: CraftingQueueEntry[]; options: CraftingOptions; total: number }[] = [
      { queue: starterQueue, options: {}, total: starterQueueMs },
      { queue: equipmentQueue, options: { known: allKnown, experience: veteranExperience }, total: 90_000 * 2 + 80_000 + 120_000 + 70_000 + 90_000 + 60_000 },
      { queue: entries(["smelt-copper-ingot", 2_160]), options: {}, total: limit },
    ];
    for (const { queue, options, total } of scenarios) {
      const { checkpoint } = startCrafting(queue, options);
      for (const closing of [false, true]) {
        for (const final of closing ? [Math.floor(total / 2) + 13, total] : [total + 1_000]) {
          const continuous = craftingSummary(runCrafting(checkpoint, [final], closing));
          for (const label of [1, 2, 3, 4, 5]) {
            const cutsMs = [...arbitraryCuts(label, 9 + label, Math.min(final, total)), final];
            const segmented = craftingSummary(runCrafting(checkpoint, cutsMs, closing));
            expect(segmented, `${queue.length} entradas #${label} closing=${closing} final=${final}`).toEqual(continuous);
          }
        }
      }
    }
  });

  test("cortes que coincidem com conclusões não perdem nem duplicam unidades", () => {
    const { checkpoint } = startCrafting(entries(["saw-pine-plank", 4]));
    const batches = runCrafting(checkpoint, [20_000, 40_000, 60_000, 80_000, 80_001], false);
    expect(batches.map(({ units }) => units)).toEqual([0, 1, 1, 1, 1]);
    expect(batches.at(-1)).toMatchObject({ endedAtMs: 80_000, endReason: "completed" });
    expect(craftingSummary(batches).produced).toEqual({ "pine-plank": 4n });
  });

  test("não altera as entradas e o checkpoint sobrevive à ida e volta por JSON", () => {
    const { checkpoint } = startCrafting(starterQueue);
    const frozen = deepFreeze(structuredClone(checkpoint));
    const before = structuredClone(frozen);
    const beforeContent = structuredClone(content);
    const direct = advanceCraftingActivity(frozen, content, { untilMs: 600_000, closing: false });
    const stored = advanceCraftingActivity(viaJson(frozen), content, { untilMs: 600_000, closing: false });
    expect(frozen).toEqual(before);
    expect(content).toEqual(beforeContent);
    expect(direct).toEqual(stored);
    expect(viaJson(direct.checkpoint)).toEqual(direct.checkpoint);
    expect(direct.checkpoint.queue).not.toBe(frozen.queue);
    expect(remainingCraftingReservation(frozen, content)).toEqual(planCraftingQueue(content, {
      queue: starterQueue, knownRecipeIds: allKnown, experience: {},
    }).reservation);
    expect(frozen).toEqual(before);
  });

  test("recusa checkpoints incompatíveis ou adulterados", () => {
    const { checkpoint } = startCrafting(entries(["saw-pine-plank", 4]));
    const running = advanceCraftingActivity(checkpoint, content, { untilMs: 30_000, closing: false }).checkpoint;
    const advance = (value: unknown) => advanceCraftingActivity(value, content, { untilMs: 60_000, closing: false });
    expect(() => advance({ ...running, schemaVersion: 2 })).toThrow(/versão incompatível/);
    expect(() => advance({ ...running, activityVersion: "professions-0.0.0" })).toThrow(/versão incompatível/);
    expect(() => advance({ ...running, kind: "gathering" })).toThrow(/checkpoint\.kind/);
    expect(() => advance({ ...running, queue: [] })).toThrow(/queue/);
    expect(() => advance({ ...running, queue: [{ recipeId: "inexistente", quantity: 1 }] })).toThrow(/receita inexistente/);
    expect(() => advance({ ...running, queue: [{ recipeId: "smelt-copper-ingot", quantity: 2_161 }] })).toThrow(/duração total acima do limite/);
    expect(() => advance({ ...running, position: { entryIndex: 0, unitIndex: 4 } })).toThrow(/unidade fora da entrada/);
    expect(() => advance({ ...running, position: { entryIndex: 1, unitIndex: 0 } })).toThrow(/posição incompatível/);
    expect(() => advance({ ...running, unitStartedAtMs: 1 })).toThrow(/início da unidade/);
    expect(() => advance({ ...running, character: { ...running.character, professions: [] } })).toThrow(/XP ausente/);
    expect(() => advance({
      ...running,
      character: { ...running.character, professions: [...running.character.professions, ...running.character.professions] },
    })).toThrow(/profissão repetida/);
    expect(() => advance({ ...running, character: { ...running.character, professions: [{ professionId: "carpentry", experience: -1 }] } })).toThrow(/string decimal canônica/);
    expect(() => advance({ ...running, phase: { kind: "ended", atMs: 30_000, reason: "deadline" } })).toThrow(/motivo incompatível/);
    expect(() => advance({ ...running, phase: { kind: "paused" } })).toThrow(/fase desconhecida/);
    expect(() => advance(undefined)).toThrow(/checkpoint/);
  });

  test("exige intervalo não vazio sem encerramento e cortes crescentes", () => {
    const { checkpoint } = startCrafting(entries(["saw-pine-plank", 4]));
    const { checkpoint: moved } = advanceCraftingActivity(checkpoint, content, { untilMs: 30_000, closing: false });
    expect(() => advanceCraftingActivity(moved, content, { untilMs: 30_000, closing: false })).toThrow(/intervalo vazio/);
    expect(() => advanceCraftingActivity(moved, content, { untilMs: 29_999, closing: true })).toThrow(/untilMs/);
    expect(advanceCraftingActivity(moved, content, { untilMs: 30_000, closing: true })).toMatchObject({ units: 0, endReason: "closed" });
  });
});

describe("conteúdo injetado", () => {
  test("o motor funciona com conteúdo alternativo, sem importar o catálogo de produção", () => {
    const tiny: ProfessionContent = {
      ...content,
      version: "professions-test",
      rules: { activityLimitMs: 10_000, maxQueueEntries: 2 },
      gatheringNodes: [{ ...content.gatheringNodes[0] ?? failMissing(), cycleMs: 2_000 }],
      recipes: [{ ...content.recipes[0] ?? failMissing(), durationMs: 3_000 }],
    };
    const gathering = startGatheringActivity(tiny, { character: { id: characterId, experience: 0n }, nodeId: copperVein, seed });
    expect(advanceGatheringActivity(gathering, tiny, { untilMs: 100_000, closing: false })).toMatchObject({ cycles: 5, endReason: "deadline" });
    expect(() => advanceGatheringActivity(gathering, content, { untilMs: 100_000, closing: false })).toThrow(/versão incompatível/);
    const recipeId = tiny.recipes[0]?.id ?? failMissing();
    const { checkpoint } = startCraftingActivity(tiny, { character: { id: characterId }, queue: entries([recipeId, 3]), knownRecipeIds: [recipeId], experience: {} });
    expect(advanceCraftingActivity(checkpoint, tiny, { untilMs: 100_000, closing: false })).toMatchObject({ units: 3, endedAtMs: 9_000 });
    expect(() => startCraftingActivity(tiny, { character: { id: characterId }, queue: entries([recipeId, 4]), knownRecipeIds: [recipeId], experience: {} })).toThrow(/duração total/);
  });
});

function failMissing(): never {
  throw new Error("Conteúdo esperado ausente.");
}
