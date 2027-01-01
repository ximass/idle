import type { ReplayCast, ReplayEvent } from "@medieval-rpg/contracts";
import { expect, test } from "vitest";
import { activeArt, activeRecipients, activeShotLane, artOf, drawActiveSignature } from "./active-effects";
import type { BattleTimeline } from "./timeline";

type Trace = Pick<BattleTimeline, "events" | "casts" | "barriers" | "afflictions">;
const caster = "hero", target = "enemy";
const atMs = 1_000;
const makeCast = (skillId: string, extra: Partial<ReplayCast> = {}): ReplayCast =>
  ({ stage: "complete", atMs, sourceId: caster, targetId: target, skillId, ...extra });
const strike = (skillId: string, targetId: string, damage: number, hit = true): Extract<ReplayEvent, { kind: "attack" }> =>
  ({ kind: "attack", atMs, sourceId: caster, targetId, skillId, hit, damage, critical: false, blocked: false });

test("24 ativas têm silhuetas únicas, independentes das habilidades e passivas", () => {
  expect(Object.keys(activeArt)).toHaveLength(24);
  expect(new Set(Object.values(activeArt).map(art => art.glyph.join("/"))).size).toBe(24);
  expect(artOf("meteor")).toBeUndefined();
  expect(artOf("iron-skin")).toBeUndefined();
  expect(artOf("toString")).toBeUndefined();
  const render = (skill: string, age: number, motion: boolean, stage: ReplayCast["stage"] = "complete") => {
    const marks: unknown[][] = [];
    const ink: Parameters<typeof drawActiveSignature>[0] = {
      fillStyle: (...a) => { marks.push(["fillStyle", ...a]); return ink; },
      fillRect: (...a) => { marks.push(["rect", ...a]); return ink; },
      lineStyle: (...a) => { marks.push(["lineStyle", ...a]); return ink; },
      lineBetween: (...a) => { marks.push(["line", ...a]); return ink; },
    };
    const handled = drawActiveSignature(ink, makeCast(skill, { stage }), age, { x: 200, y: 190 }, 1, motion,
      { events: [] }, () => ({ x: 200, y: 190 }));
    return { handled, marks };
  };
  for (const skill of Object.keys(activeArt)) {
    expect(render(skill, 0, true, "start").marks.length).toBeGreaterThan(0);
    expect(render(skill, 40, true).marks.length).toBeGreaterThan(0);
    expect(render(skill, 40, false)).toEqual(render(skill, 100, false));
    expect(render(skill, 2000, true).marks).toEqual([]);
    expect(render(skill, 120, true, "interrupted").marks).toEqual([]);
    expect(render(skill, 120, true, "fizzle").marks).toEqual([]);
  }
  expect(render("meteor", 40, true).handled).toBe(false);
});

test("duplo disparo conserva duas trajetórias mas só o acerto com dano recebe a marca", () => {
  const miss = strike("double-shot", target, 0, false);
  const hit = strike("double-shot", target, 10);
  const events = [miss, hit];
  expect(activeShotLane(miss, events)).toBe(-1);
  expect(activeShotLane(hit, events)).toBe(1);
  expect(activeShotLane(hit, [hit])).toBe(0);
  expect([...activeRecipients(makeCast("double-shot"), { events })]).toEqual([target]);
  expect([...activeRecipients(makeCast("double-shot"), { events: [miss] })]).toEqual([]);
});

test("dano em área só marca os alvos atingidos, não um esquivo nem o que absorveu tudo", () => {
  const misses = strike("whirlwind", "miss", 0, false);
  const absorbed = { ...strike("whirlwind", "protected", 0), absorbedDamage: 9 };
  const events = [strike("whirlwind", "left", 9), misses, strike("whirlwind", "right", 8), absorbed, strike("fireball", "other", 12)];
  expect([...activeRecipients(makeCast("whirlwind"), { events })]).toEqual(["left", "right"]);
  expect([...activeRecipients(makeCast("whirlwind", { stage: "fizzle" }), { events })]).toEqual([]);
});

test("cura, aplicação de barreira e aflições respeitam os limites do trace", () => {
  const heal = makeCast("heal", { targetId: "ally" });
  const healEvent: ReplayEvent = { kind: "heal", atMs, sourceId: caster, targetId: "ally", amount: 12 };
  expect([...activeRecipients(heal, { events: [healEvent], casts: [heal] })]).toEqual(["ally"]);
  expect([...activeRecipients(heal, { events: [healEvent], casts: [heal, makeCast("divine-miracle")] })]).toEqual([]);
  const trace: Trace = { events: [], barriers: [
    { atMs, sourceId: caster, targetId: "self", skillId: "arcane-barrier", change: "applied" },
    { atMs, sourceId: caster, targetId: "ally", skillId: "holy-shield", change: "expired" },
  ], afflictions: [
    { atMs, targetId: target, effect: "freeze", active: true },
    { atMs, targetId: "ally", effect: "poison", active: false },
  ] };
  expect([...activeRecipients(makeCast("arcane-barrier"), trace)]).toEqual(["self"]);
  expect([...activeRecipients(makeCast("holy-shield"), trace)]).toEqual([]);
  expect([...activeRecipients(makeCast("ice-prison"), trace)]).toEqual([target]);
  expect([...activeRecipients(makeCast("ice-lance"), trace)]).toEqual([]);
  expect([...activeRecipients(makeCast("poisoned-blade", { targetId: "ally" }), trace)]).toEqual([]);
  expect([...activeRecipients(makeCast("cleanse", { targetId: "ally" }), trace)]).toEqual([caster]);
});
