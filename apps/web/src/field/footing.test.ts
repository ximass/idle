import type { ReplayCombatant } from "@medieval-rpg/contracts";
import { describe, expect, it } from "vitest";
import dungeon from "../../e2e/fixtures/dungeon-run.json" with { type: "json" };
import eldoria from "../../e2e/fixtures/eldoria-trechos.json" with { type: "json" };
import wave from "../../e2e/fixtures/wave-trecho.json" with { type: "json" };
import type { BattleTimeline } from "../replay/timeline";
import { partyOffsets } from "./encounter";
import type { FieldMap } from "./field-map";
import { type FieldView, FieldWorld } from "./field-world";
import { groundOf } from "./ground";
import { eldoriaOutskirtsMap } from "./maps/eldoria-outskirts";
import { fangDenMap } from "./maps/fang-den";
import { greenFieldsMap } from "./maps/green-fields";
import { hollowOakClearingMap } from "./maps/hollow-oak-clearing";
import { mistHollowMap } from "./maps/mist-hollow";
import { whisperingThicketMap } from "./maps/whispering-thicket";
import { insideObstacle } from "./path";
import { type EncounterWaves, wavePresence } from "./waves";

/** Combates reais do motor, encenados em vários pontos de cada mapa: ninguém pisa no cenário. */
type Recorded = Pick<BattleTimeline, "durationMs" | "events" | "casts"> & {
  readonly combatants: readonly ReplayCombatant[]; readonly waves?: EncounterWaves };
const recorded = (value: unknown) => value as Recorded;
const green = recorded({ ...wave, waves: { total: wave.total, presence: wave.presence } });
const places: readonly { map: FieldMap; fights: readonly Recorded[]; room: boolean }[] = [
  { map: greenFieldsMap, fights: [green], room: false },
  { map: eldoriaOutskirtsMap, fights: [recorded(eldoria.outskirts)], room: false },
  { map: whisperingThicketMap, fights: [recorded(eldoria.thicket)], room: false },
  { map: mistHollowMap, fights: [recorded(eldoria.mist)], room: false },
  { map: hollowOakClearingMap, fights: [recorded(eldoria.clearing)], room: false },
  { map: fangDenMap, fights: dungeon.rooms.map(recorded), room: true },
];
const views: Readonly<Record<string, FieldView>> = {
  computador: { width: 720, height: 450, offset: { x: 0, y: 0 }, margin: { top: 60, bottom: 60 }, aside: 40 },
  celular: { width: 320, height: 640, offset: { x: 0, y: 0 }, margin: { top: 110, bottom: 150 }, aside: 40 },
};
const cases = places.flatMap(place => Object.entries(views).map(([screen, view]) => ({ ...place, screen, view, id: place.map.id })));

describe.each(cases)("$id no $screen", ({ map, fights, room, view }) => {
  const ground = groundOf(map.obstacles, map);
  const world = () => new FieldWorld({ map, view, onCamera: () => {} });

  it("as clareiras e os surgimentos ficam no mesmo chão contínuo", () => {
    for (const point of [...map.route, ...map.spawns]) expect(ground.free(point), `${point.x},${point.y}`).toBe(true);
  });

  it("no percurso, ninguém atravessa objeto, rocha ou a borda", () => {
    const { loop } = world();
    const offsets = room ? Object.values(partyOffsets) : [{ x: 0, y: 0 }];
    for (let d = 0; d < loop.length; d += 6) for (const offset of offsets) {
      const at = loop.at(d), point = { x: at.x + offset.x, y: at.y + offset.y };
      expect(insideObstacle(point, map.obstacles, 0), `${Math.round(point.x)},${Math.round(point.y)}`).toBeUndefined();
    }
  });

  it("na entrada, na espera e nos golpes, ninguém pisa no cenário", () => {
    const wrong = new Set<string>();
    const starts = room ? 1 : 16;
    for (let start = 0; start < starts; start++) for (const [index, fight] of fights.entries()) {
      const field = world();
      if (!room) field.setHeroDistance(field.loop.length * start / starts);
      const stage = field.stage(`${start}-${index}`, { ...fight, completed: true } as BattleTimeline, true,
        fight.waves && wavePresence(fight.waves), room ? index : undefined);
      for (const { id } of fight.combatants) for (let t = -480; t < fight.durationMs; t += 48) {
        const pose = stage.sample(id, t);
        if (!pose?.visible) continue;
        const near = ground.nearest(pose);
        // Longe do chão livre: rocha maciça ou fora do mapa, onde não há elipse.
        if (insideObstacle(pose, map.obstacles, 0) || Math.hypot(near.x - pose.x, near.y - pose.y) > 24) {
          wrong.add(`${id} em ${Math.round(pose.x)},${Math.round(pose.y)}`);
        }
      }
    }
    expect([...wrong].slice(0, 5)).toEqual([]);
  });
});
