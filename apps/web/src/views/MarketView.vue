<script setup lang="ts">
import { computed, onMounted, onUnmounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import LedgerHelp from "../components/LedgerHelp.vue";
import MarketBrowse from "../components/market/MarketBrowse.vue";
import MarketHistory from "../components/market/MarketHistory.vue";
import MarketMine from "../components/market/MarketMine.vue";
import MarketSell from "../components/market/MarketSell.vue";
import { estimatedFeeBps } from "../market";
import { formatBps } from "../format";
import { useMarketStore } from "../stores/market";

/**
 * Mercado entre jogadores (M4.03): compra e venda a preço fixo entre contas. Inventário e ouro são da conta, então a tela
 * não depende de personagem. A aba fica na query `aba`, como a Capital guarda o NPC.
 */
const route = useRoute();
const router = useRouter();
const market = useMarketStore();

const tabs = [
  { id: "comprar", label: "Comprar" },
  { id: "vender", label: "Vender" },
  { id: "anuncios", label: "Meus anúncios" },
  { id: "historico", label: "Histórico" },
] as const;
type TabId = (typeof tabs)[number]["id"];

const tab = computed<TabId>(() => tabs.find(({ id }) => id === route.query.aba)?.id ?? "comprar");

function selectTab(next: TabId): void {
  market.notice = null;
  void router.replace({ query: { ...route.query, aba: next === "comprar" ? undefined : next } });
}

function openMine(): void {
  void router.replace({ query: { ...route.query, aba: "anuncios" } });
}

// Setas trocam de aba, conforme o padrão de tablist da WAI-ARIA.
function onTabKey(event: KeyboardEvent): void {
  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
  const index = tabs.findIndex(({ id }) => id === tab.value);
  const next = tabs[(index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
  if (next === undefined) return;
  selectTab(next.id);
  document.getElementById(`market-tab-${next.id}`)?.focus();
}

onMounted(() => void market.loadMine().catch(() => undefined));
onUnmounted(() => {
  market.notice = null;
});
</script>

<template>
  <div class="market-ledger mx-auto max-w-5xl">
    <div class="market-tools">
    <LedgerHelp title="Regras do Mercado">
    <p class="max-w-[60ch] text-ash">
      No Mercado, jogadores compram e vendem itens e equipamentos a preço fixo. O ouro e o inventário são compartilhados por todos
      os personagens. Quem vende paga uma taxa de {{ formatBps(estimatedFeeBps) }}, fixada no anúncio.
    </p>
    <p class="mt-2 text-sm text-ash" v-if="tab === 'comprar'">O preço é por unidade. O ouro só sai ao confirmar a compra.</p>
    <p class="mt-2 text-sm text-ash" v-if="tab === 'vender'">Desequipe o item antes de anunciá-lo. Ele fica em custódia até ser vendido, cancelado ou recolhido.</p>
    <p class="mt-2 text-sm text-ash" v-if="tab === 'anuncios'">Para mudar preço ou quantidade, cancele e anuncie de novo.</p>
    </LedgerHelp>

    <div v-if="market.expiredCount > 0" role="status" data-testid="expired-banner" class="expired">
      <button v-if="tab !== 'anuncios'" type="button" aria-label="Ver anúncios expirados" @click="openMine">
        <strong>{{ market.expiredCount === 1 ? "1 anúncio expirou" : `${market.expiredCount} anúncios expiraram` }}</strong>
        <span class="sr-only"> e {{ market.expiredCount === 1 ? "aguarda" : "aguardam" }} recolhimento</span><span aria-hidden="true"> ›</span>
      </button>
      <p v-else>{{ market.expiredCount === 1 ? "1 anúncio expirou" : `${market.expiredCount} anúncios expiraram` }}<span class="sr-only"> e {{ market.expiredCount === 1 ? "aguarda" : "aguardam" }} recolhimento</span></p>
    </div>
    </div>

    <div role="tablist" aria-label="Seções do Mercado" class="tabs mt-4 flex" @keydown="onTabKey">
      <button
        v-for="entry in tabs"
        :id="`market-tab-${entry.id}`"
        :key="entry.id"
        type="button"
        role="tab"
        class="tab-button"
        :aria-selected="tab === entry.id"
        :aria-controls="`market-panel-${entry.id}`"
        :tabindex="tab === entry.id ? 0 : -1"
        @click="selectTab(entry.id)"
      >
        <span>{{ entry.label }}</span>
        <span v-if="entry.id === 'anuncios' && market.expiredCount > 0" class="tab-count" aria-hidden="true">{{ market.expiredCount }}</span>
      </button>
    </div>

    <section :id="`market-panel-${tab}`" role="tabpanel" :aria-labelledby="`market-tab-${tab}`" class="pt-5">
      <p v-if="market.notice" role="status" class="notice mb-4 flex items-start gap-3" data-testid="market-notice">
        <span class="min-w-0 flex-1">{{ market.notice }}</span>
        <button type="button" class="shrink-0 font-bold underline" @click="market.notice = null">Fechar</button>
      </p>
      <MarketBrowse v-if="tab === 'comprar'" />
      <MarketSell v-else-if="tab === 'vender'" @created="openMine" />
      <MarketMine v-else-if="tab === 'anuncios'" />
      <MarketHistory v-else />
    </section>
  </div>
</template>

<style scoped>
.notice {
  padding: 0.625rem 0.75rem;
  border-left: 3px solid var(--color-moss);
  background: var(--color-slate);
  color: var(--color-moss);
}

.tabs {
  border-bottom: 1px solid var(--color-iron);
}

.tab-button {
  display: inline-flex;
  min-height: 2.75rem;
  min-width: 0;
  flex: 1 1 0;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  margin-bottom: -1px;
  padding: 0.375rem 0.125rem;
  border-bottom: 3px solid transparent;
  color: var(--color-ash);
  font-size: 0.9375rem;
  font-weight: 700;
  line-height: 1.1;
  text-align: center;
}

@media (width >= 30rem) {
  .tab-button {
    padding: 0 0.5rem;
    font-size: 1rem;
  }
}

@media (width >= 48rem) {
  .tab-button {
    flex: 0 1 auto;
    padding: 0 1rem;
  }
}

.tab-button:hover {
  color: var(--color-bone);
}

.tab-button[aria-selected="true"] {
  border-bottom-color: var(--color-gold);
  color: var(--color-parchment);
}

.tab-count {
  min-width: 1.25rem;
  padding: 0 0.25rem;
  background: var(--color-gold);
  color: var(--color-ink);
  font-size: 0.8125rem;
}
.market-ledger :deep(.grid.gap-4) { gap: .4rem; }
.market-ledger :deep(.item-pagination) { margin-top: .1rem; padding-top: .25rem; }
.market-tools { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:.15rem .5rem; }
.expired { font-size:.875rem; color:var(--color-gold-bright); }
.expired button { min-height:2.1rem; text-decoration:underline; text-underline-offset:.2em; }
.market-ledger .tabs { margin-top: .25rem; }
.market-ledger > section { padding-top: .5rem; }
@media (min-width: 64rem) {
 .market-ledger :deep(ul.ledger-cards) { grid-template-columns: repeat(2,minmax(0,1fr)); }
}
</style>
