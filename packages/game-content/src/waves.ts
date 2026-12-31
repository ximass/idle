import type { GameRules, PveActivityRules, WaveActivityRules } from "@medieval-rpg/game-types";
import { classGearRules } from "./class-gear.js";
import { freezeFixture } from "./experimental.js";
import { autoPotionExpeditionRules } from "./world-regions.js";

// Combate em ondas (D-346, `docs/combate-em-ondas.md`). Todos os valores são experimentais e existem só no conteúdo
// e no simulador; a API só passa a usá-los na etapa 2.

export const wavePaces = ["cautious", "normal", "aggressive"] as const;
export type WavePace = (typeof wavePaces)[number];

/** As regras de `classGearRules` no motor que aceita o plano de ondas; o conteúdo não muda. */
export const waveCombatRules = freezeFixture<GameRules>({
  ...classGearRules,
  versions: { ...classGearRules.versions, engineVersion: "0.1.0-experimental.8" },
});

/** Limite de segurança de um trecho; o esgotamento resulta em empate. */
const trechoMaxMs = 600_000;

/**
 * Parâmetros de ondas de Campos Verdes por ritmo, medidos na etapa 1a (`docs/combate-em-ondas.md`). Com duas vagas
 * de ataque o recruta não chega a 5 abates; por isso só o ritmo agressivo usa `maxEngaged` 2.
 */
export const wavePaceParameters: Readonly<Record<WavePace, WaveActivityRules>> = freezeFixture({
  cautious: { waveCount: 4, minGroupSize: 1, maxGroupSize: 1, intervalMs: 12_000, approachMs: 3_000, maxAlive: 2, maxEngaged: 1 },
  normal: { waveCount: 4, minGroupSize: 1, maxGroupSize: 2, intervalMs: 8_000, approachMs: 3_000, maxAlive: 4, maxEngaged: 1 },
  aggressive: { waveCount: 4, minGroupSize: 2, maxGroupSize: 3, intervalMs: 6_000, approachMs: 3_000, maxAlive: 6, maxEngaged: 2 },
});

/** Uma versão de atividade por ritmo, para que um checkpoint nunca troque de parâmetros. */
export const waveExpeditionRules: Readonly<Record<WavePace, PveActivityRules>> = freezeFixture(
  Object.fromEntries(wavePaces.map((pace) => [pace, {
    ...autoPotionExpeditionRules,
    version: `pve-activity-0.1.0-experimental.14-${pace}`,
    encounterMaxMs: trechoMaxMs,
    waves: wavePaceParameters[pace],
  }])) as Record<WavePace, PveActivityRules>,
);
