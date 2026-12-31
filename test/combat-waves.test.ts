import { describe, expect, test } from "vitest";
import {
  classGearContent,
  classGearRules,
  waveCombatRules,
} from "../packages/game-content/src/index.js";
import {
  advanceCombat,
  calculateCharacterStats,
  resumeCombat,
  simulate,
} from "../packages/game-engine/src/index.js";
import type {
  CombatAdvanceResult,
  CombatContent,
  CombatTraceEvent,
  GameRules,
  MonsterSnapshot,
  PveSoloInput,
  RankedSkillLoadout,
  SimulationResult,
  WavePlan,
} from "../packages/game-types/src/index.js";

const noPoints = { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 };
const noSkills: RankedSkillLoadout = { actions: [], passives: [] };

function player(
  classId: "warrior" | "mage" | "cleric", weaponId: string, build = noSkills,
): PveSoloInput["players"][number] {
  const definition = classGearContent.characters.find(({ id }) => id === classId);
  if (definition === undefined) throw new Error("Classe ausente.");
  const stats = calculateCharacterStats(
    { definition, level: 10, allocated: { ...noPoints, vitality: 18 } }, classGearRules,
  );
  return {
    kind: "character", id: "hero", classId, level: 10, position: "front",
    primaryStats: stats.primaryStats, secondaryStats: stats.secondaryStats,
    resources: { hp: stats.secondaryStats.maxHp, mp: stats.secondaryStats.maxMp },
    build: { weaponId, ...build },
  };
}

function wolf(index: number): MonsterSnapshot {
  const monster = classGearContent.monsters.find(({ id }) => id === "wild-wolf");
  if (monster === undefined) throw new Error("Lobo ausente.");
  return {
    kind: "monster", id: `wolf-${index}`, monsterId: monster.id, level: monster.level, position: "front",
    primaryStats: monster.primaryStats, secondaryStats: monster.secondaryStats,
    resources: { hp: monster.secondaryStats.maxHp, mp: monster.secondaryStats.maxMp }, build: monster.build,
  };
}

/** `groups` são os tamanhos das ondas; os lobos são numerados na ordem de entrada. */
function trecho(groups: readonly number[], plan: Partial<WavePlan> = {}, overrides: Partial<PveSoloInput> = {}): PveSoloInput {
  let next = 0;
  const waves = groups.map((size) => Array.from({ length: size }, () => `wolf-${++next}`));
  const [first, ...rest] = waves.flat().map((_, index) => wolf(index + 1));
  if (first === undefined) throw new Error("Trecho vazio.");
  return {
    mode: "pve-solo", versions: waveCombatRules.versions, seed: "waves", maxDurationMs: 600_000,
    players: [player("warrior", "training-sword")], enemies: [first, ...rest], consumables: [],
    waves: { waves, intervalMs: 8_000, approachMs: 2_000, maxAlive: 4, maxEngaged: 2, ...plan },
    ...overrides,
  };
}

function run(input: PveSoloInput, rules: GameRules = waveCombatRules, content: CombatContent = classGearContent) {
  const result = simulate(input, rules, content, { trace: true });
  if (result.status !== "completed") throw new Error(`${result.reason}: ${result.message}`);
  return result;
}

type Completed = Extract<SimulationResult, { status: "completed" }>;
type Presence = Extract<CombatTraceEvent, { kind: "presence" }>;

function presence(result: Completed, change: Presence["change"]) {
  return (result.trace ?? []).filter((event): event is Presence => event.kind === "presence" && event.change === change);
}

const times = (events: readonly Presence[]) => events.map(({ atMs, combatantId }) => [combatantId, atMs]);

function knockoutAt(result: Completed, id: string): number {
  const event = (result.trace ?? []).find((entry) => entry.kind === "knockout" && entry.combatantId === id);
  if (event === undefined) throw new Error(`Sem queda de ${id}.`);
  return event.atMs;
}

function finished(result: CombatAdvanceResult) {
  if (result.status !== "completed") throw new Error(`Esperado fim, recebido ${result.status}.`);
  return result;
}

describe("ondas: surgimento, chegada e vagas", () => {
  test("a primeira onda surge em zero, chega após a aproximação e engaja até maxEngaged", () => {
    const result = run(trecho([3, 1], { maxAlive: 4, maxEngaged: 2 }));
    expect(times(presence(result, "spawn").slice(0, 3))).toEqual([["wolf-1", 0], ["wolf-2", 0], ["wolf-3", 0]]);
    expect(times(presence(result, "arrive").slice(0, 3))).toEqual([["wolf-1", 2_000], ["wolf-2", 2_000], ["wolf-3", 2_000]]);
    expect(times(presence(result, "engage").slice(0, 2))).toEqual([["wolf-1", 2_000], ["wolf-2", 2_000]]);
    expect(result.defeated).toEqual(["wolf-1", "wolf-2", "wolf-3", "wolf-4"]);
    expect(result.outcome).toEqual({ kind: "victory", winner: "players" });
  });

  test("a onda seguinte surge no intervalo quando o campo não foi limpo", () => {
    const result = run(trecho([2, 1], { intervalMs: 3_000 }));
    expect(presence(result, "spawn")[2]).toMatchObject({ combatantId: "wolf-3", atMs: 3_000, wave: 1 });
  });

  test("o campo limpo antecipa a onda seguinte e substitui o temporizador", () => {
    const result = run(trecho([1, 1, 1], { intervalMs: 500_000 }));
    const spawns = presence(result, "spawn");
    expect(spawns.map(({ atMs }) => atMs)).toEqual([0, knockoutAt(result, "wolf-1"), knockoutAt(result, "wolf-2")]);
    expect(presence(result, "arrive")[1]?.atMs).toBe(knockoutAt(result, "wolf-1") + 2_000);
  });

  test("o temporizador disparado com a onda retida não fica no checkpoint", () => {
    const input = trecho([2, 2], { intervalMs: 100, maxAlive: 2 });
    const step = advanceCombat(input, waveCombatRules, classGearContent, 1_000);
    if (step.status !== "in-progress") throw new Error("Esperado checkpoint.");
    expect(step.checkpoint.waves).toEqual({ spawnTimesMs: [0], timerSequence: null, defeated: [] });
    expect(resumeCombat(JSON.parse(JSON.stringify(step.checkpoint)), waveCombatRules, classGearContent))
      .toEqual(simulate(input, waveCombatRules, classGearContent));
  });

  test("uma onda que ultrapassaria maxAlive espera caber inteira", () => {
    const result = run(trecho([2, 2], { intervalMs: 100, maxAlive: 3 }));
    // Só cabe depois da primeira queda: 1 vivo + 2 da onda.
    expect(presence(result, "spawn")[2]?.atMs).toBe(knockoutAt(result, "wolf-1"));
    const held = run(trecho([2, 2], { intervalMs: 100, maxAlive: 2 }));
    expect(presence(held, "spawn")[2]?.atMs).toBe(knockoutAt(held, "wolf-2"));
  });

  test("quem espera há mais tempo ocupa a vaga aberta, na ordem da entrada", () => {
    const result = run(trecho([3, 2], { intervalMs: 100, maxAlive: 5, maxEngaged: 2 }));
    expect(times(presence(result, "engage").slice(2))).toEqual([
      ["wolf-3", knockoutAt(result, "wolf-1")],
      ["wolf-4", knockoutAt(result, "wolf-2")],
      ["wolf-5", knockoutAt(result, "wolf-3")],
    ]);
  });

  test("inimigo sem vaga não age e o engajado começa a contar o ataque ao engajar", () => {
    const result = run(trecho([3], { maxEngaged: 1 }));
    const attacks = (result.trace ?? []).filter((event) => event.kind === "basic-attack" && event.attackerId !== "hero");
    const engaged = new Map(presence(result, "engage").map(({ combatantId, atMs }) => [combatantId, atMs]));
    const weapon = classGearContent.weapons.find(({ id }) => id === wolf(1).build.weaponId);
    for (const event of attacks) {
      if (event.kind !== "basic-attack") continue;
      expect(event.atMs).toBeGreaterThan(engaged.get(event.attackerId) ?? Number.POSITIVE_INFINITY);
      expect(event.atMs - (engaged.get(event.attackerId) ?? 0)).toBeGreaterThanOrEqual(
        Math.floor((weapon?.baseAttackIntervalMs ?? 0) / 2),
      );
    }
  });
});

describe("ondas: alvos e habilidades", () => {
  const fireball = (actions: readonly string[]): RankedSkillLoadout => ({
    actions: actions.map((skillId) => ({ skillId, rank: 1, condition: { kind: "always" } })), passives: [],
  });

  test("ninguém é alvo antes de chegar, e a janela pronta age na chegada", () => {
    const result = run(trecho([1, 1], {
      intervalMs: 500_000, approachMs: 5_000,
    }, { players: [player("mage", "apprentice-staff", fireball(["fireball"]))] }));
    const firstAction = (result.trace ?? []).find((event) => event.kind === "skill");
    expect(firstAction).toMatchObject({ stage: "start", atMs: 5_000, targetId: "wolf-1" });
    const arrived = new Map(presence(result, "arrive").map(({ combatantId, atMs }) => [combatantId, atMs]));
    for (const event of result.trace ?? []) {
      const target = event.kind === "basic-attack" || event.kind === "skill-damage" || event.kind === "skill" ? event.targetId : "hero";
      if (target !== "hero") expect(event.atMs).toBeGreaterThanOrEqual(arrived.get(target) ?? Number.POSITIVE_INFINITY);
    }
    // O segundo lobo recebe o golpe no instante exato em que chega.
    const second = arrived.get("wolf-2") ?? 0;
    expect((result.trace ?? []).some((event) => (event.kind === "basic-attack" || event.kind === "skill")
      && event.atMs === second && event.targetId === "wolf-2")).toBe(true);
  });

  test("sem alvo não há habilidade ofensiva, mana nem sorteio", () => {
    const input = trecho([1], { approachMs: 60_000 }, {
      maxDurationMs: 30_000, players: [player("mage", "apprentice-staff", fireball(["fireball"]))],
    });
    const step = advanceCombat(input, waveCombatRules, classGearContent, 20_000, { trace: true });
    if (step.status !== "in-progress") throw new Error("Esperado combate em andamento.");
    const start = advanceCombat(input, waveCombatRules, classGearContent, 0);
    if (start.status !== "in-progress") throw new Error("Esperado combate em andamento.");
    expect(step.checkpoint.random).toEqual(start.checkpoint.random);
    const hero = step.checkpoint.combatants.find(({ combatantId }) => combatantId === "hero");
    expect(hero).toMatchObject({ waitingForTarget: true, nextActionSequence: null, metrics: { skillsCast: 0, manaSpent: "0" } });
    // Sem cadeia de eventos vazios: só a primeira janela do herói.
    expect(step.checkpoint.timeline.processedEvents).toBe(1);
  });

  test("cura segue a condição enquanto não há alvo", () => {
    const input = trecho([1], { approachMs: 20_000 }, {
      players: [(() => {
        const hero = player("cleric", "acolyte-mace", { actions: [{ skillId: "heal", rank: 1, condition: { kind: "self-hp-below", thresholdBps: 9_000 } }], passives: [] });
        return { ...hero, resources: { hp: 10, mp: hero.resources.mp } };
      })()],
    });
    const heals = (run(input).trace ?? []).filter((event) => event.kind === "heal" && event.atMs < 20_000);
    // A janela volta a cada recarga, mesmo sem inimigo em campo.
    expect(heals.length).toBeGreaterThan(1);
  });

  test("habilidade em área só alcança quem chegou", () => {
    const result = run(trecho([2, 2], { intervalMs: 100, maxAlive: 4, approachMs: 2_000 }, {
      players: [player("warrior", "training-sword", fireball(["whirlwind"]))],
    }));
    const arrived = new Map(presence(result, "arrive").map(({ combatantId, atMs }) => [combatantId, atMs]));
    const area = (result.trace ?? []).filter((event) => event.kind === "skill-damage" && event.attackerId === "hero");
    expect(area.length).toBeGreaterThan(0);
    for (const event of area) {
      if (event.kind === "skill-damage") expect(event.atMs).toBeGreaterThanOrEqual(arrived.get(event.targetId) ?? Number.POSITIVE_INFINITY);
    }
  });
});

describe("ondas: desfechos, versões e determinismo", () => {
  test("derrota do herói encerra com as quedas já feitas", () => {
    const hero = player("warrior", "training-sword");
    const weak = { ...hero, resources: { hp: 40, mp: 0 } };
    const result = run(trecho([1, 3, 3], { intervalMs: 1_000, maxAlive: 7, maxEngaged: 3 }, { players: [weak] }));
    expect(result.outcome).toEqual({ kind: "victory", winner: "enemies" });
    expect(result.defeated?.length).toBeLessThan(7);
  });

  test("o prazo do trecho resulta em empate, mesmo com o campo vazio", () => {
    const result = run(trecho([1], { approachMs: 60_000 }, { maxDurationMs: 30_000 }));
    expect(result).toMatchObject({ outcome: { kind: "draw" }, durationMs: 30_000, defeated: [] });
  });

  test("não altera a entrada e o trace não muda o resultado", () => {
    const input = trecho([2, 2]);
    const copy = structuredClone(input);
    const { trace, ...traced } = run(input);
    expect(simulate(input, waveCombatRules, classGearContent)).toEqual(traced);
    expect(input).toEqual(copy);
    expect(trace?.length).toBeGreaterThan(0);
  });

  test("versões anteriores do motor recusam o plano", () => {
    const input = trecho([1], {}, { versions: classGearRules.versions });
    expect(simulate(input, classGearRules, classGearContent)).toMatchObject({ status: "technical-failure", reason: "incompatible-versions" });
    expect(advanceCombat(input, classGearRules, classGearContent, 100)).toMatchObject({ reason: "incompatible-versions" });
  });

  test("sem plano, o motor de ondas repete o resultado anterior", () => {
    const { waves: _, ...plain } = trecho([3]);
    const previous = run({ ...plain, versions: classGearRules.versions }, classGearRules);
    const current = run(plain);
    expect(current).toEqual({ ...previous, versions: waveCombatRules.versions });
    expect(current).not.toHaveProperty("defeated");
  });

  test.each<[string, Partial<WavePlan>]>([
    ["onda vazia", { waves: [["wolf-1", "wolf-2"], []] }],
    ["inimigo repetido", { waves: [["wolf-1", "wolf-1"]] }],
    ["inimigo ausente", { waves: [["wolf-1"]] }],
    ["onda maior que maxAlive", { maxAlive: 1 }],
    ["sem vaga de ataque", { maxEngaged: 0 }],
    ["intervalo zero", { intervalMs: 0 }],
  ])("recusa plano inválido: %s", (_, plan) => {
    expect(simulate(trecho([2], plan), waveCombatRules, classGearContent)).toMatchObject({ reason: "invalid-input" });
  });
});

describe("ondas: checkpoint e segmentação", () => {
  const input = trecho([2, 2, 2], { intervalMs: 3_000, maxAlive: 3, maxEngaged: 2 }, {
    players: [player("cleric", "acolyte-mace", {
      actions: [
        { skillId: "heal", rank: 1, condition: { kind: "self-hp-below", thresholdBps: 8_000 } },
        { skillId: "holy-judgment", rank: 1, condition: { kind: "always" } },
      ],
      passives: [],
    })],
    continuity: null,
  });
  const whole = run(input);
  const instants = [...new Set((whole.trace ?? []).map(({ atMs }) => atMs))];
  const cuts = [...new Set([0, 1, ...instants.flatMap((atMs) => [atMs - 1, atMs, atMs + 1]), 2_000, 3_000])]
    .filter((atMs) => atMs >= 0 && atMs < whole.durationMs).sort((a, b) => a - b);

  function resume(checkpoint: unknown, untilMs?: number) {
    return resumeCombat(JSON.parse(JSON.stringify(checkpoint)), waveCombatRules, classGearContent, untilMs, { trace: true });
  }

  test("retomar em qualquer corte, inclusive nos instantes de surgir, chegar e cair, dá o mesmo resultado", () => {
    for (const cut of cuts) {
      const first = advanceCombat(input, waveCombatRules, classGearContent, cut, { trace: true });
      if (first.status !== "in-progress") throw new Error(`Encerrado no corte ${cut}.`);
      const second = finished(resume(first.checkpoint));
      expect({ ...second, trace: [...(first.trace ?? []), ...(second.trace ?? [])] }, `corte ${cut}`).toEqual(whole);
    }
  });

  test("muitos segmentos encadeados repetem o checkpoint e o resultado", () => {
    let step: CombatAdvanceResult = advanceCombat(input, waveCombatRules, classGearContent, 0, { trace: true });
    const trace: CombatTraceEvent[] = [];
    for (const cut of [...cuts.slice(1), undefined]) {
      if (step.status !== "in-progress") break;
      trace.push(...(step.trace ?? []));
      if (cut !== undefined) {
        const direct = advanceCombat(input, waveCombatRules, classGearContent, cut);
        const next: CombatAdvanceResult = resume(step.checkpoint, cut);
        if (next.status === "in-progress" && direct.status === "in-progress") expect(next.checkpoint).toEqual(direct.checkpoint);
        step = next;
      } else step = resume(step.checkpoint);
    }
    const last = finished(step);
    trace.push(...(last.trace ?? []));
    expect({ ...last, trace }).toEqual(whole);
  });

  test("recusa checkpoint adulterado", () => {
    const cut = (presence(whole, "spawn")[2]?.atMs ?? 0) + 1;
    const step = advanceCombat(input, waveCombatRules, classGearContent, cut);
    if (step.status !== "in-progress") throw new Error("Esperado checkpoint.");
    interface Entry { arriveSequence?: number; hp: number; waitingForTarget?: true }
    interface Tampered {
      waves?: { spawnTimesMs: number[]; defeated: string[]; timerSequence: number | null };
      combatants: Entry[];
      initialInput: { waves: { approachMs: number } };
      timeline: { pending: unknown[] };
    }
    const tamper = (change: (checkpoint: Tampered) => void) => {
      const copy = JSON.parse(JSON.stringify(step.checkpoint));
      change(copy);
      return resumeCombat(copy, waveCombatRules, classGearContent);
    };
    const invalid = { status: "technical-failure", reason: "invalid-input" };
    const approaching = (checkpoint: Tampered) => {
      const entry = checkpoint.combatants.find(({ arriveSequence }) => arriveSequence !== undefined);
      if (entry === undefined) throw new Error("Nenhum inimigo se aproximando.");
      return entry;
    };
    const saved = (checkpoint: Tampered) => {
      if (checkpoint.waves === undefined) throw new Error("Checkpoint sem ondas.");
      return checkpoint.waves;
    };
    const first = (checkpoint: Tampered) => {
      const [entry] = checkpoint.combatants;
      if (entry === undefined) throw new Error("Checkpoint sem combatentes.");
      return entry;
    };
    expect(tamper(() => {}).status).toBe("completed");
    expect(tamper((c) => { delete c.waves; })).toMatchObject(invalid);
    expect(tamper((c) => { saved(c).spawnTimesMs.pop(); })).toMatchObject(invalid);
    expect(tamper((c) => { saved(c).spawnTimesMs[1] = (saved(c).spawnTimesMs[1] ?? 0) + 1; })).toMatchObject(invalid);
    expect(tamper((c) => { saved(c).defeated.push("wolf-1"); })).toMatchObject(invalid);
    expect(tamper((c) => { saved(c).timerSequence = 0; })).toMatchObject(invalid);
    expect(tamper((c) => { delete approaching(c).arriveSequence; })).toMatchObject(invalid);
    expect(tamper((c) => { approaching(c).hp -= 1; })).toMatchObject(invalid);
    expect(tamper((c) => { first(c).waitingForTarget = true; })).toMatchObject(invalid);
    expect(tamper((c) => { c.initialInput.waves.approachMs += 1; })).toMatchObject(invalid);
    expect(tamper((c) => { c.timeline.pending.pop(); })).toMatchObject(invalid);
  });

  test("um combate sem ondas recusa dados de ondas no checkpoint", () => {
    const { waves: _, ...plain } = input;
    const step = advanceCombat(plain, waveCombatRules, classGearContent, 1);
    if (step.status !== "in-progress") throw new Error("Esperado checkpoint.");
    const copy = JSON.parse(JSON.stringify(step.checkpoint));
    copy.waves = { spawnTimesMs: [0], timerSequence: null, defeated: [] };
    expect(resumeCombat(copy, waveCombatRules, classGearContent)).toMatchObject({ reason: "invalid-input" });
  });

  test("a janela à espera de alvo passa pronta ao próximo trecho", () => {
    const later = run(trecho([1], { approachMs: 60_000 }, { maxDurationMs: 30_000, continuity: null }));
    expect(later.continuity?.nextActionMs).toBe(0);
  });

  test("recusa waves em PvP", () => {
    const [hero] = input.players;
    const trio = [hero, { ...hero, id: "b", classId: "mage" as const }, { ...hero, id: "c", classId: "warrior" as const }] as const;
    const foes = trio.map((entry) => ({ ...entry, id: `foe-${entry.id}` }));
    expect(simulate({
      mode: "pvp-trio", versions: waveCombatRules.versions, seed: "s", maxDurationMs: 1_000, attackers: trio,
      defenders: foes as unknown as typeof trio, waves: input.waves,
    } as never, waveCombatRules, classGearContent)).toMatchObject({ reason: "invalid-input" });
  });
});
