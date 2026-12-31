<script lang="ts">
import type { EquipmentInstance, InventoryStack, UnavailableEquipment } from "@medieval-rpg/contracts";

export type InventoryEntry =
  | { readonly kind: "equipment"; readonly key: string; readonly item: EquipmentInstance }
  | { readonly kind: "unavailable"; readonly key: string; readonly item: UnavailableEquipment }
  | { readonly kind: "stack"; readonly key: string; readonly stack: InventoryStack };
</script>

<script setup lang="ts">
import { ENHANCEMENT_MAX_LEVEL } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import type { RecyclingResult, RecyclingSelection } from "@medieval-rpg/contracts";
import { describeError } from "../api/client";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import EquipmentComparison from "../components/EquipmentComparison.vue";
import ItemSummary from "../components/ItemSummary.vue";
import ItemArtIcon from "../components/ItemArtIcon.vue";
import { showNotice } from "../composables/hudNotice";
import { classPresentation, itemPresentation } from "../content/labels";
import { createIntentKeys } from "../equipment";
import { formatDecimal } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useCapitalStore } from "../stores/capital";
import { useInventoryStore } from "../stores/inventory";
import { useMarketStore } from "../stores/market";
import { useRosterStore } from "../stores/roster";
import EnhancementDialog from "./EnhancementDialog.vue";
import MarketListingDialog, { type ListingTarget } from "./MarketListingDialog.vue";
import MerchantTradeDialog, { type MerchantTrade } from "./MerchantTradeDialog.vue";
import RecyclingDialog from "./RecyclingDialog.vue";

const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ entry: InventoryEntry | null }>();

const inventory = useInventoryStore();
const roster = useRosterStore();
const activities = useActivitiesStore();
const market = useMarketStore();
const capital = useCapitalStore();
const router = useRouter();
const intents = createIntentKeys();
const pending = ref<string | null>(null);
const failure = ref<string | null>(null);
const confirmActivity = ref(false);
const activityChange = ref<{ characterId: string; equipmentId: string | null; sourceId: string } | null>(null);
const enhanceOpen = ref(false);
const listingOpen = ref(false);
const sellOpen = ref(false);
const trade = ref<MerchantTrade | null>(null);
const recycleOpen = ref(false);
const recycleSelection = ref<RecyclingSelection | null>(null);
/** Os preços do Mercador valem só depois de relidos nesta abertura. */
const prices = ref<"loading" | "ready" | "failed">("loading");

async function loadPrices(): Promise<void> {
  prices.value = "loading";
  try {
    await capital.loadCatalog();
    prices.value = "ready";
  } catch {
    prices.value = "failed";
  }
}

watch(open, (value) => {
  if (value) {
    failure.value = null;
    if (props.entry !== null && props.entry.kind !== "unavailable") void loadPrices();
  } else {
    sellOpen.value = false;
    recycleOpen.value = false;
    confirmActivity.value = false;
    activityChange.value = null;
    enhanceOpen.value = false;
    listingOpen.value = false;
  }
});

// O inventário recarregado após equipar substitui a instância exibida.
const item = computed(() => {
  const entry = props.entry;
  if (entry?.kind !== "equipment") return null;
  return inventory.inventory?.equipment.find((candidate) => candidate.id === entry.item.id) ?? entry.item;
});

const title = computed(() => {
  const entry = props.entry;
  if (entry === null) return "Item";
  if (entry.kind === "unavailable") return "Item indisponível";
  const name = itemPresentation(entry.kind === "equipment" ? entry.item.definitionId : entry.stack.itemId).name;
  return item.value !== null && item.value.enhancementLevel > 0 ? `${name} +${item.value.enhancementLevel}` : name;
});

const owner = computed(() => item.value?.equipped ?? null);

/** Alvo do anúncio: a instância exibida ou a pilha; itens indisponíveis não são anunciáveis. */
const listingTarget = computed<ListingTarget | null>(() => {
  const entry = props.entry;
  if (entry?.kind === "stack") return { kind: "stack", itemId: entry.stack.itemId };
  return item.value === null ? null : { kind: "equipment", equipmentId: item.value.id };
});
const stackListed = computed(() => props.entry?.kind === "stack" && market.openStackItems.has(props.entry.stack.itemId));

const merchant = computed(() => (prices.value === "ready" ? capital.catalog?.merchant ?? null : null));
const sellable = computed(() => merchant.value?.equipmentPurchases.some(({ equipmentId }) => equipmentId === item.value?.id) ?? false);
const stackBought = computed(() => {
  const entry = props.entry;
  return entry?.kind === "stack" && (merchant.value?.stackPurchases.some(({ itemId }) => itemId === entry.stack.itemId) ?? false);
});

function sell(): void {
  if (item.value === null) return;
  trade.value = { kind: "sell-equipment", equipmentIds: [item.value.id] };
  sellOpen.value = true;
}

function recycle(): void {
  if (item.value === null) return;
  recycleSelection.value = { kind: "items", equipmentIds: [item.value.id] };
  recycleOpen.value = true;
}

function finish(message: string): void {
  recycleOpen.value = false;
  open.value = false;
  showNotice(message);
}

function onRecycled(result: RecyclingResult): void {
  finish(`Reciclagem concluída: você recebeu ${formatDecimal(result.totalDust)} de pó de aprimoramento.`);
}

/** Depois de criado, leva à lista de anúncios da conta, onde a mensagem de confirmação aparece. */
async function onCreated(): Promise<void> {
  open.value = false;
  await router.push({ name: "market", query: { aba: "anuncios" } });
}

function requestChange(characterId: string, equipmentId: string | null): void {
  if (!item.value || pending.value !== null) return;
  if (!activities.isCombatActive(characterId)) {
    void setItem(characterId, equipmentId);
    return;
  }
  activityChange.value = { characterId, equipmentId, sourceId: item.value.id };
  confirmActivity.value = true;
}

function acceptActivityChange(): void {
  const change = activityChange.value;
  confirmActivity.value = false;
  activityChange.value = null;
  if (change && item.value?.id === change.sourceId && pending.value === null)
    void setItem(change.characterId, change.equipmentId);
}

async function setItem(characterId: string, equipmentId: string | null): Promise<void> {
  const target = item.value;
  if (target === null) return;
  const intent = `${characterId}:${target.slot}:${equipmentId ?? "none"}`;
  pending.value = characterId;
  failure.value = null;
  try {
    await roster.setEquipment(characterId, target.slot, equipmentId, intents.get(intent));
    intents.settle(intent);
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    pending.value = null;
  }
}
</script>

<template>
  <AdaptiveDialog v-bind="props.entry?.kind === 'equipment' ? { width: 'wide' as const } : {}" v-model:open="open" :title="title">
    <div v-if="item" class="item-layout">
      <ItemSummary :item="item" hide-name data-testid="item-summary" />

      <div class="item-comparison">
        <EquipmentComparison :item="item" :heading="owner ? 'Equipamentos da equipe' : 'Equipar em'" @close="open = false">
          <template #action="{ hero, eligible, alreadyEquipped }">
            <button v-if="alreadyEquipped" type="button" class="btn btn-secondary pixel-frame" :disabled="pending !== null"
              @click="requestChange(hero.id, null)">
              {{ pending === hero.id ? "Removendo…" : `Remover de ${classPresentation[hero.classId].name}` }}
            </button>
            <template v-else-if="!owner && eligible">
              <small v-if="activities.isCombatActive(hero.id)" class="text-gold">Equipar encerra a atividade.</small>
              <button type="button" class="btn btn-primary pixel-frame" :disabled="pending !== null"
                @click="requestChange(hero.id, item.id)">
                {{ pending === hero.id ? "Equipando…" : "Equipar" }}
              </button>
            </template>
          </template>
        </EquipmentComparison>
      </div>

      <section aria-label="Ferreiro" class="item-service">
        <p v-if="owner" class="text-sm text-gold">Desequipe antes de reciclar ou vender.</p>
        <p v-else-if="item.enhancementLevel >= ENHANCEMENT_MAX_LEVEL" class="text-sm text-ash">Aprimoramento máximo.</p>
        <button
          type="button"
          class="btn btn-secondary pixel-frame"
          :disabled="item.enhancementLevel >= ENHANCEMENT_MAX_LEVEL"
          aria-haspopup="dialog"
          @click="enhanceOpen = true"
        >
          Aprimorar no Ferreiro
        </button>
        <button type="button" class="btn btn-secondary pixel-frame" :disabled="owner !== null" aria-haspopup="dialog" @click="recycle">
          Reciclar
        </button>
      </section>

      <section aria-label="Mercado" class="item-service">
        <p v-if="owner" class="text-sm text-gold" data-testid="item-announce-hint">Desequipe antes de anunciar.</p>
        <p v-else-if="prices === 'failed'" role="alert" class="text-sm text-ember">
          Preços do Mercador indisponíveis.
          <button type="button" class="font-bold underline" @click="loadPrices">Tentar de novo</button>
        </p>
        <button
          type="button"
          class="btn btn-secondary pixel-frame"
          :disabled="owner !== null"
          aria-haspopup="dialog"
          @click="listingOpen = true"
        >
          Anunciar no Mercado
        </button>
        <button type="button" class="btn btn-secondary pixel-frame" :disabled="owner !== null || !sellable" aria-haspopup="dialog" @click="sell">
          Vender ao Mercador
        </button>
      </section>

      <p v-if="failure" role="alert" class="text-ember">{{ failure }}</p>
    </div>

    <div v-else-if="props.entry?.kind === 'unavailable'" class="grid gap-2">
      <p>Este equipamento não consta no catálogo desta versão do jogo, por isso seus detalhes não podem ser exibidos.</p>
      <p class="text-sm text-ash">Ele continua na sua conta e não pode ser equipado enquanto estiver indisponível.</p>
    </div>

    <div v-else-if="props.entry?.kind === 'stack'" class="flex gap-3">
      <span class="grid size-12 shrink-0 place-items-center border border-iron bg-ink text-parchment" aria-hidden="true">
        <ItemArtIcon :definition-id="props.entry.stack.itemId" :fallback="itemPresentation(props.entry.stack.itemId).icon" />
      </span>
      <div class="min-w-0">
        <p class="text-lg font-bold">{{ formatDecimal(props.entry.stack.quantity) }} unidades</p>
        <p v-if="itemPresentation(props.entry.stack.itemId).kind === 'consumable'" class="mt-1 text-ash">
          Reservado ao iniciar uma atividade. O que não for usado volta ao inventário no encerramento.
        </p>
        <p v-else class="mt-1 text-ash">Material obtido nas atividades.</p>
        <p v-if="stackListed" class="mt-2 text-sm text-gold" data-testid="item-announce-hint">
          Você já tem um anúncio deste item. Cancele ou recolha o anúncio atual no Mercado para anunciar de novo.
        </p>
        <div class="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            class="btn btn-secondary pixel-frame"
            :disabled="stackListed"
            aria-haspopup="dialog"
            @click="listingOpen = true"
          >
            Anunciar no Mercado
          </button>
          <RouterLink v-if="stackBought" class="btn btn-secondary pixel-frame" :to="{ path: '/capital', query: { npc: 'mercador' } }" @click="open = false">
            Vender ao Mercador
          </RouterLink>
        </div>
      </div>
    </div>
  </AdaptiveDialog>
  <AdaptiveDialog v-model:open="confirmActivity" title="Encerrar a atividade?" description="Alterar o equipamento deste personagem encerra a atividade em andamento.">
    <template #footer>
      <button type="button" class="btn btn-secondary pixel-frame" @click="confirmActivity = false">Cancelar</button>
      <button type="button" class="btn btn-primary pixel-frame" @click="acceptActivityChange">Encerrar e {{ activityChange?.equipmentId ? "equipar" : "remover" }}</button>
    </template>
  </AdaptiveDialog>
  <EnhancementDialog v-model:open="enhanceOpen" :equipment-id="item?.id ?? null" @leave="open = false" />
  <MerchantTradeDialog v-model:open="sellOpen" :trade="trade" @done="finish" />
  <RecyclingDialog v-model:open="recycleOpen" :selection="recycleSelection" title="Reciclar item" @recycled="onRecycled" />
  <MarketListingDialog v-model:open="listingOpen" :target="listingTarget" @created="onCreated" />
</template>

<style scoped>
.item-layout { display:grid; gap:.5rem; grid-template-columns:repeat(2,minmax(0,1fr)); align-items:start; }
.item-layout > :first-child, .item-comparison, .item-layout > [role="alert"] { grid-column:1/-1; min-width:0; }
.item-service { display:flex; flex-direction:column; justify-content:flex-end; align-self:stretch; gap:.25rem; font-size:.875rem; }
.item-service .btn { min-height:2.5rem; padding:.2rem .4rem; font-size:.8125rem; line-height:1.15; }
.item-layout .btn { padding-inline:.55rem; }
@media (min-width:48rem) {
  .item-layout { grid-template-columns:minmax(11rem,1fr) minmax(0,3fr); gap:.65rem 1rem; }
  .item-layout > :first-child { grid-column:1; }
  .item-comparison { grid-column:2; grid-row:1 / span 3; }
  .item-service { grid-column:1; }
}
</style>
