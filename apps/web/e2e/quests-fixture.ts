import { type Quest, type QuestClaimResult, questClaimResult, questList } from "@medieval-rpg/contracts";
import type { MockState } from "./mock-api";

/**
 * Missões simuladas (M4.06.e3). Espelham o catálogo e as mensagens da API (`packages/game-content/src/quests.ts` e
 * `apps/api/src/quests/quests.service.ts`): cadeia linear de dez missões, só a primeira não reivindicada fica `active` ou
 * `claimable`, a recompensa é única e a repetição da chave idempotente devolve o mesmo resultado, sem novo efeito.
 */
const questVersion = "quests-0.1.0-experimental.1";

interface Template {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly objective: Quest["objective"];
  readonly target: number;
  readonly gold: string;
  readonly stacks: readonly { readonly itemId: string; readonly quantity: string }[];
}

const potions = (quantity: string) => ({ itemId: "minor-health-potion", quantity });

const templates: readonly Template[] = [
  { id: "recruit-first-hero", title: "Primeiro herói", description: "Crie um personagem na tela Acampamento.", objective: { kind: "character-count" }, target: 1, gold: "50", stacks: [potions("5")] },
  { id: "first-expedition", title: "A primeira expedição", description: "Vença um encontro em Campos Verdes.", objective: { kind: "location-victories", locationId: "green-fields" }, target: 1, gold: "60", stacks: [{ itemId: "copper-ore", quantity: "10" }] },
  { id: "spend-attribute-points", title: "Pontos bem gastos", description: "Distribua pontos livres de atributo em um personagem.", objective: { kind: "attribute-points-allocated" }, target: 1, gold: "60", stacks: [{ itemId: "pine-log", quantity: "10" }] },
  { id: "learn-first-skill", title: "Primeira habilidade", description: "Aprenda uma habilidade com um ponto de habilidade.", objective: { kind: "skill-learned" }, target: 1, gold: "60", stacks: [potions("5")] },
  { id: "first-craft", title: "Mãos à obra", description: "Fabrique uma unidade em uma profissão de produção.", objective: { kind: "recipe-crafted" }, target: 1, gold: "80", stacks: [{ itemId: "flax-fiber", quantity: "10" }] },
  { id: "merchant-visit", title: "Negócio na Capital", description: "Venda um material ou equipamento ao Mercador.", objective: { kind: "merchant-trade" }, target: 1, gold: "60", stacks: [{ itemId: "silverleaf", quantity: "10" }] },
  { id: "first-market-listing", title: "Primeiro anúncio", description: "Anuncie um item no mercado entre jogadores.", objective: { kind: "market-listing" }, target: 1, gold: "80", stacks: [potions("5")] },
  { id: "clear-fang-den", title: "Covil das Presas", description: "Conclua uma run completa do Covil das Presas com o trio.", objective: { kind: "dungeon-clears" }, target: 1, gold: "150", stacks: [potions("10")] },
  { id: "arena-training", title: "Treino de arena", description: "Faça uma partida de treinamento na arena.", objective: { kind: "arena-training-matches" }, target: 1, gold: "100", stacks: [{ itemId: "flax-fiber", quantity: "10" }] },
  { id: "enter-eldoria", title: "Rumo ao Bosque de Eldoria", description: "Vença 10 encontros na Orla do Bosque.", objective: { kind: "location-victories", locationId: "eldoria-outskirts" }, target: 10, gold: "250", stacks: [potions("10"), { itemId: "pine-log", quantity: "10" }] },
];

export interface QuestsMock {
  /** Estado de cada missão, na ordem da cadeia. O estado de `locked`, `active` e `claimable` é recalculado a cada leitura. */
  claimed: Set<string>;
  /** Progresso liquidado por missão (o que o servidor já contou), de 0 até o alvo. */
  progress: Record<string, number>;
  /** Resultados por chave idempotente: repetir a chave devolve o mesmo resultado. */
  results: Record<string, QuestClaimResult>;
  /** Tentativas recebidas, na ordem, com a chave enviada. */
  requests: { questId: string; key: string | undefined }[];
  /** Quantas reivindicações foram de fato registradas (a repetição de uma chave não conta). */
  registered: string[];
}

/** Cadeia com as `claimed` primeiras missões já reivindicadas e a seguinte com o progresso informado (padrão: nenhum). */
export function questsMock(options: { claimed?: number; progress?: number } = {}): QuestsMock {
  const claimedCount = options.claimed ?? 0;
  const claimed = new Set(templates.slice(0, claimedCount).map(({ id }) => id));
  const next = templates[claimedCount];
  return {
    claimed,
    progress: next === undefined ? {} : { [next.id]: options.progress ?? 0 },
    results: {},
    requests: [],
    registered: [],
  };
}

/** Cadeia concluída: as dez missões reivindicadas. */
export function finishedQuestsMock(): QuestsMock {
  return questsMock({ claimed: templates.length });
}

function view(mock: QuestsMock): Quest[] {
  let reached = false;
  return templates.map((template, index) => {
    const claimed = mock.claimed.has(template.id);
    const done = Math.min(template.target, mock.progress[template.id] ?? 0);
    let state: Quest["state"];
    if (claimed) state = "claimed";
    else if (reached) state = "locked";
    else state = done >= template.target ? "claimable" : "active";
    if (!claimed) reached = true;
    return {
      id: template.id, order: index + 1, title: template.title, description: template.description, objective: template.objective,
      target: template.target, current: claimed ? template.target : done, state,
      reward: { gold: template.gold, stacks: template.stacks.map((stack) => ({ ...stack })) },
    };
  });
}

interface Reply {
  readonly status: number;
  readonly body?: unknown;
}

const fail = (status: number, message: string): Reply => ({ status, body: { statusCode: status, message } });

/** Atende `GET /quests` e `POST /quests/:id/claim`; devolve `null` para qualquer outra rota. */
export function handleQuests(
  { state, method, path, key }: { state: MockState; method: string; path: string; key: string | undefined },
): Reply | null {
  if (path !== "/quests" && !path.startsWith("/quests/")) return null;
  state.quests ??= questsMock();
  const mock = state.quests;

  if (method === "GET" && path === "/quests") return { status: 200, body: questList.parse({ version: questVersion, quests: view(mock) }) };

  const claim = method === "POST" ? path.match(/^\/quests\/([a-z0-9-]+)\/claim$/) : null;
  if (claim === null) return null;
  const questId = claim[1] ?? "";
  mock.requests.push({ questId, key });
  if (key === undefined) return fail(400, "Dados inválidos.");
  const replay = mock.results[key];
  if (replay !== undefined) return { status: 200, body: replay };

  const quest = view(mock).find(({ id }) => id === questId);
  if (quest === undefined) return fail(404, "Missão inexistente.");
  if (quest.state === "claimed") return fail(409, "Esta missão já foi reivindicada.");
  if (quest.state === "locked") return fail(409, "Reivindique a missão anterior da cadeia primeiro.");
  if (quest.state !== "claimable") return fail(409, "O objetivo desta missão ainda não foi cumprido.");

  mock.claimed.add(questId);
  mock.registered.push(questId);
  const stacks = state.inventory.stacks.map((stack) => ({ ...stack }));
  for (const reward of quest.reward.stacks) {
    const known = stacks.find(({ itemId }) => itemId === reward.itemId);
    if (known === undefined) stacks.push({ itemId: reward.itemId, quantity: reward.quantity });
    else known.quantity = (BigInt(known.quantity) + BigInt(reward.quantity)).toString();
  }
  state.inventory = { ...state.inventory, gold: (BigInt(state.inventory.gold) + BigInt(quest.reward.gold)).toString(), stacks };
  const result = questClaimResult.parse({ questId, reward: quest.reward });
  mock.results[key] = result;
  return { status: 200, body: result };
}
