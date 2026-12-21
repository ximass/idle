import { describe, expect, it } from "vitest";
import { edgeResponse, groundPulseMs, groundSpecks, LightBudget, preferPulse } from "./terrain-response";
import type { BattlefieldId } from "./sprites";

describe("resposta do chão e das bordas", () => {
  const pulse = { x: 212, y: 188, age: 120, strength: 1 };
  const locales: BattlefieldId[] = ["fields", "eldoria-outskirts", "whispering-thicket", "fang-den", "mist-hollow", "hollow-oak-clearing"];

  it("usa matéria da localidade e partículas pequenas, baixas, recortadas e sem cauda após o impacto", () => {
    const colors = new Set<number>();
    for (const field of locales) {
      const initial = groundSpecks(field, pulse);
      expect(initial).toEqual(groundSpecks(field, pulse));
      expect(initial).toHaveLength(6);
      for (const p of initial) {
        colors.add(p.color);
        expect(p.y).toBeGreaterThanOrEqual(pulse.y - 11);
        expect(p.w * p.h).toBeLessThanOrEqual(6);
        expect(p.alpha).toBeLessThan(0.8);
      }
      for (const age of [-10, groundPulseMs, groundPulseMs + 100]) {
        expect(groundSpecks(field, { ...pulse, age })).toEqual([]);
      }
      for (const x of [1, 510]) {
        for (const dot of groundSpecks(field, { ...pulse, x })) {
          expect(dot.x).toBeGreaterThanOrEqual(0);
          expect(dot.x + dot.w).toBeLessThanOrEqual(512);
        }
      }
    }
    expect(colors.size).toBe(locales.length);
    expect(groundSpecks("fields", { ...pulse, strength: 0.4 })).toHaveLength(3);
  });

  it("dobras da vegetação ficam menores nas bordas rochosas e ausentes na neblina", () => {
    expect(edgeResponse("fields", 0.9)).toBeGreaterThan(edgeResponse("fang-den", 0.9));
    expect(edgeResponse("mist-hollow", 1)).toBe(0);
    expect(edgeResponse("fields", -2)).toBe(-edgeResponse("fields", 1));
  });

  it("prioriza um único contato por lado, inclusive quando dois golpes têm o mesmo peso", () => {
    const older = { ...pulse, age: 300 };
    const weaker = { ...pulse, age: 125, strength: 0.4 };
    const equal = { ...pulse, x: 220 };
    for (const other of [older, weaker, equal]) {
      expect(preferPulse(pulse, other)).toEqual(pulse);
      expect(preferPulse(other, pulse)).toEqual(pulse);
    }
    expect(preferPulse(undefined, pulse)).toBe(pulse);
  });
});

describe("orçamento de luz projetada", () => {
  it("conserva até três focos afastados por potência, não por ordem dos eventos", () => {
    const requests = [{ x: 12, power: 0.2 }, { x: 14, power: 0.7 }, { x: 58, power: 0.6 },
      { x: 210, power: 0.9 }, { x: 490, power: 1 }, { x: 360, power: 0.05 }];
    const simulate = (lights: typeof requests) => {
      const budget = new LightBudget();
      for (let repeat = 0; repeat < 15; repeat++) {
        for (const { x, power } of lights) budget.offer({ x, y: 150 }, "#ee9922", power);
      }
      return budget.sources();
    };
    expect(simulate(requests).map(({ x }) => x)).toEqual([490, 210, 14]);
    expect(simulate(requests)).toEqual(simulate([...requests].reverse()));
  });

  it("descarta luz imperceptível, resolve empates e não conserva fontes ao mudar de quadro", () => {
    const budget = new LightBudget();
    budget.offer({ x: 100, y: 100 }, "#aabbcc", 0.001);
    expect(budget.sources()).toHaveLength(0);
    for (const color of ["#998877", "#778899", "#aa8855"]) budget.offer({ x: 100, y: 100 }, color, 1.5);
    expect(budget.sources()).toEqual([{ x: 100, y: 100, color: "#778899", power: 1 }]);
    budget.clear();
    expect(budget.sources()).toHaveLength(0);
  });
});
