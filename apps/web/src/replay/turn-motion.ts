/**
 * Giro do ator ao mudar de lado: a silhueta se estreita no lado antigo e se abre no novo, em poucos passos.
 * Só apresentação: o lado lógico muda na hora e nada no combate depende daqui.
 */
const turnMs = 120;
/** Chefes são maiores e giram mais devagar. */
const bossTurnMs = 220;
/** Depois do golpe, quanto o ator ainda troca de lado sem animar. */
const contactAfterMs = 150;
/** Um salto maior que este no relógio da cena não é animado. */
const maxStepMs = 250;

export interface Turn {
  /** Lado para onde o ator está voltado ou se voltando. */
  readonly side: 1 | -1;
  /** De 0 (acabou de virar) a 1 (parado no lado). */
  readonly progress: number;
  readonly atMs: number;
}

/**
 * Duração do giro; 0 troca de lado na hora. `strikeAge` é o tempo desde o contato ou o disparo do ataque em curso:
 * perto dele o ator vira de uma vez, para o golpe sair voltado para o alvo.
 */
export function turnDuration(boss: boolean, strikeAge: number | undefined): number {
  const duration = boss ? bossTurnMs : turnMs;
  return strikeAge !== undefined && strikeAge >= -duration && strikeAge < contactAfterMs ? 0 : duration;
}

/**
 * Avança o giro no relógio da cena. Sem estado anterior, com o relógio voltando ou saltando, ou com o relógio parado
 * no instante da troca, o ator já aparece no lado final. Uma volta no meio do giro continua da largura atual.
 */
export function stepTurn(previous: Turn | undefined, side: 1 | -1, atMs: number, durationMs: number): Turn {
  const elapsed = previous ? atMs - previous.atMs : -1;
  if (!previous || !durationMs || elapsed < 0 || elapsed > maxStepMs) return { side, progress: 1, atMs };
  const progress = Math.min(1, previous.progress + elapsed / durationMs);
  if (side === previous.side) return { side, progress, atMs };
  return { side, progress: elapsed ? 1 - progress : 1, atMs };
}

/** Escala horizontal a desenhar: nunca zero. */
export function turnScale({ side, progress }: Turn): number {
  if (progress >= 1) return side;
  if (progress < 0.25) return -side * 0.7;
  if (progress < 0.5) return -side * 0.35;
  return side * (progress < 0.75 ? 0.35 : 0.7);
}
