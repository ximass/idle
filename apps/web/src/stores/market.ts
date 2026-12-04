import {
  type MarketBrowseList, marketBrowseList, type MarketBrowseQuery, type MarketListing, marketListing, type MarketListingRequest,
  type MarketMineList, marketMineList, type MarketPurchaseRequest, type MarketPurchaseResult, marketPurchaseResult,
  type MarketTradesList, marketTradesList, type MarketTradesQuery,
} from "@medieval-rpg/contracts";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { request } from "../api/client";
import { useCapitalStore } from "./capital";
import { useInventoryStore } from "./inventory";
import { useSessionStore } from "./session";

type QueryValue = string | number | undefined;

function withQuery(path: string, query: Readonly<Record<string, QueryValue>>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const text = params.toString();
  return text === "" ? path : `${path}?${text}`;
}

/**
 * Mercado entre jogadores (M4.03). O servidor decide preço, taxa, custódia e saldos: a interface só mostra o que ele devolve e
 * confirma cada ação com a chave idempotente da tentativa (os diálogos reutilizam a chave ao repetir a mesma ação). Depois de
 * criar, cancelar ou comprar, relê o inventário, o ouro e os anúncios da conta.
 */
export const useMarketStore = defineStore("market", () => {
  const session = useSessionStore();
  const mine = ref<MarketListing[] | null>(null);
  const mineCursor = ref<string | null>(null);
  /** Mensagem de uma ação concluída, mostrada na tela do mercado. */
  const notice = ref<string | null>(null);
  let mineSequence = 0;
  let mineApplied = 0;

  /** Anúncios vencidos da conta, que aguardam o recolhimento manual (D-323). */
  const expiredCount = computed(() => (mine.value ?? []).filter(({ status, expired }) => status === "active" && expired).length);
  /** Pilhas com anúncio ativo ou expirado não recolhido: a conta só pode ter um por item (D-324). */
  const openStackItems = computed(() => new Set((mine.value ?? []).flatMap(({ kind, itemId, status }) =>
    kind === "stack" && status === "active" && itemId !== null ? [itemId] : [])));

  async function loadMine(): Promise<void> {
    const sequence = ++mineSequence;
    const page: MarketMineList = await request("/market/listings/mine", marketMineList, { token: session.token });
    if (sequence <= mineApplied) return;
    mineApplied = sequence;
    mine.value = page.listings;
    mineCursor.value = page.nextCursor;
  }

  async function loadMoreMine(): Promise<void> {
    const cursor = mineCursor.value;
    if (cursor === null) return;
    const sequence = mineSequence;
    const page = await request(withQuery("/market/listings/mine", { cursor }), marketMineList, { token: session.token });
    if (sequence !== mineSequence || mineCursor.value !== cursor) return;
    const known = new Set((mine.value ?? []).map(({ id }) => id));
    mine.value = [...(mine.value ?? []), ...page.listings.filter(({ id }) => !known.has(id))];
    mineCursor.value = page.nextCursor;
  }

  function browse(query: MarketBrowseQuery, signal?: AbortSignal): Promise<MarketBrowseList> {
    return request(withQuery("/market/listings", { ...query }), marketBrowseList, {
      token: session.token, ...(signal === undefined ? {} : { signal }),
    });
  }

  /** Menor preço unitário à venda para a busca, ignorando os anúncios da própria conta; `null` quando não há oferta. */
  async function lowestPrice(query: MarketBrowseQuery): Promise<string | null> {
    const page = await browse({ ...query, limit: 3 });
    return page.listings.find(({ own }) => !own)?.unitPriceGold ?? null;
  }

  function trades(query: Pick<MarketTradesQuery, "role" | "cursor">): Promise<MarketTradesList> {
    return request(withQuery("/market/trades", { ...query, limit: 20 }), marketTradesList, { token: session.token });
  }

  /** Relê o que uma operação já confirmada pelo servidor pode ter mudado; falhas de leitura não desfazem a operação. */
  async function refreshAccount(): Promise<void> {
    await Promise.allSettled([useInventoryStore().load(), loadMine(), useCapitalStore().loadCatalog()]);
  }

  async function createListing(body: MarketListingRequest, idempotencyKey: string): Promise<MarketListing> {
    const created = await request("/market/listings", marketListing, { method: "POST", body, token: session.token, idempotencyKey });
    await refreshAccount();
    return created;
  }

  async function cancelListing(id: string, idempotencyKey: string): Promise<MarketListing> {
    const closed = await request(`/market/listings/${id}/cancel`, marketListing, { method: "POST", token: session.token, idempotencyKey });
    await refreshAccount();
    return closed;
  }

  async function purchase(id: string, body: MarketPurchaseRequest, idempotencyKey: string): Promise<MarketPurchaseResult> {
    const result = await request(`/market/listings/${id}/purchase`, marketPurchaseResult, {
      method: "POST", body, token: session.token, idempotencyKey,
    });
    // O saldo da resposta vale já; o inventário relido confirma o item recebido.
    const inventory = useInventoryStore();
    if (inventory.inventory !== null) inventory.inventory = { ...inventory.inventory, gold: result.gold };
    await refreshAccount();
    return result;
  }

  function reset(): void {
    mine.value = null;
    mineCursor.value = null;
    notice.value = null;
    mineApplied = mineSequence;
  }

  return {
    mine, mineCursor, notice, expiredCount, openStackItems, loadMine, loadMoreMine, browse, lowestPrice, trades, createListing,
    cancelListing, purchase, reset,
  };
});
