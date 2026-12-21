<script lang="ts">
/** O que vai ser anunciado: uma pilha (a quantidade se escolhe no diálogo) ou uma instância de equipamento. */
export type ListingTarget =
  | { readonly kind: "stack"; readonly itemId: string }
  | { readonly kind: "equipment"; readonly equipmentId: string };
</script>

<script setup lang="ts">
import type { MarketListingRequest } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { ApiRequestError, describeError } from "../api/client";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import FilterChips from "../components/FilterChips.vue";
import MarketItem from "../components/market/MarketItem.vue";
import { itemPresentation } from "../content/labels";
import { createIntentKeys, outcomeUnknown } from "../equipment";
import { formatBps, formatDecimal } from "../format";
import { asMarketEquipment, digitsOnly, estimatedFeeBps, gold, type ListingDurationId, listingDurations, parseAmount, previewListing } from "../market";
import { useCapitalStore } from "../stores/capital";
import { useInventoryStore } from "../stores/inventory";
import { useMarketStore } from "../stores/market";

/**
 * Criação de um anúncio a preço fixo (D-320 a D-327). A taxa mostrada aqui é uma estimativa feita no cliente com o mesmo
 * arredondamento do servidor (`ceil(total × 5%)`); depois de criado, a mensagem traz os valores gravados no anúncio. Os
 * preços de referência (menor preço ativo e o que o Mercador paga) só orientam: nada impede anunciar acima ou abaixo deles.
 */
const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ target: ListingTarget | null }>();
const emit = defineEmits<{ created: [] }>();

const market = useMarketStore();
const inventory = useInventoryStore();
const capital = useCapitalStore();
const intents = createIntentKeys();
const pending = ref(false);
const failure = ref<string | null>(null);
const quantityText = ref("1");
const priceText = ref("");
const duration = ref<ListingDurationId>("3");
const lowest = ref<{ readonly state: "loading" } | { readonly state: "ready"; readonly price: string | null } | { readonly state: "failed" }>({ state: "loading" });
let referenceSequence = 0;

const durationOptions = listingDurations.map(({ id, label }) => ({ id, label }));

const stack = computed(() => {
  const target = props.target;
  if (target?.kind !== "stack") return null;
  return inventory.inventory?.stacks.find(({ itemId }) => itemId === target.itemId) ?? null;
});
const item = computed(() => {
  const target = props.target;
  if (target?.kind !== "equipment") return null;
  return inventory.inventory?.equipment.find(({ id }) => id === target.equipmentId) ?? null;
});
const available = computed(() => BigInt(stack.value?.quantity ?? "0"));
const present = computed(() => (props.target?.kind === "stack" ? stack.value !== null : item.value !== null));
const equipped = computed(() => item.value?.equipped != null);
const duplicate = computed(() => props.target?.kind === "stack" && market.openStackItems.has(props.target.itemId));

const name = computed(() => {
  const target = props.target;
  if (target === null) return "";
  if (target.kind === "stack") return itemPresentation(target.itemId).name;
  return itemPresentation(item.value?.definitionId ?? "").name;
});

const quantity = computed(() => {
  if (props.target?.kind === "equipment") return 1n;
  const value = parseAmount(quantityText.value);
  return value !== null && value <= available.value ? value : null;
});
const unitPrice = computed(() => parseAmount(priceText.value));
const preview = computed(() => previewListing(quantity.value, unitPrice.value));
const tooLarge = computed(() => quantity.value !== null && unitPrice.value !== null && preview.value === null);

/** O que o Mercador pagaria pelo mesmo lote: o preço unitário (pilha) ou o do equipamento livre, vindos de `GET /capital`. */
const npcTotal = computed<bigint | null>(() => {
  const merchant = capital.catalog?.merchant;
  const target = props.target;
  if (merchant === undefined || target === null) return null;
  if (target.kind === "stack") {
    const price = merchant.stackPurchases.find(({ itemId }) => itemId === target.itemId)?.priceGold;
    return price === undefined || quantity.value === null ? null : BigInt(price) * quantity.value;
  }
  const offer = merchant.equipmentPurchases.find(({ equipmentId }) => equipmentId === target.equipmentId);
  return offer === undefined ? null : BigInt(offer.priceGold);
});
const npcUnit = computed(() => {
  const merchant = capital.catalog?.merchant;
  const target = props.target;
  if (merchant === undefined || target === null) return null;
  if (target.kind === "stack") return merchant.stackPurchases.find(({ itemId }) => itemId === target.itemId)?.priceGold ?? null;
  return merchant.equipmentPurchases.find(({ equipmentId }) => equipmentId === target.equipmentId)?.priceGold ?? null;
});
const belowMerchant = computed(() => preview.value !== null && npcTotal.value !== null && preview.value.net < npcTotal.value);

const canConfirm = computed(() => !pending.value && present.value && !equipped.value && !duplicate.value
  && quantity.value !== null && unitPrice.value !== null && preview.value !== null);

async function loadReferences(): Promise<void> {
  const target = props.target;
  const sequence = ++referenceSequence;
  lowest.value = { state: "loading" };
  void capital.loadCatalog().catch(() => undefined);
  if (target === null) return;
  const definitionId = target.kind === "equipment" ? item.value?.definitionId : undefined;
  try {
    const price = target.kind === "stack"
      ? await market.lowestPrice({ kind: "stack", itemId: target.itemId })
      : definitionId === undefined ? null : await market.lowestPrice({ kind: "equipment", definitionId });
    if (sequence === referenceSequence) lowest.value = { state: "ready", price };
  } catch {
    if (sequence === referenceSequence) lowest.value = { state: "failed" };
  }
}

watch(open, (value) => {
  if (!value) return;
  failure.value = null;
  quantityText.value = "1";
  priceText.value = "";
  duration.value = "3";
  void loadReferences();
});

function digitsInput(target: "quantity" | "price", event: Event): void {
  if (!(event.target instanceof HTMLInputElement)) return;
  const value = digitsOnly(event.target.value);
  if (target === "quantity") quantityText.value = value;
  else priceText.value = value;
  event.target.value = value;
}

function requestBody(): MarketListingRequest | null {
  const target = props.target;
  const price = unitPrice.value;
  const chosen = listingDurations.find(({ id }) => id === duration.value);
  if (target === null || price === null || chosen === undefined) return null;
  if (target.kind === "equipment") {
    return { kind: "equipment", equipmentId: target.equipmentId, unitPriceGold: price.toString(), durationMs: chosen.ms };
  }
  if (quantity.value === null) return null;
  return { kind: "stack", itemId: target.itemId, quantity: quantity.value.toString(), unitPriceGold: price.toString(), durationMs: chosen.ms };
}

async function confirm(): Promise<void> {
  const body = requestBody();
  if (body === null || !canConfirm.value) return;
  const intent = JSON.stringify(body);
  // O item sai do inventário ao ser anunciado: guarda o nome antes de reler a conta.
  const label = name.value;
  pending.value = true;
  failure.value = null;
  try {
    const created = await market.createListing(body, intents.get(intent));
    intents.settle(intent);
    const days = listingDurations.find(({ ms }) => ms === Date.parse(created.expiresAt) - Date.parse(created.createdAt))?.label;
    market.notice = `Anúncio criado: ${formatDecimal(created.quantityListed)} × ${label} a ${gold(created.unitPriceGold)} de ouro cada`
      + `${days === undefined ? "" : `, por ${days}`}. Taxa de ${formatBps(created.feeBps)}: ${gold(created.fullSale.feeGold)} de ouro. `
      + `Você recebe ${gold(created.fullSale.netGold)} de ouro se vender tudo.`;
    open.value = false;
    emit("created");
  } catch (error) {
    failure.value = describeError(error);
    if (!outcomeUnknown(error)) intents.settle(intent);
    if (error instanceof ApiRequestError && (error.status === 409 || error.status === 404)) {
      // Estoque, anúncio duplicado ou item equipado: relê para refletir o estado real.
      await Promise.allSettled([inventory.load(), market.loadMine()]);
    }
  } finally {
    pending.value = false;
  }
}
const pane = ref<"listing" | "details">("listing");
const panes = [{ id: "listing", label: "Oferta" }, { id: "details", label: "Referências" }] as const;
watch(open, () => { pane.value = "listing"; });
</script>

<template>
  <AdaptiveDialog width="wide" v-model:open="open" :title="`Anunciar: ${name}`">
    <div v-if="target" class="listing-layout grid gap-2">
      <p v-if="!present" role="alert" class="text-ember">Este item não está mais no inventário.</p>
      <template v-else>
        <FilterChips v-if="!equipped && !duplicate" v-model="pane" :options="panes" label="Seção do anúncio" />
        <MarketItem v-if="pane === 'details' || equipped || duplicate"
          :item-id="target.kind === 'stack' ? target.itemId : null"
          :equipment="item === null ? null : asMarketEquipment(item)"
          detailed
        />


        <p v-if="equipped" role="alert" class="text-ember" data-testid="listing-equipped-hint">Desequipe antes de anunciar.</p>
        <p v-else-if="duplicate" role="alert" class="text-ember" data-testid="listing-duplicate-hint">
          Você já tem um anúncio deste item. Cancele ou recolha o anúncio atual em Meus anúncios antes de anunciar de novo.
        </p>

        <template v-else>
          <template v-if="pane === 'listing'">
          <div class="listing-fields">
          <label v-if="target.kind === 'stack'" class="grid gap-1">
            <span class="text-sm text-ash">Quantidade (de 1 a {{ gold(available) }})</span>
            <span class="flex gap-2">
              <input
                class="field min-w-0 flex-1"
                type="text"
                inputmode="numeric"
                autocomplete="off"
                :value="quantityText"
                :aria-invalid="quantity === null"
                aria-label="Quantidade a anunciar"
                @input="digitsInput('quantity', $event)"
              >
              <button type="button" class="btn btn-secondary pixel-frame" @click="quantityText = available.toString()">Tudo</button>
            </span>
            <span v-if="quantity === null" class="text-sm text-ember">Informe uma quantidade de 1 a {{ gold(available) }}.</span>
          </label>

          <label class="grid gap-1">
            <span class="text-sm text-ash">Preço unitário (ouro)</span>
            <input
              class="field"
              type="text"
              inputmode="numeric"
              autocomplete="off"
              :value="priceText"
              :aria-invalid="priceText !== '' && unitPrice === null"
              aria-label="Preço por unidade"
              @input="digitsInput('price', $event)"
            >
            <span v-if="priceText !== '' && unitPrice === null" class="text-sm text-ember">Informe um preço inteiro de 1 em diante.</span>
          </label>

          </div>
          <fieldset class="grid gap-1">
            <legend class="text-sm text-ash">Duração</legend>
            <FilterChips v-model="duration" :options="durationOptions" label="Duração do anúncio" />
          </fieldset>

          <dl class="grid gap-1" aria-label="Estimativa de valores">
            <div class="flex flex-wrap justify-between gap-x-3">
              <dt class="text-ash">Total se vender tudo</dt>
              <dd class="font-bold" data-testid="listing-total">{{ preview ? `${gold(preview.total)} de ouro` : "—" }}</dd>
            </div>
            <div class="flex flex-wrap justify-between gap-x-3">
              <dt class="text-ash">Taxa de {{ formatBps(estimatedFeeBps) }} (estimativa)</dt>
              <dd data-testid="listing-fee">{{ preview ? `${gold(preview.fee)} de ouro` : "—" }}</dd>
            </div>
            <div class="flex flex-wrap justify-between gap-x-3 text-lg">
              <dt class="font-bold">Você recebe (estimativa)</dt>
              <dd class="font-bold text-gold" data-testid="listing-net">{{ preview ? `${gold(preview.net)} de ouro` : "—" }}</dd>
            </div>
          </dl>
          </template>
          <template v-else>
          <section aria-labelledby="listing-refs" class="grid gap-1 text-sm">
            <h3 id="listing-refs" class="font-sans text-base font-bold text-ash">Referências</h3>
            <p data-testid="listing-lowest">
              <span class="text-ash">Menor preço ativo: </span>
              <template v-if="lowest.state === 'loading'">consultando…</template>
              <template v-else-if="lowest.state === 'failed'">indisponível agora.</template>
              <strong v-else-if="lowest.price !== null" class="text-gold">{{ gold(lowest.price) }} de ouro cada</strong>
              <template v-else>nenhum anúncio ativo.</template>
            </p>
            <p data-testid="listing-merchant">
              <span class="text-ash">O Mercador paga: </span>
              <strong v-if="npcUnit !== null" class="text-gold">{{ gold(npcUnit) }} de ouro {{ target.kind === "stack" ? "cada" : "por este item" }}</strong>
              <template v-else>não compra este item.</template>
            </p>
          </section>

          <p class="text-sm text-ash">
            A taxa é paga por quem vende e fica fixada no anúncio. Em vendas parciais ela é calculada sobre o total acumulado.
            O servidor confirma os valores ao criar o anúncio, que não pode ser editado: para mudar preço ou quantidade, cancele e
            anuncie de novo.
          </p>

          </template>
          <p v-if="tooLarge" role="alert" class="text-ember">O valor total do anúncio excede o limite permitido.</p>
          <p v-if="belowMerchant" class="warning" role="status" data-testid="listing-below-merchant">
            Pelo que você receberia ({{ preview ? gold(preview.net) : "" }}), o Mercador paga mais ({{ npcTotal === null ? "" : gold(npcTotal) }}).
            Considere vender a ele em vez de anunciar.
          </p>
        </template>

        <div v-if="failure" role="alert" class="grid gap-1">
          <p class="text-ember" data-testid="listing-failure">{{ failure }}</p>
        </div>
      </template>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary pixel-frame" @click="open = false">Cancelar</button>
      <button v-if="pane === 'details'" type="button" class="btn btn-primary pixel-frame" @click="pane = 'listing'">Ver oferta</button>
      <button v-else type="button" class="btn btn-primary pixel-frame" :disabled="!canConfirm" @click="confirm">
        {{ pending ? "Enviando…" : "Anunciar" }}
      </button>
    </template>
  </AdaptiveDialog>
</template>

<style scoped>
.warning {
  padding: 0.625rem 0.75rem;
  border-left: 3px solid var(--color-gold);
  background: var(--color-slate);
}
@media (min-width:48rem) {
  .listing-layout { grid-template-columns:repeat(2,minmax(0,1fr)); column-gap:1rem; align-items:start; }
  .listing-layout > [role="radiogroup"], .listing-layout > p,.listing-layout > [role="alert"] {grid-column:1/-1}
}
.listing-fields {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(8rem,100%),1fr));align-items:start;gap:.65rem;}
.listing-fields label {min-width:0;}
.listing-layout .warning {font-size:.875rem;padding:.35rem .55rem;}
@media(min-width:48rem) { .listing-fields {grid-column:1/-1;} }
</style>
