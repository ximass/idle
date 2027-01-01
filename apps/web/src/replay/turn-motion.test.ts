import { describe, expect, it } from "vitest";
import { stepTurn, type Turn, turnDuration, turnScale } from "./turn-motion";

/** Escalas desenhadas a cada `step` ms, com o lado pedido em cada quadro. */
function scales(sides: readonly (1 | -1)[], step = 30, duration = 120): number[] {
  let turn: Turn | undefined;
  return sides.map((side, i) => {
    turn = stepTurn(turn, side, i * step, duration);
    return turnScale(turn);
  });
}

describe("giro do ator", () => {
  it("o primeiro quadro já aparece no lado pedido", () => {
    expect(turnScale(stepTurn(undefined, -1, 5_000, 120))).toBe(-1);
  });

  it("estreita no lado antigo e abre no novo, sem passar por zero", () => {
    expect(scales([1, -1, -1, -1, -1, -1])).toEqual([1, 0.7, 0.35, -0.35, -0.7, -1]);
  });

  it("chefe leva mais tempo para virar", () => {
    expect(turnDuration(true, undefined)).toBe(220);
    expect(turnDuration(false, undefined)).toBe(120);
    expect(scales([1, -1, -1, -1, -1, -1], 30, turnDuration(true, undefined)).at(-1)).toBe(-0.35);
  });

  it("uma volta no meio do giro continua da largura atual", () => {
    // Depois de 0,35 no lado antigo, volta: abre de novo por onde veio, sem saltar para o outro lado.
    expect(scales([1, -1, -1, 1, 1, 1])).toEqual([1, 0.7, 0.35, 0.35, 0.7, 1]);
  });

  it.each([["volta no tempo", -40], ["salto", 400]])("%s: vai direto ao lado final", (_, gap) => {
    const turning = stepTurn(stepTurn(undefined, 1, 1_000, 120), -1, 1_016, 120);
    expect(turnScale(turning)).toBe(0.7);
    expect(turnScale(stepTurn(turning, -1, 1_016 + gap, 120))).toBe(-1);
  });

  it("sem animação, ou com o relógio parado na troca, vira na hora", () => {
    const start = stepTurn(undefined, 1, 1_000, 120);
    expect(turnScale(stepTurn(start, -1, 1_016, 0))).toBe(-1);
    expect(turnScale(stepTurn(start, -1, 1_000, 120))).toBe(-1);
  });

  it("pausado no meio do giro, a pose fica", () => {
    const turning = stepTurn(stepTurn(undefined, 1, 1_000, 120), -1, 1_016, 120);
    expect(stepTurn(turning, -1, 1_016, 120)).toEqual(turning);
  });

  it("perto do contato não há giro, para o golpe sair voltado ao alvo", () => {
    expect(turnDuration(false, -120)).toBe(0);
    expect(turnDuration(false, 0)).toBe(0);
    expect(turnDuration(false, 149)).toBe(0);
    expect(turnDuration(false, -121)).toBe(120);
    expect(turnDuration(false, 150)).toBe(120);
    expect(turnDuration(true, -220)).toBe(0);
  });
});
