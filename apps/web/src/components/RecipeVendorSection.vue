<script setup lang="ts">
import { useLedgerCapacity } from "../composables/useLedgerCapacity";
import LedgerHelp from "./LedgerHelp.vue";
import { useItemPagination } from "../composables/useItemPagination";
import ItemPagination from "./ItemPagination.vue";
import { computed, onMounted, ref } from "vue";
import { describeError } from "../api/client";
import { itemPresentation, rarityPresentation } from "../content/labels";
import { professionPresentation, recipeName } from "../content/professions";
import RecipePurchaseDialog from "../dialogs/RecipePurchaseDialog.vue";
import { formatDecimal } from "../format";
import { useCapitalStore } from "../stores/capital";
import { useInventoryStore } from "../stores/inventory";
import { useProfessionsStore } from "../stores/professions";
import GoldAmount from "./GoldAmount.vue";
import PixelIcon from "./PixelIcon.vue";

/**
 * Vendedor de receitas da Capital (D-317): receitas de origem `npc` são compradas uma vez e valem para a conta. Comprar não
 * dispensa o nível da profissão do fabricante.
 */
const capital = useCapitalStore();
const inventory = useInventoryStore();
const professions = useProfessionsStore();

const failure = ref<string | null>(null);
const notice = ref<string | null>(null);
const recipeId = ref<string | null>(null);
const dialogOpen = ref(false);

async function load(): Promise<void> {
  failure.value = null;
  try {
    await Promise.all([capital.loadCatalog(), professions.loadCatalog()]);
  } catch (error) {
    failure.value = describeError(error);
  }
}
onMounted(load);

const gold = computed(() => BigInt(inventory.inventory?.gold ?? "0"));

const rows = computed(() => (capital.catalog?.recipeVendor.offers ?? []).map((entry) => {
  const profession = professionPresentation[entry.professionId];
  const product = professions.catalog?.recipes.find(({ id }) => id === entry.recipeId)?.product;
  const price = BigInt(entry.priceGold);
  let status: { readonly text: string; readonly tone: "known" | "blocked" | "open" };
  if (entry.known) status = { text: "Conhecida", tone: "known" };
  else if (!entry.available) status = { text: "Indisponível", tone: "blocked" };
  else status = { text: "À venda", tone: "open" };
  return {
    entry, profession, status, name: recipeName(entry.recipeId),
    product: product === undefined ? null : {
      name: product.kind === "equipment" ? itemPresentation(product.definitionId).name : itemPresentation(product.itemId).name,
      rarity: product.kind === "equipment" ? rarityPresentation[product.rarity] : null,
    },
    missing: price > gold.value ? price - gold.value : null,
    canBuy: !entry.known && entry.available,
  };
}).toSorted((a, b) => Number(a.entry.known) - Number(b.entry.known) || a.entry.minimumLevel - b.entry.minimumLevel
  || a.name.localeCompare(b.name, "pt-BR")));

function buy(row: (typeof rows.value)[number]): void {
  recipeId.value = row.entry.recipeId;
  dialogOpen.value = true;
}
const { cardSize } = useLedgerCapacity();
const { page: rowsPage, totalPages: rowsPages, pageItems: rowsVisible } = useItemPagination(rows, cardSize);
</script>

<template>
  <div class="grid gap-4">
    <LedgerHelp title="Como aprender receitas">
      <p class="max-w-[60ch] text-sm text-ash">
      O Vendedor de receitas vende receitas que não se aprendem subindo de nível. Cada receita é comprada uma vez e vale para a
      conta inteira, mas fabricar ainda exige o nível da profissão no personagem que vai produzir.
    </p>
    </LedgerHelp>

    <p v-if="notice" role="status" class="notice">{{ notice }}</p>
    <p v-if="failure" role="alert" class="flex flex-wrap items-center gap-3 text-ember">
      {{ failure }}
      <button type="button" class="btn btn-secondary pixel-frame" @click="load">Tentar de novo</button>
    </p>
    <p v-else-if="capital.catalog === null" role="status" class="text-ash">Consultando o Vendedor de receitas…</p>
    <p v-else-if="rows.length === 0" class="text-ash">Nenhuma receita à venda agora.</p>

    <ul v-else class="ledger-cards grid gap-3" aria-label="Receitas à venda">
      <li v-for="row in rowsVisible" :key="row.entry.recipeId" class="recipe pixel-frame" :class="{ muted: !row.canBuy }">
        <div class="flex items-start gap-3">
          <span class="grid size-12 shrink-0 place-items-center bg-ink text-gold" aria-hidden="true">
            <PixelIcon :name="row.profession.icon" />
          </span>
          <div class="min-w-0 flex-1">
            <h4 class="font-display text-heading text-parchment wrap-anywhere">{{ row.name }}</h4>
            <p class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ash">
              {{ row.profession.name }}
              <span class="badge" :class="row.status.tone">{{ row.status.text }}</span>
            </p>
          </div>
        </div>

        <dl class="mt-2 grid gap-1 text-sm">
          <div class="row"><dt class="text-ash">Exige</dt><dd>{{ row.profession.name }} {{ row.entry.minimumLevel }}</dd></div>
          <div v-if="row.product" class="row">
            <dt class="text-ash">Produz</dt>
            <dd>
              {{ row.product.name }}
              <span v-if="row.product.rarity" class="font-bold" :class="row.product.rarity.className">({{ row.product.rarity.name }})</span>
            </dd>
          </div>
          <div class="row"><dt class="text-ash">Preço</dt><dd><GoldAmount :amount="row.entry.priceGold" /></dd></div>
        </dl>

        <p v-if="row.entry.known" class="mt-2 text-sm text-moss">A conta já conhece esta receita.</p>
        <p v-else-if="!row.entry.available" class="mt-2 text-sm text-ember">Esta receita não está disponível para compra agora.</p>
        <p v-else-if="row.missing !== null" class="mt-2 text-sm text-ember">Ouro insuficiente: faltam {{ formatDecimal(row.missing.toString()) }}.</p>

        <div class="mt-3">
          <button
            type="button"
            class="btn btn-primary pixel-frame w-full min-[30rem]:w-auto"
            :disabled="!row.canBuy || row.missing !== null"
            aria-haspopup="dialog"
            :aria-label="`Comprar receita: ${row.name}`"
            @click="buy(row)"
          >
            Comprar receita
          </button>
        </div>
      </li>
    </ul>
    <ItemPagination v-model:page="rowsPage" :total-pages="rowsPages" label="Receitas do vendedor" v-if="!failure && capital.catalog !== null" />

    <RecipePurchaseDialog v-model:open="dialogOpen" :recipe-id="recipeId" @done="notice = $event" />
  </div>
</template>

<style scoped>
.notice {
  padding: 0.625rem 0.75rem;
  border-left: 3px solid var(--color-moss);
  background: var(--color-slate);
  color: var(--color-moss);
}

.recipe {
  --frame-fill: var(--color-slate);
  padding: 0.875rem;
}

.recipe.muted {
  --frame-fill: var(--color-crypt);
}

.row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0 0.75rem;
}

.row dd {
  text-align: right;
}

.badge {
  flex-shrink: 0;
  padding: 0.0625rem 0.5rem;
  border: 1px solid var(--color-iron-strong);
  font-size: 0.8125rem;
  font-weight: 700;
}

.badge.known {
  border-color: var(--color-moss);
  color: var(--color-moss);
}

.badge.blocked {
  border-color: var(--color-ember);
  color: var(--color-ember);
}

.badge.open {
  border-color: var(--color-gold);
  color: var(--color-gold);
}
</style>
