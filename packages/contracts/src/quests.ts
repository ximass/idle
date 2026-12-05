import { questObjectiveKinds } from "@medieval-rpg/game-types";
import { z } from "zod";
import { decimalString } from "./common.js";
import { professionId } from "./professions.js";

/** Estado de uma missão na cadeia linear (D-332): só a primeira não reivindicada é `active` ou `claimable`. */
export const questState = z.enum(["locked", "active", "claimable", "claimed"]);

/**
 * Objetivo da missão: o tipo e, conforme ele, a localidade, a profissão, a receita ou o sentido da troca. O alvo e o
 * progresso ficam em `target` e `current` da missão.
 */
export const questObjective = z.object({
  kind: z.enum(questObjectiveKinds),
  locationId: z.string().optional(),
  professionId: professionId.optional(),
  recipeId: z.string().optional(),
  direction: z.enum(["buy", "sell"]).optional(),
});

/** Recompensa única por conta: ouro e pilhas em string decimal canônica (`"0"` quando não há ouro). Nunca equipamento nem pó. */
export const questReward = z.object({
  gold: decimalString,
  stacks: z.array(z.object({ itemId: z.string().min(1).max(128), quantity: decimalString })),
});

export const quest = z.object({
  id: z.string(),
  /** Posição na cadeia, de 1 a N. */
  order: z.int().positive(),
  /** Título e descrição vêm da API (catálogo de conteúdo): a web não duplica rótulos. */
  title: z.string(),
  description: z.string(),
  objective: questObjective,
  target: z.int().positive(),
  /** Valor atual do fato da conta, limitado a `target`; em missão `claimed` é sempre `target`. */
  current: z.int().nonnegative(),
  state: questState,
  reward: questReward,
});

/** `GET /quests`: a cadeia inteira na ordem, avaliada sobre o estado liquidado da conta. */
export const questList = z.object({
  version: z.string(),
  quests: z.array(quest),
});

/** Parâmetro de rota de `POST /quests/:id/claim`: ID de conteúdo em kebab-case. */
export const questClaimParams = z.object({ id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(64) });

/** Resultado da reivindicação: o que o ledger registrou na operação (o mesmo na repetição da chave). */
export const questClaimResult = z.object({
  questId: z.string(),
  reward: questReward,
});

export type Quest = z.infer<typeof quest>;
export type QuestList = z.infer<typeof questList>;
export type QuestClaimResult = z.infer<typeof questClaimResult>;
