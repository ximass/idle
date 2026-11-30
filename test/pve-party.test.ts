import { expect, test } from "vitest";
import { greenFieldsParty, mvpAlphaContent, mvpAlphaPartyRules, mvpAlphaRules, soloReferenceBuilds } from "../packages/game-content/src/index.js";
import { advancePveParty, experienceForLevel, type PveActivityDefinition, simulate, startPveParty } from "../packages/game-engine/src/index.js";
import type { ClassId, CombatPosition, PveParty, PvePartyCharacter } from "../packages/game-types/src/index.js";

const definition: PveActivityDefinition = {
  location: greenFieldsParty, rules: mvpAlphaPartyRules, combatRules: mvpAlphaRules, content: mvpAlphaContent,
};
const seed = "m3-trio";
const potion = definition.rules.potion.itemId;
const reserved = [{ itemId: potion, quantity: 4n }];

function member(classId: ClassId, position: CombatPosition, level = 4): PvePartyCharacter {
  const { weaponId, actions } = soloReferenceBuilds[classId];
  return {
    id: classId, classId, position, level, weaponId,
    experience: experienceForLevel(level, definition.rules.experienceCurve),
    allocated: { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 },
    modifiers: [], resources: null,
    skillLoadout: { actions: actions.map((action) => ({ ...action, rank: 1 })), passives: [] },
  };
}

const mage = member("mage", "middle", 7);
const archer = member("archer", "rear");
const rogue = member("rogue", "front");
const party: PveParty = [archer, mage, rogue];

test("fixa uma posição por integrante, sem exigir Guerreiro, Clérigo ou Paladino", () => {
  const start = startPveParty({ party, seed, reserved }, definition);
  expect(start.members.map(({ character }) => [character.id, character.position])).toEqual([
    ["rogue", "front"], ["mage", "middle"], ["archer", "rear"],
  ]);
  expect(() => startPveParty({ party: [archer, mage, archer], seed, reserved }, definition)).toThrow(/distintos/);
  expect(() => startPveParty({ party: [archer, mage, { ...rogue, position: "rear" }], seed, reserved }, definition)).toThrow(/distintos/);
  expect(() => advancePveParty({ ...start, members: start.members.slice(0, 2) }, definition,
    { untilMs: 1, reserved, closing: false })).toThrow(/trio obrigatório/);

  const batch = advancePveParty(start, definition, { untilMs: 90_000, reserved, closing: false });
  const record = batch.lastEncounter;
  if (record === null) throw new Error("Encontro não concluído.");
  const replay = simulate(record.input, definition.combatRules, definition.content, { trace: true });
  expect(replay.status).toBe("completed");
  if (replay.status !== "completed") throw new Error("Replay inválido.");
  const enemyAttack = replay.trace?.find((event) => event.kind === "basic-attack" && event.attackerId.startsWith("encounter-enemy"));
  expect(enemyAttack).toMatchObject({ targetId: rogue.id });
  expect(batch.totals.victories).toBeGreaterThan(0);
});

test("preserva recursos individuais e recompensas do grupo com retomadas em busca, combate e recuperação", () => {
  const initialParty: PveParty = [
    archer, { ...mage, resources: { hp: 0, mp: 0 } }, { ...rogue, resources: { hp: 20, mp: 5 } },
  ];
  const start = startPveParty({ party: initialParty, seed, reserved }, definition);
  const snapshot = JSON.stringify(start);
  const recovering = advancePveParty(start, definition, { untilMs: 60_000, reserved, closing: false });
  expect(recovering.checkpoint.phase).toMatchObject({ kind: "party-recovering", untilMs: 120_000 });
  expect(recovering.members[1]?.resources.hp).toBeGreaterThan(0);
  expect(recovering.members[2]?.resources).toEqual(start.members[2]?.resources);
  const whole = advancePveParty(start, definition, { untilMs: 600_000, reserved, closing: true });
  let checkpoint = start;
  let remaining = 4n;
  let gold = 0n;
  let victories = 0;
  const experience = new Map<string, bigint>();
  for (const cut of [25, 60_000, 120_000, 125_001, 128_800, 201_009, 600_000]) {
    const batch = advancePveParty(JSON.parse(JSON.stringify(checkpoint)), definition, {
      untilMs: cut, closing: cut === 600_000, reserved: [{ itemId: potion, quantity: remaining }],
    });
    checkpoint = batch.checkpoint;
    remaining -= batch.consumed[0]?.quantity ?? 0n;
    gold += batch.gold;
    victories += batch.totals.victories;
    for (const current of batch.members) {
      experience.set(current.characterId, (experience.get(current.characterId) ?? 0n) + current.experience);
    }
  }
  expect(JSON.stringify(start)).toBe(snapshot);
  expect(checkpoint).toEqual(whole.checkpoint);
  expect(gold).toBe(whole.gold);
  expect(victories).toBe(whole.totals.victories);
  expect(remaining).toBe(4n - (whole.consumed[0]?.quantity ?? 0n));
  expect(whole.members.map(({ characterId, experience: xp }) => experience.get(characterId) === xp)).toEqual([true, true, true]);
  expect(whole.members[1]?.level).toBeGreaterThan(whole.members[0]?.level ?? 0);
});

test("nocaute desloca ataques para a linha viva e só a terceira eliminação consecutiva encerra o trio", () => {
  const brutal = {
    ...definition,
    content: {
      ...definition.content,
      monsters: definition.content.monsters.map((monster) => ({
        ...monster,
        secondaryStats: { ...monster.secondaryStats, maxHp: 100_000, physicalAttack: 1_000 },
      })),
    },
  };
  const start = startPveParty({ party, seed, reserved: [] }, brutal);
  const batch = advancePveParty(start, brutal, { untilMs: 500_000, reserved: [], closing: false });
  expect(batch).toMatchObject({
    checkpoint: { consecutiveFailures: 3, phase: { kind: "ended" } },
    totals: { victories: 0, defeats: 3, draws: 0, interrupted: 0 },
    endReason: "defeat-limit", gold: 0n, loot: [],
  });
  for (const fighter of batch.members) expect(fighter).toMatchObject({ experience: 0n, resources: { hp: 0 } });
  const record = batch.lastEncounter;
  if (record === null) throw new Error("Encontro não concluído.");
  const replay = simulate(record.input, brutal.combatRules, brutal.content, { trace: true });
  if (replay.status !== "completed") throw new Error("Replay inválido.");
  const knockouts = replay.trace?.flatMap((event) => event.kind === "knockout" ? [event.combatantId] : []);
  expect(knockouts).toEqual([rogue.id, mage.id, archer.id]);
  const basicTargets = replay.trace?.flatMap((event) =>
    event.kind === "basic-attack" && event.attackerId.startsWith("encounter-enemy") ? [event.targetId] : []) ?? [];
  expect([...new Set(basicTargets.filter((id) => id !== rogue.id))]).toEqual([mage.id, archer.id]);
});

test("um empate com sobreviventes segue a atividade, exceto no corte que interrompe o encontro", () => {
  const timeout = { ...definition, rules: { ...definition.rules, encounterMaxMs: 1 } };
  const start = startPveParty({ party, seed, reserved: [] }, timeout);
  const open = advancePveParty(start, timeout, { untilMs: 5_001, reserved: [], closing: false });
  expect(open.checkpoint.phase.kind).toBe("fighting");
  const cut = advancePveParty(open.checkpoint, timeout, { untilMs: 5_001, reserved: [], closing: true });
  expect(cut).toMatchObject({ totals: { draws: 0, interrupted: 1 }, gold: 0n, loot: [] });
  expect(cut.members).toEqual(open.members);
  const resumed = advancePveParty(open.checkpoint, timeout, { untilMs: 30_000, reserved: [], closing: false });
  expect(resumed).toMatchObject({ checkpoint: { consecutiveFailures: 0 }, endedAtMs: null, gold: 0n });
  expect(resumed.totals.draws).toBeGreaterThan(3);
});

test("sobreviventes concluem a vitória e preservam os próprios recursos enquanto um aliado se recupera", () => {
  const activity = { ...definition, rules: {
    ...definition.rules, rest: { ...definition.rules.rest, hpBelowBps: 0, mpBelowBps: 0 },
  } };
  const start = startPveParty({
    party: [
      { ...rogue, resources: { hp: 35, mp: 0 }, skillLoadout: { actions: [], passives: [] } },
      { ...mage, level: 4, experience: rogue.experience, skillLoadout: { actions: [], passives: [] },
        modifiers: [{ kind: "flat", stat: "maxHp", amount: 800 }, { kind: "flat", stat: "magicAttack", amount: 90 }] },
      { ...archer, skillLoadout: { actions: [], passives: [] } },
    ],
    seed: "m3-partial", reserved: [],
  }, activity);
  const victory = advancePveParty(start, activity, { untilMs: 20_000, reserved: [], closing: false });
  expect(victory).toMatchObject({
    totals: { victories: 1, defeats: 0 }, lastEncounter: { outcome: "victory" },
    checkpoint: { consecutiveFailures: 0, phase: {
      kind: "party-recovering", recoveries: [{ characterId: rogue.id, from: { hp: 0 } }],
    } },
  });
  expect(victory.members.every(({ experience }) => experience > 0n)).toBe(true);
  const followup = advancePveParty(victory.checkpoint, activity, { untilMs: 80_000, reserved: [], closing: false });
  expect(followup.members[0]?.resources.hp).toBeGreaterThan(victory.members[0]?.resources.hp ?? 0);
  expect(followup.members.slice(1).map(({ resources }) => resources)).toEqual(victory.members.slice(1).map(({ resources }) => resources));
});
