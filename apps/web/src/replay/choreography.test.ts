import type { ReplayCombatant } from "@medieval-rpg/contracts";
import { expect, test } from "vitest";
import { attackLeadMs, attackMotion, attackRecoveryMs, formationFor, meleeMotion, motionAt, placeBattleLabel } from "./choreography";
import { walkFrame } from "./walk-pose";
import { type BattleTimeline, entranceMs, liveBufferMs, liveEntranceMs, startingTime } from "./timeline";

const fighter: ReplayCombatant = {
  id: "front", side: "player", position: "front", classId: "paladin", monsterId: null,
  level: 10, hp: 100, maxHp: 100, mp: 30, maxMp: 30,
};

test("os dois lados avançam antes do primeiro impacto, e as posições do trio formam pistas distintas", () => {
  const player = formationFor(fighter, 0);
  const enemy = formationFor({ ...fighter, side: "enemy" }, 0);
  const opening = (home: typeof player) => motionAt(home, "combat", -entranceMs, 0);
  const arrived = (home: typeof player) => motionAt(home, "combat", 0, entranceMs);
  expect(arrived(player).x - opening(player).x).toBeGreaterThan(65);
  expect(opening(enemy).x - arrived(enemy).x).toBeGreaterThan(65);
  expect(formationFor({ ...fighter, position: "rear" }, 2).y).toBeLessThan(player.y);
  expect(formationFor({ ...fighter, position: "middle" }, 1).y).toBeGreaterThan(player.y);
});

test("o golpe aproxima o atacante do alvo e sua recuperação é contínua", () => {
  const source = motionAt(formationFor(fighter, 0), "combat", 0, 100);
  const target = { x: 292, y: 189 };
  expect(attackMotion(source, target, -attackLeadMs, false)).toEqual(source);
  const contact = attackMotion(source, target, 0, false);
  expect(target.x - contact.x).toBe(25);
  expect(attackMotion(source, target, 1, false).x).toBeCloseTo(contact.x, 2);
  expect(attackMotion(source, target, attackRecoveryMs, false)).toEqual(source);
  expect(attackMotion(source, target, 0, true).x - source.x).toBe(7);
});

test("entre ataques os pés ficam plantados; a aproximação e a busca têm uma passada que acompanha a distância", () => {
  const home = formationFor(fighter, 0);
  const resting = motionAt(home, "combat", 1700, 0);
  const pacing = motionAt(home, "combat", 1700, 500);
  expect(pacing).toEqual(resting);
  expect(resting.walkDistance).toBeNull();
  const movement = [-570, -450, -320, -210].map((at) => motionAt(home, "combat", at, 0));
  expect(new Set(movement.map(({ walkDistance }) => walkFrame(walkDistance ?? 0))).size).toBeGreaterThanOrEqual(3);
  const searching = motionAt(home, "searching", 0, 1000);
  expect(searching.walkDistance).toBeGreaterThan(30);
  expect(motionAt(home, "searching", 0, 2500).facing).toBe(-1);
  expect(startingTime({ combatants: [fighter], durationMs: 0, events: [] }, true)).toBe(-liveEntranceMs);
  expect(motionAt(home, "combat", -entranceMs, 0, pacing)).toMatchObject({ x: pacing.x, y: pacing.y });
  expect(motionAt(home, "searching", 0, 0, pacing)).toMatchObject({ x: pacing.x, y: pacing.y });
});

test("avançar e recuar num golpe corpo a corpo alterna os pés sem mudar o impacto de um ataque à distância", () => {
  const source = motionAt(formationFor(fighter, 0), "combat", 0, 100);
  const target = { x: source.x + 70, y: source.y };
  const approach = attackMotion(source, target, -120, false);
  const contact = attackMotion(source, target, 0, false);
  const retreat = attackMotion(source, target, 200, false);
  expect(approach.walkDistance).toBeLessThan(contact.walkDistance ?? 0);
  expect(retreat.walkDistance).toBeGreaterThan(contact.walkDistance ?? 0);
  expect(attackMotion(source, target, -120, true).walkDistance).toBeNull();
});

test("a entrada ao vivo é mais curta e um encontro já concluído exibe o desfecho sem repetir o combate", () => {
  const home = formationFor(fighter, 0);
  const entry = { x: 80, y: 140 };
  expect(motionAt(home, "combat", -liveEntranceMs, 0, entry, liveEntranceMs)).toMatchObject(entry);
  expect(motionAt(home, "combat", 0, 0, entry, liveEntranceMs)).toEqual(motionAt(home, "combat", 0, 0));
  const completed: BattleTimeline = { combatants: [fighter], durationMs: 2_000, events: [], completed: true };
  expect(startingTime(completed, true)).toBe(completed.durationMs - liveBufferMs);
  expect(startingTime({ ...completed, durationMs: 200 }, true)).toBe(-liveEntranceMs);
  expect(startingTime(completed, false)).toBe(-entranceMs);
});

test("impactos simultâneos no canto ficam separados e dentro do campo", () => {
  const occupied = [{ x: 0, y: 100, width: 46, height: 64 }];
  for (let i = 0; i < 6; i++) {
    const box = placeBattleLabel({ x: 6, y: 140 }, 66, 18, occupied);
    expect(box).toBeDefined();
    if (!box) throw new Error("Faltou espaço para o impacto.");
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(512);
    expect(occupied.every((other) => other.x + other.width <= box.x || box.x + box.width <= other.x
      || other.y + other.height <= box.y || box.y + box.height <= other.y)).toBe(true);
    occupied.push(box);
  }
});

test("investidas espelhadas preservam as três pistas e sustentam a pose no contato", () => {
  const positions = ["front", "middle", "rear"] as const;
  const charge = (side: "player" | "enemy", age: number) => positions.map((position, index) => {
    const home = formationFor({ ...fighter, side, position }, index);
    const target = formationFor({ ...fighter, side: side === "player" ? "enemy" : "player" }, 0);
    return meleeMotion(motionAt(home, "combat", 0, 0), home, target, age);
  });
  expect(charge("player", 0)).toEqual(charge("player", 64));
  for (let age = -attackLeadMs; age <= attackRecoveryMs; age += 10) {
    const allies = charge("player", age);
    const enemies = charge("enemy", age);
    for (const [i, ally] of allies.entries()) {
      expect(enemies[i]?.x).toBeCloseTo(512 - ally.x);
      expect(enemies[i]?.y).toBe(ally.y);
      expect(ally.x).toBeLessThanOrEqual(235);
      for (const other of allies.slice(i + 1)) {
        expect(Math.hypot(other.x - ally.x, other.y - ally.y)).toBeGreaterThan(42);
      }
    }
  }
});

test("a cura desvia lateralmente de um atacante que cruza a pista acima do alvo", () => {
  const box = placeBattleLabel({ x: 225, y: 94 }, 30, 18, [{ x: 202, y: 32, width: 46, height: 76 }]);
  expect(box?.y).toBe(76);
  expect(box?.x).toBe(170);
});
