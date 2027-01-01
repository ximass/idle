import type { ReplayCombatant } from "@medieval-rpg/contracts";
import { describe, expect, it } from "vitest";
import type { BattleTimeline } from "../replay/timeline";
import { heroSpeed, type Presence, stageEncounter } from "./encounter";
import type { FieldMap } from "./field-map";
import { eldoriaOutskirtsMap } from "./maps/eldoria-outskirts";
import { fangDenMap } from "./maps/fang-den";
import { greenFieldsMap } from "./maps/green-fields";
import { hollowOakClearingMap } from "./maps/hollow-oak-clearing";
import { mistHollowMap } from "./maps/mist-hollow";
import { whisperingThicketMap } from "./maps/whispering-thicket";
import { headingView, makePath, routeLoop, viewToward } from "./path";

const climbing = (degrees: number) => viewToward(Math.cos(degrees * Math.PI / 180), -Math.sin(degrees * Math.PI / 180));

describe("vista pelo rumo", () => {
  it("de costas só quando sobe mais que ~24 graus, para qualquer lado", () => {
    expect([0, 20, 30, 90, 150, 160, 180].map(climbing)).toEqual(["front", "front", "back", "back", "back", "front", "front"]);
    expect(viewToward(0, 10)).toBe("front");
    expect(viewToward(0, 0)).toBe("front");
  });

  it("um degrau miúdo do contorno não troca a vista", () => {
    const path = makePath([{ x: 0, y: 100 }, { x: 100, y: 100 }, { x: 104, y: 94 }, { x: 200, y: 94 }]);
    for (let d = 0; d <= path.length; d += 2) expect(headingView(path, d)).toBe("front");
  });

  it("no circuito a janela dá a volta; no percurso aberto, para nas pontas", () => {
    const loop = makePath([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 100 }, { x: 0, y: 0 }], true);
    expect(headingView(loop, 0)).toBe(headingView(loop, loop.length));
    const up = makePath([{ x: 0, y: 100 }, { x: 0, y: 0 }]);
    expect([headingView(up, 0), headingView(up, up.length)]).toEqual(["back", "back"]);
  });

  /** Menor trecho, em ms de caminhada, entre duas trocas de vista no circuito de cada mapa. */
  const shortestMs = 150;
  it.each([greenFieldsMap, eldoriaOutskirtsMap, whisperingThicketMap, mistHollowMap, hollowOakClearingMap, fangDenMap])(
    "$id: o herói não pisca entre frente e costas", (map) => {
      const loop = routeLoop(map);
      const changes: number[] = [];
      for (let d = 0; d < loop.length; d++) if (headingView(loop, d) !== headingView(loop, d - 1)) changes.push(d);
      const runs = changes.map((d, i) => ((changes[i + 1] ?? (changes[0] as number) + loop.length) - d) / heroSpeed * 1000);
      expect(Math.min(...runs, Infinity)).toBeGreaterThanOrEqual(shortestMs);
    });
});

/** Chão aberto: o circuito sobe a 40 graus, desce e volta na horizontal. */
const open: FieldMap = {
  id: "aberto", width: 1200, height: 900, ground: "", props: "", propFrames: {}, placements: [], obstacles: [],
  route: [{ x: 200, y: 600 }, { x: 600, y: 264 }, { x: 1000, y: 600 }],
  spawns: [{ x: 220, y: 760 }],
};
const fighter = (id: string, side: "player" | "enemy", monsterId: string | null = null): ReplayCombatant => ({
  id, side, monsterId, classId: side === "player" ? "paladin" : null, level: 1, hp: 100, maxHp: 100, mp: 0, maxMp: 0,
});
const timeline: BattleTimeline = {
  durationMs: 0, events: [], combatants: [fighter("hero", "player"), fighter("wolf", "enemy", "wild-wolf")],
};
const loop = routeLoop(open);
const stageAt = (heroStart: number, presence?: ReadonlyMap<string, Presence>, map = open) =>
  stageEncounter({ map, loop: routeLoop(map), heroStart, key: "1", timeline, presence, animated: true });

describe("vista na encenação", () => {
  it("o herói anda de costas na subida, de frente na descida, e para de frente", () => {
    const up = stageAt(60);
    expect(up.sample("hero", -300)).toMatchObject({ view: "back" });
    expect(up.sample("hero", 1_500)).toMatchObject({ walkDistance: null, view: "front" });
    expect(stageAt(loop.length * 0.45).sample("hero", -300)).toMatchObject({ view: "front" });
  });

  it("o inimigo que vem de baixo anda de costas e chega de frente", () => {
    const flat = { ...open, route: [{ x: 100, y: 400 }, { x: 1100, y: 400 }] };
    const encounter = stageAt(100, undefined, flat);
    const { spawnAtMs, arriveAtMs } = encounter.presenceOf("wolf") as Presence;
    expect(encounter.sample("wolf", (spawnAtMs + arriveAtMs) / 2)).toMatchObject({ view: "back" });
    expect(encounter.sample("wolf", arriveAtMs + 100)).toMatchObject({ walkDistance: null, view: "front" });
  });

  it("quem espera bem abaixo do herói fica de costas; ao lado ou acima, de frente", () => {
    const flat = { ...open, route: [{ x: 100, y: 400 }, { x: 1100, y: 400 }] };
    const ids = Array.from({ length: 8 }, (_, i) => `wolf-${i}`);
    const many: BattleTimeline = { ...timeline, combatants: [fighter("hero", "player"), ...ids.map(id => fighter(id, "enemy", "wild-wolf"))] };
    const presence = new Map(ids.map(id => [id, { spawnAtMs: 0, arriveAtMs: 2_000, engageAtMs: Infinity }]));
    const encounter = stageEncounter({ map: flat, loop: routeLoop(flat), heroStart: 100, key: "1", timeline: many, presence, animated: true });
    const waiting = ids.map(id => encounter.sample(id, 3_000)).filter(found => !!found);
    for (const found of waiting) {
      const dx = encounter.anchor.x - found.x, dy = encounter.anchor.y - found.y;
      expect(found.view).toBe(-dy > Math.abs(dx) * Math.tan(Math.PI / 6) ? "back" : "front");
    }
    expect(waiting.map(({ view }) => view)).toContain("back");
    expect(waiting.map(({ view }) => view)).toContain("front");
  });
});
