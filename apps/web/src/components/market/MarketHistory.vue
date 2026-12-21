<script setup lang="ts">
import { useItemPagination } from "../../composables/useItemPagination";
import ItemPagination from "../ItemPagination.vue";
import { useLedgerCapacity } from "../../composables/useLedgerCapacity";
import type { MarketTradeEntry } from "@medieval-rpg/contracts";
import { onMounted, ref, watch } from "vue";
import { describeError } from "../../api/client";
import { formatClock, formatDecimal } from "../../format";
import { gold } from "../../market";
import { useMarketStore } from "../../stores/market";
import FilterChips from "../FilterChips.vue";
import MarketItem from "./MarketItem.vue";

/**
 * Histórico: as compras e vendas da conta. O comprador vê o que pagou; o vendedor, o líquido recebido e a taxa descontada
 * (D-321). A contraparte aparece só pelo username (D-325).
 */
const market = useMarketStore();

const roles = [
  { id: "all", label: "Todas" },
  { id: "buyer", label: "Compras" },
  { id: "seller", label: "Vendas" },
] as const;
type RoleId = (typeof roles)[number]["id"];

const role = ref<RoleId>("all");
const trades = ref<MarketTradeEntry[]>([]);
const nextCursor = ref<string | null>(null);
const loaded = ref(false);
const loadingMore = ref(false);
const failure = ref<string | null>(null);
let sequence = 0;

function roleQuery(): { readonly role?: "buyer" | "seller" } {
  return role.value === "all" ? {} : { role: role.value };
}

async function load(): Promise<void> {
  const mine = ++sequence;
  failure.value = null;
  loaded.value = false;
  try {
    const page = await market.trades(roleQuery());
    if (mine !== sequence) return;
    trades.value = page.trades;
    nextCursor.value = page.nextCursor;
    loaded.value = true;
  } catch (error) {
    if (mine === sequence) failure.value = describeError(error);
  }
}

async function more(): Promise<void> {
  const cursor = nextCursor.value;
  if (cursor === null || loadingMore.value) return;
  const mine = sequence;
  loadingMore.value = true;
  failure.value = null;
  try {
    const page = await market.trades({ ...roleQuery(), cursor });
    if (mine !== sequence) return;
    const before = ledgerPages.value;
    const lastPageFull = ledgerRows.value.length === cardSize.value;
    const known = new Set(trades.value.map(({ id }) => id));
    trades.value = [...trades.value, ...page.trades.filter(({ id }) => !known.has(id))];
    if (lastPageFull && ledgerPages.value > before) ledgerPage.value = before + 1;
    nextCursor.value = page.nextCursor;
  } catch (error) {
    if (mine === sequence) failure.value = describeError(error);
  } finally {
    loadingMore.value = false;
  }
}

watch(role, () => void load());
onMounted(() => void load());
const { cardSize } = useLedgerCapacity();
const { page: ledgerPage, totalPages: ledgerPages, pageItems: ledgerRows, resetPage } = useItemPagination(trades, cardSize);
watch(role, resetPage);
</script>

<template>
  <div class="grid gap-4">

    <FilterChips v-model="role" :options="roles" label="Compras ou vendas" />

    <p v-if="failure" role="alert" class="flex flex-wrap items-center gap-3 text-ember">
      {{ failure }}
      <button type="button" class="btn btn-secondary pixel-frame" @click="load">Tentar de novo</button>
    </p>
    <p v-else-if="!loaded" role="status" class="text-ash">Consultando o histórico…</p>
    <p v-else-if="trades.length === 0" class="text-ash" data-testid="history-empty">Nenhuma negociação nesta lista ainda.</p>

    <template v-else>
      <ul class="ledger-cards grid gap-2" aria-label="Histórico de negociações">
        <li v-for="trade in ledgerRows" :key="trade.id" class="row pixel-frame" :data-role="trade.role">
          <div class="min-w-0 flex-[1_1_14rem]">
            <MarketItem :item-id="trade.itemId" :equipment="trade.equipment" />
          </div>
          <dl class="min-w-0 flex-[1_1_12rem] text-sm">
            <div class="flex flex-wrap justify-between gap-x-3">
              <dt class="font-bold" :class="trade.role === 'buyer' ? 'text-lapis' : 'text-moss'">{{ trade.role === "buyer" ? "Compra" : "Venda" }}</dt>
              <dd class="text-ash">{{ formatClock(trade.createdAt) }}</dd>
            </div>
            <div class="flex flex-wrap justify-between gap-x-3">
              <dt class="text-ash">{{ trade.role === "buyer" ? "Vendedor" : "Comprador" }}</dt>
              <dd class="wrap-anywhere" data-testid="trade-counterparty">{{ trade.counterparty.username }}</dd>
            </div>
            <div class="flex flex-wrap justify-between gap-x-3">
              <dt class="text-ash">Quantidade</dt>
              <dd>{{ formatDecimal(trade.quantity) }} × {{ gold(trade.unitPriceGold) }}</dd>
            </div>
            <template v-if="trade.role === 'buyer'">
              <div class="flex flex-wrap justify-between gap-x-3">
                <dt class="font-bold">Você pagou</dt>
                <dd class="font-bold text-gold" data-testid="trade-total">{{ gold(trade.totalGold) }}</dd>
              </div>
            </template>
            <template v-else>
              <div class="flex flex-wrap justify-between gap-x-3">
                <dt class="text-ash">Total da venda</dt>
                <dd>{{ gold(trade.totalGold) }}</dd>
              </div>
              <div class="flex flex-wrap justify-between gap-x-3">
                <dt class="text-ash">Taxa descontada</dt>
                <dd data-testid="trade-fee">{{ gold(trade.feeGold) }}</dd>
              </div>
              <div class="flex flex-wrap justify-between gap-x-3">
                <dt class="font-bold">Você recebeu</dt>
                <dd class="font-bold text-gold" data-testid="trade-net">{{ gold(trade.netGold) }}</dd>
              </div>
            </template>
          </dl>
        </li>
      </ul>
      <ItemPagination v-model:page="ledgerPage" :total-pages="ledgerPages" label="Páginas: Histórico de negociações" />
      <div v-if="nextCursor !== null && ledgerPage === ledgerPages" class="flex justify-center">
        <button type="button" class="btn btn-secondary pixel-frame" :disabled="loadingMore" @click="more">
          {{ loadingMore ? "Carregando…" : "Carregar mais" }}
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.row {
  --frame-fill: var(--color-slate);
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.5rem 1rem;
  padding: 0.75rem;
}
</style>
