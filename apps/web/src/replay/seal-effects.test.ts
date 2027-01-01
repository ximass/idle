import type { ReplayCast, ReplayEvent } from "@medieval-rpg/contracts";
import { expect, test } from "vitest";
import { drawSealSignature, type SealId, sealRecipients } from "./seal-effects";

const ids = [
  "unbreakable-fortress", "berserker-rage", "devastating-charge",
  "ruin-arrow", "relentless-barrage", "trap-field", "meteor", "blizzard", "arcane-overload",
  "blade-dance", "epidemic", "shadow-veil", "divine-miracle", "celestial-wrath", "consecration",
  "holy-bastion", "final-judgment", "redemption",
] satisfies SealId[];
const base = { atMs: 300, sourceId: "a", targetId: "b", skillId: "meteor", stage: "complete" } as const;
const hit = { atMs: 300, sourceId: "a", targetId: "b", skillId: "meteor",
  kind: "attack", hit: true, critical: false, blocked: false, damage: 3 } as const;
const heal = { atMs: 300, sourceId: "a", targetId: "ally", kind: "heal", amount: 5 } as const;

function drawing(cast: ReplayCast, age: number, motion = true, events: ReplayEvent[] = []) {
  const marks: number[][] = [];
  const lines: number[][] = [];
  const ink = {
    fillStyle() { return this; }, lineStyle() { return this; },
    fillRect(...args: number[]) { marks.push(args); return this; },
    lineBetween(...args: number[]) { lines.push(args); return this; },
  };
  const handled = drawSealSignature(ink, cast, age, { x: 80, y: 95 }, 1, motion,
    { events }, id => id === "b" ? { x: 230, y: 90 } : undefined);
  return { marks, lines, handled };
}

test("as dezoito ativas com selo têm silhuetas distintas mesmo sem cor e com movimento reduzido", () => {
  const shapes = ids.map(skillId => {
    const cast = { ...base, skillId };
    const first = drawing(cast, 4, false);
    expect(first.handled).toBe(true);
    expect(first.lines).toEqual([]);
    expect(first.marks.length).toBeGreaterThan(4);
    expect(drawing(cast, 270, false)).toEqual(first);
    // Comparar o desenho sem posição, escala, paleta ou tempo.
    const minX = Math.min(...first.marks.map(m => m[0] ?? Infinity));
    const minY = Math.min(...first.marks.map(m => m[1] ?? Infinity));
    return JSON.stringify(first.marks.map(([x = 0, y = 0]) => [x - minX, y - minY]));
  });
  expect(new Set(shapes).size).toBe(18);
});

test("a trajetória acompanha o cursor; início, interrupção, fim e replay legado não inventam impacto", () => {
  expect(drawing(base, -1).marks).toEqual([]);
  expect(drawing(base, 90)).not.toEqual(drawing(base, 190));
  expect(drawing(base, 90)).toEqual(drawing(base, 90));
  expect(drawing(base, 90, true, [hit]).marks.some(([x = 0]) => x > 200)).toBe(true);
  expect(drawing({ ...base, stage: "start" }, 90, true, [hit]).marks.some(([x = 0]) => x > 200)).toBe(false);
  for (const stage of ["interrupted", "fizzle"] as const) expect(drawing({ ...base, stage }, 10).marks).toEqual([]);
  expect(drawing(base, 641).marks).toEqual([]);
  expect(drawing({ ...base, skillId: "future-skill" }, 1).handled).toBe(false);
  expect(drawing({ ...base, skillId: "fireball" }, 1).handled).toBe(false);
});

test("em área só identifica acertos confirmados da mesma habilidade, origem e instante, uma vez por alvo", () => {
  const events = [{ ...hit, atMs: 299, targetId: "early" }, hit, hit, { ...hit, targetId: "c", blocked: true },
    { ...hit, targetId: "miss", hit: false }, { ...hit, targetId: "absorbed", damage: 0 },
    { ...hit, targetId: "other", skillId: "fireball" }, { ...hit, targetId: "ally", sourceId: "b" },
    { ...hit, targetId: "later-tick", atMs: 301 }];
  expect([...sealRecipients(base, { events })]).toEqual(["b", "c"]);
  expect([...sealRecipients(base, { events: [] })]).toEqual([]);
});

test("distingue cura efetiva, barreira aplicada e buffs sem beneficiários identificáveis", () => {
  const cast = { ...base, skillId: "divine-miracle" };
  const events = [heal, { ...heal, targetId: "full", amount: 0 }, { ...heal, sourceId: "other" }];
  expect([...sealRecipients(cast, { events, casts: [cast] })]).toEqual(["ally"]);
  expect([...sealRecipients(cast, { events, casts: [cast, { ...base, skillId: "heal" }] })]).toEqual([]);
  expect([...sealRecipients({ ...base, skillId: "consecration" }, { events })]).toEqual([]);
  const shield = { ...base, skillId: "holy-bastion", change: "applied" } as const;
  expect([...sealRecipients(shield, { events: [], barriers: [
    shield, { ...shield, targetId: "c" }, { ...shield, targetId: "old", change: "expired" },
    { ...shield, sourceId: "other", targetId: "stranger" },
  ] })]).toEqual(["b","c"]);
});
