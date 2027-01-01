import { describe, expect, test, vi } from "vitest";
import {
  currentContent, rebalancedArenaTraining, rebalancedRankedArena, rebalancedContent, rebalancedRules,
  rebalancedWaveCombatRules, unifiedArenaTraining, unifiedContent, unifiedRankedArena,
} from "../packages/game-content/src/index.js";
import { validateCombatContent } from "../packages/game-engine/src/index.js";
import { main } from "../apps/simulator/src/cli.js";
import { pacedWaveExpedition } from "../apps/simulator/src/targets.js";

describe("recalibração após D-351", () => {
  test("PvE altera somente o coeficiente dos quatro danos, em todos os ranks", () => {
    const factors = new Map([
      ["holy-judgment", 125], ["divine-flame", 180], ["righteous-strike", 130], ["divine-hammer", 125],
    ]);
    const seen = new Set<string>();
    const skills = unifiedContent.skills.map((skill) => {
      const percentage = factors.get(skill.id);
      if (skill.kind !== "active" || percentage === undefined) return skill;
      seen.add(skill.id);
      return {
        ...skill,
        ranks: skill.ranks.map((rank) => {
          const [first, ...others] = rank.effects;
          const damage = first?.kind === "periodic" ? first.effect : first;
          if (damage?.kind !== "damage") throw new Error(skill.id);
          const scaled = { ...damage, powerMultiplierBps: Math.round(damage.powerMultiplierBps * percentage / 100) };
          return { ...rank, effects: [first?.kind === "periodic" ? { ...first, effect: scaled } : scaled, ...others] };
        }),
      };
    });
    expect(seen).toEqual(new Set(factors.keys()));
    expect(rebalancedContent).toEqual({ ...unifiedContent, contentVersion: "0.1.0-experimental.18", skills });
    expect(currentContent.combat).toBe(rebalancedContent);
    expect(pacedWaveExpedition("green-fields", "normal", true).content).toStrictEqual(unifiedContent);
    expect(pacedWaveExpedition("green-fields", "normal").content).toStrictEqual(rebalancedContent);
    for (const rules of [rebalancedRules, rebalancedWaveCombatRules]) validateCombatContent(rebalancedContent, rules);
  });

  test("a arena preserva atributos, armas, custos e tempos, sem alterar as versões de D-351", () => {
    expect(unifiedRankedArena.combatRules.damageDealtBps).toBe(2_500);
    expect(unifiedArenaTraining.combatRules.damageDealtBps).toBeUndefined();
    expect(rebalancedArenaTraining.combatRules).toBe(rebalancedRankedArena.combatRules);
    expect(rebalancedArenaTraining.content).toBe(rebalancedRankedArena.content);
    const { content, combatRules } = rebalancedRankedArena;
    validateCombatContent(content, combatRules);
    expect(combatRules).toMatchObject({
      damageDealtBps: 1_350, mitigation: { capBps: 4_000, halfPoint: 250 },
      critical: { baseChanceBps: 1_500, maxChanceBps: 4_500, damageMultiplierBps: 21_000 },
    });
    const arenaOnly = new Map([
      ["brutal-strike", [8_400]], ["meteor", [9_100, 1_950]], ["poisoned-blade", [3_500]],
      ["precise-shot", [13_125]], ["sneak-attack", [18_200]], ["whirlwind", [4_500]],
    ]);
    for (const [id, expected] of arenaOnly) {
      const skill = content.skills.find((entry) => entry.id === id);
      if (skill?.kind !== "active") throw new Error(id);
      expect(skill.ranks[0]?.effects.flatMap((effect) => {
        const damage = effect.kind === "periodic" ? effect.effect : effect;
        return damage.kind === "damage" ? [damage.powerMultiplierBps] : [];
      })).toEqual(expected);
    }
    expect(combatRules.attributes).toEqual(unifiedRankedArena.combatRules.attributes);
    expect(content.weapons).toEqual(unifiedContent.weapons);
    expect(content.contentVersion).not.toBe(rebalancedContent.contentVersion);
    for (const [index, skill] of content.skills.entries()) {
      if (!arenaOnly.has(skill.id)) expect(skill).toEqual(rebalancedContent.skills[index]);
      const original = unifiedContent.skills[index];
      if (skill.kind !== "active" || original?.kind !== "active") {
        expect(skill).toEqual(original);
        continue;
      }
      expect(skill.ranks.map(({ effects: _, ...rank }) => rank)).toEqual(original.ranks.map(({ effects: _, ...rank }) => rank));
    }
  });

  test("a CLI registra o catálogo de equipamento e o combate testados na matriz", () => {
    const out = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    const err = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    try {
      const args = ["--activity", "pvp-matrix", "--ranked", "--level", "10", "--profile", "equipped", "--runs", "1"];
      for (const [balance, arena] of [["d351", unifiedRankedArena], ["recalibrated", rebalancedRankedArena]] as const) {
        out.mockClear();
        expect(main([...args, "--balance", balance])).toBe(0);
        const report: unknown = JSON.parse(String(out.mock.calls[0]?.[0]));
        expect(report).toMatchObject({
          configuration: { rulesVersion: arena.rules.version, inventory: currentContent.inventory.version },
          summary: { matches: 400 },
        });
      }
      expect(main([...args, "--balance", "unknown"])).toBe(1);
      expect(main(["--activity", "waves", "--balance", "d351"])).toBe(1);
    } finally {
      out.mockRestore();
      err.mockRestore();
    }
  });
});
