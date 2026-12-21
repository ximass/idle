<script setup lang="ts">
import type { Character, CraftingQueueEntry, CraftingRecipe, ProfessionId } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { unitsLabel } from "../activity";
import { itemPresentation, rarityPresentation } from "../content/labels";
import { craftingProfessions, professionName, professionPresentation, recipeName } from "../content/professions";
import CraftingQueueDialog from "../dialogs/CraftingQueueDialog.vue";
import { formatDecimal, formatDuration, formatShortDuration } from "../format";
import { useInventoryStore } from "../stores/inventory";
import { useProfessionsStore } from "../stores/professions";
import FilterChips from "./FilterChips.vue";
import GoldAmount from "./GoldAmount.vue";
import PixelIcon from "./PixelIcon.vue";
import ItemArtIcon from "./ItemArtIcon.vue";

/**
 * Receitas do catálogo e montagem da fila fixa (D-305). Receitas são da conta (D-307), mas fabricar exige
 * o nível do próprio personagem; os dois requisitos aparecem separados.
 */
const props = defineProps<{ character: Character }>();
const queue = defineModel<CraftingQueueEntry[]>("queue", { required: true });
const professions = useProfessionsStore();
const inventory = useInventoryStore();

const filter = ref<ProfessionId | "all">("all");
const availability = ref<"all" | "known" | "craftable">("all");
const dialogOpen = ref(false);
const lastAdded = ref<string | null>(null);

const professionOptions = [
  { id: "all", label: "Todas" },
  ...craftingProfessions.map((id) => ({ id, label: professionName(id) })),
] as const;
const availabilityOptions = [
  { id: "all", label: "Todas as receitas" },
  { id: "known", label: "Conhecidas pela conta" },
  { id: "craftable", label: "Posso fabricar" },
] as const;

function levelOf(id: ProfessionId): number | null {
  return professions.progress.get(props.character.id)?.professions.find(({ professionId }) => professionId === id)?.level ?? null;
}

function stock(itemId: string): bigint {
  return BigInt(inventory.inventory?.stacks.find((stack) => stack.itemId === itemId)?.quantity ?? "0");
}

function productName(recipe: CraftingRecipe): string {
  const { product } = recipe;
  if (product.kind === "stack") return `${product.quantity}× ${itemPresentation(product.itemId).name}`;
  return itemPresentation(product.definitionId).name;
}

const maxEntries = computed(() => professions.catalog?.maxQueueEntries ?? 16);

const recipes = computed(() => (professions.catalog?.recipes ?? []).map((recipe, order) => {
  const current = levelOf(recipe.professionId);
  const levelShort = current !== null && current < recipe.minimumLevel;
  const profession = professionPresentation[recipe.professionId];
  let requirement: { readonly text: string; readonly tone: "ok" | "warn" | "bad" };
  if (!recipe.known && recipe.unlock.kind === "npc") {
    requirement = {
      text: `Receita desconhecida pela conta. Ela é vendida pelo Vendedor de receitas da Capital; fabricar exige ${profession.name} ${recipe.minimumLevel}.`,
      tone: "bad",
    };
  } else if (!recipe.known) {
    const level = recipe.unlock.kind === "level" ? recipe.unlock.level : recipe.minimumLevel;
    requirement = {
      text: `Receita desconhecida pela conta. Ela é aprendida quando um personagem chega a ${profession.name} ${level}.`, tone: "bad",
    };
  } else if (levelShort) {
    requirement = {
      text: `Receita conhecida pela conta, mas exige ${profession.name} ${recipe.minimumLevel} neste personagem (nível atual: ${current}).`,
      tone: "warn",
    };
  } else {
    requirement = { text: `Conhecida pela conta. Exige ${profession.name} ${recipe.minimumLevel}.`, tone: "ok" };
  }
  return {
    recipe, order, name: recipeName(recipe.id), profession, current, requirement,
    sold: !recipe.known && recipe.unlock.kind === "npc",
    craftable: recipe.known && current !== null && !levelShort,
    allowed: recipe.known && !levelShort,
    queued: queue.value.find(({ recipeId }) => recipeId === recipe.id)?.quantity ?? 0,
    product: productName(recipe),
    rarity: recipe.product.kind === "equipment" ? rarityPresentation[recipe.product.rarity] : null,
    ingredients: recipe.ingredients.map(({ itemId, quantity }) => ({
      itemId, quantity, name: itemPresentation(itemId).name, stock: stock(itemId), icon: itemPresentation(itemId).icon,
      enough: stock(itemId) >= BigInt(quantity),
    })),
  };
}).filter(({ recipe, craftable }) => (filter.value === "all" || recipe.professionId === filter.value)
  && (availability.value === "all" || (availability.value === "known" ? recipe.known : craftable)))
  .toSorted((a, b) => craftingProfessions.indexOf(a.recipe.professionId) - craftingProfessions.indexOf(b.recipe.professionId)
    || a.recipe.minimumLevel - b.recipe.minimumLevel || a.order - b.order));

const reviewImmediately = ref(false);
const picked = ref("");
const selectedRecipe = computed(() => recipes.value.find(row => row.recipe.id === picked.value) ?? recipes.value[0]);
const catalogMode = ref<"list" | "details" | "filters" | "ingredients">("list");
watch([filter, availability], () => { picked.value = ""; });
const totalUnits = computed(() => queue.value.reduce((sum, { quantity }) => sum + quantity, 0));
const totalDurationMs = computed(() => queue.value.reduce((sum, { recipeId, quantity }) =>
  sum + (professions.catalog?.recipes.find(({ id }) => id === recipeId)?.durationMs ?? 0) * quantity, 0));
const limitMs = computed(() => professions.catalog?.activityLimitMs ?? 43_200_000);

function add(recipeId: string): void {
  const existing = queue.value.find((entry) => entry.recipeId === recipeId);
  if (existing === undefined) {
    if (queue.value.length >= maxEntries.value) return;
    queue.value = [...queue.value, { recipeId, quantity: 1 }];
  } else {
    queue.value = queue.value.map((entry) => entry.recipeId === recipeId ? { ...entry, quantity: entry.quantity + 1 } : entry);
  }
  lastAdded.value = recipeName(recipeId);
}
</script>

<template>
  <div class="recipe-book" :data-mode="catalogMode">
    <div class="craft-controls">
      <label><span class="sr-only">Painel de fabricação</span><select v-model="catalogMode" class="field"><option value="list">Montar fila</option><option value="details">Detalhes da receita</option><option value="ingredients">Insumos</option><option value="filters">Filtros e regras</option></select></label>
      <label v-if="selectedRecipe"><span class="sr-only">Receita de fabricação</span><select class="field" :value="selectedRecipe.recipe.id" @change="picked = ($event.target as HTMLSelectElement).value"><option v-for="row in recipes" :key="row.recipe.id" :value="row.recipe.id">{{ row.name }}</option></select></label>
    </div>
    <p v-if="catalogMode === 'filters'" class="mt-2 max-w-[60ch] text-sm text-ash">
      Monte uma fila fixa de receitas e quantidades, com até 12 horas. Os insumos e o ouro de toda a fila ficam reservados ao iniciar.
      Produtos intermediários não alimentam as entradas seguintes da mesma fila: fabrique o refino e o produto final em filas separadas.
    </p>

    <div v-if="catalogMode === 'filters'" class="mt-3 grid gap-2">
      <FilterChips v-model="filter" :options="professionOptions" label="Filtrar receitas por profissão" />
      <FilterChips v-model="availability" :options="availabilityOptions" label="Filtrar receitas por disponibilidade" />
    </div>

    <div v-if="catalogMode === 'list' && queue.length" class="queue-bar pixel-frame mt-2">
      <div class="min-w-0 flex-1 basis-48">
        <p class="font-bold text-parchment">Fila de fabricação</p>
        <p class="text-sm text-ash" role="status" aria-live="polite">
          <template v-if="queue.length">
            {{ unitsLabel(totalUnits) }} em {{ queue.length === 1 ? "1 receita" : `${queue.length} receitas` }},
            {{ formatShortDuration(totalDurationMs) }} de {{ formatDuration(limitMs) }}.
            <span v-if="lastAdded" class="sr-only">Última adição: {{ lastAdded }}.</span>
          </template>
        </p>
      </div>
      <button type="button" class="btn btn-primary pixel-frame" :disabled="queue.length === 0" aria-haspopup="dialog" @click="reviewImmediately = false; dialogOpen = true">
        Abrir fila
      </button>
    </div>

    <p v-if="professions.catalog === null" role="status" class="mt-4 text-ash">Carregando o catálogo de profissões…</p>
    <p v-else-if="recipes.length === 0" class="mt-4 text-ash">Nenhuma receita para estes filtros.</p>
    <ul v-else-if="catalogMode !== 'filters'" class="mt-2 grid gap-3">
      <li v-for="entry in (selectedRecipe ? [selectedRecipe] : [])" :key="entry.recipe.id" class="recipe pixel-frame" :class="{ muted: !entry.allowed }">
        <div class="flex items-start gap-3">
          <span class="grid size-12 shrink-0 place-items-center bg-ink text-gold" aria-hidden="true">
            <PixelIcon :name="entry.profession.icon" />
          </span>
          <div class="min-w-0 flex-1">
            <h4 class="font-display text-heading text-parchment wrap-anywhere">{{ entry.name }}</h4>
            <p class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ash">
              {{ entry.profession.name }}
              <span class="badge" :class="entry.recipe.known ? 'known' : 'unknown'">{{ entry.recipe.known ? "Conhecida" : "Desconhecida" }}</span>
            </p>
          </div>
        </div>

        <p class="mt-2 text-sm" :class="{ 'text-moss': entry.requirement.tone === 'ok', 'text-gold': entry.requirement.tone === 'warn', 'text-ember': entry.requirement.tone === 'bad' }">
          {{ entry.requirement.text }}
        </p>

        <RouterLink
          v-if="entry.sold"
          :to="{ name: 'capital', query: { npc: 'receitas' } }"
          class="mt-1 inline-flex min-h-11 items-center text-sm font-bold text-gold underline underline-offset-4 hover:text-gold-bright"
        >
          Ir ao Vendedor de receitas
        </RouterLink>

        <dl v-if="catalogMode === 'details'" class="mt-2 grid gap-1 text-sm">
          <div class="row"><dt class="text-ash">Duração</dt><dd>{{ formatShortDuration(entry.recipe.durationMs) }} por unidade</dd></div>
          <div class="row">
            <dt class="text-ash">Produto</dt>
            <dd>
              {{ entry.product }}
              <span v-if="entry.rarity" class="font-bold" :class="entry.rarity.className">({{ entry.rarity.name }})</span>
            </dd>
          </div>
          <div class="row"><dt class="text-ash">Experiência</dt><dd>{{ entry.recipe.experience }} XP por unidade</dd></div>
          <div class="row">
            <dt class="text-ash">Ouro</dt>
            <dd><GoldAmount :amount="entry.recipe.goldCost" /></dd>
          </div>
        </dl>

        <ul v-if="catalogMode === 'ingredients'" class="mt-2 flex flex-wrap gap-2" aria-label="Insumos por unidade">
          <li v-for="ingredient in entry.ingredients" :key="ingredient.itemId" class="flex items-center gap-1.5 border border-iron bg-ink px-2 py-1 text-sm">
            <ItemArtIcon :definition-id="ingredient.itemId" :fallback="ingredient.icon" :size="24" class="text-parchment" />
            <span>{{ ingredient.name }}</span>
            <span class="font-bold">×{{ ingredient.quantity }}</span>
            <span :class="ingredient.enough ? 'text-moss' : 'text-ember'">
              (tem {{ formatDecimal(ingredient.stock.toString()) }})
            </span>
          </li>
        </ul>

        <div v-if="catalogMode === 'list'" class="mt-3 flex flex-wrap items-center gap-3">
          <button v-if="queue.length === 0 && entry.allowed" type="button" class="btn btn-primary pixel-frame" aria-haspopup="dialog" @click="add(entry.recipe.id); reviewImmediately = true; dialogOpen = true">Preparar 1 unidade</button>
          <button
            type="button"
            class="btn btn-secondary pixel-frame"
            :disabled="!entry.allowed || (entry.queued === 0 && queue.length >= maxEntries)"
            :aria-label="`Adicionar à fila: ${entry.name}`"
            @click="add(entry.recipe.id)"
          >
            <PixelIcon name="plus" />
            Adicionar à fila
          </button>
          <p v-if="entry.queued > 0" class="text-sm font-bold text-gold">Na fila: {{ unitsLabel(entry.queued) }}</p>
        </div>
      </li>
    </ul>

    <CraftingQueueDialog v-model:open="dialogOpen" v-model:queue="queue" :character="character" :review-immediately="reviewImmediately" />
  </div>
</template>

<style scoped>
.recipe {
  --frame-fill: var(--color-slate);
  padding: 0.875rem;
}

.recipe.muted {
  --frame-fill: var(--color-crypt);
}

.queue-bar {
  --frame-fill: var(--color-crypt);
  --frame-line: var(--color-gold);
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: 0.625rem 0.75rem;
}

@media (width >= 48rem) {
  .queue-bar {
    top: 4.5rem;
  }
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

.badge.unknown {
  color: var(--color-ash);
}
.craft-controls { display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:.4rem; }
.queue-bar { padding:.4rem; }
@media(min-width:48rem) and (max-height:48rem) {
  .recipe-book[data-mode="list"] { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,2fr); align-items:start; gap:.45rem; }
  .recipe-book[data-mode="list"] .craft-controls {grid-column:1/-1;}
  .recipe-book[data-mode="list"] .queue-bar { position:static; }
  .recipe-book[data-mode="list"] > ul { margin-top:0; }
  .recipe-book:not(:has(.queue-bar)) > ul {grid-column:1/-1;}
}
</style>
