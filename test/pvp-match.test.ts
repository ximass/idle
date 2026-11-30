import { describe, expect, test } from "vitest";
import {
  arenaReferenceMember, mvpArenaTraining, mvpArenaTrainingRules, soloReferenceBuilds,
} from "../packages/game-content/src/index.js";
import { createPvpTrioInput, simulatePvpMatch } from "../packages/game-engine/src/index.js";
import {
  type ClassId, classIds, type CombatPosition, type PvpMatchDefinition, type PvpTeam, type PvpTeamMember,
} from "../packages/game-types/src/index.js";

const definition = mvpArenaTraining;
const seed = "m3-arena";

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    for (const entry of Object.values(value)) deepFreeze(entry);
    Object.freeze(value);
  }
  return value;
}

function player(classId: ClassId, position: CombatPosition, level = 8, extra: Partial<PvpTeamMember> = {}): PvpTeamMember {
  return { ...arenaReferenceMember(classId, level, position), id: `player-${classId}`, ...extra };
}

function reference(classes: readonly [ClassId, ClassId, ClassId], level: number): PvpTeam {
  return [arenaReferenceMember(classes[0], level, "front"), arenaReferenceMember(classes[1], level, "middle"),
    arenaReferenceMember(classes[2], level, "rear")];
}

const attackers: PvpTeam = deepFreeze([player("warrior", "front"), player("mage", "middle"), player("cleric", "rear")]);
const defenders = deepFreeze(reference(["paladin", "rogue", "archer"], 8));

function completed(result: ReturnType<typeof simulatePvpMatch>) {
  if (result.status !== "completed") throw new Error(`Partida sem resultado: ${result.message}`);
  return result;
}

describe("snapshots PvP", () => {
  test("começam com HP e MP máximos, equipamento aplicado e sem consumíveis", () => {
    const equipped = player("warrior", "front", 8, { modifiers: [{ kind: "flat", stat: "maxHp", amount: 20 }] });
    const input = createPvpTrioInput({ attackers: [equipped, attackers[1], attackers[2]], defenders, seed }, definition);
    const bare = createPvpTrioInput({ attackers, defenders, seed }, definition);

    expect(input.mode).toBe("pvp-trio");
    expect(input).not.toHaveProperty("consumables");
    expect(input.maxDurationMs).toBe(mvpArenaTrainingRules.maxDurationMs);
    expect(input.versions).toEqual(definition.combatRules.versions);
    for (const snapshot of [...input.attackers, ...input.defenders]) {
      expect(snapshot.resources).toEqual({ hp: snapshot.secondaryStats.maxHp, mp: snapshot.secondaryStats.maxMp });
    }
    expect(input.attackers[0].secondaryStats.maxHp).toBe(bare.attackers[0].secondaryStats.maxHp + 20);
  });

  test("ordena os trios pela posição, sem depender da ordem recebida", () => {
    const shuffled: PvpTeam = [attackers[2], attackers[0], attackers[1]];
    const input = createPvpTrioInput({ attackers: shuffled, defenders, seed }, definition);
    expect(input.attackers.map(({ position, classId }) => [position, classId])).toEqual([
      ["front", "warrior"], ["middle", "mage"], ["rear", "cleric"],
    ]);
    expect(input).toEqual(createPvpTrioInput({ attackers, defenders, seed }, definition));
  });

  test("preserva a diferença real de nível, sem normalização", () => {
    const strong = reference(["warrior", "mage", "cleric"], 20);
    const input = createPvpTrioInput({ attackers: strong, defenders: reference(["warrior", "mage", "cleric"], 5).map(
      (member) => ({ ...member, id: `weak-${member.position}` }),
    ) as unknown as PvpTeam, seed }, definition);
    expect(input.attackers[0].level).toBe(20);
    expect(input.defenders[0].level).toBe(5);
    expect(input.attackers[0].secondaryStats.maxHp).toBeGreaterThan(input.defenders[0].secondaryStats.maxHp);
    expect(completed(simulatePvpMatch(input, definition)).outcome).toEqual({ kind: "victory", winner: "attackers" });
  });

  test("rejeita posições repetidas, classes repetidas, IDs repetidos e builds de outra classe", () => {
    const create = (team: readonly PvpTeamMember[], against: PvpTeam = defenders) =>
      () => createPvpTrioInput({ attackers: team as unknown as PvpTeam, defenders: against, seed }, definition);
    expect(create([attackers[0], { ...attackers[1], position: "front" }, attackers[2]])).toThrow(/position/);
    expect(create([attackers[0], player("warrior", "middle", 8, { id: "other" }), attackers[2]])).toThrow(/classe repetida/);
    expect(create([attackers[0], attackers[1]])).toThrow(/três personagens/);
    expect(create(attackers, reference(["paladin", "rogue", "archer"], 8).map(
      (member, index) => (index === 0 ? { ...member, id: attackers[0].id } : member),
    ) as unknown as PvpTeam)).toThrow(/identificador repetido/);
    const foreign = { ...attackers[0], skillLoadout: {
      actions: [{ ...soloReferenceBuilds.mage.actions[1], rank: 1 }], passives: [],
    } };
    expect(create([foreign, attackers[1], attackers[2]])).toThrow();
  });

  test("não altera os trios recebidos", () => {
    const before = structuredClone([attackers, defenders]);
    const input = createPvpTrioInput({ attackers, defenders, seed }, definition);
    completed(simulatePvpMatch(input, definition, { trace: true }));
    expect([attackers, defenders]).toEqual(before);
  });
});

describe("partida de treinamento", () => {
  const input = createPvpTrioInput({ attackers, defenders, seed }, definition);

  test("é determinística e o trace não altera o resultado", () => {
    const first = completed(simulatePvpMatch(input, definition));
    const traced = completed(simulatePvpMatch(input, definition, { trace: true }));
    expect(completed(simulatePvpMatch(input, definition))).toEqual(first);
    const { trace, ...withoutTrace } = traced;
    expect(withoutTrace).toEqual(first);
    expect(trace?.length).toBeGreaterThan(0);
    expect(first.durationMs).toBeLessThanOrEqual(mvpArenaTrainingRules.maxDurationMs);
  });

  test("espelhar os lados espelha o desfecho", () => {
    const direct = completed(simulatePvpMatch(input, definition));
    const swapped = completed(simulatePvpMatch(
      createPvpTrioInput({ attackers: defenders, defenders: attackers, seed }, definition), definition,
    ));
    expect(swapped.durationMs).toBe(direct.durationMs);
    const mirror = { attackers: "defenders", defenders: "attackers" } as const;
    expect(swapped.outcome).toEqual(direct.outcome.kind === "draw" ? direct.outcome
      : { kind: "victory", winner: mirror[direct.outcome.winner as keyof typeof mirror] });
  });

  test("empata ao atingir o prazo das regras", () => {
    const short: PvpMatchDefinition = { ...definition, rules: { ...definition.rules, maxDurationMs: 1_000 } };
    const result = completed(simulatePvpMatch(createPvpTrioInput({ attackers, defenders, seed }, short), short));
    expect(result.outcome).toEqual({ kind: "draw" });
    expect(result.durationMs).toBe(1_000);
  });

  test("recusa uma entrada com prazo diferente das regras", () => {
    expect(() => simulatePvpMatch({ ...input, maxDurationMs: 1_000 }, definition)).toThrow(/prazo/);
  });

  test("os trios de referência das 20 composições formam partidas válidas do nível 1 ao 30", () => {
    const compositions: [ClassId, ClassId, ClassId][] = [];
    for (const [i, a] of classIds.entries()) for (const [j, b] of classIds.entries()) for (const [k, c] of classIds.entries()) {
      if (i < j && j < k) compositions.push([a, b, c]);
    }
    expect(compositions).toHaveLength(20);
    for (const composition of compositions) {
      for (const level of [1, 30]) {
        const result = simulatePvpMatch(
          createPvpTrioInput({ attackers, defenders: reference(composition, level), seed }, definition), definition,
        );
        expect(result.status).toBe("completed");
      }
    }
  });
});
