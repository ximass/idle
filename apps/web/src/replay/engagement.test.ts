import type { ReplayCombatant, ReplayEvent } from "@medieval-rpg/contracts";
import { expect, test } from "vitest";
import { formationFor, motionAt } from "./choreography";
import { planEngagement } from "./engagement";
import { liveEntranceMs, partialVisualLimit, type BattleTimeline } from "./timeline";

const fighter = (id: string, side: ReplayCombatant["side"], classId: ReplayCombatant["classId"], position: ReplayCombatant["position"] = "front"): ReplayCombatant =>
  ({ id, side, classId, position, monsterId: classId ? null : "wild-wolf", level: 4, hp: 100, maxHp: 100, mp: 40, maxMp: 40 });
const hero = fighter("p", "player", "rogue", "rear");
const wolf = fighter("w", "enemy", null);
const other = fighter("q", "enemy", "archer", "middle");
const attack = (atMs: number, sourceId = "p", targetId = "w", skillId?: string): ReplayEvent =>
  ({ kind: "attack", atMs, sourceId, targetId, damage: 2, hit: true, blocked: false, critical: false, ...(skillId && { skillId }) });
const timeline = (combatants: ReplayCombatant[], events: ReplayEvent[]): BattleTimeline => ({ combatants, events, durationMs: 8000 });

function poseAt(sample: ReturnType<typeof planEngagement>, id: string, t: number) {
  const pose = sample(id, t);
  if (!pose) throw new Error(`Trajetória de ${id} ausente em ${t} ms.`);
  return pose;
}

for (const position of ["front", "middle", "rear"] as const) {
  for (const classId of ["warrior", "rogue", "cleric", "paladin"] as const) {
    test(`${classId} em ${position} conserva a posição após o primeiro golpe e parte dela na troca`, () => {
      const member = { ...hero, classId, position };
      const sample = planEngagement(timeline([member, wolf, other], [attack(900), attack(2200), attack(3200, "p", "q")]));
      const home = formationFor(member, 0);
      expect(sample("p", 400)).toBeUndefined();
      const engaged = poseAt(sample, "p", 1500);
      expect(Math.hypot(engaged.x - home.x, engaged.y - home.y)).toBeGreaterThan(2);
      for (let time = 1500; time <= 2600; time += 17) {
        const pose = poseAt(sample, "p", time);
        expect(Math.hypot(pose.x - engaged.x, pose.y - engaged.y)).toBeLessThan(9);
      }
      expect(sample("p", 2700)).toEqual(engaged);
      const moved = poseAt(sample, "p", 3700);
      expect(Math.hypot(moved.x - engaged.x, moved.y - engaged.y)).toBeGreaterThan(15);
      expect(sample("p", 1500)).toEqual(engaged); // seek para trás não consome o histórico
    });
  }
}

for (const animated of [true, false]) {
  test(`conjuração, cura e acerto periódico não puxam o Clérigo à formação (animação: ${animated})`, () => {
    const cleric = { ...hero, classId: "cleric" as const };
    const trace = timeline([cleric, wolf, other], [attack(950), attack(2000, "p", "q", "ice-lance"),
      { kind: "heal", sourceId: "p", targetId: "p", amount: 4, atMs: 2100 }, attack(2700, "p", "q", "bleeding-tick")]);
    const scene = planEngagement(trace, animated);
    const rest = poseAt(scene, "p", 1430);
    expect(rest.x).toBeGreaterThan(225);
    expect(scene("p", 2400)?.x).toBeCloseTo(rest.x, 0);
    expect(scene("p", 3200)?.x).toBe(rest.x);
    expect(scene("p", 3200)?.y).toBe(rest.y);
  });
}

test("Arqueiro e Mago não perdem sua distância nem acumulam avanço em rajadas", () => {
  for (const classId of ["archer", "mage"] as const) {
    const member = { ...hero, classId };
    const trace = timeline([member, wolf, other], [0, 50, 127, 156, 315, 467, 500, 1000, 1800].map((t, n) => attack(t, "p", n % 2 ? "w" : "q")));
    const home = formationFor(member, 0);
    const scene = planEngagement(trace);
    for (let t = 500; t < 2300; t += 11) expect(Math.abs(poseAt(scene, "p", t).x - home.x)).toBeLessThanOrEqual(8);
    expect(poseAt(scene, "p", 2500).x).toBe(home.x);
    expect(poseAt(scene, "p", 2500).y).toBe(home.y);
  }
});

test("golpes alternados de alcance e pista diferentes não arrastam o duelo pelo campo", () => {
  const member = { ...hero, classId: "warrior" as const, position: "middle" as const };
  const scene = planEngagement(timeline([member, wolf], Array.from({ length: 60 }, (_, i) => attack(900 + i * 600, i % 2 ? "w" : "p", i % 2 ? "p" : "w"))));
  for (const id of ["w", "p"]) {
    const initial = poseAt(scene, id, 1900);
    const end = poseAt(scene, id, 40000);
    expect(Math.hypot(initial.x - end.x, initial.y - end.y)).toBeLessThan(8);
  }
});

test("multi-alvo em um instante só desloca uma vez; queda trava exatamente no contato", () => {
  const first = attack(900), second = attack(1900, "w", "p");
  const before = planEngagement(timeline([hero, wolf, other], [first, second]));
  const scene = planEngagement(timeline([hero, wolf, other], [first, attack(900, "p", "q"), second,
    { kind: "knockout", atMs: 1900, combatantId: "p" }, attack(2300, "w", "q")]));
  for (const t of [500, 850, 900, 1350, 1800]) expect(scene("p", t)).toEqual(before("p", t));
  expect(scene("p", 3000)).toEqual(scene("p", 1900));
  expect(scene("p", 1900)?.walkDistance).toBeNull();
});

test("a extensão do trace preserva tudo que a parcial mostrou", () => {
  const initial = { ...timeline([hero, wolf, other], [attack(800)]), durationMs: 1900 };
  const full = { ...initial, durationMs: 3000, events: [...initial.events, attack(1901, "p", "q")] };
  const before = planEngagement(initial), after = planEngagement(full);
  for (let t = -680; t <= partialVisualLimit(initial); t += 8) for (const id of ["p", "w", "q"]) expect(after(id, t)).toEqual(before(id, t));
  expect(before("p", 2800)).not.toEqual(after("p", 2800));
  expect(planEngagement({ ...initial, events: [] })("p", 1900)).toBeUndefined();
});

test("uma habilidade no instante zero emenda na entrada da onda sem salto", () => {
  const entries = new Map([["p", { x: 338, y: 165 }]]);
  const scene = planEngagement(timeline([hero, wolf], [attack(0)]), true, entries, liveEntranceMs);
  const home = formationFor(hero, 0), body = (t: number) => scene("p", t) ?? motionAt(home, "combat", t, t, entries.get("p"), liveEntranceMs);
  for (let t = -440; t <= 120; t += 8) {
    const a = body(t - 8), b = body(t);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(12);
  }
  expect(body(-440).x).toBe(338);
  expect(body(0).x).not.toBe(home.x);
});
