<script setup lang="ts">
import type { MarketBrowseListing } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { ApiRequestError, describeError } from "../api/client";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import MarketItem from "../components/market/MarketItem.vue";
import { itemPresentation } from "../content/labels";
import { createIntentKeys, outcomeUnknown } from "../equipment";
import { formatDecimal } from "../format";
import { digitsOnly, gold, parseAmount, purchaseTotal } from "../market";
import { useInventoryStore } from "../stores/inventory";
import { useMarketStore } from "../stores/market";

/**
 * Compra, total ou parcial, de um anúncio. O total é `preço unitário × quantidade`, calculado com BigInt, e o preço que o
 * jogador viu segue em `expectedUnitPriceGold`: com outro preço o servidor recusa sem efeito (409), a lista é relida e a
 * confirmação passa a usar o preço novo (e uma chave nova).
 */
const open = defineModel<boolean>("open", { required: true });
/** Estado atual do anúncio na lista; `null` quando ele sumiu da busca depois de uma releitura. */
const props = defineProps<{ listing: MarketBrowseListing | null }>();
const emit = defineEmits<{ stale: []; done: [message: string] }>();

const market = useMarketStore();
const inventory = useInventoryStore();
const intents = createIntentKeys();
const pending = ref(false);
const failure = ref<string | null>(null);
const repriced = ref(false);
const quantityText = ref("1");
/** Último estado conhecido: o diálogo continua legível quando o anúncio some da lista. */
const shown = ref<MarketBrowseListing | null>(null);

watch(() => props.listing, (listing) => {
  if (listing !== null) shown.value = listing;
}, { immediate: true });

watch(open, (value) => {
  if (!value) return;
  failure.value = null;
  repriced.value = false;
  quantityText.value = "1";
  shown.value = props.listing;
});

const current = computed(() => shown.value);
const gone = computed(() => open.value && props.listing === null && shown.value !== null);
const isEquipment = computed(() => current.value?.kind === "equipment");
const remaining = computed(() => BigInt(current.value?.quantityRemaining ?? "0"));
const quantity = computed(() => {
  if (isEquipment.value) return 1n;
  const value = parseAmount(quantityText.value);
  return value !== null && value <= remaining.value ? value : null;
});
const total = computed(() => (current.value === null ? null : purchaseTotal(current.value.unitPriceGold, quantity.value)));
const balance = computed(() => BigInt(inventory.inventory?.gold ?? "0"));
const missing = computed(() => (total.value !== null && total.value > balance.value ? total.value - balance.value : null));
const name = computed(() => {
  const target = current.value;
  if (target === null) return "";
  return itemPresentation(target.equipment?.definitionId ?? target.itemId ?? "").name;
});
const blocked = computed(() => current.value?.own === true || current.value?.expired === true || gone.value);
const canConfirm = computed(() => !pending.value && !blocked.value && quantity.value !== null && total.value !== null && missing.value === null);

function setQuantity(event: Event): void {
  if (!(event.target instanceof HTMLInputElement)) return;
  quantityText.value = digitsOnly(event.target.value);
  event.target.value = quantityText.value;
}

async function confirm(): Promise<void> {
  const target = current.value;
  const bought = quantity.value;
  if (target === null || bought === null || !canConfirm.value) return;
  const body = { quantity: bought.toString(), expectedUnitPriceGold: target.unitPriceGold };
  // Preço e quantidade fazem parte do corpo: com outro valor a confirmação é outra e leva outra chave.
  const intent = `${target.id}:${JSON.stringify(body)}`;
  pending.value = true;
  failure.value = null;
  repriced.value = false;
  try {
    const result = await market.purchase(target.id, body, intents.get(intent));
    intents.settle(intent);
    open.value = false;
    emit("done", `Compra concluída: ${formatDecimal(result.trade.quantity)} × ${name.value} por ${gold(result.trade.totalGold)} de ouro.`);
  } catch (error) {
    failure.value = describeError(error);
    if (!outcomeUnknown(error)) intents.settle(intent);
    if (error instanceof ApiRequestError && error.status === 409) {
      // Nada foi cobrado: o anúncio mudou (preço, restante, encerramento) ou o saldo não bastou. Relê para conferir.
      repriced.value = true;
      emit("stale");
      await inventory.load().catch(() => undefined);
    }
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <AdaptiveDialog v-model:open="open" :title="isEquipment ? 'Comprar equipamento' : 'Comprar item'">
    <div v-if="current" class="grid gap-4">
      <MarketItem :item-id="current.itemId" :equipment="current.equipment" detailed />

      <dl class="grid gap-1 text-sm">
        <div class="flex flex-wrap justify-between gap-x-3">
          <dt class="text-ash">Vendedor</dt>
          <dd class="font-bold text-bone wrap-anywhere" data-testid="purchase-seller">{{ current.seller.username }}</dd>
        </div>
        <div class="flex flex-wrap justify-between gap-x-3">
          <dt class="text-ash">Preço por unidade</dt>
          <dd class="font-bold text-gold" data-testid="purchase-unit-price">{{ gold(current.unitPriceGold) }} de ouro</dd>
        </div>
        <div v-if="!isEquipment" class="flex flex-wrap justify-between gap-x-3">
          <dt class="text-ash">Restam</dt>
          <dd data-testid="purchase-remaining">{{ gold(current.quantityRemaining) }} de {{ gold(current.quantityListed) }}</dd>
        </div>
      </dl>

      <p v-if="gone" role="alert" class="text-ember">Este anúncio não está mais à venda. Feche e escolha outro.</p>
      <p v-else-if="current.own" role="alert" class="text-ember">Este é o seu anúncio: a conta não pode comprá-lo.</p>
      <p v-else-if="current.expired" role="alert" class="text-ember">Este anúncio expirou e não pode mais ser comprado.</p>

      <template v-else>
        <label v-if="!isEquipment" class="grid gap-1">
          <span class="text-sm text-ash">Quantidade (de 1 a {{ gold(remaining) }})</span>
          <span class="flex gap-2">
            <input
              class="field min-w-0 flex-1"
              type="text"
              inputmode="numeric"
              autocomplete="off"
              :value="quantityText"
              :aria-invalid="quantity === null"
              aria-label="Quantidade a comprar"
              @input="setQuantity"
            >
            <button type="button" class="btn btn-secondary pixel-frame" @click="quantityText = remaining.toString()">Tudo</button>
          </span>
          <span v-if="quantity === null" class="text-sm text-ember">Informe uma quantidade de 1 a {{ gold(remaining) }}.</span>
        </label>

        <dl class="grid gap-1">
          <div class="flex flex-wrap justify-between gap-x-3 text-lg">
            <dt class="font-bold">Total a pagar</dt>
            <dd class="font-bold text-gold" data-testid="purchase-total">{{ total === null ? "—" : `${gold(total)} de ouro` }}</dd>
          </div>
          <div class="flex flex-wrap justify-between gap-x-3 text-sm text-ash">
            <dt>Ouro agora</dt>
            <dd data-testid="purchase-balance">{{ gold(balance) }}</dd>
          </div>
          <div v-if="total !== null && missing === null" class="flex flex-wrap justify-between gap-x-3 text-sm text-ash">
            <dt>Ouro depois</dt>
            <dd>{{ gold(balance - total) }}</dd>
          </div>
        </dl>
        <p v-if="missing !== null" role="alert" class="text-ember">Ouro insuficiente: faltam {{ gold(missing) }}.</p>
      </template>

      <div v-if="failure" role="alert" class="grid gap-1">
        <p class="text-ember" data-testid="purchase-failure">{{ failure }}</p>
        <p v-if="repriced" class="text-sm text-bone">Nada foi cobrado. O anúncio foi atualizado: confira os valores acima e confirme de novo.</p>
      </div>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary pixel-frame" @click="open = false">Cancelar</button>
      <button type="button" class="btn btn-primary pixel-frame" :disabled="!canConfirm" @click="confirm">
        {{ pending ? "Enviando…" : "Confirmar compra" }}
      </button>
    </template>
  </AdaptiveDialog>
</template>
