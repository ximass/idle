<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ApiRequestError, describeError } from "../api/client";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import { professionName, recipeName } from "../content/professions";
import { createIntentKeys, outcomeUnknown } from "../equipment";
import { formatDecimal } from "../format";
import { useCapitalStore } from "../stores/capital";
import { useInventoryStore } from "../stores/inventory";

/**
 * Confirmação da compra de uma receita (D-317). O preço exibido, de `GET /capital`, é enviado como `expectedPriceGold`: se
 * mudou, o servidor recusa sem efeito (409), o catálogo é relido e o jogador confirma de novo com o novo preço.
 */
const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ recipeId: string | null }>();
const emit = defineEmits<{ done: [message: string] }>();

const capital = useCapitalStore();
const inventory = useInventoryStore();
const intents = createIntentKeys();
const pending = ref(false);
const failure = ref<string | null>(null);
const repriced = ref(false);

watch(open, (value) => {
  if (value) {
    failure.value = null;
    repriced.value = false;
  }
});

const offer = computed(() => {
  const entry = capital.catalog?.recipeVendor.offers.find(({ recipeId }) => recipeId === props.recipeId);
  if (entry === undefined) return null;
  return { ...entry, name: recipeName(entry.recipeId), professionName: professionName(entry.professionId) };
});
const gold = computed(() => BigInt(inventory.inventory?.gold ?? "0"));
const price = computed(() => BigInt(offer.value?.priceGold ?? "0"));
const after = computed(() => gold.value - price.value);

async function confirm(): Promise<void> {
  const target = offer.value;
  if (target === null || pending.value || after.value < 0n || target.known || !target.available) return;
  const body = { recipeId: target.recipeId, expectedPriceGold: target.priceGold };
  const intent = `recipe:${JSON.stringify(body)}`;
  pending.value = true;
  failure.value = null;
  repriced.value = false;
  try {
    const result = await capital.purchaseRecipe(body, intents.get(intent));
    intents.settle(intent);
    open.value = false;
    emit("done", `Receita aprendida: ${target.name}, por ${formatDecimal(result.priceGold)} de ouro.`);
  } catch (error) {
    failure.value = describeError(error);
    if (!outcomeUnknown(error)) intents.settle(intent);
    if (error instanceof ApiRequestError && error.status === 409) {
      // Preço ou conhecimento mudaram: nada foi cobrado. Relê o catálogo e o saldo para o jogador conferir.
      repriced.value = true;
      await Promise.allSettled([capital.loadCatalog(), inventory.load()]);
    }
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <AdaptiveDialog v-model:open="open" title="Comprar receita">
    <div v-if="offer" class="grid gap-4">
      <p class="text-lg font-bold text-parchment wrap-anywhere">{{ offer.name }}</p>
      <p class="text-sm text-ash">
        A receita passa a ser da conta inteira. Para fabricar, o personagem ainda precisa de {{ offer.professionName }}
        {{ offer.minimumLevel }}: comprar não dispensa o nível.
      </p>
      <dl class="grid gap-1">
        <div class="flex flex-wrap justify-between gap-x-3 text-lg">
          <dt class="font-bold">Preço</dt>
          <dd class="font-bold text-gold" data-testid="recipe-price">{{ formatDecimal(offer.priceGold) }} de ouro</dd>
        </div>
        <div class="flex flex-wrap justify-between gap-x-3 text-sm text-ash">
          <dt>Ouro agora</dt>
          <dd>{{ formatDecimal(gold.toString()) }}</dd>
        </div>
        <div v-if="after >= 0n" class="flex flex-wrap justify-between gap-x-3 text-sm text-ash">
          <dt>Ouro depois</dt>
          <dd>{{ formatDecimal(after.toString()) }}</dd>
        </div>
      </dl>
      <p v-if="after < 0n" role="alert" class="text-ember">Ouro insuficiente: faltam {{ formatDecimal((-after).toString()) }}.</p>
      <div v-if="failure" role="alert" class="grid gap-1">
        <p class="text-ember">{{ failure }}</p>
        <p v-if="repriced" class="text-sm text-bone">Nada foi cobrado. O catálogo foi atualizado: confira o preço acima e confirme de novo.</p>
      </div>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary pixel-frame" @click="open = false">Cancelar</button>
      <button type="button" class="btn btn-primary pixel-frame" :disabled="pending || after < 0n || !offer || offer.known || !offer.available" @click="confirm">
        {{ pending ? "Comprando…" : "Confirmar compra" }}
      </button>
    </template>
  </AdaptiveDialog>
</template>
