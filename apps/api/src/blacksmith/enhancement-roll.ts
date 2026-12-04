import { randomInt } from "node:crypto";
import { BPS_SCALE } from "@medieval-rpg/game-types";

/** Fonte do sorteio do aprimoramento: devolve um inteiro de 0 a 9.999. Só o servidor a conhece. */
export interface EnhancementRoll {
  /** Identificação gravada em cada tentativa. */
  readonly source: string;
  roll(): number;
}

export const ENHANCEMENT_ROLL = Symbol("ENHANCEMENT_ROLL");

/** Sorteio criptográfico do servidor; a semente nunca sai do processo. */
export const serverEnhancementRoll: EnhancementRoll = {
  source: "crypto-randomint-v1",
  roll: () => randomInt(BPS_SCALE),
};

/** Fonte controlada, usada só por testes de integração por meio de `createApp`. */
export function injectedEnhancementRoll(roll: () => number): EnhancementRoll {
  return { source: "injected-test", roll };
}
