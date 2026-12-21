import type { EncounterReplay } from "@medieval-rpg/contracts";
import { describe, expect, test } from "vitest";
import { eventsBetween, frameAt, liveBufferMs, partialVisualLimit } from "./timeline";

const replay: EncounterReplay = {
  activityId: "019ad000-0000-7000-8000-000000000001",
  encounterIndex: 3,
  monsterId: "wild-wolf",
  startedAtMs: 10_000,
  durationMs: 4_000,
  outcome: "victory",
  combatants: [
    { id: "hero", side: "player", classId: "warrior", monsterId: null, level: 2, maxHp: 100, maxMp: 20, hp: 80, mp: 20 },
    { id: "enemy", side: "enemy", classId: null, monsterId: "wild-wolf", level: 1, maxHp: 30, maxMp: 0, hp: 30, mp: 0 },
  ],
  events: [
    { kind: "attack", atMs: 1_000, sourceId: "hero", targetId: "enemy", hit: true, critical: false, blocked: false, damage: 12 },
    { kind: "attack", atMs: 1_500, sourceId: "enemy", targetId: "hero", hit: false, critical: false, blocked: false, damage: 0 },
    { kind: "attack", atMs: 2_000, sourceId: "enemy", targetId: "hero", hit: true, critical: true, blocked: false, damage: 9 },
    { kind: "heal", atMs: 2_500, sourceId: "hero", targetId: "hero", amount: 50 },
    { kind: "attack", atMs: 4_000, sourceId: "hero", targetId: "enemy", hit: true, critical: true, blocked: false, damage: 18 },
    { kind: "knockout", atMs: 4_000, combatantId: "enemy" },
  ],
};

describe("linha do tempo do replay", () => {
  test("só o combate parcial com Ladino fora da frente reserva margem para a estocada", () => {
    const base = replay.combatants[0]!;
    for (const position of ["front", "middle", "rear"] as const) {
      const partial = { ...replay, combatants: [{ ...base, classId: "rogue" as const, position }] };
      expect(partialVisualLimit(partial)).toBe(replay.durationMs - (position === "front" ? 0 : liveBufferMs));
      expect(partialVisualLimit({ ...partial, completed: true })).toBe(replay.durationMs);
    }
    expect(partialVisualLimit(replay)).toBe(replay.durationMs);
  });

  test("aplica apenas eventos confirmados até o instante", () => {
    const start = frameAt(replay, 0);
    expect(start.applied).toBe(0);
    expect(start.combatants.get("enemy")?.hp).toBe(30);
    const middle = frameAt(replay, 2_000);
    expect(middle.applied).toBe(3);
    expect(middle.combatants.get("hero")?.hp).toBe(71);
    expect(frameAt(replay, 2_500).combatants.get("hero")?.hp).toBe(100);
  });

  test("o estado final não depende da velocidade nem dos passos da animação", () => {
    const final = frameAt(replay, replay.durationMs);
    for (const step of [16, 33, 250, 1_000, 4_000]) {
      let at = 0;
      let applied = 0;
      while (at < replay.durationMs) {
        const next = Math.min(replay.durationMs, at + step);
        applied += eventsBetween(replay, at, next).length;
        at = next;
      }
      expect(applied + frameAt(replay, 0).applied).toBe(final.applied);
    }
    expect(final.combatants.get("enemy")).toEqual({ hp: 0, maxHp: 30, knockedOut: true });
    expect(final.combatants.get("hero")?.hp).toBe(100);
    expect(final.applied).toBe(replay.events.length);
  });

  test("a conjuração não avança o dano antes do impacto confirmado", () => {
    const cast = { sourceId: "hero", targetId: "enemy", skillId: "fireball" };
    const timeline: EncounterReplay = {
      ...replay,
      casts: [
        { ...cast, atMs: 200, stage: "start" },
        { ...cast, atMs: 600, stage: "interrupted" },
        { ...cast, atMs: 800, stage: "start" },
        { ...cast, atMs: 1_600, stage: "complete" },
      ],
      events: [{ ...cast, kind: "attack", atMs: 1_600, hit: true, critical: false, blocked: false, damage: 12 }],
    };
    expect(frameAt(timeline, 1_599).combatants.get("enemy")?.hp).toBe(30);
    expect(frameAt(timeline, 1_600).combatants.get("enemy")?.hp).toBe(18);
  });
});
