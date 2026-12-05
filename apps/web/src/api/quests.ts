import { questClaimResult, type QuestClaimResult, questList, type QuestList } from "@medieval-rpg/contracts";
import { request } from "./client";

/** `GET /quests`: a cadeia inteira na ordem, com o estado e o progresso liquidados pelo servidor. */
export function fetchQuests(token: string | null, signal?: AbortSignal): Promise<QuestList> {
  return request("/quests", questList, { token, ...(signal === undefined ? {} : { signal }) });
}

/** `POST /quests/:id/claim`: a chave idempotente identifica a tentativa; repeti-la devolve o mesmo resultado. */
export function claimQuest(token: string | null, questId: string, idempotencyKey: string): Promise<QuestClaimResult> {
  return request(`/quests/${encodeURIComponent(questId)}/claim`, questClaimResult, { method: "POST", token, idempotencyKey });
}
