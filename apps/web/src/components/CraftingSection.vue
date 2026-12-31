<script setup lang="ts">
import type { Character, CraftingQueueEntry, CraftingRecipe, ProfessionId } from "@medieval-rpg/contracts";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { unitsLabel } from "../activity";
import { itemPresentation, rarityPresentation } from "../content/labels";
import { craftingProfessions, professionName, professionPresentation, recipeName } from "../content/professions";
import CraftingQueueDialog from "../dialogs/CraftingQueueDialog.vue";
import { formatDecimal, formatDuration, formatShortDuration } from "../format";
import { useInventoryStore } from "../stores/inventory";
import { useProfessionsStore } from "../stores/professions";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import { maxQueueQuantity, maxUnits, queuedNeeds } from "./craftingQuantity";
import FilterChips from "./FilterChips.vue";
import LedgerHelp from "./LedgerHelp.vue";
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
const filtersOpen = ref(false);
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
const activeFilters = computed(() => Number(filter.value !== "all") + Number(availability.value !== "all"));
function clearFilters(): void {
  filter.value = "all";
  availability.value = "all";
}

function levelOf(id: ProfessionId): number | null {
  return professions.progress.get(props.character.id)?.professions.find(({ professionId }) => professionId === id)?.level ?? null;
}

function stock(itemId: string): bigint {
  return BigInt(inventory.inventory?.stacks.find((stack) => stack.itemId === itemId)?.quantity ?? "0");
}
const gold = computed(() => BigInt(inventory.inventory?.gold ?? "0"));

function productName(recipe: CraftingRecipe): string {
  const { product } = recipe;
  if (product.kind === "stack") return `${product.quantity}× ${itemPresentation(product.itemId).name}`;
  return itemPresentation(product.definitionId).name;
}

const maxEntries = computed(() => professions.catalog?.maxQueueEntries ?? 16);
const limitMs = computed(() => professions.catalog?.activityLimitMs ?? 43_200_000);
const queued = computed(() => queuedNeeds(queue.value, professions.catalog?.recipes ?? []));

/** Situação para uma unidade, já descontada a fila; vazia enquanto estoque e níveis não chegaram. */
function statusOf(recipe: CraftingRecipe, current: number | null): string {
  if (!recipe.known) return "desconhecida";
  if (current !== null && current < recipe.minimumLevel) return "nível insuficiente";
  if (current === null || inventory.inventory === null) return "";
  if (recipe.ingredients.some(({ itemId, quantity }) => stock(itemId) - (queued.value.stacks.get(itemId) ?? 0n) < BigInt(quantity))) {
    return "faltam insumos";
  }
  return gold.value - queued.value.gold < BigInt(recipe.goldCost) ? "falta ouro" : "disponível";
}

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
    recipe, order, name: recipeName(recipe.id), profession, requirement,
    sold: !recipe.known && recipe.unlock.kind === "npc",
    craftable: recipe.known && current !== null && !levelShort,
    allowed: recipe.known && !levelShort,
    status: statusOf(recipe, current),
  };
}).filter(({ recipe, craftable }) => (filter.value === "all" || recipe.professionId === filter.value)
  && (availability.value === "all" || (availability.value === "known" ? recipe.known : craftable)))
  .toSorted((a, b) => craftingProfessions.indexOf(a.recipe.professionId) - craftingProfessions.indexOf(b.recipe.professionId)
    || a.recipe.minimumLevel - b.recipe.minimumLevel || a.order - b.order));

// A primeira escolha espera catálogo, estoque e níveis. Depois dela, atualizações do estoque não trocam a receita.
const picked = ref("");
const loaded = computed(() => professions.catalog !== null && inventory.inventory !== null && professions.progress.has(props.character.id));
function pickDefault(): void {
  if (!loaded.value) return;
  picked.value = (recipes.value.find(({ status }) => status === "disponível") ?? recipes.value[0])?.recipe.id ?? "";
}
watch(loaded, () => { if (picked.value === "") pickDefault(); }, { immediate: true });
watch([filter, availability], () => {
  picked.value = "";
  pickDefault();
});
const selectedRecipe = computed(() => recipes.value.find(row => row.recipe.id === picked.value) ?? recipes.value[0]);

const quantity = ref(1);
watch(() => selectedRecipe.value?.recipe.id, () => { quantity.value = 1; });
function setQuantity(value: number): void {
  quantity.value = Number.isFinite(value) ? Math.min(maxQueueQuantity, Math.max(1, Math.trunc(value))) : 1;
}
function onQuantityInput(event: Event): void {
  const target = event.target;
  if (target instanceof HTMLInputElement && target.value !== "") setQuantity(target.valueAsNumber);
}
function onQuantityChange(event: Event): void {
  onQuantityInput(event);
  if (event.target instanceof HTMLInputElement) event.target.value = String(quantity.value);
}

/** Valores da quantidade escolhida; o que já está na fila não sobra para ela. */
const order = computed(() => {
  const entry = selectedRecipe.value;
  if (entry === undefined) return undefined;
  const { recipe } = entry;
  const units = BigInt(entry.allowed ? quantity.value : 1);
  const goldCost = BigInt(recipe.goldCost) * units;
  const goldLeft = gold.value - queued.value.gold;
  const durationMs = recipe.durationMs * Number(units);
  return {
    max: maxUnits({
      recipe, queue: queue.value, recipes: professions.catalog?.recipes ?? [], stock, gold: gold.value,
      limitMs: limitMs.value, maxEntries: maxEntries.value,
    }),
    queuedUnits: queue.value.find(({ recipeId }) => recipeId === recipe.id)?.quantity ?? 0,
    full: queue.value.length >= maxEntries.value && !queue.value.some(({ recipeId }) => recipeId === recipe.id),
    product: productName(recipe),
    rarity: recipe.product.kind === "equipment" ? rarityPresentation[recipe.product.rarity] : null,
    experience: BigInt(recipe.experience) * units,
    goldCost,
    goldMissing: inventory.inventory !== null && goldCost > 0n && goldCost > goldLeft ? goldCost - (goldLeft > 0n ? goldLeft : 0n) : null,
    durationMs,
    overLimit: queued.value.durationMs + BigInt(durationMs) > BigInt(limitMs.value),
    ingredients: recipe.ingredients.map(({ itemId, quantity: perUnit }) => {
      const needed = BigInt(perUnit) * units;
      const owned = stock(itemId);
      const reserved = queued.value.stacks.get(itemId) ?? 0n;
      const left = owned > reserved ? owned - reserved : 0n;
      return {
        itemId, needed, owned, reserved, name: itemPresentation(itemId).name, icon: itemPresentation(itemId).icon,
        missing: inventory.inventory !== null && needed > left ? needed - left : null,
      };
    }),
  };
});

const totalUnits = computed(() => queue.value.reduce((sum, entry) => sum + entry.quantity, 0));
const queueText = computed(() => `${unitsLabel(totalUnits.value)} em ${queue.value.length === 1 ? "1 receita" : `${queue.value.length} receitas`}, ${formatShortDuration(Number(queued.value.durationMs))} de ${formatDuration(limitMs.value)}.`);

function add(recipeId: string): void {
  const units = quantity.value;
  const existing = queue.value.find((entry) => entry.recipeId === recipeId);
  if (existing === undefined) {
    if (queue.value.length >= maxEntries.value) return;
    queue.value = [...queue.value, { recipeId, quantity: units }];
  } else {
    queue.value = queue.value.map((entry) => entry.recipeId === recipeId
      ? { ...entry, quantity: Math.min(maxQueueQuantity, entry.quantity + units) } : entry);
  }
  lastAdded.value = `${unitsLabel(units)} de ${recipeName(recipeId)}`;
}

// "Fabricar N" só existe com a fila vazia: desistir na revisão devolve a fila vazia, e a quantidade volta ao cartão.
const reviewImmediately = ref(false);
const draft = ref(false);
function fabricate(recipeId: string): void {
  if (queue.value.length > 0) return;
  queue.value = [{ recipeId, quantity: quantity.value }];
  draft.value = true;
  reviewImmediately.value = true;
  dialogOpen.value = true;
}
function openQueue(): void {
  reviewImmediately.value = false;
  dialogOpen.value = true;
}
function discardDraft(): void {
  if (!draft.value) return;
  draft.value = false;
  const edited = queue.value.find(({ recipeId }) => recipeId === selectedRecipe.value?.recipe.id);
  if (edited !== undefined) quantity.value = edited.quantity;
  queue.value = [];
}
watch(dialogOpen, (open) => { if (!open) discardDraft(); });
onBeforeUnmount(discardDraft);
</script>

<template>
  <div class="recipe-book">
    <div class="craft-controls">
      <label v-if="selectedRecipe" class="min-w-0 flex-1">
        <span class="sr-only">Receita de fabricação</span>
        <select class="field" :value="selectedRecipe.recipe.id" @change="picked = ($event.target as HTMLSelectElement).value">
          <option v-for="row in recipes" :key="row.recipe.id" :value="row.recipe.id">{{ row.name }}{{ row.status ? ` · ${row.status}` : "" }}</option>
        </select>
      </label>
      <button type="button" class="btn btn-secondary pixel-frame filters-trigger" :class="{ filtering: activeFilters > 0 }" aria-haspopup="dialog" @click="filtersOpen = true">
        {{ activeFilters > 0 ? `Filtros (${activeFilters})` : "Filtros" }}
      </button>
    </div>

    <p v-if="professions.catalog === null" role="status" class="mt-4 text-ash">Carregando o catálogo de profissões…</p>
    <template v-else-if="!selectedRecipe || !order">
      <p class="mt-4 text-ash">Nenhuma receita para estes filtros.</p>
      <div v-if="queue.length" class="queue-bar mt-3">
        <p class="min-w-0 flex-1 basis-48 text-sm text-ash" role="status" aria-live="polite">Fila: {{ queueText }}</p>
        <button type="button" class="btn btn-primary pixel-frame" aria-haspopup="dialog" @click="openQueue">Abrir fila</button>
      </div>
    </template>
    <ul v-else class="mt-2">
      <li class="recipe pixel-frame" :class="{ muted: !selectedRecipe.allowed }">
        <div class="recipe-info">
          <div class="flex items-start gap-3">
            <span class="recipe-icon grid size-12 shrink-0 place-items-center bg-ink text-gold" aria-hidden="true">
              <PixelIcon :name="selectedRecipe.profession.icon" />
            </span>
            <div class="min-w-0 flex-1">
              <h4 class="recipe-name font-display text-parchment wrap-anywhere">{{ selectedRecipe.name }}</h4>
              <div class="flex flex-wrap items-center justify-between gap-x-2 text-sm text-ash">
                <p>{{ selectedRecipe.profession.name }}<strong v-if="order.queuedUnits > 0" class="ml-2 text-gold">Na fila: {{ unitsLabel(order.queuedUnits) }}</strong></p>
                <LedgerHelp title="Regras da fila">
                  <ul class="grid list-disc gap-1 pl-5 text-sm">
                    <li>Monte uma fila fixa de receitas e quantidades, com até {{ formatDuration(limitMs) }} e {{ maxEntries }} receitas.</li>
                    <li>Os insumos e o ouro de toda a fila ficam reservados ao iniciar. Cada unidade só os consome quando termina.</li>
                    <li>Produtos intermediários não alimentam as entradas seguintes da mesma fila: fabrique o refino e o produto final em filas separadas.</li>
                    <li>Ao encerrar, a unidade em andamento não gera produto e as não concluídas devolvem insumos e ouro.</li>
                  </ul>
                </LedgerHelp>
              </div>
            </div>
          </div>

          <p class="text-sm">
            <span class="text-ash">Cada unidade rende</span> <strong class="text-parchment">{{ order.product }}</strong>
            <span v-if="order.rarity" class="font-bold" :class="order.rarity.className"> ({{ order.rarity.name }})</span>
          </p>

          <dl class="facts">
            <div><dt>Por unidade</dt> <dd>{{ formatShortDuration(selectedRecipe.recipe.durationMs) }}</dd></div>
            <div>
              <dt>Duração</dt>
              <dd :class="{ 'text-ember': order.overLimit }">
                {{ formatShortDuration(order.durationMs) }}<template v-if="order.overLimit">, passa de {{ formatDuration(limitMs) }}</template>
              </dd>
            </div>
            <div><dt>Experiência</dt> <dd>{{ formatDecimal(order.experience.toString()) }} XP</dd></div>
            <div>
              <dt>Ouro</dt>
              <dd :class="{ 'text-ember': order.goldMissing !== null }">
                {{ formatDecimal(order.goldCost.toString()) }}<template v-if="order.goldMissing !== null">, faltam {{ formatDecimal(order.goldMissing.toString()) }}</template>
              </dd>
            </div>
          </dl>

          <p class="text-sm" :class="{ 'text-moss': selectedRecipe.requirement.tone === 'ok', 'text-gold': selectedRecipe.requirement.tone === 'warn', 'text-ember': selectedRecipe.requirement.tone === 'bad' }">
            {{ selectedRecipe.requirement.text }}
          </p>

          <ul class="ingredients" aria-label="Insumos">
            <li v-for="ingredient in order.ingredients" :key="ingredient.itemId" :class="{ short: ingredient.missing !== null }">
              <span class="ingredient-icon" aria-hidden="true"><ItemArtIcon :definition-id="ingredient.itemId" :fallback="ingredient.icon" :size="24" class="text-parchment" /></span>
              <span class="min-w-0">{{ ingredient.name }} <strong>×{{ formatDecimal(ingredient.needed.toString()) }}</strong></span>
              <span :class="ingredient.missing === null ? 'text-moss' : 'text-ember'">(tem {{ formatDecimal(ingredient.owned.toString()) }}<template v-if="ingredient.reserved > 0n">, {{ formatDecimal(ingredient.reserved.toString()) }} na fila</template>)</span>
              <strong v-if="ingredient.missing !== null" class="text-ember">Faltam {{ formatDecimal(ingredient.missing.toString()) }}</strong>
            </li>
          </ul>
        </div>

        <div class="recipe-actions">
          <div v-if="selectedRecipe.allowed" class="quantity" role="group" aria-label="Quantidade a fabricar">
            <button type="button" class="stepper" aria-label="Menos uma unidade" :disabled="quantity <= 1" @click="setQuantity(quantity - 1)">
              <PixelIcon name="minus" />
            </button>
            <input
              class="field quantity-input text-center" type="number" inputmode="numeric" min="1" :max="maxQueueQuantity"
              aria-label="Quantidade" :value="quantity" @input="onQuantityInput" @change="onQuantityChange"
            >
            <button type="button" class="stepper" aria-label="Mais uma unidade" :disabled="quantity >= maxQueueQuantity" @click="setQuantity(quantity + 1)">
              <PixelIcon name="plus" />
            </button>
            <button type="button" class="stepper" aria-label="Mais dez unidades" :disabled="quantity >= maxQueueQuantity" @click="setQuantity(quantity + 10)">+10</button>
            <button type="button" class="stepper" aria-label="Máximo de unidades" :disabled="order.max === 0" @click="setQuantity(order.max)">Máx.</button>
          </div>

          <p v-if="queue.length" class="text-sm text-ash" role="status" aria-live="polite">
            Fila: {{ queueText }}<span v-if="lastAdded" class="sr-only"> Última adição: {{ lastAdded }}.</span>
          </p>
          <p v-if="selectedRecipe.allowed && order.full" class="text-sm text-gold">A fila já tem {{ maxEntries }} receitas.</p>

          <div class="buttons">
            <button v-if="queue.length" type="button" class="btn btn-primary pixel-frame" aria-haspopup="dialog" @click="openQueue">Abrir fila</button>
            <button v-else-if="selectedRecipe.allowed" type="button" class="btn btn-primary pixel-frame" aria-haspopup="dialog" @click="fabricate(selectedRecipe.recipe.id)">
              Fabricar {{ formatDecimal(String(quantity)) }}
            </button>
            <RouterLink v-if="selectedRecipe.sold" :to="{ name: 'capital', query: { npc: 'receitas' } }" class="btn btn-secondary pixel-frame">
              Ir ao Vendedor de receitas
            </RouterLink>
            <button
              v-else
              type="button"
              class="btn btn-secondary pixel-frame"
              :disabled="!selectedRecipe.allowed || order.full"
              :aria-label="`Adicionar à fila: ${selectedRecipe.name}`"
              @click="add(selectedRecipe.recipe.id)"
            >
              Adicionar à fila
            </button>
          </div>
        </div>
      </li>
    </ul>

    <AdaptiveDialog v-model:open="filtersOpen" title="Filtros de receitas">
      <div class="grid gap-3">
        <FilterChips v-model="filter" :options="professionOptions" label="Filtrar receitas por profissão" />
        <FilterChips v-model="availability" :options="availabilityOptions" label="Filtrar receitas por disponibilidade" />
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary pixel-frame" :disabled="activeFilters === 0" @click="clearFilters">Limpar filtros</button>
        <button type="button" class="btn btn-primary pixel-frame" @click="filtersOpen = false">Ver receitas</button>
      </template>
    </AdaptiveDialog>
    <CraftingQueueDialog v-model:open="dialogOpen" v-model:queue="queue" :character="character" :review-immediately="reviewImmediately" />
  </div>
</template>

<style scoped>
.craft-controls { display:flex; gap:.4rem; }
.filters-trigger { flex:none; padding-inline:.75rem; }
.filters-trigger.filtering { --frame-line:var(--color-gold); color:var(--color-gold); }
.recipe { --frame-fill: var(--color-slate); display:grid; gap:.5rem; padding:.875rem; }
.recipe.muted { --frame-fill: var(--color-crypt); }
.recipe-info, .recipe-actions { display:grid; min-width:0; align-content:start; gap:.375rem; }
.recipe-name { font-size:var(--text-heading); line-height:1.15; }
.facts { display:flex; flex-wrap:wrap; gap:0 .875rem; font-size:.875rem; }
.facts div { display:flex; gap:.3rem; }
.facts dt { color:var(--color-ash); }
.facts dd { font-weight:700; }
.ingredients { display:grid; gap:.25rem; font-size:.875rem; }
.ingredients li { display:flex; flex-wrap:wrap; align-items:center; gap:0 .375rem; padding:.125rem .375rem; border:1px solid var(--color-iron); background:var(--color-ink); }
.ingredients li.short { border-color:var(--color-ember); }
.quantity { display:flex; gap:.25rem; }
.quantity-input { min-width:0; flex:1; padding-inline:.25rem; }
.stepper { display:grid; flex:none; min-width:2.75rem; height:2.75rem; place-items:center; padding-inline:.25rem; border:1px solid var(--color-iron-strong); background:var(--color-crypt); font-weight:700; }
.stepper:disabled { cursor:not-allowed; opacity:.4; }
.buttons { display:flex; gap:.4rem; }
.buttons .btn { flex:1; padding-inline:.5rem; }
.queue-bar { display:flex; flex-wrap:wrap; align-items:center; gap:.5rem .75rem; }
@media (width < 30rem) {
  .recipe { padding:.5rem; }
  .recipe-icon { display:none; }
}
@media (max-height:44rem) {
  .recipe { gap:.3rem; padding:.5rem; }
  .recipe-info, .recipe-actions { gap:.25rem; }
  .recipe-name { font-size:1.125rem; }
}
@media (width < 30rem) and (max-height:44rem) {
  .recipe { gap:.2rem; }
  .ingredients { gap:.125rem; line-height:1.2; }
  .ingredients li { padding:.125rem .25rem; }
  .ingredient-icon { display:none; }
}
@media (width >= 48rem) {
  .recipe { grid-template-columns:minmax(0,1.3fr) minmax(0,1fr); gap:1rem; }
}
</style>
