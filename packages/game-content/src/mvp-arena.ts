import type { ClassId, CombatPosition, PvpMatchDefinition, PvpMatchRules, PvpTeamMember } from "@medieval-rpg/game-types";
import { freezeFixture } from "./experimental.js";
import { mvpDungeonContent, mvpDungeonRules } from "./mvp-dungeon.js";
import { soloReferenceBuilds } from "./solo-reference.js";

/**
 * Arena de treinamento da M3.05. O prazo de 180 s é a referência experimental da seção 14A;
 * o empate no prazo é aprovado e a eliminação mútua também empata.
 */
export const mvpArenaTrainingRules = freezeFixture<PvpMatchRules>({
  version: "pvp-training-0.1.0-experimental.1",
  maxDurationMs: 180_000,
});

export const mvpArenaTraining: PvpMatchDefinition = freezeFixture({
  rules: mvpArenaTrainingRules,
  combatRules: mvpDungeonRules,
  content: mvpDungeonContent,
});

/** Limite técnico do nível escolhido para o trio de referência; não é limite de design. */
export const arenaReferenceLevels = freezeFixture({ min: 1, max: 100 } as const);

/**
 * Adversário de treinamento: a referência solo da M3.02 em rank 1, sem pontos livres nem
 * equipamento, como na calibração da M3.04. Não representa um jogador.
 */
export function arenaReferenceMember(classId: ClassId, level: number, position: CombatPosition): PvpTeamMember {
  const { weaponId, actions } = soloReferenceBuilds[classId];
  return {
    id: `reference-${position}`, classId, level, position, weaponId, modifiers: [],
    allocated: { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 },
    skillLoadout: { actions: actions.map((action) => ({ ...action, rank: 1 })), passives: [] },
  };
}
