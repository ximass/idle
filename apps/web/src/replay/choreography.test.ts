import type { ReplayCombatant } from "@medieval-rpg/contracts";
import { expect, test } from "vitest";
import { attackLeadMs, attackMotion, attackRecoveryMs, formationFor, meleeMotion, motionAt, placeBattleLabel, rogueDodge, strikeFor, strikeMotion, trioRoute, type MeleeApproach } from "./choreography";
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

test("a adaga alcança o lobo em qualquer pista, mesmo entre retaguardas e durante o bote", () => {
  const positions = ["front", "middle", "rear"] as const;
  for (const side of ["player", "enemy"] as const) {
    for (const position of positions) {
      const home = formationFor({ ...fighter, classId: "rogue", side, position }, 0);
      const base = motionAt(home, "combat", 0, 0);
      for (const lane of positions) {
        const wolf: ReplayCombatant = { ...fighter, side: side === "player" ? "enemy" : "player",
          position: lane, id: "wolf", classId: null, monsterId: "den-wolf" };
        const enemy = formationFor(wolf, 0);
        const bite = meleeMotion(motionAt(enemy, "combat", 0, 0), enemy, home, 0);
        for (const target of [enemy, bite]) {
          const pose = (age: number) => strikeMotion("thrust", base, home, target, age, wolf);
          const contact = pose(0);
          expect((target.x - contact.x) * contact.facing).toBe(50);
          expect(Math.abs(target.y - contact.y)).toBeLessThanOrEqual(15);
          expect(pose(64)).toEqual(contact);
          expect(pose(-attackLeadMs)).toEqual(base);
          expect(pose(attackRecoveryMs)).toEqual(base);
          expect(pose(0)).toEqual(contact);
        }
      }
    }
  }
});

test("a estocada do Covil contorna o Paladino e volta à retaguarda sem saltos", () => {
  const home = formationFor({ ...fighter, classId: "rogue", position: "rear" }, 2);
  const base = motionAt(home, "combat", 0, 0);
  const wolf: ReplayCombatant = { ...fighter, side: "enemy", classId: null, monsterId: "den-wolf" };
  const target = { x: 277, y: 178 };
  const pose = (age: number) => strikeMotion("thrust", base, home, target, age, wolf);
  expect(pose(-160).y).toBeLessThan(home.y);
  expect(pose(0)).toMatchObject({ facing: -1, x: 327, y: 165 });
  let previous = base;
  for (let age = -attackLeadMs; age <= attackRecoveryMs; age++) {
    const next = pose(age);
    expect(Math.hypot(next.x - previous.x, next.y - previous.y)).toBeLessThan(1.1);
    previous = next;
  }
  expect(previous).toEqual(base);
});

test("dois Ladinos em investidas opostas dividem a distância sem trocar de lado", () => {
  const left = { ...fighter, classId: "rogue" as const, position: "middle" as const };
  const right = { ...left, id: "opponent", side: "enemy" as const, position: "rear" as const };
  const a = formationFor(left, 1);
  const b = formationFor(right, 2);
  for (const age of [-160, 0, 64, 180, 440]) {
    const player = strikeMotion("thrust", motionAt(a, "combat", 0, 0), a, b, 0, right, age);
    const enemy = strikeMotion("thrust", motionAt(b, "combat", 0, 0), b, a, age, left, 0);
    expect(enemy.x - player.x).toBeCloseTo(44);
    expect(Math.abs(enemy.y - player.y)).toBeLessThanOrEqual(10);
  }
});

test("só o Paladino com escudo na mão secundária usa a investida", () => {
  const shield = { slot: "off-hand", definitionId: "wooden-shield", definitionVersion: "1" } as const;
  expect(strikeFor(fighter)).toBeUndefined();
  expect(strikeFor({ ...fighter, equipmentAppearance: [shield] })).toBe("shield");
  expect(strikeFor({ ...fighter, equipmentAppearance: [{ ...shield, slot: "main-hand" }] })).toBeUndefined();
  expect(strikeFor({ ...fighter, classId: "warrior", equipmentAppearance: [shield] })).toBe("heavy");
});

test("o Guerreiro ainda prepara o corte quando o Paladino já avança, com contato simultâneo", () => {
  const warrior = { ...fighter, classId: "warrior" as const };
  const paladin: ReplayCombatant = { ...fighter, side: "enemy", id: "guard",
    equipmentAppearance: [{ slot: "off-hand", definitionId: "wooden-shield", definitionVersion: "1" }] };
  const a = formationFor(warrior, 0);
  const b = formationFor(paladin, 0);
  const swing = (t: number) => strikeMotion("heavy", motionAt(a, "combat", 0, 0), a, b, t, paladin, t);
  const rush = (t: number) => strikeMotion("shield", motionAt(b, "combat", 0, 0), b, a, t, warrior, t);
  expect(swing(-180).x).toBeLessThan(a.x);
  expect(rush(-180).x).toBeLessThan(b.x);
  expect(rush(0).x - swing(0).x).toBe(44);
  expect(rush(96)).toEqual(rush(0));
  expect(swing(96)).toEqual(swing(0));
  expect(swing(attackRecoveryMs)).toMatchObject({ x: a.x, y: a.y });
  expect(rush(attackRecoveryMs)).toMatchObject({ x: b.x, y: b.y });
});

test("o desvio do Ladino respeita a estocada, o dano simultâneo e a volta à posição inicial", () => {
  const dodge = (ms: number) => rogueDodge(ms, Infinity, Infinity);
  expect([-128, 0, 40, 248, Infinity].map(dodge)).toEqual([0, 1, 1, 0, 0]);
  expect(dodge(-64)).toBeCloseTo(0.5);
  expect(dodge(144)).toBeCloseTo(0.5);
  expect(rogueDodge(0, 0, Infinity)).toBe(0);
  expect(rogueDodge(0, Infinity, 0)).toBe(0);
});

test("a cura desvia lateralmente de um atacante que cruza a pista acima do alvo", () => {
  const box = placeBattleLabel({ x: 225, y: 94 }, 30, 18, [{ x: 202, y: 32, width: 46, height: 76 }]);
  expect(box?.y).toBe(76);
  expect(box?.x).toBe(170);
});

test("o recorte em retrato mantém a entrada das duas retaguardas e os avisos dentro da tela", () => {
  const inset = 45;
  for (const side of ["player", "enemy"] as const) {
    const rear = formationFor({ ...fighter, position: "rear", side }, 2);
    const start = motionAt(rear, "combat", -entranceMs, 0, undefined, entranceMs, inset);
    expect(start.x - 38).toBeGreaterThanOrEqual(inset);
    expect(start.x + 38).toBeLessThanOrEqual(512 - inset);
    const label = placeBattleLabel(start, 156, 24, [], inset);
    expect(label?.x).toBe(side === "player" ? inset : 512 - inset - 156);
  }
});

test("três aliados chegam a portas distintas do mesmo alvo, de ambos os lados, e refazem a passada", () => {
  const roles = [["front", "heavy"], ["middle", "standard"], ["rear", "thrust"]] as const;
  for (const side of ["player", "enemy"] as const) {
    const opponent = { ...fighter, id: "alvo", side: side === "player" ? "enemy" as const : "player" as const,
      classId: null, monsterId: "den-wolf", position: "front" as const };
    const targetHome = formationFor(opponent, 0);
    const paths = roles.map(([position, style], i) => ({
      home: formationFor({ ...fighter, side, position }, i), targetHome, targetId: opponent.id, style,
    }));
    const poses = (age: number) => {
      const group = paths.map(intent => ({ ...intent, age }));
      return group.map(intent => {
        const params = trioRoute(intent, group);
        expect(trioRoute(intent, group.toReversed())).toEqual(params);
        return strikeMotion(intent.style, motionAt(intent.home, "combat", 0, 0), intent.home, targetHome, age,
          opponent, Infinity, params);
      });
    };
    const contact = poses(0);
    expect(contact[0]?.y).toBe(targetHome.y);
    expect(contact[1]?.y).toBe(targetHome.y + 29);
    expect(contact[2]?.y).toBe(targetHome.y - 29);
    expect(contact[2]?.facing).toBe(targetHome.direction);
    expect(contact).toEqual(poses(63));
    for (let i = 0; i < paths.length; i++) {
      const path = paths[i];
      if (!path) throw new Error("Percurso ausente.");
      const base = motionAt(path.home, "combat", 0, 0);
      expect(poses(-attackLeadMs)[i]).toEqual(base);
      const steps = [-60, 0, 180, 250, 320].map(age => poses(age)[i]?.walkDistance);
      // A arma pesada na frente pode já alcançar o alvo com os pés plantados.
      if (i > 0) {
        expect(steps.every(s => s !== null && s !== undefined)).toBe(true);
        for (let k = 1; k < steps.length; k++) expect(steps[k]).toBeGreaterThan(steps[k - 1] ?? 0);
      }
      expect(poses(attackRecoveryMs)[i]).toEqual(base);
    }
  }
});

test("cruzamentos de pistas usam desvios espelhados, contínuos e nulos no contato", () => {
  const routes = (side: "player" | "enemy") => {
    const other = side === "player" ? "enemy" : "player";
    const lanes = [["middle", "rear"], ["rear", "middle"]] as const;
    return lanes.map(([from, to], i) => {
      const opponent = { ...fighter, id: String(i), side: other, position: to } as const;
      return { home: formationFor({ ...fighter, side, position: from }, i),
        targetHome: formationFor(opponent, i), targetId: opponent.id, opponent, style: "standard" as MeleeApproach };
    });
  };
  const measure = (side: "player" | "enemy", age: number) => {
    const group = routes(side).map(intent => ({ ...intent, age }));
    return group.map(intent => {
      const route = trioRoute(intent, group);
      const base = motionAt(intent.home, "combat", 0, 0);
      const plain = strikeMotion(intent.style, base, intent.home, intent.targetHome, age, intent.opponent);
      const pose = strikeMotion(intent.style, base, intent.home, intent.targetHome, age, intent.opponent, Infinity, route);
      if (age === 0) expect(pose.x).toBe(plain.x);
      if (age === -120) expect(Math.abs(pose.x - plain.x)).toBeGreaterThan(22);
      // Um contato que acabou nunca muda a rota do outro nem gera saltos ao sair da janela.
      expect(trioRoute(intent, group.map(g => ({ ...g, age: attackRecoveryMs })))).toEqual({ shared: 0, crossing: 0 });
      return pose;
    });
  };
  for (let t = -attackLeadMs; t <= attackRecoveryMs; t += 10) {
    const [a, b] = measure("player", t);
    const [mirrorA, mirrorB] = measure("enemy", t);
    if (!a || !b || !mirrorA || !mirrorB) throw new Error("Rotas de trio ausentes.");
    expect(512 - a.x).toBeCloseTo(mirrorA.x);
    expect(512 - b.x).toBeCloseTo(mirrorB.x);
    expect(a.y).toBe(mirrorA.y);
    expect(b.y).toBe(mirrorB.y);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(24);
  }
});

test("a entrada ou saída de um contragolpe não teletransporta o Ladino de meio/costas através do alvo", () => {
  const opponent = { ...fighter, id: "opponent", classId: "warrior", side: "enemy", position: "front" } as const;
  const target = formationFor(opponent, 0);
  // Nos dois casos a janela do guerreiro abre/fecha exatamente no contato do Ladino.
  for (const position of ["middle", "rear"] as const) for (const offset of [attackLeadMs, -attackRecoveryMs]) {
    const home = formationFor({ ...fighter, classId: "rogue", position }, 0);
    const base = motionAt(home, "combat", 0, 0);
    let previous = base;
    for (let age = -attackLeadMs; age <= attackRecoveryMs; age++) {
      const otherAge = age - offset;
      const present = otherAge >= -attackLeadMs && otherAge < attackRecoveryMs;
      const pose = strikeMotion("thrust", base, home, target, age, opponent, present ? otherAge : Infinity);
      expect(Math.hypot(pose.x - previous.x, pose.y - previous.y)).toBeLessThan(1.3);
      previous = pose;
    }
    expect(previous).toEqual(base);
  }
});
