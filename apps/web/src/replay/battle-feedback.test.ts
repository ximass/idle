import { expect, test } from "vitest";
import { activeReaction, dominantReaction, impactOffset, reactionFor, reactionPose } from "./battle-feedback";

test("o impulso é limitado e só acompanha dano direto pesado ou crítico", () => {
  const hit = { kind: "attack", hit: true, blocked: false, critical: true, damage: 25, atMs: 0, sourceId: "a", targetId: "b" } as const;
  expect([-1, 0, 32, 64, 96, 128].map(age => impactOffset(hit, true, age))).toEqual([0, 2, -1, 1, -1, 0]);
  expect(impactOffset(hit, false, 0)).toBe(0);
  expect(impactOffset({ ...hit, critical: false }, true, 0)).toBe(0);
  expect(impactOffset({ ...hit, hit: false }, true, 0)).toBe(0);
  expect(impactOffset({ ...hit, absorbedDamage: 25, damage: 0 }, true, 0)).toBe(0);
  expect(impactOffset({ ...hit, critical: false, skillId: "meteor" }, true, 0)).toBe(2);
});

const attack = { kind: "attack", hit: true, blocked: false, critical: false, damage: 18, atMs: 800, sourceId: "a", targetId: "b" } as const;

test("o impulso depende do contato direto e respeita bloqueio parcial e absorção total", () => {
  expect(reactionFor(attack, "rogue", true, -1)).toBeUndefined();
  expect(reactionFor({ ...attack, hit: false, damage: 0 }, "rogue", true, 0)).toBeUndefined();
  expect(reactionFor({ ...attack, damage: 0 }, "rogue", true, 0)).toBeUndefined();
  expect(reactionFor({ ...attack, damage: 0, blocked: true, absorbedDamage: 18 }, "rogue", true, 0)).toBeUndefined();
  expect(reactionFor({ ...attack, skillId: "fireball" }, "mage", false, 0)).toBeUndefined();
  expect(reactionFor({ ...attack, kind: "heal", amount: 18 }, "cleric", true, 0)).toBeUndefined();
  for (const damage of [0, 4]) {
    const block = reactionFor({ ...attack, blocked: true, damage }, "warrior", true, 32);
    if (!block) throw new Error("Bloqueio sem reação");
    expect(block.kind).toBe("block");
    expect(reactionPose(block, -1)).toEqual({ dx: -2, angle: -0, hitAge: Infinity });
  }
});

test.each([
  ["warrior", "heavy", 62, 12, 310],
  ["rogue", "dagger", 24, 4, 132],
  ["archer", "arrow", 26, 8, 184],
  [null, "normal", 42, 7, 240],
] as const)("o golpe de %s tem pico, simetria e retorno à posição de combate", (source, kind, peak, distance, duration) => {
  const reaction = reactionFor(attack, source, true, peak);
  if (!reaction) throw new Error("Contato sem reação");
  expect(reaction.kind).toBe(kind);
  const right = reactionPose(reaction, 1);
  const left = reactionPose(reaction, -1);
  expect(right.dx).toBe(distance);
  expect(left.dx).toBe(-distance);
  expect(left.angle).toBe(-right.angle);
  expect(reactionPose({ ...reaction, age: 0 }, 1).dx).toBe(0);
  expect(reactionPose({ ...reaction, age: duration - 1 }, 1).dx).toBeLessThan(0.01);
  expect(activeReaction({ ...reaction, age: duration })).toBeUndefined();
});

test("crítico mantém somente a pose de impacto e o contato mais recente substitui o anterior", () => {
  const critical = reactionFor({ ...attack, critical: true }, "warrior", true, 62);
  const quick = reactionFor(attack, "rogue", true, 62);
  if (!critical || !quick) throw new Error("Contatos ausentes");
  const peak = reactionPose(critical, 1);
  expect(reactionPose({ ...critical, age: 110 }, 1)).toEqual(peak);
  expect(reactionPose({ ...critical, age: 111 }, 1).dx).toBeLessThan(peak.dx);
  expect(dominantReaction(critical, quick)).toBe(critical);
  expect(dominantReaction(quick, critical)).toBe(critical);
  expect(dominantReaction(critical, { ...quick, age: 10 }).kind).toBe("dagger");
  expect(activeReaction(dominantReaction({ ...critical, age: 180 }, { ...quick, age: 133 }))).toBeUndefined();
  expect(reactionPose(critical, 1)).toEqual(peak);
});

test("o elemento vem da habilidade confirmada e não implica uma aflição", () => {
  for (const [skillId, kind] of [["fireball", "fire"], ["meteor", "fire"], ["ice-lance", "frost"], ["holy-judgment", "holy"]] as const) {
    expect(reactionFor({ ...attack, skillId }, kind === "holy" ? "cleric" : "mage", true, 12)?.kind).toBe(kind);
  }
});

test("um contra-ataque simultâneo mantém o alcance das duas armas, inclusive pela retaguarda", () => {
  const thrust = reactionFor(attack, "rogue", true, 24);
  const strike = reactionFor(attack, "warrior", true, 62);
  if (!thrust || !strike) throw new Error("Contatos ausentes");
  expect(reactionPose(thrust, -1, attack.atMs).dx).toBe(-2);
  expect(reactionPose(strike, 1, attack.atMs)).toMatchObject({ dx: 2, angle: 0 });
  expect(reactionPose(thrust, -1, attack.atMs + 160).dx).toBe(-4);
});
