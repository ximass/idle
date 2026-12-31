import type { ReplayCombatant, ReplayEvent } from "@medieval-rpg/contracts";
import { describe, expect, it } from "vitest";
import type { BattleTimeline } from "../replay/timeline";
import { type Presence, stageEncounter } from "./encounter";
import { greenFieldsMap as map } from "./maps/green-fields";
import { insideObstacle, routeLoop } from "./path";
import { arrangeRing, type RingEnemy } from "./ring";
import { castChange, chooseNames, enterFrom, type EncounterWaves, type NameCandidate, wavePresence, waveStatus } from "./waves";

const loop = routeLoop(map);
const fighter = (id: string, side: "player" | "enemy"): ReplayCombatant => ({
  id, side, monsterId: side === "enemy" ? "wild-wolf" : null, classId: side === "player" ? "warrior" : null,
  level: 1, hp: 100, maxHp: 100, mp: 0, maxMp: 0,
});
const down = (combatantId: string, atMs: number): ReplayEvent => ({ kind: "knockout", atMs, combatantId });
const waves: EncounterWaves = {
  total: 4,
  presence: [
    { combatantId: "a", wave: 0, spawnAtMs: 0, arriveAtMs: 3_000, engageAtMs: 3_000 },
    { combatantId: "b", wave: 0, spawnAtMs: 0, arriveAtMs: 3_000 },
    { combatantId: "c", wave: 1, spawnAtMs: 8_000, arriveAtMs: 11_000 },
  ],
};
const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe("presença e contagem das ondas", () => {
  it("engajamento ausente é desconhecido, não engajamento na chegada", () => {
    const presence = wavePresence(waves);
    expect(presence.get("a")?.engageAtMs).toBe(3_000);
    expect(presence.get("b")).toEqual({ spawnAtMs: 0, arriveAtMs: 3_000, engageAtMs: Infinity });
  });

  it("conta a onda, quem está de pé e quem caiu no instante do cursor", () => {
    expect(waveStatus(waves, [], 500)).toEqual({ wave: 1, total: 4, onField: ["a", "b"], fallen: [] });
    expect(waveStatus(waves, [down("a", 6_000)], 9_000)).toEqual({ wave: 2, total: 4, onField: ["b", "c"], fallen: ["a"] });
    expect(waveStatus(waves, [down("a", 6_000)], 5_999).fallen).toEqual([]);
  });

  it("quem é descoberto depois de surgir ainda entra andando", () => {
    const entry: Presence = { spawnAtMs: 8_000, arriveAtMs: 11_000, engageAtMs: Infinity };
    expect(enterFrom(entry, 7_900)).toBe(entry);
    expect(enterFrom(entry, 8_300).enterAtMs).toBe(8_300);
    expect(enterFrom(entry, 20_000).enterAtMs).toBe(10_400);
    // Nunca antes do surgimento confirmado.
    expect(enterFrom({ ...entry, arriveAtMs: 8_100 }, 8_050).enterAtMs).toBe(8_000);
  });
});

describe("atores incrementais", () => {
  const list = [fighter("hero", "player"), fighter("a", "enemy"), fighter("b", "enemy")];
  it("só cria os recém-chegados e não revive quem já foi liberado", () => {
    const change = castChange(["hero", "b"], new Set(["a"]), [...list, fighter("c", "enemy")]);
    expect(change).toMatchObject({ kind: "update", added: [{ id: "c" }] });
    expect(castChange(["hero", "a", "b"], new Set(), list)).toEqual({ kind: "update", added: [] });
  });
  it("refaz a cena quando alguém some da lista", () => {
    expect(castChange(["hero", "x"], new Set(), list)).toEqual({ kind: "rebuild" });
    expect(castChange(["hero"], new Set(["x"]), list)).toEqual({ kind: "rebuild" });
  });
});

describe("nomes onde cabem", () => {
  const candidate = (id: string, x: number, engaged: boolean, apart: number): NameCandidate => ({
    id, engaged, distance: apart, away: 1, name: { x: x - 40, y: 0, width: 80, height: 12 }, body: { x: x - 23, y: 12, width: 46, height: 50 },
  });
  it("prefere quem ataca e depois o mais próximo quando os nomes se sobrepõem", () => {
    const shown = chooseNames([candidate("near", 100, false, 10), candidate("attacker", 130, true, 90), candidate("far", 400, false, 300)]);
    expect([...shown.keys()]).toEqual(["attacker", "far"]);
    expect(chooseNames([candidate("near", 100, false, 10), candidate("other", 130, false, 90)]).has("near")).toBe(true);
  });
  it("escorrega o nome para longe do herói antes de desistir dele", () => {
    const shown = chooseNames([candidate("a", 100, true, 50)], [{ x: 40, y: 0, width: 46, height: 60 }]);
    expect(shown.get("a")).toBe(32);
    expect(chooseNames([candidate("a", 100, true, 50)], [{ x: 0, y: 0, width: 300, height: 60 }]).size).toBe(0);
  });
});

describe("anel de espera e vagas de ataque", () => {
  const anchor = loop.at(200);
  const enemy = (id: string, spawnAtMs: number, engageAtMs = Infinity, downAtMs = Infinity, side = 1): RingEnemy =>
    ({ id, spawnAtMs, engageAtMs, downAtMs, reach: 1, from: { x: anchor.x + side * 250, y: anchor.y } });

  it("quem ataca fica junto, quem espera fica separado e dos dois lados", () => {
    const places = arrangeRing(anchor, [enemy("a", 0, 3_000), enemy("b", 0), enemy("c", 8_000), enemy("d", 8_000)], map);
    const attacker = places.get("a")?.slot ?? anchor;
    expect(distance(attacker, anchor)).toBeLessThan(70);
    const waits = ["b", "c", "d"].map(id => places.get(id)?.wait ?? anchor);
    for (const [i, wait] of waits.entries()) {
      expect(distance(wait, anchor)).toBeGreaterThan(85);
      expect(distance(wait, attacker)).toBeGreaterThan(45);
      expect(insideObstacle(wait, map.obstacles)).toBeUndefined();
      for (const other of waits.slice(i + 1)) expect(distance(wait, other)).toBeGreaterThan(50);
    }
    expect(new Set(waits.map(wait => Math.sign(wait.x - anchor.x))).size).toBe(2);
  });

  it("não muda o lugar de ninguém quando a lista cresce ou o engajamento passa a ser conhecido", () => {
    const early = arrangeRing(anchor, [enemy("a", 0, 3_000), enemy("b", 0)], map);
    const later = arrangeRing(anchor, [enemy("a", 0, 3_000, 9_000), enemy("b", 0, 9_000), enemy("c", 8_000, Infinity, Infinity, -1)], map);
    expect(later.get("a")).toEqual(early.get("a"));
    expect(later.get("b")?.wait).toEqual(early.get("b")?.wait);
  });

  it("o inimigo sem engajamento conhecido para no anel e só então avança, sem salto", () => {
    const timeline: BattleTimeline = {
      durationMs: 9_000, events: [], combatants: [fighter("hero", "player"), fighter("a", "enemy"), fighter("b", "enemy")],
    };
    const stage = (presence: ReadonlyMap<string, Presence>) =>
      stageEncounter({ map, loop, heroStart: 200, key: "7", timeline, presence, animated: true });
    const unknown = stage(wavePresence(waves));
    const known = stage(wavePresence({ ...waves,
      presence: waves.presence.map(entry => entry.combatantId === "b" ? { ...entry, engageAtMs: 9_000 } : entry) }));
    for (const t of [500, 2_000, 3_000, 5_000, 8_999]) expect(known.sample("b", t)).toEqual(unknown.sample("b", t));
    expect(distance(unknown.sample("b", 60_000) ?? unknown.anchor, unknown.anchor)).toBeGreaterThan(85);
    let previous = known.sample("b", 8_900) ?? known.anchor;
    for (let t = 8_916; t < 10_500; t += 16) {
      const next = known.sample("b", t) ?? known.anchor;
      expect(distance(previous, next)).toBeLessThan(6);
      previous = next;
    }
    expect(distance(previous, known.anchor)).toBeLessThan(70);
  });
});

describe("nomes junto às bordas", () => {
  const area = { left: 0, right: 320, top: 100, bottom: 500 };
  const box = (x: number, y = 200) => ({ x, y, width: 90, height: 12 });
  const candidate = (id: string, x: number, y = 200) => ({ id, engaged: true, distance: 0, name: box(x, y),
    body: { x: x + 22, y: y + 12, width: 46, height: 60 }, away: (x < 160 ? -1 : 1) as 1 | -1 });

  it("desliza para dentro o nome que passaria da borda", () => {
    expect(chooseNames([candidate("a", -20)], [], area).get("a")).toBe(20);
    expect(chooseNames([candidate("b", 250)], [], area).get("b")).toBe(-20);
  });

  it("não mostra o nome de quem está fora da faixa ou sob o HUD", () => {
    expect(chooseNames([candidate("a", -80), candidate("b", 100, 90)], [], area).size).toBe(0);
  });
});

describe("anel em faixa estreita", () => {
  const anchor = { x: 760, y: 500 };
  const enemies: RingEnemy[] = ["a", "b", "c", "d"].map((id, i) => ({ id, from: { x: 962, y: 108 }, spawnAtMs: i * 100,
    engageAtMs: i ? Infinity : 500, downAtMs: Infinity, reach: 1 }));

  it("mantém os quatro dentro da faixa livre do HUD e separados", () => {
    const bounds = { left: 630, right: 890, top: 464, bottom: 548 };
    const places = arrangeRing(anchor, enemies, map, bounds);
    const spots = enemies.map(({ id, engageAtMs }) => {
      const place = places.get(id);
      if (!place) throw new Error("Sem lugar.");
      return Number.isFinite(engageAtMs) ? place.slot : place.wait;
    });
    for (const [i, a] of spots.entries()) {
      expect(a.x).toBeGreaterThanOrEqual(bounds.left);
      expect(a.x).toBeLessThanOrEqual(bounds.right);
      expect(a.y).toBeGreaterThanOrEqual(bounds.top);
      expect(a.y).toBeLessThanOrEqual(bounds.bottom);
      expect(Math.hypot(a.x - anchor.x, a.y - anchor.y)).toBeGreaterThan(40);
      for (const b of spots.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(40);
    }
  });
});
