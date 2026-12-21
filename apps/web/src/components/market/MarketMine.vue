<script setup lang="ts">
import { useItemPagination } from "../../composables/useItemPagination";
import LedgerHelp from "../LedgerHelp.vue";
import ItemPagination from "../ItemPagination.vue";
import { useLedgerCapacity } from "../../composables/useLedgerCapacity";
import type { MarketListing } from "@medieval-rpg/contracts";
import { computed, onMounted, ref } from "vue";
import { describeError } from "../../api/client";
import MarketCancelDialog from "../../dialogs/MarketCancelDialog.vue";
import { formatBps, formatClock } from "../../format";
import { formatRemaining, gold, listingStatus } from "../../market";
import { useInventoryStore } from "../../stores/inventory";
import { useMarketStore } from "../../stores/market";
import MarketItem from "./MarketItem.vue";

/**
 * Meus anúncios: abertos primeiro (inclusive os vencidos que aguardam recolhimento), depois os encerrados. Cancelar devolve o
 * restante; o vencido só sai da custódia quando o vendedor o recolhe (D-323).
 */
const market = useMarketStore();
const inventory = useInventoryStore();

const failure = ref<string | null>(null);
const loadingMore = ref(false);
const target = ref<MarketListing | null>(null);
const dialogOpen = ref(false);
const now = ref(Date.now());

async function load(): Promise<void> {
  failure.value = null;
  try {
    await market.loadMine();
    now.value = Date.now();
    // Vendas creditam ouro por outra conta: relê o saldo junto com os anúncios.
    void inventory.load().catch(() => undefined);
  } catch (error) {
    failure.value = describeError(error);
  }
}
onMounted(load);

async function more(): Promise<void> {
  loadingMore.value = true;
  failure.value = null;
  try {
    const before = ledgerPages.value;
    const lastPageFull = ledgerRows.value.length === cardSize.value;
    await market.loadMoreMine();
    if (lastPageFull && ledgerPages.value > before) ledgerPage.value = before + 1;
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    loadingMore.value = false;
  }
}

function openCancel(listing: MarketListing): void {
  target.value = listing;
  dialogOpen.value = true;
}

function period(listing: MarketListing): string {
  if (listing.status === "active") return listing.expired ? `Expirou em ${formatClock(listing.expiresAt)}` : formatRemaining(listing.expiresAt, now.value);
  return listing.closedAt === null ? "" : `Encerrado em ${formatClock(listing.closedAt)}`;
}
const { cardSize } = useLedgerCapacity();
const { page: ledgerPage, totalPages: ledgerPages, pageItems: ledgerRows } = useItemPagination(computed(() => market.mine ?? []), cardSize);
</script>

<template>
  <div class="grid gap-4">


    <p v-if="failure" role="alert" class="flex flex-wrap items-center gap-3 text-ember">
      {{ failure }}
      <button type="button" class="btn btn-secondary pixel-frame" @click="load">Tentar de novo</button>
    </p>
    <p v-else-if="market.mine === null" role="status" class="text-ash">Consultando seus anúncios…</p>
    <p v-else-if="market.mine.length === 0" class="text-ash" data-testid="mine-empty">
      Você ainda não anunciou nada. Escolha um item na aba Vender.
    </p>

    <template v-else>
      <ul class="ledger-cards grid gap-2" aria-label="Seus anúncios">
        <li v-for="listing in ledgerRows" :key="listing.id" class="row pixel-frame" :data-listing="listing.id">
          <div class="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-1">
            <div class="min-w-0 flex-[1_1_12rem]">
              <MarketItem :item-id="listing.itemId" :equipment="listing.equipment" detailed />
            </div>
            <p class="badge" :data-status="listingStatus(listing).id" data-testid="listing-status">{{ listingStatus(listing).label }}</p>
          </div>

          <LedgerHelp title="Valores e taxas do anúncio"><dl class="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
            <div class="flex flex-wrap justify-between gap-x-3">
              <dt class="text-ash">Preço por unidade</dt>
              <dd class="font-bold text-gold">{{ gold(listing.unitPriceGold) }}</dd>
            </div>
            <div v-if="listing.kind === 'stack'" class="flex flex-wrap justify-between gap-x-3">
              <dt class="text-ash">Anunciado</dt>
              <dd>{{ gold(listing.quantityListed) }}</dd>
            </div>
            <div v-if="listing.kind === 'stack'" class="flex flex-wrap justify-between gap-x-3">
              <dt class="text-ash">Vendido</dt>
              <dd data-testid="listing-sold">{{ gold(listing.quantitySold) }}</dd>
            </div>
            <div v-if="listing.kind === 'stack' && listing.status === 'active'" class="flex flex-wrap justify-between gap-x-3">
              <dt class="text-ash">Restante</dt>
              <dd data-testid="listing-remaining">{{ gold(listing.quantityRemaining) }}</dd>
            </div>
            <div v-if="listing.kind === 'stack' && BigInt(listing.quantityReturned) > 0n" class="flex flex-wrap justify-between gap-x-3">
              <dt class="text-ash">Devolvido</dt>
              <dd>{{ gold(listing.quantityReturned) }}</dd>
            </div>
            <div class="flex flex-wrap justify-between gap-x-3">
              <dt class="text-ash">Taxa fixada</dt>
              <dd>{{ formatBps(listing.feeBps) }}</dd>
            </div>
            <div class="flex flex-wrap justify-between gap-x-3">
              <dt class="text-ash">Venda total</dt>
              <dd data-testid="listing-full-total">{{ gold(listing.fullSale.totalGold) }}</dd>
            </div>
            <div class="flex flex-wrap justify-between gap-x-3">
              <dt class="text-ash">Taxa da venda total</dt>
              <dd data-testid="listing-full-fee">{{ gold(listing.fullSale.feeGold) }}</dd>
            </div>
            <div class="flex flex-wrap justify-between gap-x-3">
              <dt class="text-ash">Líquido da venda total</dt>
              <dd class="font-bold text-gold" data-testid="listing-full-net">{{ gold(listing.fullSale.netGold) }}</dd>
            </div>
          </dl></LedgerHelp>

          <div class="flex flex-wrap items-center justify-between gap-3">
            <p class="text-sm" :class="listing.expired && listing.status === 'active' ? 'text-gold' : 'text-ash'">{{ period(listing) }}</p>
            <button
              v-if="listing.status === 'active'"
              type="button"
              class="btn pixel-frame"
              :class="listing.expired ? 'btn-primary' : 'btn-secondary'"
              aria-haspopup="dialog"
              @click="openCancel(listing)"
            >
              {{ listing.expired ? "Recolher" : "Cancelar" }}
            </button>
          </div>
        </li>
      </ul>
      <ItemPagination v-model:page="ledgerPage" :total-pages="ledgerPages" label="Páginas: Seus anúncios" />
      <div v-if="market.mineCursor !== null && ledgerPage === ledgerPages" class="flex justify-center">
        <button type="button" class="btn btn-secondary pixel-frame" :disabled="loadingMore" @click="more">
          {{ loadingMore ? "Carregando…" : "Carregar mais" }}
        </button>
      </div>
    </template>

    <MarketCancelDialog v-model:open="dialogOpen" :listing="target" @done="(message) => (market.notice = message)" />
  </div>
</template>

<style scoped>
.row {
  --frame-fill: var(--color-slate);
  display: grid;
  gap: 0.75rem;
  padding: 0.75rem;
}

.badge {
  padding: 0 0.5rem;
  border: 1px solid var(--color-iron-strong);
  color: var(--color-ash);
  font-size: 0.875rem;
  font-weight: 700;
}

.badge[data-status="active"] {
  border-color: var(--color-moss);
  color: var(--color-moss);
}

.badge[data-status="expired"] {
  border-color: var(--color-gold);
  color: var(--color-gold-bright);
}

.badge[data-status="sold"] {
  border-color: var(--color-lapis);
  color: var(--color-lapis);
}
</style>
