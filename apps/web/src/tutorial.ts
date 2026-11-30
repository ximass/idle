/**
 * Tutorial inicial (M3.06). Cada passo é concluído pelo estado confirmado da conta, sem regra nova
 * nem recompensa. A interface só guarda localmente os passos já vistos como concluídos e a preferência
 * de ocultar o guia; sem armazenamento, o progresso é recalculado a partir do servidor.
 */
export const tutorialSteps = ["recruit", "expedition", "attributes", "skill", "trio", "dungeon", "arena"] as const;
export type TutorialStepId = (typeof tutorialSteps)[number];

export interface TutorialFacts {
  readonly characters: number;
  /** Algum personagem iniciou uma atividade, encerrada ou não. */
  readonly startedActivity: boolean;
  readonly allocatedAttributes: boolean;
  readonly learnedSkill: boolean;
  readonly enteredDungeon: boolean;
  readonly trainedInArena: boolean;
}

export interface TutorialMemory {
  readonly done: readonly TutorialStepId[];
  readonly hidden: boolean;
}

const checks: Readonly<Record<TutorialStepId, (facts: TutorialFacts) => boolean>> = {
  recruit: ({ characters }) => characters >= 1,
  expedition: ({ startedActivity }) => startedActivity,
  attributes: ({ allocatedAttributes }) => allocatedAttributes,
  skill: ({ learnedSkill }) => learnedSkill,
  trio: ({ characters }) => characters >= 3,
  dungeon: ({ enteredDungeon }) => enteredDungeon,
  arena: ({ trainedInArena }) => trainedInArena,
};

/** Passos concluídos agora ou antes: dispensar personagens ou trocar de atividade não desfaz o aprendizado. */
export function completedSteps(facts: TutorialFacts, memory: TutorialMemory): Set<TutorialStepId> {
  return new Set(tutorialSteps.filter((step) => memory.done.includes(step) || checks[step](facts)));
}

/** O próximo passo é o primeiro pendente na ordem do guia. */
export function nextStep(done: ReadonlySet<TutorialStepId>): TutorialStepId | null {
  return tutorialSteps.find((step) => !done.has(step)) ?? null;
}

export function parseMemory(raw: string | null): TutorialMemory {
  const empty: TutorialMemory = { done: [], hidden: false };
  if (raw === null) return empty;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return empty;
    const done = "done" in value && Array.isArray(value.done)
      ? tutorialSteps.filter((step) => (value.done as unknown[]).includes(step)) : [];
    const hidden = "hidden" in value && value.hidden === true;
    return { done, hidden };
  } catch {
    return empty;
  }
}
