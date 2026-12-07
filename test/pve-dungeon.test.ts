import { expect, test } from "vitest";
import {
  fangDen, greenFieldsParty, mvpAlphaContent, mvpAlphaPartyRules, mvpAlphaRules, mvpDungeonActivityRules, mvpDungeonContent,
  mvpDungeonRules, soloReferenceBuilds,
} from "../packages/game-content/src/index.js";
import {
  advancePveParty, experienceForLevel, type PveActivityDefinition, startPveParty, validateCombatContent,
} from "../packages/game-engine/src/index.js";
import type {
  ClassId, CombatContent, CombatPosition, DungeonDefinition, PveParty, PvePartyBatch, PvePartyCharacter, PvePartyCheckpoint,
} from "../packages/game-types/src/index.js";

const definition: PveActivityDefinition = {
  location: fangDen, rules: mvpDungeonActivityRules, combatRules: mvpDungeonRules, content: mvpDungeonContent,
};
const seed = "m3-dungeon";
const potion = definition.rules.potion.itemId;
const hourMs = 3_600_000;

function member(classId: ClassId, position: CombatPosition, level = 6): PvePartyCharacter {
  const { weaponId, actions } = soloReferenceBuilds[classId];
  return {
    id: classId, classId, position, level, weaponId,
    experience: experienceForLevel(level, definition.rules.experienceCurve),
    allocated: { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 },
    modifiers: [], resources: null,
    skillLoadout: { actions: actions.map((action) => ({ ...action, rank: 1 })), passives: [] },
  };
}

const party: PveParty = [member("warrior", "front"), member("mage", "middle"), member("archer", "rear")];
const stageOrder = [...fangDen.stages, fangDen.boss].map(({ monsterId }) => monsterId);

/** Avança em passos curtos para observar cada encontro concluído, na ordem. */
function encounters(start: PvePartyCheckpoint, def: PveActivityDefinition, untilMs: number, stepMs = 1_000) {
  let checkpoint = start;
  const records: NonNullable<PvePartyBatch["lastEncounter"]>[] = [];
  const batches: PvePartyBatch[] = [];
  for (let at = stepMs; at <= untilMs; at += stepMs) {
    const batch = advancePveParty(checkpoint, def, { untilMs: at, closing: false, reserved: [] });
    batches.push(batch);
    checkpoint = batch.checkpoint;
    if (batch.lastEncounter !== null) records.push(batch.lastEncounter);
    if (batch.endedAtMs !== null) break;
  }
  return { checkpoint, records, batches };
}

function contentWithBoss(changes: Partial<CombatContent["monsters"][number]["secondaryStats"]>, actions = false): CombatContent {
  return {
    ...mvpDungeonContent,
    monsters: mvpDungeonContent.monsters.map((monster) => monster.id !== "ancient-tusk" ? monster : {
      ...monster,
      secondaryStats: { ...monster.secondaryStats, ...changes },
      build: actions ? monster.build : { ...monster.build, actions: [] },
    }),
  };
}

test("o catálogo da dungeon valida e a run começa na primeira etapa", () => {
  expect(() => validateCombatContent(mvpDungeonContent, mvpDungeonRules)).not.toThrow();
  const start = startPveParty({ party, seed, reserved: [] }, definition);
  expect(start.stageIndex).toBe(0);
  expect(start.activityVersion).toBe("pve-dungeon-0.1.0-experimental.1");
  expect(() => startPveParty({ party: [member("warrior", "front", 5), party[1], party[2]], seed, reserved: [] }, definition))
    .toThrow(/nível abaixo do mínimo/);
  expect(() => startPveParty({ party: [party[0], party[1], { ...member("mage", "rear"), id: "mage-2" }], seed, reserved: [] },
    definition)).toThrow(/distintos/);
});

test("percorre as etapas em ordem fixa, termina no chefe e repete a run sem conceder XP", () => {
  const start = startPveParty({ party, seed, reserved: [] }, definition);
  const { records, batches } = encounters(start, definition, 30 * 60_000);
  const sequence = records.map(({ monsterId }) => monsterId);
  expect(records.every(({ outcome }) => outcome === "victory")).toBe(true);
  expect(sequence.length).toBeGreaterThan(stageOrder.length * 2);
  expect(sequence).toEqual(sequence.map((_, index) => stageOrder[index % stageOrder.length]));
  expect(records.map(({ stageIndex }) => stageIndex)).toEqual(sequence.map((_, index) => index % stageOrder.length));
  const boss = records.find(({ monsterId }) => monsterId === "ancient-tusk");
  expect(boss?.input.maxDurationMs).toBe(fangDen.boss.maxDurationMs);
  expect(records[0]?.input.maxDurationMs).toBe(definition.rules.encounterMaxMs);
  expect(records[0]?.input.enemies.map(({ monsterId }) => monsterId)).toEqual(["den-wolf", "den-wolf", "den-wolf"]);

  const clears = batches.reduce((sum, batch) => sum + (batch.clears ?? 0), 0);
  expect(clears).toBe(sequence.filter((id) => id === "ancient-tusk").length);
  const fragments = batches.flatMap(({ loot }) => loot).filter(({ itemId }) => itemId === "ancient-tusk-fragment")
    .reduce((sum, { quantity }) => sum + quantity, 0n);
  const fragmentDrop = fangDen.boss.drops.find((drop) => drop.kind === "stack" && drop.itemId === "ancient-tusk-fragment");
  if (fragmentDrop?.kind !== "stack" || fragmentDrop.chanceBps !== 10_000) throw new Error("Fragmento garantido ausente.");
  expect(fragments).toBe(BigInt(clears * fragmentDrop.quantity));
  expect(batches.reduce((sum, { gold }) => sum + gold, 0n)).toBeGreaterThan(0n);
  for (const batch of batches) {
    for (const current of batch.members) {
      expect(current.experience).toBe(0n);
      expect(current.level).toBe(6);
    }
  }
  const last = batches.at(-1)?.checkpoint;
  expect(last?.members.map(({ character }) => character.experience))
    .toEqual(start.members.map(({ character }) => character.experience));
});

test("testemunhas de progresso sobrevivem à troca de lote sem confundir runs diferentes", () => {
  const start = startPveParty({ party, seed, reserved: [] }, definition);
  const { batches } = encounters(start, definition, 20 * 60_000);
  const runs = batches.flatMap((batch) => batch.dungeonRuns ?? []);
  const terminals = runs.filter(({ outcome }) => outcome === "victory");
  expect(terminals.length).toBeGreaterThan(1);
  for (const terminal of terminals) {
    expect(terminal.reachedStage).toBe(stageOrder.length - 1);
    const stages = new Set(runs.filter(({ runStart }) => runStart === terminal.runStart).flatMap(({ completedStages }) => completedStages));
    expect([...stages].sort((a, b) => a - b)).toEqual(stageOrder.map((_, index) => index));
  }
  const whole = advancePveParty(start, definition, { untilMs: 20 * 60_000, closing: false, reserved: [] });
  expect(whole.dungeonRuns?.length).toBeLessThanOrEqual(2);
  expect(whole.dungeonHighestStage).toBe(stageOrder.length - 1);
  expect(whole.dungeonRuns?.find(({ outcome }) => outcome !== undefined)?.runStart).toBe(terminals.at(-1)?.runStart);
});

test("lote único e lotes segmentados produzem o mesmo estado, recompensas e consumo", () => {
  const reserved = [{ itemId: potion, quantity: 6n }];
  const start = startPveParty({ party: [party[0], { ...party[1], resources: { hp: 0, mp: 0 } }, party[2]], seed, reserved }, definition);
  const snapshot = JSON.stringify(start);
  const endMs = 2 * hourMs;
  const whole = advancePveParty(start, definition, { untilMs: endMs, closing: true, reserved });
  let checkpoint: unknown = start;
  let remaining = 6n;
  let gold = 0n;
  let clears = 0;
  const loot = new Map<string, bigint>();
  const equipment: string[] = [];
  for (const cut of [1, 59_999, 120_000, 121_003, 600_017, 1_800_000, 3_600_001, endMs]) {
    const batch = advancePveParty(JSON.parse(JSON.stringify(checkpoint)), definition, {
      untilMs: cut, closing: cut === endMs, reserved: [{ itemId: potion, quantity: remaining }],
    });
    checkpoint = batch.checkpoint;
    remaining -= batch.consumed[0]?.quantity ?? 0n;
    gold += batch.gold;
    clears += batch.clears ?? 0;
    equipment.push(...batch.equipmentGrants);
    for (const { itemId, quantity } of batch.loot) loot.set(itemId, (loot.get(itemId) ?? 0n) + quantity);
  }
  expect(JSON.stringify(start)).toBe(snapshot);
  expect(checkpoint).toEqual(whole.checkpoint);
  expect(gold).toBe(whole.gold);
  expect(clears).toBe(whole.clears);
  expect(clears).toBeGreaterThan(5);
  expect(equipment).toEqual(whole.equipmentGrants);
  expect([...loot].toSorted()).toEqual(whole.loot.map(({ itemId, quantity }) => [itemId, quantity]));
  expect(6n - remaining).toBe(whole.consumed[0]?.quantity ?? 0n);
});

test("eliminação do trio falha a run, recomeça na primeira etapa e só a terceira falha seguida encerra", () => {
  const content = contentWithBoss({ physicalAttack: 900 });
  const deadly: PveActivityDefinition = { ...definition, content };
  const start = startPveParty({ party, seed, reserved: [] }, deadly);
  const { records, batches, checkpoint } = encounters(start, deadly, 3 * hourMs, 2_000);
  expect(records.map(({ monsterId, outcome }) => `${monsterId}:${outcome}`)).toEqual(
    Array.from({ length: 3 }, () => [
      "den-wolf:victory", "bristleback-boar:victory", "bristleback-boar:victory", "ancient-tusk:defeat",
    ]).flat(),
  );
  const ended = batches.at(-1);
  expect(ended?.endReason).toBe("defeat-limit");
  expect(checkpoint.phase.kind).toBe("ended");
  expect(checkpoint.consecutiveFailures).toBe(3);
  expect(checkpoint.stageIndex).toBe(0);
  expect(batches.reduce((sum, batch) => sum + (batch.clears ?? 0), 0)).toBe(0);
  expect(ended?.dungeonRuns).toEqual([expect.objectContaining({
    runStart: stageOrder.length * 2, reachedStage: stageOrder.length - 1, outcome: "defeat",
    firstFall: expect.objectContaining({ stageIndex: stageOrder.length - 1, monsterId: "ancient-tusk" }),
  })]);
  // O nocauteado se recupera antes da etapa seguinte, como no trio da M3.03.
  const afterWipe = batches.find(({ checkpoint: saved }) => saved.consecutiveFailures === 1);
  expect(afterWipe?.checkpoint.phase.kind).toBe("party-recovering");
});

test("empate com sobreviventes também falha a run e conta como falha consecutiva", () => {
  const content = contentWithBoss({ maxHp: 1_000_000, physicalAttack: 0 });
  const stalemate: PveActivityDefinition = {
    ...definition, content, location: { ...fangDen, boss: { ...fangDen.boss, maxDurationMs: 5_000 } },
  };
  const start = startPveParty({ party, seed, reserved: [] }, stalemate);
  const { records, batches } = encounters(start, stalemate, 3 * hourMs, 2_000);
  const boss = records.filter(({ monsterId }) => monsterId === "ancient-tusk");
  expect(boss.map(({ outcome }) => outcome)).toEqual(["draw", "draw", "draw"]);
  const ended = batches.at(-1);
  expect(ended?.endReason).toBe("defeat-limit");
  expect(ended?.members.every(({ resources }) => resources.hp > 0)).toBe(true);
});

test("rejeita definições e checkpoints de dungeon incompatíveis", () => {
  const start = startPveParty({ party, seed, reserved: [] }, definition);
  const at = (location: DungeonDefinition) => () => startPveParty({ party, seed, reserved: [] }, { ...definition, location });
  expect(at({ ...fangDen, stages: [] as unknown as DungeonDefinition["stages"] })).toThrow(/location.stages/);
  expect(at({ ...fangDen, boss: { ...fangDen.boss, monsterId: "dragon" } })).toThrow(/location.boss.monsterId/);
  expect(at({ ...fangDen, boss: { ...fangDen.boss, allies: ["den-wolf"] as unknown as ["den-wolf", "den-wolf"] } }))
    .toThrow(/location.boss.allies/);
  expect(at({ ...fangDen, boss: { ...fangDen.boss, maxDurationMs: 0 } })).toThrow(/maxDurationMs/);
  expect(() => startPveParty({ party, seed, reserved: [] }, { ...definition, rules: { ...definition.rules, termination: "death-or-supplies" } }))
    .toThrow(/rules.termination/);
  const advance = (checkpoint: unknown, def = definition) => () =>
    advancePveParty(checkpoint, def, { untilMs: 1_000, closing: false, reserved: [] });
  expect(advance({ ...start, stageIndex: fangDen.stages.length + 1 })).toThrow(/stageIndex/);
  expect(advance({ ...start, stageIndex: undefined })).toThrow(/stageIndex/);
  const field: PveActivityDefinition = {
    location: greenFieldsParty, rules: mvpAlphaPartyRules, combatRules: mvpAlphaRules, content: mvpAlphaContent,
  };
  const fieldStart = startPveParty({ party, seed, reserved: [] }, field);
  expect(fieldStart.stageIndex).toBeUndefined();
  expect(advance({ ...fieldStart, stageIndex: 0 }, field)).toThrow(/etapa fora de dungeon/);
  expect(advance(start, { ...definition, rules: { ...definition.rules, version: "pve-activity-0.1.0-experimental.7" } }))
    .toThrow(/activityVersion/);
});
