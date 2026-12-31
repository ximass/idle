import type { ReplayCombatant, ReplayEvent } from "@medieval-rpg/contracts";
import { describe, expect, it } from "vitest";
import type { BattleTimeline } from "../replay/timeline";
import { partyOffsets, type Presence, stageEncounter } from "./encounter";
import { fangDenMap as map } from "./maps/fang-den";
import { insideObstacle, routeCircuit } from "./path";
import { dungeonRoomOf, liveMapLocation, replayMapLocation } from "./selection";

const { loop, stops } = routeCircuit(map);
const fighter = (id: string, side: "player" | "enemy", position: "front" | "middle" | "rear", hp = 100): ReplayCombatant => ({
  id, side, position, monsterId: side === "enemy" ? "den-wolf" : null, classId: side === "player" ? "warrior" : null,
  level: 6, hp, maxHp: 100, mp: 0, maxMp: 0,
});
const hit = (sourceId: string, targetId: string, atMs: number): ReplayEvent =>
  ({ kind: "attack", sourceId, targetId, atMs, hit: true, critical: false, blocked: false, damage: 5 });
const enemies = ["a", "b", "c", "d", "e", "f"];
const timelineOf = (events: ReplayEvent[] = [], heroes = [fighter("front", "player", "front"), fighter("middle", "player", "middle"),
  fighter("rear", "player", "rear")]): BattleTimeline => ({
  durationMs: 20_000, events, combatants: [...heroes, ...enemies.map(id => fighter(id, "enemy", "front"))],
});
/** Seis vivos, dois engajados: os demais esperam. */
const presence: ReadonlyMap<string, Presence> = new Map(enemies.map((id, index) => [id, {
  spawnAtMs: index < 3 ? 0 : 8_000, arriveAtMs: (index < 3 ? 0 : 8_000) + 4_500,
  // Como em `wavePresence`: quem ainda não tem vaga espera (Infinito).
  engageAtMs: index < 2 ? 4_500 : Infinity,
}]));
const room = (index: number) => stops[index] as number;
const stage = (timeline: BattleTimeline, heroStart = room(0), index = 0) =>
  stageEncounter({ map, loop, heroStart, roomStop: room(index), key: "1", timeline, presence, animated: true });
function seen(encounter: ReturnType<typeof stage>, id: string, atMs: number) {
  const found = encounter.sample(id, atMs);
  if (!found) throw new Error(`Ator ausente: ${id}`);
  return found;
}
const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe("trio nas salas do Covil", () => {
  it("cada sala tem sua âncora no percurso, na ordem das etapas", () => {
    expect(stops).toHaveLength(4);
    for (const [index, stop] of stops.entries()) expect(apart(loop.at(stop), map.route[index] as { x: number; y: number })).toBeLessThan(1);
  });

  it("os heróis ficam em formação, a frente mais perto dos inimigos", () => {
    const encounter = stage(timelineOf());
    const [front, middle, rear] = ["front", "middle", "rear"].map(id => seen(encounter, id, 3_000));
    if (!front || !middle || !rear) throw new Error("Trio incompleto.");
    expect(front.x).toBeGreaterThan(middle.x);
    expect(middle.x).toBeGreaterThan(rear.x);
    expect(front).toMatchObject({ x: encounter.anchor.x + partyOffsets.front.x, y: encounter.anchor.y });
    for (const id of enemies) expect(seen(encounter, id, 16_000).x).toBeGreaterThan(front.x);
  });

  it("quem golpeia um inimigo colado em outro herói não para em cima dele", () => {
    // A frente caiu: os inimigos passam ao meio, e a retaguarda vai até eles.
    const events: ReplayEvent[] = [{ kind: "knockout", combatantId: "front", atMs: 6_000 }, hit("rear", "a", 9_000), hit("rear", "b", 11_000)];
    const encounter = stage(timelineOf(events));
    for (const atMs of [9_000, 11_000]) {
      const rear = seen(encounter, "rear", atMs), middle = seen(encounter, "middle", atMs);
      expect(apart(rear, seen(encounter, "rear", 8_000))).toBeGreaterThan(20);
      expect(Math.hypot((rear.x - middle.x) / 36, (rear.y - middle.y) / 26)).toBeGreaterThan(0.9);
    }
  });

  it("quem engaja fica junto da frente, sem sobrepor outro, e quem espera fica atrás deles", () => {
    const encounter = stage(timelineOf());
    const front = seen(encounter, "front", 6_000);
    const [a, b, waiting] = [seen(encounter, "a", 7_000), seen(encounter, "b", 7_000), seen(encounter, "c", 7_000)];
    for (const attacker of [a, b]) expect(apart(attacker, front)).toBeLessThan(80);
    expect(apart(a, b)).toBeGreaterThan(24);
    expect(apart(waiting, front)).toBeGreaterThan(70);
  });

  it("quando o alvo cai, o atacante anda até o próximo de pé e o caído fica onde estava", () => {
    const fall: ReplayEvent = { kind: "knockout", combatantId: "front", atMs: 9_000 };
    const encounter = stage(timelineOf([hit("a", "front", 5_000), fall]));
    const fallen = seen(encounter, "front", 9_000);
    expect(seen(encounter, "front", 15_000)).toMatchObject({ x: fallen.x, y: fallen.y });
    let previous = seen(encounter, "a", 9_000);
    for (let t = 9_016; t <= 12_000; t += 16) {
      const next = seen(encounter, "a", t);
      expect(apart(previous, next)).toBeLessThan(5);
      previous = next;
    }
    expect(apart(previous, seen(encounter, "middle", 12_000))).toBeLessThan(80);
  });

  it("um golpe em outro herói leva o atacante para junto dele, e o passado não muda quando o trace cresce", () => {
    const before = stage(timelineOf([hit("a", "front", 5_000)]));
    const after = stage(timelineOf([hit("a", "front", 5_000), hit("a", "rear", 10_000)]));
    for (const t of [5_000, 8_000, 9_500]) expect(seen(after, "a", t)).toEqual(seen(before, "a", t));
    expect(apart(seen(after, "a", 13_000), seen(after, "rear", 13_000))).toBeLessThan(80);
    // No instante do golpe, o atacante está ao lado de quem atingiu.
    expect(apart(seen(after, "a", 10_000), seen(after, "rear", 10_000))).toBeLessThan(75);
  });

  it("o trio caminha da sala anterior até a próxima e chega antes dos inimigos", () => {
    const encounter = stage(timelineOf(), room(0), 1);
    const start = seen(encounter, "front", -440);
    expect(apart(start, seen(encounter, "front", 4_500))).toBeGreaterThan(300);
    expect(seen(encounter, "front", 1_000).walkDistance).not.toBeNull();
    expect(seen(encounter, "front", 4_600)).toMatchObject({ x: encounter.anchor.x + partyOffsets.front.x, walkDistance: null });
  });

  it("quem entra caído não caminha nem levanta", () => {
    const heroes = [fighter("front", "player", "front", 0), fighter("middle", "player", "middle"), fighter("rear", "player", "rear")];
    const encounter = stage(timelineOf([], heroes));
    expect(seen(encounter, "front", -440)).toEqual(seen(encounter, "front", 10_000));
    expect(apart(seen(encounter, "a", 7_000), seen(encounter, "middle", 7_000))).toBeLessThan(80);
  });

  it("as vagas do trio ficam fora dos obstáculos em todas as salas", () => {
    for (let index = 0; index < 4; index++) {
      const encounter = stage(timelineOf(), room(index), index);
      for (const id of enemies.slice(0, 2)) expect(insideObstacle(seen(encounter, id, 7_000), map.obstacles, 0)).toBeUndefined();
    }
  });
});

describe("escolha do mapa", () => {
  const solo = [{ side: "player" as const, monsterId: null }];
  const trio = [...solo, ...solo, ...solo];
  const enemy = (monsterId: string | null) => ({ side: "enemy" as const, monsterId });

  it("ao vivo: solo usa o mapa do local; trio só o Covil em ondas", () => {
    expect(liveMapLocation("mist-hollow", false, true)).toBe("mist-hollow");
    expect(liveMapLocation("hollow-oak-clearing", false, false)).toBe("hollow-oak-clearing");
    expect(liveMapLocation("fang-den", true, undefined)).toBe("fang-den");
    expect(liveMapLocation("fang-den", true, true)).toBe("fang-den");
    expect(liveMapLocation("fang-den", true, false)).toBeUndefined();
    expect(liveMapLocation("green-fields", true, false)).toBeUndefined();
    expect(liveMapLocation("desconhecido", false, true)).toBeUndefined();
  });

  it("no replay: a localidade conhecida ou a dos monstros; arena e combates antigos ficam no campo fixo", () => {
    expect(replayMapLocation("whispering-thicket", [...solo, enemy("bandit-lurker")], true)).toBe("whispering-thicket");
    expect(replayMapLocation(undefined, [...solo, enemy("bone-warden")], true)).toBe("mist-hollow");
    expect(replayMapLocation(undefined, [...solo, enemy("wild-wolf")], true)).toBe("green-fields");
    expect(replayMapLocation(undefined, [...trio, enemy("den-wolf")], true)).toBe("fang-den");
    expect(replayMapLocation("fang-den", [...trio, enemy("den-wolf")], false)).toBeUndefined();
    expect(replayMapLocation(undefined, [...solo, enemy("hollow-oak-guardian")], false)).toBe("hollow-oak-clearing");
    expect(replayMapLocation("green-fields", [...solo, enemy("wild-wolf")], false)).toBeUndefined();
    expect(replayMapLocation(undefined, [...trio, enemy(null)], false)).toBeUndefined();
  });

  it("sem a etapa, a sala do Covil vem dos monstros", () => {
    expect(dungeonRoomOf([enemy("den-wolf")])).toBe(0);
    expect(dungeonRoomOf([enemy("bristleback-boar")])).toBe(1);
    expect(dungeonRoomOf([enemy("bristleback-boar"), enemy("bristleback-boar")])).toBe(2);
    expect(dungeonRoomOf([enemy("den-wolf"), enemy("ancient-tusk")])).toBe(3);
  });
});
