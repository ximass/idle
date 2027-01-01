import { encounterScene, liveActivityScene, location as locationDto, type EncounterScene } from "@medieval-rpg/contracts";
import { calibratedDungeonRules, rebalancedWaveRules, starterWeapons, unifiedWaveRules, unifiedDungeonRules, unifiedExpeditionRules } from "@medieval-rpg/game-content";
import type { PvePartyCharacter, PveParty } from "@medieval-rpg/game-types";
import { describe, expect, test } from "vitest";
import { ActivitiesService } from "../src/activities/activities.service.js";
import { advanceRunner, type EncounterRecord, indexRunners } from "../src/activities/activity-runner.js";
import { productionRunners } from "../src/activities/production-runners.js";
import { readEncounterInput } from "../src/activities/pve-encounter-input.js";
import {
  fangDenRoomsRunner, greenFieldsWaveRunner, pacedExpeditionRunners, pacedHollowOakClearingRunner,
} from "../src/activities/pve-runner.js";
import type { DatabaseService } from "../src/db/database.service.js";

// Etapa 3e: ritmos publicados pela API e salas de dungeon vistas pelo executor.

const paceRunner = (locationId: string, pace: string) => {
  const found = pacedExpeditionRunners.find((runner) => runner.locationId === locationId && runner.pace === pace);
  if (found === undefined) throw new Error(`Executor ausente: ${locationId} ${pace}.`);
  return found;
};
const potion = calibratedDungeonRules.potion.itemId;
const reserve = (quantity: bigint) => [{ itemId: potion, quantity }];

function member(id: string, classId: PvePartyCharacter["classId"], position: PvePartyCharacter["position"]): PvePartyCharacter {
  return {
    id, classId, position, weaponId: starterWeapons[classId], level: 12, experience: 0n, modifiers: [], resources: null,
    allocated: { strength: 0, intelligence: 0, vitality: 10, agility: 0, spirit: 0 }, skillLoadout: { actions: [], passives: [] },
  };
}
const party: PveParty = [
  member("01920000-0000-7000-8000-000000000001", "warrior", "front"),
  member("01920000-0000-7000-8000-000000000002", "paladin", "middle"),
  member("01920000-0000-7000-8000-000000000003", "cleric", "rear"),
];

describe("ritmos publicados", () => {
  const service = new ActivitiesService(undefined as unknown as DatabaseService, { runners: productionRunners });
  const locations = service.listLocations().map((entry) => locationDto.parse(entry));
  const byId = new Map(locations.map((entry) => [entry.id, entry]));

  test("as quatro localidades de caça publicam os três ritmos com o nível de cada um", () => {
    const paces = (id: string) => byId.get(id)?.paces?.map((pace) => `${pace.id}:${pace.minimumLevel}`);
    expect(paces("green-fields")).toEqual(["cautious:1", "normal:1", "aggressive:7"]);
    expect(paces("eldoria-outskirts")).toEqual(["cautious:10", "normal:10", "aggressive:15"]);
    expect(paces("whispering-thicket")).toEqual(["cautious:14", "normal:14", "aggressive:20"]);
    expect(paces("mist-hollow")).toEqual(["cautious:17", "normal:17", "aggressive:22"]);
    expect(byId.get("hollow-oak-clearing")).not.toHaveProperty("paces");
    expect(byId.get("fang-den")).not.toHaveProperty("paces");
    expect(byId.get("whispering-thicket")?.minimumLevel).toBe(14);
  });

  test("sem ritmo informado a localidade usa o normal; o registro anterior segue disponível", () => {
    const { locations: current, paces, runners } = indexRunners(productionRunners);
    for (const [locationId, offered] of paces) {
      for (const pace of ["cautious", "normal", "aggressive"] as const) {
        expect(runners.has(`pve-solo:${locationId}:${unifiedWaveRules(pace).version}`)).toBe(true);
      }
      expect(current.get(locationId)).toBe(offered.get("normal"));
      expect(offered.get("normal")).toBe(paceRunner(locationId, "normal"));
      expect(offered.get("aggressive")?.id).toBe(`pve-solo:${locationId}:${rebalancedWaveRules("aggressive").version}`);
    }
    expect([...paces.keys()]).toHaveLength(4);
    expect(runners.has(`pve-solo:hollow-oak-clearing:${unifiedExpeditionRules.version}`)).toBe(true);
    expect(runners.has(`pve-dungeon:fang-den:${unifiedDungeonRules.version}`)).toBe(true);
    expect(current.get("hollow-oak-clearing")).toBe(pacedHollowOakClearingRunner);
    expect(current.get("fang-den")).toBe(fangDenRoomsRunner);
    expect(runners.get(greenFieldsWaveRunner.id)).toBe(greenFieldsWaveRunner);
    expect(greenFieldsWaveRunner.pace).toBe("normal");
  });

  test("um executor sem ritmo registrado depois volta a atender a localidade sozinho", () => {
    const plain = { ...pacedHollowOakClearingRunner, id: "plain-green", locationId: "green-fields" };
    const { locations: current, paces } = indexRunners([...productionRunners, plain]);
    expect(current.get("green-fields")).toBe(plain);
    expect(paces.has("green-fields")).toBe(false);
  });

  test("o motor recusa o herói abaixo do nível do ritmo", () => {
    const [front] = party;
    const { position: _, ...hero } = front;
    const start = (level: number) => paceRunner("green-fields", "aggressive").start({ seed: "gate", reserved: [], character: { ...hero, level } });
    expect(() => start(6)).toThrow("nível abaixo do mínimo");
    expect(() => start(7)).not.toThrow();
  });

  test("a sala do Covil lista os inimigos e a contagem de ondas", () => {
    const encounters = byId.get("fang-den")?.encounters ?? [];
    expect(encounters.map(({ waves }) => waves)).toEqual([2, 2, 2, 2]);
    expect(encounters.map(({ monsters }) => monsters.length)).toEqual([5, 6, 6, 5]);
    expect(encounters.at(-1)?.monsters.filter(({ id }) => id === "ancient-tusk")).toHaveLength(1);
  });
});

describe("salas do Covil pelo executor", () => {
  const seed = "rooms-3e";
  const start = () => JSON.parse(JSON.stringify(fangDenRoomsRunner.start({ seed, reserved: reserve(30n), potionThresholdBps: 5_000, party }))) as unknown;

  function settle(cuts: readonly number[]) {
    let checkpoint = start();
    let fromMs = 0;
    let available = 30n;
    const total = { gold: 0n, victories: 0, clears: 0, loot: new Map<string, bigint>(), equipment: [] as string[] };
    const paidAt: number[] = [];
    let lastEncounter: EncounterRecord | undefined;
    for (const toMs of cuts) {
      const batch = advanceRunner(fangDenRoomsRunner, { checkpoint, seed, fromMs, toMs, closing: false, reserved: reserve(available) });
      if (!("members" in batch) || "profession" in batch) throw new Error("Esperado lote em trio.");
      checkpoint = JSON.parse(JSON.stringify(batch.checkpoint));
      fromMs = toMs;
      total.gold += batch.gold;
      total.victories += batch.totals?.victories ?? 0;
      total.clears += batch.clears ?? 0;
      for (const { itemId, quantity } of batch.loot) total.loot.set(itemId, (total.loot.get(itemId) ?? 0n) + quantity);
      total.equipment.push(...batch.equipmentGrants);
      for (const { quantity } of batch.consumed) available -= quantity;
      if (batch.gold > 0n) paidAt.push(toMs);
      lastEncounter = batch.lastEncounter ?? lastEncounter;
    }
    return { total, checkpoint: checkpoint as { phase: { kind: string; startedAtMs: number } }, lastEncounter, paidAt };
  }

  function scene(atMs: number): EncounterScene {
    const live = fangDenRoomsRunner.observe?.(start(), atMs, reserve(30n));
    if (live?.phase !== "combat") throw new Error(`Esperado combate em ${atMs}.`);
    expect(liveActivityScene.parse(live)).toEqual(live);
    expect(live.stage).toMatchObject({ total: 4 });
    return live.encounter;
  }

  const firstRoom = () => {
    const { checkpoint } = settle([calibratedDungeonRules.searchMs + 1]);
    return checkpoint.phase.startedAtMs;
  };

  test("a cena traz só quem já surgiu e a presença de cada um", () => {
    const startedAtMs = firstRoom();
    const early = scene(startedAtMs + 100);
    expect(early.waves?.total).toBe(2);
    expect(early.waves?.presence.map(({ wave }) => wave)).toEqual([0, 0, 0]);
    for (const elapsed of [100, 4_600, 9_000, 14_000]) {
      const current = scene(startedAtMs + elapsed);
      const enemies = current.combatants.filter(({ side }) => side === "enemy").map(({ id }) => id);
      expect(enemies).toEqual(current.waves?.presence.map(({ combatantId }) => combatantId));
      expect(current.combatants.filter(({ side }) => side === "player")).toHaveLength(3);
      expect(JSON.stringify(current)).not.toContain(seed);
      if (current.waves?.presence.every(({ wave }) => wave === 0)) expect(enemies).toHaveLength(3);
    }
  });

  test("a sala só paga no fim, e liquidações segmentadas pagam o mesmo que uma só", () => {
    const horizon = 300_000;
    const whole = settle([horizon]);
    expect(whole.total.clears).toBeGreaterThan(0);
    const step = 1_000;
    const segmented = settle(Array.from({ length: horizon / step }, (_, index) => (index + 1) * step));
    expect(segmented.total).toEqual(whole.total);
    expect(segmented.checkpoint).toEqual(whole.checkpoint);
    expect(segmented.lastEncounter).toEqual(whole.lastEncounter);
    // Nada é pago durante a primeira sala: o primeiro pagamento vem com o fim dela, bem depois do primeiro abate.
    expect(segmented.paidAt[0]).toBeGreaterThan(firstRoom() + 10_000);
    expect(segmented.paidAt.length).toBe(whole.total.victories);
  });

  test("o replay repete a sala vencida, com todas as ondas", () => {
    const { lastEncounter } = settle([60_000]);
    if (lastEncounter === undefined) throw new Error("Sala não concluída.");
    const input = readEncounterInput(lastEncounter.input);
    expect(input.mode).toBe("pve-trio");
    expect(input.waves?.waves).toHaveLength(2);
    const replay = fangDenRoomsRunner.replay?.(lastEncounter);
    expect(replay?.waves?.total).toBe(2);
    expect(replay?.waves?.presence).toHaveLength(input.enemies.length);
    expect(encounterScene.safeParse({ ...replay, encounterIndex: 0, monsterId: lastEncounter.monsterId, startedAtMs: 0, durationMs: 1 }).success)
      .toBe(true);
  });
});
