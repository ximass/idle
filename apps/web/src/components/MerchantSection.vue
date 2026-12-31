<script setup lang="ts">
import { useFittingRows } from "../composables/useFittingRows";
import { useGearSelection } from "../composables/useGearSelection";
import LedgerHelp from "./LedgerHelp.vue";
import { useItemPagination } from "../composables/useItemPagination";
import ItemPagination from "./ItemPagination.vue";
import { merchantSaleEquipmentLimit } from "@medieval-rpg/contracts";
import { computed, onMounted, ref, watch } from "vue";
import { describeError } from "../api/client";
import { rarityRank, searchable } from "../capital";
import { itemPresentation, rarityPresentation, slotPresentation } from "../content/labels";
import MerchantTradeDialog, { type MerchantTrade } from "../dialogs/MerchantTradeDialog.vue";
import { formatDecimal, formatModifier } from "../format";
import { useCapitalStore } from "../stores/capital";
import { useInventoryStore } from "../stores/inventory";
import GearBulkTools from "./GearBulkTools.vue";
import PixelIcon from "./PixelIcon.vue";
import ItemArtIcon from "./ItemArtIcon.vue";
import ItemRowText from "./ItemRowText.vue";

/**
 * Mercador da Capital (D-317): compra materiais e equipamentos livres. Os preços vêm de `GET /capital`;
 * o total é confirmado antes de cada venda.
 */
const capital = useCapitalStore();
const inventory = useInventoryStore();
const subsection = defineModel<"materials" | "equipment">("kind", { required: true });

const failure = ref<string | null>(null);
const notice = ref<string | null>(null);
const trade = ref<MerchantTrade | null>(null);
const tradeOpen = ref(false);

async function load(): Promise<void> {
  failure.value = null;
  try {
    await capital.loadCatalog();
  } catch (error) {
    failure.value = describeError(error);
  }
}
onMounted(load);

const merchant = computed(() => capital.catalog?.merchant ?? null);

function owned(itemId: string): bigint {
  return BigInt(inventory.inventory?.stacks.find((stack) => stack.itemId === itemId)?.quantity ?? "0");
}

function digits(value: string, limit: number): string {
  return value.replace(/\D/g, "").slice(0, limit);
}

// Venda de materiais
const sellQuantity = ref<Record<string, string>>({});
const stackRows = computed(() => (merchant.value?.stackPurchases ?? []).flatMap(({ itemId, priceGold }) => {
  const have = owned(itemId);
  if (have <= 0n) return [];
  const text = sellQuantity.value[itemId] ?? "1";
  const valid = /^[1-9][0-9]*$/.test(text) && BigInt(text) <= have;
  return [{ itemId, priceGold, ...itemPresentation(itemId), have, text, valid, total: valid ? BigInt(priceGold) * BigInt(text) : null }];
}).toSorted((a, b) => a.name.localeCompare(b.name, "pt-BR")));

function setSellQuantity(itemId: string, event: Event): void {
  if (event.target instanceof HTMLInputElement) {
    const value = digits(event.target.value, 19);
    sellQuantity.value = { ...sellQuantity.value, [itemId]: value };
    event.target.value = value;
  }
}

function sellAll(itemId: string, have: bigint): void {
  sellQuantity.value = { ...sellQuantity.value, [itemId]: have.toString() };
}

function sellStack(row: (typeof stackRows.value)[number]): void {
  if (!row.valid) return;
  trade.value = { kind: "sell-stack", itemId: row.itemId, quantity: row.text };
  tradeOpen.value = true;
}

// Venda de equipamentos livres
const itemsById = computed(() => new Map((inventory.inventory?.equipment ?? []).map((item) => [item.id, item])));
const equipmentRows = computed(() => (merchant.value?.equipmentPurchases ?? []).flatMap((offer) => {
  const item = itemsById.value.get(offer.equipmentId);
  if (item === undefined) return [];
  const presentation = itemPresentation(offer.definitionId);
  return [{
    offer, item, id: offer.equipmentId, name: presentation.name, searchName: searchable(presentation.name), locked: false,
    rarityId: offer.rarity, enhancementLevel: offer.enhancementLevel, rarity: rarityPresentation[offer.rarity],
    slot: slotPresentation[item.slot].name, modifiers: item.modifiers.map(formatModifier).join(", "),
  }];
}).toSorted((a, b) => rarityRank(a.offer.rarity) - rarityRank(b.offer.rarity) || a.name.localeCompare(b.name, "pt-BR")
  || a.offer.enhancementLevel - b.offer.enhancementLevel));

const selection = useGearSelection(equipmentRows, merchantSaleEquipmentLimit);
const { query, rarity, filtered, chosen, chosenRows, enhancedCount, atLimit, bulkIds, skipsEnhanced } = selection;
const selectedTotal = computed(() => chosenRows.value.reduce((sum, { offer }) => sum + BigInt(offer.priceGold), 0n));
const equippedCount = computed(() => (inventory.inventory?.equipment ?? []).filter(({ equipped }) => equipped !== null).length);

function onPick(id: string, event: Event): void {
  if (event.target instanceof HTMLInputElement) selection.toggle(id, event.target.checked);
}

function sellSelected(): void {
  if (chosenRows.value.length === 0) return;
  trade.value = { kind: "sell-equipment", equipmentIds: chosenRows.value.map(({ id }) => id) };
  tradeOpen.value = true;
}

function onDone(message: string): void {
  notice.value = message;
  selection.clear();
}
const stackList = ref<HTMLElement | null>(null);
const equipmentList = ref<HTMLElement | null>(null);
const { page: stackRowsPage, totalPages: stackRowsPages, pageItems: stackRowsVisible } = useItemPagination(stackRows, useFittingRows(stackList));
const { page: equipmentRowsPage, totalPages: equipmentRowsPages, pageItems: equipmentRowsVisible, resetPage: resetEquipmentPage } =
  useItemPagination(filtered, useFittingRows(equipmentList));
watch([query, rarity], resetEquipmentPage);
</script>

<template>
  <div class="grid gap-6">
    <div class="head-row">
      <div v-if="merchant !== null && !failure" class="ledger-switch" role="group" aria-label="Tipo de venda">
        <button type="button" :aria-pressed="subsection === 'materials'" @click="subsection = 'materials'">Materiais</button>
        <button type="button" :aria-pressed="subsection === 'equipment'" @click="subsection = 'equipment'">Equipamentos</button>
      </div>
      <LedgerHelp title="O que o Mercador compra?">
        <p class="max-w-[60ch] text-sm text-ash">
          Venda materiais e equipamentos livres por ouro. O Mercador não vende itens: obtenha os materiais em expedições,
          dungeons ou coletas. O Mercador não compra Pó de aprimoramento.
        </p>
        <p class="mt-1 max-w-[60ch] text-sm text-ash">
          Só equipamentos livres. O preço depende da raridade e do nível do item: o aprimoramento não altera o preço e se perde
          na venda.
          <template v-if="equippedCount > 0">Os {{ equippedCount }} equipados por personagens não aparecem aqui.</template>
        </p>
      </LedgerHelp>
    </div>

    <p v-if="notice" role="status" class="notice">{{ notice }}</p>
    <p v-if="failure" role="alert" class="flex flex-wrap items-center gap-3 text-ember">
      {{ failure }}
      <button type="button" class="btn btn-secondary pixel-frame" @click="load">Tentar de novo</button>
    </p>
    <p v-else-if="merchant === null" role="status" class="text-ash">Consultando os preços do Mercador…</p>

    <template v-else>
      <section v-show="subsection === 'materials'" aria-labelledby="sell-stacks-title">
        <h3 id="sell-stacks-title" class="sr-only">Vender materiais</h3>
        <p v-if="stackRows.length === 0" class="mt-2 text-ash">Você não tem materiais que o Mercador compre.</p>
        <ul v-else ref="stackList" class="ledger-cards mt-1 grid gap-1" aria-label="Materiais que o Mercador compra">
          <li v-for="row in stackRowsVisible" :key="row.itemId" class="row pixel-frame">
            <span class="icon grid size-8 shrink-0 place-items-center bg-ink text-parchment" aria-hidden="true">
              <ItemArtIcon :definition-id="row.itemId" :fallback="row.icon" />
            </span>
            <div class="info">
              <p class="clip font-bold text-parchment" :title="row.name">{{ row.name }}</p>
              <p class="clip text-ash">
                <span class="text-gold">{{ formatDecimal(row.priceGold) }} de ouro</span> cada ·
                <span>Você tem {{ formatDecimal(row.have.toString()) }}.</span>
              </p>
            </div>
            <div class="controls">
              <input
                class="field qty"
                type="text"
                inputmode="numeric"
                autocomplete="off"
                :value="row.text"
                :aria-label="`Quantidade a vender: ${row.name}`"
                :aria-invalid="!row.valid"
                @input="setSellQuantity(row.itemId, $event)"
              >
              <button type="button" class="btn btn-secondary pixel-frame" :aria-label="`Vender tudo: ${row.name}`" @click="sellAll(row.itemId, row.have)">
                Tudo
              </button>
              <button
                type="button"
                class="btn btn-primary pixel-frame"
                :disabled="!row.valid"
                aria-haspopup="dialog"
                :aria-label="`Vender: ${row.name}`"
                @click="sellStack(row)"
              >
                Vender
              </button>
              <p v-if="!row.valid" class="total text-ember">Informe uma quantidade de 1 a {{ formatDecimal(row.have.toString()) }}.</p>
              <p v-else-if="row.total !== null" class="total text-ash">Você recebe {{ formatDecimal(row.total.toString()) }} de ouro.</p>
            </div>
          </li>
        </ul>
        <ItemPagination v-model:page="stackRowsPage" :total-pages="stackRowsPages" label="Materiais para vender" />
      </section>

      <section v-show="subsection === 'equipment'" aria-labelledby="sell-gear-title">
        <h3 id="sell-gear-title" class="sr-only">Vender equipamentos</h3>

        <GearBulkTools
          v-model:query="query"
          v-model:rarity="rarity"
          :bulk-count="bulkIds.length"
          :can-clear="chosen.size > 0"
          :skips-enhanced="skipsEnhanced"
          @bulk="selection.selectBulk"
          @clear="selection.clear"
        >
          <strong class="text-parchment" data-testid="sale-count">{{ chosen.size }}</strong>
          {{ chosen.size === 1 ? "item escolhido" : "itens escolhidos" }}<template v-if="enhancedCount > 0">,
            {{ enhancedCount }} aprimorado{{ enhancedCount === 1 ? "" : "s" }}</template>.
          <template v-if="chosen.size > 0">Total: {{ formatDecimal(selectedTotal.toString()) }} de ouro.</template>
          <span v-if="atLimit" class="text-gold">Limite da venda atingido.</span>
          <template #action>
            <button type="button" class="btn btn-primary pixel-frame" :disabled="chosen.size === 0" aria-haspopup="dialog" @click="sellSelected">
              Vender escolhidos
            </button>
          </template>
        </GearBulkTools>

        <p v-if="equipmentRows.length === 0" class="mt-2 text-ash">Você não tem equipamentos livres para vender.</p>
        <p v-else-if="filtered.length === 0" class="mt-2 text-ash">Nenhum equipamento corresponde ao filtro.</p>
        <ul v-else ref="equipmentList" class="ledger-cards mt-1 grid gap-1" aria-label="Equipamentos livres">
          <li v-for="row in equipmentRowsVisible" :key="row.id">
            <label class="pick pixel-frame" :class="{ enhanced: row.enhancementLevel > 0 }">
              <input
                type="checkbox"
                class="size-5 shrink-0 accent-[var(--color-gold)]"
                :checked="chosen.has(row.id)"
                :disabled="atLimit && !chosen.has(row.id)"
                :aria-label="`Vender: ${row.name}${row.enhancementLevel > 0 ? ` +${row.enhancementLevel}` : ''}, ${row.rarity.name}`"
                @change="onPick(row.id, $event)"
              >
              <ItemRowText
                :name="row.name"
                :level="row.enhancementLevel"
                :rarity="row.rarity"
                :meta="`${row.slot.toLowerCase()}, nível ${row.item.minimumLevel}+`"
                :extra="row.enhancementLevel > 0 ? 'Aprimorado: o bônus se perde.' : row.modifiers"
                :tone="row.enhancementLevel > 0 ? 'gold' : 'moss'"
              />
              <span class="shrink-0 text-right text-sm font-bold text-gold">{{ formatDecimal(row.offer.priceGold) }} <span class="sr-only">de ouro</span><PixelIcon name="coin" :size="12" class="ml-1 inline" /></span>
            </label>
          </li>
        </ul>
        <ItemPagination v-model:page="equipmentRowsPage" :total-pages="equipmentRowsPages" label="Equipamentos para vender" />
      </section>
    </template>

    <MerchantTradeDialog v-model:open="tradeOpen" :trade="trade" @done="onDone" />
  </div>
</template>

<style scoped>
.notice {
  padding: 0.4rem 0.75rem;
  border-left: 3px solid var(--color-moss);
  background: var(--color-slate);
  color: var(--color-moss);
  font-size: .875rem;
}

.head-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 .5rem; }
:deep(.item-pagination) { flex-wrap: nowrap; gap: .35rem; }
:deep(nav.item-pagination button) { min-height: 2.5rem; }
/* Sem isto, um nome longo alargaria a coluna da grade além do painel. */
li { min-width: 0; }

.clip { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.row {
  --frame-fill: var(--color-slate);
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-content: center;
  gap: .25rem .5rem;
  height: 5.5rem;
  padding: .25rem .5rem;
}
.info { min-width: 0; font-size: .875rem; line-height: 1.1rem; }
.controls { display: flex; grid-column: 1 / -1; min-width: 0; align-items: center; gap: .3rem; }
.controls .btn { min-height: 2.5rem; padding: .2rem .5rem; font-size: .875rem; }
.qty { width: 4.25rem; min-height: 2.5rem; flex: none; padding: .2rem .3rem; text-align: center; }
.total { min-width: 0; flex: 1; font-size: .75rem; line-height: .95rem; overflow-wrap: anywhere; }

.pick {
  --frame-fill: var(--color-slate);
  display: flex;
  height: 3.25rem;
  align-items: center;
  gap: 0.5rem;
  padding: 0 0.5rem;
  cursor: pointer;
}

.pick.enhanced {
  --frame-line: var(--color-gold);
}
</style>
