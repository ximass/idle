import type { ReplayCombatant, ReplayEvent } from "@medieval-rpg/contracts";
import { describe, expect, it } from "vitest";
import type { BattleTimeline } from "../replay/timeline";
import { chooseSpawn, defaultPresence, hashKey, type Presence, stageEncounter } from "./encounter";
import { greenFieldsMap as map } from "./maps/green-fields";
import { routeLoop } from "./path";

const loop = routeLoop(map);
const fighter = (id: string, side: "player" | "enemy", monsterId: string | null = null): ReplayCombatant => ({
  id, side, monsterId, classId: side === "player" ? "warrior" : null, level: 1, hp: 100, maxHp: 100, mp: 0, maxMp: 0,
});
const hit = (sourceId: string, targetId: string, atMs: number): ReplayEvent =>
  ({ kind: "attack", sourceId, targetId, atMs, hit: true, critical: false, blocked: false, damage: 5 });
const five = ["a", "b", "c", "d", "e"];
const timelineOf = (ids: readonly string[], events: ReplayEvent[] = []): BattleTimeline => ({
  durationMs: events.at(-1)?.atMs ?? 0, events,
  combatants: [fighter("hero", "player"), ...ids.map(id => fighter(id, "enemy", "wild-wolf"))],
});
const stage = (timeline: BattleTimeline, presence?: ReadonlyMap<string, Presence>, key = "7") =>
  stageEncounter({ map, loop, heroStart: 400, key, timeline, presence, animated: true });
function seen(stageAt: ReturnType<typeof stage>, id: string, atMs: number) {
  const found = stageAt.sample(id, atMs);
  if (!found) throw new Error(`Ator ausente: ${id}`);
  return found;
}
const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe("encenação no mapa", () => {
  it("o inimigo chega antes do primeiro contato confirmado", () => {
    const early = defaultPresence(timelineOf(["a"], [hit("hero", "a", 500)]), "a");
    expect(early.arriveAtMs).toBeLessThan(500);
    expect(early.spawnAtMs).toBeLessThan(early.arriveAtMs);
    const late = defaultPresence(timelineOf(["a"], [hit("hero", "a", 2_000)]), "a");
    expect(late).toEqual(defaultPresence(timelineOf(["a"]), "a"));
  });

  it("surge longe, anda sem saltos e para numa vaga junto ao herói", () => {
    const encounter = stage(timelineOf(["a"]));
    const { spawnAtMs, arriveAtMs } = encounter.presenceOf("a") as Presence;
    expect(encounter.sample("a", spawnAtMs - 1)?.visible).toBe(false);
    let previous = seen(encounter, "a", spawnAtMs);
    expect(apart(previous, encounter.anchor)).toBeGreaterThan(100);
    for (let t = spawnAtMs + 16; t <= arriveAtMs + 200; t += 16) {
      const next = seen(encounter, "a", t);
      // 16 ms a no máximo ~300 px/s.
      expect(apart(previous, next)).toBeLessThan(5);
      previous = next;
    }
    expect(previous.walkDistance).toBeNull();
    expect(apart(previous, encounter.anchor)).toBeLessThan(70);
    // Vira-se para o herói.
    expect(previous.facing).toBe(previous.x > encounter.anchor.x ? -1 : 1);
  });

  it("o herói continua do ponto em que estava, sem salto, e caminha até parar para lutar", () => {
    const encounter = stage(timelineOf(["a"]));
    expect(encounter.sample("hero", -440)).toMatchObject({ x: loop.at(400).x, y: loop.at(400).y });
    expect(encounter.heroDistance(-440)).toBe(400);
    expect(encounter.heroStop).toBeGreaterThan(400);
    expect(encounter.sample("hero", -200)?.walkDistance).not.toBeNull();
    expect(encounter.sample("hero", 2_000)).toMatchObject({ x: encounter.anchor.x, y: encounter.anchor.y, walkDistance: null });
    // O trace cresce no meio do encontro e a parada não muda.
    expect(stage(timelineOf(["a"], [hit("a", "hero", 450)])).anchor).toEqual(encounter.anchor);
  });

  it("cerca o herói com cinco inimigos em vagas distintas", () => {
    const encounter = stage(timelineOf(five));
    const spots = five.map(id => seen(encounter, id, 3_000));
    for (const [i, a] of spots.entries()) {
      expect(a.visible).toBe(true);
      expect(apart(a, encounter.anchor)).toBeLessThan(80);
      for (const b of spots.slice(i + 1)) expect(apart(a, b)).toBeGreaterThan(30);
    }
    expect(spots.some(({ x }) => x > encounter.anchor.x)).toBe(true);
    expect(spots.some(({ x }) => x < encounter.anchor.x)).toBe(true);
  });

  it("quem não tem vaga espera em volta e entra quando engaja", () => {
    const presence = new Map(five.map((id, i): [string, Presence] => [id,
      { spawnAtMs: i < 2 ? -440 : 1_000, arriveAtMs: i < 2 ? 700 : 3_000, engageAtMs: i < 2 ? 700 : i === 4 ? Infinity : 6_000 }]));
    const events: ReplayEvent[] = [hit("hero", "a", 1_000), { kind: "knockout", atMs: 5_000, combatantId: "a" }];
    const encounter = stage(timelineOf(five, events), presence);
    expect(encounter.sample("c", 500)?.visible).toBe(false);
    for (const id of ["c", "d", "e"]) expect(apart(seen(encounter, id, 4_000), encounter.anchor)).toBeGreaterThan(80);
    expect(apart(seen(encounter, "c", 8_000), encounter.anchor)).toBeLessThan(80);
    expect(apart(seen(encounter, "e", 8_000), encounter.anchor)).toBeGreaterThan(80);
    // Sem salto no passo até a vaga.
    for (let t = 5_990; t < 7_500; t += 16) expect(apart(seen(encounter, "c", t), seen(encounter, "c", t + 16))).toBeLessThan(5);
  });

  it("inimigo que ainda não surgiu fica oculto sem estragar a cena dos outros", () => {
    const presence = new Map<string, Presence>([["b", { spawnAtMs: Infinity, arriveAtMs: Infinity, engageAtMs: Infinity }]]);
    const encounter = stage(timelineOf(["a", "b"]), presence);
    expect(encounter.sample("b", 60_000)?.visible).toBe(false);
    expect(Number.isFinite(encounter.heroStop)).toBe(true);
    for (const id of ["hero", "a"]) {
      const { x, y } = seen(encounter, id, 3_000);
      expect([x, y].every(Number.isFinite)).toBe(true);
    }
  });

  it("o golpe aproxima no contato; o movimento reduzido fica parado", () => {
    const timeline = timelineOf(["a"], [hit("a", "hero", 2_000)]);
    const moving = stage(timeline);
    const rest = seen(moving, "a", 1_000);
    expect(apart(seen(moving, "a", 2_000), moving.anchor)).toBeLessThan(apart(rest, moving.anchor));
    const still = stageEncounter({ map, loop, heroStart: 400, key: "7", timeline, animated: false });
    expect(still.sample("a", 2_000)).toEqual(still.sample("a", 1_000));
  });

  it("o caído fica onde caiu", () => {
    const encounter = stage(timelineOf(["a"], [hit("hero", "a", 2_000), { kind: "knockout", atMs: 2_000, combatantId: "a" }]));
    expect(encounter.sample("a", 9_000)).toEqual(encounter.sample("a", 2_000));
  });

  it("a mesma chave e o mesmo cursor mostram a mesma cena; chaves vizinhas variam os surgimentos", () => {
    const positions = (key: string) => [-200, 300, 2_000].map(t => stage(timelineOf(five), undefined, key).sample("c", t));
    expect(positions("41")).toEqual(positions("41"));
    const chosen = new Set(Array.from({ length: 12 }, (_, i) =>
      chooseSpawn(map.spawns, { x: 750, y: 258 }, hashKey(`${i}:enemy`))));
    expect(chosen.size).toBeGreaterThan(1);
  });
});
