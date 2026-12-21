<script setup lang="ts">
import type { MarketListing } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { ApiRequestError, describeError } from "../api/client";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import MarketItem from "../components/market/MarketItem.vue";
import { itemPresentation } from "../content/labels";
import { createIntentKeys, outcomeUnknown } from "../equipment";
import { gold } from "../market";
import { useInventoryStore } from "../stores/inventory";
import { useMarketStore } from "../stores/market";

/**
 * Cancelamento de um anúncio no prazo ou recolhimento de um vencido (D-323, D-326). Os dois devolvem exatamente o restante à
 * conta e não têm taxa; o que já foi vendido continua vendido. O servidor decide se é cancelamento ou recolhimento.
 */
const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ listing: MarketListing | null }>();
const emit = defineEmits<{ done: [message: string] }>();

const market = useMarketStore();
const inventory = useInventoryStore();
const intents = createIntentKeys();
const pending = ref(false);
const failure = ref<string | null>(null);
const shown = ref<MarketListing | null>(null);

watch(open, (value) => {
  if (!value) return;
  failure.value = null;
  shown.value = props.listing;
});

const reclaiming = computed(() => shown.value?.expired === true);
const name = computed(() => itemPresentation(shown.value?.equipment?.definitionId ?? shown.value?.itemId ?? "").name);

async function confirm(): Promise<void> {
  const target = shown.value;
  if (target === null || pending.value) return;
  const intent = `cancel:${target.id}`;
  pending.value = true;
  failure.value = null;
  try {
    const closed = await market.cancelListing(target.id, intents.get(intent));
    intents.settle(intent);
    open.value = false;
    const returned = closed.kind === "equipment" ? name.value : `${gold(closed.quantityReturned)} × ${name.value}`;
    emit("done", closed.status === "reclaimed"
      ? `Anúncio recolhido: ${returned} voltou ao seu inventário.`
      : `Anúncio cancelado: ${returned} voltou ao seu inventário.`);
  } catch (error) {
    failure.value = describeError(error);
    if (!outcomeUnknown(error)) intents.settle(intent);
    if (error instanceof ApiRequestError && (error.status === 409 || error.status === 404)) {
      // O anúncio já tinha sido encerrado (por exemplo, vendido por completo): relê a lista e o inventário.
      await Promise.allSettled([inventory.load(), market.loadMine()]);
    }
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <AdaptiveDialog v-model:open="open" :title="reclaiming ? 'Recolher anúncio' : 'Cancelar anúncio'">
    <div v-if="shown" class="grid gap-4">
      <MarketItem :item-id="shown.itemId" :equipment="shown.equipment" />
      <p v-if="reclaiming">
        O prazo deste anúncio acabou. Ao recolher, <strong class="text-parchment">{{ shown.kind === "equipment" ? "o item" : `${gold(shown.quantityRemaining)} unidades` }}</strong>
        que não foram vendidas voltam ao seu inventário.
      </p>
      <p v-else>
        Ao cancelar, <strong class="text-parchment">{{ shown.kind === "equipment" ? "o item" : `${gold(shown.quantityRemaining)} unidades` }}</strong>
        que ainda não foram vendidas voltam ao seu inventário. Não há taxa para cancelar.
      </p>
      <p v-if="shown.kind === 'stack' && BigInt(shown.quantitySold) > 0n" class="text-sm text-ash">
        {{ gold(shown.quantitySold) }} unidades já foram vendidas e o ouro delas já está na sua conta.
      </p>
      <p v-if="failure" role="alert" class="text-ember" data-testid="cancel-failure">{{ failure }}</p>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary pixel-frame" @click="open = false">Voltar</button>
      <button type="button" class="btn btn-primary pixel-frame" :disabled="pending || shown === null" @click="confirm">
        {{ pending ? "Enviando…" : reclaiming ? "Recolher anúncio" : "Cancelar anúncio" }}
      </button>
    </template>
  </AdaptiveDialog>
</template>
