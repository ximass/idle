<script lang="ts">
/** O que o jogador vai vender ao Mercador; os preços saem sempre da cotação atual do servidor (`GET /capital`). */
export type MerchantTrade =
  | { readonly kind: "sell-stack"; readonly itemId: string; readonly quantity: string }
  | { readonly kind: "sell-equipment"; readonly equipmentIds: readonly string[] };
</script>

<script setup lang="ts">
import { useItemPagination } from "../composables/useItemPagination";
import ItemPagination from "../components/ItemPagination.vue";
import type { EquipmentRarity, MerchantSaleRequest } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { ApiRequestError, describeError } from "../api/client";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import { useEconomyPageSize } from "../composables/useEconomyPageSize";
import EnhancementTag from "../components/EnhancementTag.vue";
import RaritySummary from "../components/RaritySummary.vue";
import { rarityRank } from "../capital";
import { itemPresentation, rarityPresentation } from "../content/labels";
import { createIntentKeys, outcomeUnknown } from "../equipment";
import { formatDecimal } from "../format";
import { useCapitalStore } from "../stores/capital";
import { useInventoryStore } from "../stores/inventory";

/**
 * Confirmação de uma venda ao Mercador, com o total antes de enviar (D-317). O total exibido é enviado como
 * `expectedTotalGold`: se o preço mudou, o servidor recusa sem efeito (409), a cotação é relida e o jogador confirma de
 * novo com o novo total. Vender um item aprimorado não devolve o investimento: o aviso aparece antes da confirmação.
 */
const linesPerPage = useEconomyPageSize(3, 4, 8);
const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ trade: MerchantTrade | null }>();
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

const merchant = computed(() => capital.catalog?.merchant ?? null);
const gold = computed(() => BigInt(inventory.inventory?.gold ?? "0"));

interface Line {
  readonly key: string;
  readonly name: string;
  readonly enhancement: number;
  /** Preço total da linha em ouro; nulo quando o servidor não cota mais o item. */
  readonly total: bigint | null;
  readonly detail: string;
  /** Raridade do equipamento; nula em materiais ou quando o servidor não cota mais o item. */
  readonly rarity: EquipmentRarity | null;
}

const lines = computed<Line[]>(() => {
  const { trade } = props;
  if (trade === null || merchant.value === null) return [];
  if (trade.kind === "sell-stack") {
    const price = merchant.value.stackPurchases.find(({ itemId }) => itemId === trade.itemId)?.priceGold;
    return [{
      key: trade.itemId, name: `${formatDecimal(trade.quantity)} × ${itemPresentation(trade.itemId).name}`, enhancement: 0,
      total: price === undefined ? null : BigInt(price) * BigInt(trade.quantity),
      detail: price === undefined ? "" : `${formatDecimal(price)} de ouro cada`, rarity: null,
    }];
  }
  const offers = new Map(merchant.value.equipmentPurchases.map((offer) => [offer.equipmentId, offer]));
  return trade.equipmentIds.map((id) => {
    const offer = offers.get(id);
    return {
      key: id, name: offer === undefined ? "Equipamento indisponível" : itemPresentation(offer.definitionId).name,
      enhancement: offer?.enhancementLevel ?? 0, total: offer === undefined ? null : BigInt(offer.priceGold),
      detail: offer === undefined ? "O Mercador não compra mais este item." : `${formatDecimal(offer.priceGold)} de ouro`,
      rarity: offer?.rarity ?? null,
    };
  // As raridades mais altas abrem a lista, para o jogador ver o que há de valioso sem folhear.
  }).toSorted((a, b) => (b.rarity === null ? -1 : rarityRank(b.rarity)) - (a.rarity === null ? -1 : rarityRank(a.rarity)));
});
const rarities = computed(() => lines.value.flatMap(({ rarity }) => (rarity === null ? [] : [rarity])));

const quoted = computed(() => lines.value.length > 0 && lines.value.every(({ total }) => total !== null));
const total = computed(() => lines.value.reduce((sum, { total: line }) => sum + (line ?? 0n), 0n));
const after = computed(() => gold.value + total.value);
const enhanced = computed(() => lines.value.filter(({ enhancement }) => enhancement > 0));
const isEquipment = computed(() => props.trade?.kind === "sell-equipment");

async function confirm(): Promise<void> {
  const { trade } = props;
  if (trade === null || pending.value || !quoted.value) return;
  const expectedTotalGold = total.value.toString();
  const sale: MerchantSaleRequest = trade.kind === "sell-stack"
    ? { stacks: [{ itemId: trade.itemId, quantity: trade.quantity }], expectedTotalGold }
    : { equipmentIds: [...trade.equipmentIds], expectedTotalGold };
  // O total faz parte do corpo: com outro preço, a confirmação é outra e usa outra chave.
  const intent = `${trade.kind}:${JSON.stringify(sale)}`;
  pending.value = true;
  failure.value = null;
  repriced.value = false;
  try {
    const result = await capital.sell(sale, intents.get(intent));
    intents.settle(intent);
    open.value = false;
    emit("done", `Venda concluída: você recebeu ${formatDecimal(result.totalGold)} de ouro.`);
  } catch (error) {
    failure.value = describeError(error);
    if (!outcomeUnknown(error)) intents.settle(intent);
    if (error instanceof ApiRequestError && error.status === 409) {
      // Preço ou itens mudaram: nenhum item foi vendido. Relê a cotação e o saldo para o jogador conferir o novo total.
      repriced.value = true;
      await Promise.allSettled([capital.loadCatalog(), inventory.load()]);
    }
  } finally {
    pending.value = false;
  }
}
const { page: linesPage, totalPages: linesPages, pageItems: linesVisible, resetPage: resetLinesPage } = useItemPagination(lines, linesPerPage);
watch(open, resetLinesPage);
</script>

<template>
  <AdaptiveDialog width="wide" v-model:open="open" title="Confirmar venda">
    <div v-if="trade" class="grid gap-2">
      <p v-if="merchant === null" role="status" class="text-ash">Consultando os preços do Mercador…</p>
      <template v-else>
        <p v-if="linesPages > 1" class="text-sm text-parchment">A venda inclui os {{ lines.length }} equipamentos selecionados em todas as páginas.</p>
        <RaritySummary :rarities="rarities" />
        <ul class="grid gap-1.5" :aria-label="isEquipment ? 'Equipamentos a vender' : 'Itens da operação'">
          <li v-for="line in linesVisible" :key="line.key" class="line">
            <span class="min-w-0 flex-1 basis-40 wrap-anywhere">{{ line.name }} <EnhancementTag :level="line.enhancement" />
              <span v-if="line.rarity" class="text-sm font-bold" :class="rarityPresentation[line.rarity].className">{{ rarityPresentation[line.rarity].name }}</span></span>
            <span class="text-sm" :class="line.total === null ? 'text-ember' : 'text-ash'">{{ line.detail }}</span>
          </li>
        </ul>
        <ItemPagination v-model:page="linesPage" :total-pages="linesPages" label="Itens desta venda" />

        <p v-if="enhanced.length" class="notice" data-testid="merchant-enhanced-warning">
          {{ enhanced.length === 1 ? "1 item está aprimorado" : `${enhanced.length} itens estão aprimorados` }}. O aprimoramento não
          altera o preço e se perde com a venda: o Mercador paga o mesmo que por um item sem aprimoramento.
        </p>

        <dl v-if="quoted" class="grid gap-1">
          <div class="flex flex-wrap justify-between gap-x-3 text-lg">
            <dt class="font-bold">Total a receber</dt>
            <dd class="font-bold text-gold" data-testid="merchant-total">{{ formatDecimal(total.toString()) }} de ouro</dd>
          </div>
          <div class="flex flex-wrap justify-between gap-x-3 text-sm text-ash">
            <dt>Ouro agora</dt>
            <dd>{{ formatDecimal(gold.toString()) }}</dd>
          </div>
          <div class="flex flex-wrap justify-between gap-x-3 text-sm text-ash">
            <dt>Ouro depois</dt>
            <dd>{{ formatDecimal(after.toString()) }}</dd>
          </div>
        </dl>
        <p v-else-if="!pending" role="alert" class="text-ember">O Mercador não cota mais este item. Feche e escolha de novo.</p>

        <div v-if="failure" role="alert" class="grid gap-1">
          <p class="text-ember">{{ failure }}</p>
          <p v-if="repriced" class="text-sm text-bone">Nenhum item foi vendido. Os preços foram atualizados: confira o total acima e confirme de novo.</p>
        </div>
      </template>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary pixel-frame" @click="open = false">Cancelar</button>
      <button type="button" class="btn btn-primary pixel-frame" :disabled="pending || !quoted" @click="confirm">
        {{ pending ? "Enviando…" : "Confirmar venda" }}
      </button>
    </template>
  </AdaptiveDialog>
</template>

<style scoped>
.notice {
  padding: 0.625rem 0.75rem;
  border-left: 3px solid var(--color-gold);
  background: var(--color-slate);
}

.line {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.125rem 0.75rem;
  padding: 0.375rem 0;
  border-bottom: 1px solid var(--color-iron);
}
</style>
