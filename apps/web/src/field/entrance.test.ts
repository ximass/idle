import type { ReplayCombatant } from "@medieval-rpg/contracts";
import { describe, expect, it } from "vitest";
import { type FieldSight, type Presence, stageEncounter } from "./encounter";
import { behindProp, entrancePath, outside, type ViewRect } from "./entrance";
import { greenFieldsMap as map } from "./maps/green-fields";
import { type Path, routeLoop } from "./path";

const loop = routeLoop(map);
const anchor = { x: 760, y: 500 };
const view = (width: number, height: number, center = anchor): ViewRect =>
  ({ left: center.x - width / 2, top: center.y - height / 2, right: center.x + width / 2, bottom: center.y + height / 2 });
const input = (width: number, height: number, durationMs = 3_000) => ({ map, view: view(width, height), anchor,
  wait: { x: anchor.x + 104, y: anchor.y - 34 }, spawn: { x: 962, y: 108 }, obstacles: map.obstacles, durationMs, maxSpeed: 230 });

describe("entrada dos inimigos", () => {
  it.each([[320, 640], [390, 844], [384, 512], [640, 400], [720, 450]])("em %d × %d começa fora da vista, sem correr", (width, height) => {
    const path = entrancePath(input(width, height));
    expect(outside(path.at(0), view(width, height))).toBe(true);
    expect(path.length).toBeLessThanOrEqual(230 * 3);
    expect(path.length).toBeGreaterThanOrEqual(60 * 3);
    expect(path.at(path.length)).toMatchObject(input(width, height).wait);
  });

  it("em retrato estreito entra pela lateral, na altura em que vai parar", () => {
    const path = entrancePath(input(320, 640));
    // Só sai dessa altura o bastante para não nascer encostado num arbusto.
    expect(Math.abs(path.at(0).y - (anchor.y - 34))).toBeLessThan(8);
    expect(path.at(0).x).toBeGreaterThanOrEqual(view(320, 640).right);
  });

  it("vista larga demais para o tempo: sai de um surgimento ao alcance, de preferência encoberto", () => {
    const path = entrancePath(input(2_600, 1_800));
    const start = path.at(0);
    expect(path.length).toBeLessThanOrEqual(230 * 3);
    expect(map.spawns).toContainEqual({ x: start.x, y: start.y });
    const reachable = map.spawns.filter(point => Math.hypot(point.x - anchor.x - 104, point.y - anchor.y + 34) < 400);
    if (reachable.some(point => behindProp(point, map))) expect(behindProp(start, map)).toBe(true);
  });

  it("sem tempo para vir de fora, anda só o que dá até a chegada", () => {
    expect(entrancePath(input(720, 450, 600)).length).toBeLessThanOrEqual(230 * 0.6);
  });

  it("o caminho mostrado não muda com a câmera, com a consulta seguinte nem ao voltar no tempo", () => {
    let size = { width: 720, height: 450 };
    const sight: FieldSight = { paths: new Map<string, Path>(), visible: at => view(size.width, size.height, at),
      ringBounds: at => ({ left: at.x - 330, right: at.x + 330, top: at.y - 150, bottom: at.y + 190 }) };
    const fighter = (id: string, side: "player" | "enemy"): ReplayCombatant => ({ id, side, monsterId: side === "enemy" ? "wild-wolf" : null,
      classId: side === "player" ? "warrior" : null, level: 1, hp: 100, maxHp: 100, mp: 0, maxMp: 0 });
    const presence = new Map<string, Presence>([["a", { spawnAtMs: 0, arriveAtMs: 3_000, engageAtMs: 3_000 }]]);
    const stage = () => stageEncounter({ map, loop, heroStart: 400, key: "7", presence, animated: true, camera: sight,
      timeline: { durationMs: 0, events: [], combatants: [fighter("hero", "player"), fighter("a", "enemy")] } });
    const first = stage();
    const before = [0, 1_500, 3_000].map(t => first.sample("a", t));
    expect(outside(before[0] as { x: number; y: number }, view(720, 450, first.anchor))).toBe(true);
    size = { width: 320, height: 320 };
    expect([0, 1_500, 3_000].map(t => stage().sample("a", t))).toEqual(before);
  });
});
