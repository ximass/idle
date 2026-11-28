import { describe, expect, expectTypeOf, test } from "vitest";
import {
  cancelTimelineEvent,
  createTimeline,
  resolveElimination,
  restoreTimeline,
  scheduleTimelineEvent,
  takeNextTimelineBatch,
} from "../packages/game-engine/src/index.js";
import type {
  ScheduledEvent,
  TimelinePayload,
  TimelineSnapshot,
} from "../packages/game-types/src/index.js";

const limits = { maxEvents: 20, maxEventsPerInstant: 5 };

function readText(value: unknown): string {
  if (typeof value !== "string") throw new TypeError("payload inválido");
  return value;
}

function reload(timeline: TimelineSnapshot<string>): TimelineSnapshot<string> {
  const serialized: unknown = JSON.parse(JSON.stringify(timeline));
  return restoreTimeline(serialized, readText);
}

function advance(timeline: TimelineSnapshot<string>, cutoff: number) {
  const events: ScheduledEvent<string>[] = [];
  let current = timeline;
  while (true) {
    const step = takeNextTimelineBatch(current, cutoff);
    if (step.status === "cutoff") return { timeline: step.timeline, events };
    if (step.status === "event-limit") throw new Error("Limite inesperado na fixture.");
    current = step.timeline;
    events.push(...step.events);
    if (step.events.some(({ payload }) => payload === "trigger")) {
      current = scheduleTimelineEvent(current, current.nowMs, "reaction").timeline;
    }
  }
}

describe("fila e relógio virtual", () => {
  test("ordena pelo instante e usa sequência estável dentro do lote", () => {
    const empty = createTimeline<string>(limits);
    const late = scheduleTimelineEvent(empty, 100, "late");
    const first = scheduleTimelineEvent(late.timeline, 10, "first");
    const second = scheduleTimelineEvent(first.timeline, 10, "second");
    Object.freeze(second.timeline.pending);
    Object.freeze(second.timeline);

    expect(empty.pending).toEqual([]);
    expect(
      advance(second.timeline, 101).events.map(({ atMs, sequence }) => [atMs, sequence]),
    ).toEqual([
      [10, 1],
      [10, 2],
      [100, 0],
    ]);
    expect(second.timeline.pending.map(({ payload }) => payload)).toEqual([
      "first",
      "second",
      "late",
    ]);
  });

  test("mantém os eventos no corte, inclusive no instante zero", () => {
    const pending = scheduleTimelineEvent(createTimeline<string>(limits), 0, "start").timeline;
    expect(takeNextTimelineBatch(pending, 0)).toEqual({
      status: "cutoff",
      timeline: pending,
    });

    const next = advance(pending, 1);
    expect(next.events.map(({ payload }) => payload)).toEqual(["start"]);
    expect(advance(next.timeline, 1).events).toEqual([]);
    expect(advance(next.timeline, 100).timeline.nowMs).toBe(100);
  });

  test("produz os mesmos eventos e checkpoint em avanço contínuo e segmentado", () => {
    let initial = createTimeline<string>(limits);
    for (const [time, payload] of [
      [5, "first"],
      [20, "trigger"],
      [20, "same-time"],
      [40, "last"],
    ] as const) {
      initial = scheduleTimelineEvent(initial, time, payload).timeline;
    }
    const full = advance(initial, 41);
    const events: ScheduledEvent<string>[] = [];
    let current = initial;
    for (const cutoff of [0, 5, 7, 20, 20, 21, 40, 41]) {
      const step = advance(current, cutoff);
      events.push(...step.events);
      current = reload(step.timeline);
    }

    expect(events.map(({ payload }) => payload)).toEqual([
      "first",
      "trigger",
      "same-time",
      "reaction",
      "last",
    ]);
    expect({ timeline: current, events }).toEqual(full);
  });

  test("cancela por sequência e atribui uma nova sequência ao reagendar a ação", () => {
    const old = scheduleTimelineEvent(createTimeline<string>(limits), 5, "obsolete");
    const canceled = cancelTimelineEvent(old.timeline, old.sequence);
    const replacement = scheduleTimelineEvent(reload(canceled), 5, "current");

    expect(old.timeline.pending).toHaveLength(1);
    expect(canceled.pending).toEqual([]);
    expect(replacement.sequence).toBeGreaterThan(old.sequence);
    expect(cancelTimelineEvent(replacement.timeline, old.sequence)).toBe(replacement.timeline);

    const next = advance(replacement.timeline, 6);
    expect(next.events.map(({ payload }) => payload)).toEqual(["current"]);
    expect(cancelTimelineEvent(next.timeline, replacement.sequence)).toBe(next.timeline);
  });

  test("valida tempos, limites e sequência na fronteira", () => {
    const empty = createTimeline<string>(limits);
    const current = advance(empty, 10).timeline;
    expect(() => takeNextTimelineBatch(current, 9)).toThrow(/cutoffMs/);
    expect(() => takeNextTimelineBatch(current, 10.5)).toThrow(/cutoffMs/);
    expect(() => scheduleTimelineEvent(current, 9, "past")).toThrow(/event\.atMs/);
    expect(() => scheduleTimelineEvent(current, Number.MAX_SAFE_INTEGER, "outside")).toThrow(
      /event\.atMs/,
    );
    expect(() => cancelTimelineEvent(current, -1)).toThrow(/event\.sequence/);
    expect(() => createTimeline({ ...limits, maxEventsPerInstant: 0 })).toThrow(
      /maxEventsPerInstant/,
    );

    const lastTime = scheduleTimelineEvent(empty, Number.MAX_SAFE_INTEGER - 1, "last").timeline;
    expect(advance(lastTime, Number.MAX_SAFE_INTEGER).events.map(({ payload }) => payload)).toEqual(
      ["last"],
    );
    const exhausted = restoreTimeline(
      { ...empty, nextSequence: Number.MAX_SAFE_INTEGER },
      readText,
    );
    expect(() => scheduleTimelineEvent(exhausted, 1, "outside")).toThrow(/sequência esgotada/);
  });
});

describe("checkpoints e orçamento de eventos", () => {
  test("rejeita payloads que seriam omitidos, alterados ou recusados por JSON", () => {
    expectTypeOf<undefined>().not.toExtend<TimelinePayload>();
    const initial = createTimeline(limits);
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    const accessor = {
      get value(): string {
        throw new Error("O validador deve inspecionar o descritor.");
      },
    };
    const invalidPayloads = [
      undefined,
      { value: undefined },
      [undefined],
      Array(1),
      Number.NaN,
      Number.POSITIVE_INFINITY,
      -0,
      1n,
      new Date(0),
      { [Symbol("hidden")]: 1 },
      accessor,
      circular,
    ];

    for (const payload of invalidPayloads) {
      expect(() => Reflect.apply(scheduleTimelineEvent, undefined, [initial, 0, payload])).toThrow(
        /event\.payload/,
      );
    }
    expect(initial).toMatchObject({ pending: [], nextSequence: 0 });
  });

  test("preserva eventos sem dados e payloads aninhados após JSON", () => {
    const payload = { kind: "action", values: [true, null, { amount: 1.5 }] } as const;
    const first = scheduleTimelineEvent(createTimeline<typeof payload | null>(limits), 5, null);
    const second = scheduleTimelineEvent(first.timeline, 5, payload);
    const serialized: unknown = JSON.parse(JSON.stringify(second.timeline));
    const restored = restoreTimeline(serialized, (value) => {
      if (value === null) return null;
      expect(value).toStrictEqual(payload);
      return structuredClone(payload);
    });

    expect(takeNextTimelineBatch(restored, 6)).toEqual(takeNextTimelineBatch(second.timeline, 6));
    expect(restored.pending.map((event) => event.payload)).toEqual([null, payload]);
  });

  test("valida se o leitor restaurou um payload que continua serializável", () => {
    const scheduled = scheduleTimelineEvent(createTimeline<number>(limits), 5, 42);
    expect(() => restoreTimeline(scheduled.timeline, () => Number.NaN)).toThrow(
      /pending\[0\]\.payload/,
    );
  });

  test("valida versão, contadores, ordenação, identificadores e payloads restaurados", () => {
    const empty = createTimeline<string>(limits);
    const first = scheduleTimelineEvent(empty, 3, "first");
    const second = scheduleTimelineEvent(first.timeline, 4, "second");
    const valid = second.timeline;
    const [before, after] = valid.pending;
    if (before === undefined || after === undefined) throw new Error("Fixture sem eventos.");

    expect(() => restoreTimeline(null, readText)).toThrow(/timeline.*objeto/);
    expect(() => restoreTimeline({ ...valid, schemaVersion: 2 }, readText)).toThrow(
      /schemaVersion/,
    );
    expect(() => restoreTimeline({ ...valid, nowMs: 4 }, readText)).toThrow(/pending\[0\]\.atMs/);
    expect(() => restoreTimeline({ ...valid, processedEvents: 3 }, readText)).toThrow(
      /processedEvents/,
    );
    expect(() => restoreTimeline({ ...valid, eventsAtCurrentMs: 1 }, readText)).toThrow(
      /eventsAtCurrentMs/,
    );
    expect(() => restoreTimeline({ ...valid, nextSequence: 1 }, readText)).toThrow(/pending/);
    expect(() => restoreTimeline({ ...valid, pending: [after, before] }, readText)).toThrow(
      /fora de ordem/,
    );
    expect(() =>
      restoreTimeline({ ...valid, pending: [{ ...after, atMs: 3 }, before] }, readText),
    ).toThrow(/fora de ordem/);
    expect(() =>
      restoreTimeline(
        { ...valid, pending: [before, { ...after, sequence: first.sequence }] },
        readText,
      ),
    ).toThrow(/sequência duplicada/);
    expect(() =>
      restoreTimeline({ ...valid, pending: [{ ...before, sequence: 2 }] }, readText),
    ).toThrow(/pending\[0\]\.sequence/);
    expect(() =>
      restoreTimeline({ ...valid, pending: [{ atMs: 3, sequence: 0 }] }, readText),
    ).toThrow(/payload ausente/);
    expect(() =>
      restoreTimeline({ ...valid, pending: [{ ...before, payload: 1 }] }, readText),
    ).toThrow(/payload inválido/);
  });

  test("copia os dados restaurados e delega a cópia do payload ao leitor do domínio", () => {
    const raw = {
      ...createTimeline<{ label: string }>(limits),
      limits: { ...limits },
      nextSequence: 1,
      pending: [{ atMs: 5, sequence: 0, payload: { label: "original" } }],
    };
    const restored = restoreTimeline(raw, (value) => {
      if (typeof value !== "object" || value === null || !("label" in value))
        throw new TypeError("payload inválido");
      return { label: readText(value.label) };
    });

    raw.limits.maxEvents = 1;
    const editable = raw.pending[0];
    if (editable === undefined) throw new Error("Fixture sem evento.");
    editable.atMs = 10;
    editable.payload.label = "mutated";
    expect(restored.limits).toEqual(limits);
    expect(restored.pending).toEqual([{ atMs: 5, sequence: 0, payload: { label: "original" } }]);
  });

  test("preserva o limite total entre cortes e recusa um lote inteiro que estoura o limite", () => {
    let initial = createTimeline<string>({
      maxEvents: 2,
      maxEventsPerInstant: 2,
    });
    initial = scheduleTimelineEvent(initial, 1, "start").timeline;
    initial = scheduleTimelineEvent(initial, 2, "one").timeline;
    initial = scheduleTimelineEvent(initial, 2, "two").timeline;
    const current = reload(advance(initial, 2).timeline);

    expect(takeNextTimelineBatch(current, 3)).toEqual({
      status: "event-limit",
      limit: "maxEvents",
      atMs: 2,
    });
    expect(current.processedEvents).toBe(1);
    expect(current.pending.map(({ payload }) => payload)).toEqual(["one", "two"]);

    const smaller = cancelTimelineEvent(current, 2);
    expect(advance(smaller, 3).timeline.processedEvents).toBe(2);
  });

  test("conta reações de tempo zero no mesmo instante inclusive após restauração", () => {
    let current = scheduleTimelineEvent(
      createTimeline<string>({ maxEvents: 10, maxEventsPerInstant: 2 }),
      0,
      "loop",
    ).timeline;
    for (let index = 0; index < 2; index += 1) {
      const step = takeNextTimelineBatch(current, 5);
      if (step.status !== "batch") throw new Error("Lote esperado na fixture.");
      current = reload(scheduleTimelineEvent(step.timeline, 0, "loop").timeline);
    }

    expect(takeNextTimelineBatch(current, 5)).toEqual({
      status: "event-limit",
      limit: "maxEventsPerInstant",
      atMs: 0,
    });
    expect(current.eventsAtCurrentMs).toBe(2);
    const cancelled = cancelTimelineEvent(current, 2);
    const later = scheduleTimelineEvent(cancelled, 1, "later").timeline;
    const step = takeNextTimelineBatch(later, 5);
    expect(step).toMatchObject({
      status: "batch",
      timeline: { nowMs: 1, eventsAtCurrentMs: 1, processedEvents: 3 },
    });
  });

  test("rejeita um contador adulterado que liberaria uma reação extra no instante zero", () => {
    const initial = createTimeline<string>({ maxEvents: 3, maxEventsPerInstant: 1 });
    const scheduled = scheduleTimelineEvent(initial, 0, "first");
    const first = takeNextTimelineBatch(scheduled.timeline, 1);
    if (first.status !== "batch") throw new Error("Lote esperado na fixture.");
    const reaction = scheduleTimelineEvent(first.timeline, 0, "reaction");

    expect(takeNextTimelineBatch(reload(reaction.timeline), 1)).toEqual({
      status: "event-limit",
      limit: "maxEventsPerInstant",
      atMs: 0,
    });
    expect(() => restoreTimeline({ ...reaction.timeline, eventsAtCurrentMs: 0 }, readText)).toThrow(
      /eventsAtCurrentMs.*instante zero/,
    );
  });
});

describe("política experimental de simultaneidade", () => {
  test.each([
    ["attackers", "defenders"],
    ["defenders", "attackers"],
  ] as const)("fecha o instante com %s agendado antes de %s", (first, second) => {
    const initialHp = { attackers: 10, defenders: 10 };
    const hits = scheduleTimelineEvent(
      createTimeline<typeof first | typeof second>(limits),
      10,
      first,
    );
    const pending = scheduleTimelineEvent(hits.timeline, 10, second);
    const step = takeNextTimelineBatch(pending.timeline, 11);
    if (step.status !== "batch") throw new Error("Lote esperado na fixture.");

    // Cada atacante prepara seu golpe a partir dos mesmos HP iniciais.
    const damage = { attackers: 0, defenders: 0 };
    for (const { payload: attacker } of step.events) {
      if (initialHp[attacker] > 0) damage[attacker === first ? second : first] += 10;
    }
    const firstSurvival = {
      side: first,
      hasSurvivors: initialHp[first] > damage[first],
    };
    const secondSurvival = {
      side: second,
      hasSurvivors: initialHp[second] > damage[second],
    };

    expect(step.events.map(({ payload }) => payload)).toEqual([first, second]);
    expect(resolveElimination(firstSurvival, secondSurvival)).toEqual({
      kind: "draw",
    });
    expect(resolveElimination({ ...firstSurvival, hasSurvivors: true }, secondSurvival)).toEqual({
      kind: "victory",
      winner: first,
    });
    expect(
      resolveElimination(firstSurvival, {
        ...secondSurvival,
        hasSurvivors: true,
      }),
    ).toEqual({ kind: "victory", winner: second });
    expect(
      resolveElimination(
        { ...firstSurvival, hasSurvivors: true },
        { ...secondSurvival, hasSurvivors: true },
      ),
    ).toBeUndefined();
  });

  test("considera mortes em lotes sucessivos do mesmo instante para decidir o resultado", () => {
    const alive = { attackers: true, defenders: true };
    const pending = scheduleTimelineEvent(
      createTimeline<keyof typeof alive>(limits),
      10,
      "defenders",
    );
    const attack = takeNextTimelineBatch(pending.timeline, 11);
    if (attack.status !== "batch") throw new Error("Ataque esperado na fixture.");
    for (const { payload: target } of attack.events) alive[target] = false;

    const counter = scheduleTimelineEvent(attack.timeline, attack.timeline.nowMs, "attackers");
    const reaction = takeNextTimelineBatch(counter.timeline, 11);
    if (reaction.status !== "batch") throw new Error("Reação esperada na fixture.");
    for (const { payload: target } of reaction.events) alive[target] = false;

    expect(reaction.timeline).toMatchObject({
      nowMs: 10,
      eventsAtCurrentMs: 2,
      pending: [],
    });
    expect(
      resolveElimination(
        { side: "attackers", hasSurvivors: alive.attackers },
        { side: "defenders", hasSurvivors: alive.defenders },
      ),
    ).toEqual({ kind: "draw" });
  });
});
