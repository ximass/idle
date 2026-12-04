<script setup lang="ts">
import { merchantSaleEquipmentLimit } from "@medieval-rpg/contracts";
import { computed, onMounted, ref } from "vue";
import { describeError } from "../api/client";
import { rarityRank } from "../capital";
import { itemPresentation, rarityPresentation, slotPresentation } from "../content/labels";
import MerchantTradeDialog, { type MerchantTrade } from "../dialogs/MerchantTradeDialog.vue";
import { formatDecimal, formatModifier } from "../format";
import { useCapitalStore } from "../stores/capital";
import { useInventoryStore } from "../stores/inventory";
import EnhancementTag from "./EnhancementTag.vue";
import GoldAmount from "./GoldAmount.vue";
import PixelIcon from "./PixelIcon.vue";

/**
 * Mercador da Capital (D-317): vende básicos por preço fixo e compra materiais e equipamentos livres por menos. Os preços
 * vêm de `GET /capital`; toda operação mostra o total em uma confirmação antes de enviar.
 */
const capital = useCapitalStore();
const inventory = useInventoryStore();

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
const gold = computed(() => BigInt(inventory.inventory?.gold ?? "0"));

function owned(itemId: string): bigint {
  return BigInt(inventory.inventory?.stacks.find((stack) => stack.itemId === itemId)?.quantity ?? "0");
}

// Compra
const maxPurchase = computed(() => merchant.value?.maxPurchaseQuantity ?? 999);
const buyQuantity = ref<Record<string, string>>({});

function digits(value: string, limit: number): string {
  return value.replace(/\D/g, "").slice(0, limit);
}

const buyRows = computed(() => (merchant.value?.sells ?? []).map(({ itemId, priceGold }) => {
  const text = buyQuantity.value[itemId] ?? "1";
  const quantity = /^[1-9][0-9]*$/.test(text) ? Number(text) : null;
  const valid = quantity !== null && quantity <= maxPurchase.value;
  const total = valid ? BigInt(priceGold) * BigInt(quantity) : null;
  const missing = total !== null && total > gold.value ? total - gold.value : null;
  return { itemId, priceGold, ...itemPresentation(itemId), text, quantity, valid, total, missing, have: owned(itemId) };
}));

function setBuyQuantity(itemId: string, event: Event): void {
  if (event.target instanceof HTMLInputElement) {
    const value = digits(event.target.value, 3);
    buyQuantity.value = { ...buyQuantity.value, [itemId]: value };
    event.target.value = value;
  }
}

function buy(row: (typeof buyRows.value)[number]): void {
  if (!row.valid || row.quantity === null || row.missing !== null) return;
  trade.value = { kind: "buy", itemId: row.itemId, quantity: row.quantity };
  tradeOpen.value = true;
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
const selected = ref<string[]>([]);
const equipmentRows = computed(() => (merchant.value?.equipmentPurchases ?? []).flatMap((offer) => {
  const item = inventory.inventory?.equipment.find(({ id }) => id === offer.equipmentId);
  if (item === undefined) return [];
  const presentation = itemPresentation(offer.definitionId);
  return [{
    offer, item, name: presentation.name, icon: presentation.icon, rarity: rarityPresentation[offer.rarity],
    slot: slotPresentation[item.slot].name, modifiers: item.modifiers.map(formatModifier).join(", "),
  }];
}).toSorted((a, b) => rarityRank(a.offer.rarity) - rarityRank(b.offer.rarity) || a.name.localeCompare(b.name, "pt-BR")
  || a.offer.enhancementLevel - b.offer.enhancementLevel));

const validSelection = computed(() => selected.value.filter((id) => equipmentRows.value.some(({ offer }) => offer.equipmentId === id)));
const selectedRows = computed(() => equipmentRows.value.filter(({ offer }) => validSelection.value.includes(offer.equipmentId)));
const selectedTotal = computed(() => selectedRows.value.reduce((sum, { offer }) => sum + BigInt(offer.priceGold), 0n));
const selectedEnhanced = computed(() => selectedRows.value.filter(({ offer }) => offer.enhancementLevel > 0).length);
const atLimit = computed(() => validSelection.value.length >= merchantSaleEquipmentLimit);
const equippedCount = computed(() => (inventory.inventory?.equipment ?? []).filter(({ equipped }) => equipped !== null).length);

function onPick(id: string, event: Event): void {
  if (!(event.target instanceof HTMLInputElement)) return;
  if (event.target.checked) {
    if (!validSelection.value.includes(id) && !atLimit.value) selected.value = [...validSelection.value, id];
  } else {
    selected.value = validSelection.value.filter((entry) => entry !== id);
  }
}

function sellSelected(): void {
  if (selectedRows.value.length === 0) return;
  trade.value = { kind: "sell-equipment", equipmentIds: selectedRows.value.map(({ offer }) => offer.equipmentId) };
  tradeOpen.value = true;
}

function onDone(message: string): void {
  notice.value = message;
  selected.value = [];
}
</script>

<template>
  <div class="grid gap-6">
    <p class="max-w-[60ch] text-sm text-ash">
      O Mercador vende o básico por preço fixo e compra materiais e equipamentos livres por bem menos. Cada compra e cada venda
      mostra o total antes de você confirmar. O pó de aprimoramento não é comprado nem vendido.
    </p>

    <p v-if="notice" role="status" class="notice">{{ notice }}</p>
    <p v-if="failure" role="alert" class="flex flex-wrap items-center gap-3 text-ember">
      {{ failure }}
      <button type="button" class="btn btn-secondary pixel-frame" @click="load">Tentar de novo</button>
    </p>
    <p v-else-if="merchant === null" role="status" class="text-ash">Consultando os preços do Mercador…</p>

    <template v-else>
      <section aria-labelledby="buy-title">
        <h3 id="buy-title" class="text-heading">Comprar</h3>
        <ul class="mt-3 grid gap-2" aria-label="Itens à venda">
          <li v-for="row in buyRows" :key="row.itemId" class="row pixel-frame">
            <span class="grid size-12 shrink-0 place-items-center bg-ink text-parchment" aria-hidden="true">
              <PixelIcon :name="row.icon" />
            </span>
            <div class="min-w-0 flex-1 basis-40">
              <p class="font-bold text-parchment wrap-anywhere">{{ row.name }}</p>
              <p class="flex flex-wrap items-center gap-x-2 text-sm text-ash">
                <GoldAmount :amount="row.priceGold" /> cada
              </p>
              <p class="text-sm text-ash">Você tem {{ formatDecimal(row.have.toString()) }}.</p>
            </div>
            <div class="controls">
              <label class="grid gap-0.5">
                <span class="text-sm text-ash">Quantidade</span>
                <input
                  class="field qty"
                  type="text"
                  inputmode="numeric"
                  autocomplete="off"
                  :value="row.text"
                  :aria-label="`Quantidade a comprar: ${row.name}`"
                  :aria-invalid="!row.valid"
                  @input="setBuyQuantity(row.itemId, $event)"
                >
              </label>
              <button
                type="button"
                class="btn btn-primary pixel-frame"
                :disabled="!row.valid || row.missing !== null"
                aria-haspopup="dialog"
                :aria-label="`Comprar: ${row.name}`"
                @click="buy(row)"
              >
                Comprar
              </button>
            </div>
            <p v-if="!row.valid" class="basis-full text-sm text-ember">Informe uma quantidade de 1 a {{ maxPurchase }}.</p>
            <p v-else-if="row.missing !== null" class="basis-full text-sm text-ember">
              Ouro insuficiente: faltam {{ formatDecimal(row.missing.toString()) }}.
            </p>
            <p v-else-if="row.total !== null" class="basis-full text-sm text-ash">Total: {{ formatDecimal(row.total.toString()) }} de ouro.</p>
          </li>
        </ul>
      </section>

      <section aria-labelledby="sell-stacks-title">
        <h3 id="sell-stacks-title" class="text-heading">Vender materiais</h3>
        <p v-if="stackRows.length === 0" class="mt-2 text-ash">Você não tem materiais que o Mercador compre.</p>
        <ul v-else class="mt-3 grid gap-2" aria-label="Materiais que o Mercador compra">
          <li v-for="row in stackRows" :key="row.itemId" class="row pixel-frame">
            <span class="grid size-12 shrink-0 place-items-center bg-ink text-parchment" aria-hidden="true">
              <PixelIcon :name="row.icon" />
            </span>
            <div class="min-w-0 flex-1 basis-40">
              <p class="font-bold text-parchment wrap-anywhere">{{ row.name }}</p>
              <p class="flex flex-wrap items-center gap-x-2 text-sm text-ash">
                <GoldAmount :amount="row.priceGold" /> cada
              </p>
              <p class="text-sm text-ash">Você tem {{ formatDecimal(row.have.toString()) }}.</p>
            </div>
            <div class="controls">
              <label class="grid gap-0.5">
                <span class="text-sm text-ash">Quantidade</span>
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
              </label>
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
            </div>
            <p v-if="!row.valid" class="basis-full text-sm text-ember">Informe uma quantidade de 1 a {{ formatDecimal(row.have.toString()) }}.</p>
            <p v-else-if="row.total !== null" class="basis-full text-sm text-ash">Você recebe {{ formatDecimal(row.total.toString()) }} de ouro.</p>
          </li>
        </ul>
      </section>

      <section aria-labelledby="sell-gear-title">
        <h3 id="sell-gear-title" class="text-heading">Vender equipamentos</h3>
        <p class="mt-1 max-w-[60ch] text-sm text-ash">
          Só equipamentos livres. O preço depende da raridade e do nível do item: o aprimoramento não altera o preço e se perde
          na venda.
          <template v-if="equippedCount > 0">Os {{ equippedCount }} equipados por personagens não aparecem aqui.</template>
        </p>

        <div class="action-bar pixel-frame mt-3">
          <p class="min-w-0 flex-1 basis-40 text-sm" role="status" aria-live="polite">
            <strong class="text-parchment" data-testid="sale-count">{{ validSelection.length }}</strong>
            {{ validSelection.length === 1 ? "item escolhido" : "itens escolhidos" }}<template v-if="selectedEnhanced > 0">,
              {{ selectedEnhanced }} aprimorado{{ selectedEnhanced === 1 ? "" : "s" }}</template>.
            <template v-if="validSelection.length > 0">Total: {{ formatDecimal(selectedTotal.toString()) }} de ouro.</template>
            <span v-if="atLimit" class="text-gold">Limite da venda atingido.</span>
          </p>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="btn btn-secondary pixel-frame" :disabled="validSelection.length === 0" @click="selected = []">Limpar</button>
            <button type="button" class="btn btn-primary pixel-frame" :disabled="validSelection.length === 0" aria-haspopup="dialog" @click="sellSelected">
              Vender escolhidos
            </button>
          </div>
        </div>

        <p v-if="equipmentRows.length === 0" class="mt-3 text-ash">Você não tem equipamentos livres para vender.</p>
        <ul v-else class="mt-3 grid gap-2" aria-label="Equipamentos livres">
          <li v-for="row in equipmentRows" :key="row.offer.equipmentId">
            <label class="pick pixel-frame" :class="{ enhanced: row.offer.enhancementLevel > 0 }">
              <input
                type="checkbox"
                class="size-5 shrink-0 accent-[var(--color-gold)]"
                :checked="validSelection.includes(row.offer.equipmentId)"
                :disabled="atLimit && !validSelection.includes(row.offer.equipmentId)"
                :aria-label="`Vender: ${row.name}${row.offer.enhancementLevel > 0 ? ` +${row.offer.enhancementLevel}` : ''}, ${row.rarity.name}`"
                @change="onPick(row.offer.equipmentId, $event)"
              >
              <span class="min-w-0 flex-1">
                <span class="block font-bold text-parchment wrap-anywhere">{{ row.name }} <EnhancementTag :level="row.offer.enhancementLevel" /></span>
                <span class="block text-sm">
                  <span class="font-bold" :class="row.rarity.className">{{ row.rarity.name }}</span>,
                  <span class="text-ash">{{ row.slot.toLowerCase() }}, nível {{ row.item.minimumLevel }}+</span>
                </span>
                <span v-if="row.modifiers" class="block text-sm text-moss">{{ row.modifiers }}</span>
                <span v-if="row.offer.enhancementLevel > 0" class="block text-sm text-gold">Aprimorado: o preço não muda e o aprimoramento se perde.</span>
              </span>
              <span class="shrink-0 text-right font-bold text-gold">{{ formatDecimal(row.offer.priceGold) }} <span class="sr-only">de ouro</span><PixelIcon name="coin" :size="12" class="ml-1 inline" /></span>
            </label>
          </li>
        </ul>
      </section>
    </template>

    <MerchantTradeDialog v-model:open="tradeOpen" :trade="trade" @done="onDone" />
  </div>
</template>

<style scoped>
.notice {
  padding: 0.625rem 0.75rem;
  border-left: 3px solid var(--color-moss);
  background: var(--color-slate);
  color: var(--color-moss);
}

.row {
  --frame-fill: var(--color-slate);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: 0.625rem 0.75rem;
}

.controls {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.5rem;
}

.qty {
  width: 5.5rem;
  text-align: center;
}

.action-bar {
  --frame-fill: var(--color-crypt);
  --frame-line: var(--color-gold);
  position: sticky;
  top: 3.5rem;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: 0.625rem 0.75rem;
}

@media (width >= 48rem) {
  .action-bar {
    top: 4.5rem;
  }
}

.pick {
  --frame-fill: var(--color-slate);
  display: flex;
  min-height: 3.5rem;
  align-items: flex-start;
  gap: 0.75rem;
  padding: 0.625rem 0.75rem;
  cursor: pointer;
}

.pick.enhanced {
  --frame-line: var(--color-gold);
}

.pick input {
  margin-top: 0.125rem;
}
</style>
