<script setup lang="ts">
import type { ActivityResult } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { professionName, recipeName } from "../content/professions";
import { formatDecimal, formatInteger } from "../format";
import ItemPagination from "./ItemPagination.vue";
import ItemChips from "./ItemChips.vue";

/**
 * Resultado de coleta ou fabricação liquidado pelo servidor: produtos, XP por profissão, insumos e ouro.
 * `showProducts` evita repetir os produtos quando o bloco de combate já os lista.
 */
const props = withDefaults(defineProps<{ result: ActivityResult; showProducts?: boolean; section?: string }>(), { showProducts: true });

const profession = computed(() => props.result.profession);
// O relatório agrega coleta e fabricação do mesmo personagem; o tipo vem de `cycles` e `units`, não de `kind`.
const cycles = computed(() => profession.value?.cycles);
const units = computed(() => profession.value?.units);
const products = computed(() => {
  const grants = new Map<string, number>();
  for (const id of props.result.equipmentGrants) grants.set(id, (grants.get(id) ?? 0) + 1);
  return [
    ...props.result.loot.map(({ itemId, quantity }) => ({ itemId, quantity })),
    ...[...grants].map(([itemId, quantity]) => ({ itemId, quantity: quantity.toString() })),
  ];
});
const progress = computed(() => (profession.value?.progress ?? []).map((entry) => ({
  ...entry,
  name: professionName(entry.professionId),
  experienceText: formatDecimal(entry.experience),
  leveled: entry.level > entry.levelBefore,
})));
const gold = computed(() => profession.value?.goldConsumed !== "0" || profession.value?.goldReturned !== "0");
const page = ref(1);
const compact = computed(() => !!props.section);
const show = (id: string) => !compact.value || props.section === id;
const count = computed(() => {
  switch (props.section) {
    case "products": return products.value.length;
    case "xp": return progress.value.length;
    case "recipes": return profession.value?.learnedRecipes.length ?? 0;
    case "consumed": return props.result.consumed.length;
    case "returned": return props.result.returned.length;
    default: return 0;
  }
});
const pages = computed(() => Math.max(1, Math.ceil(count.value / 4)));
watch(() => props.section, () => { page.value = 1; });
watch(pages, n => { page.value = Math.min(page.value, n); });
function visible<T>(rows: readonly T[]) {
  return compact.value ? rows.slice((page.value - 1) * 4, page.value * 4) : rows;
}
</script>

<template>
  <div v-if="profession" class="grid gap-3">
    <dl v-if="show('production')" class="stats">
      <div v-if="cycles !== undefined" class="stat">
        <dt class="text-sm text-ash">Ciclos concluídos</dt>
        <dd class="font-bold">{{ formatInteger(cycles) }}</dd>
      </div>
      <div v-if="units !== undefined" class="stat">
        <dt class="text-sm text-ash">Unidades fabricadas</dt>
        <dd class="font-bold">{{ formatInteger(units) }}</dd>
      </div>
      <template v-if="gold">
        <div class="stat">
          <dt class="text-sm text-ash">Ouro consumido</dt>
          <dd class="font-bold text-gold">{{ formatDecimal(profession.goldConsumed) }}</dd>
        </div>
        <div class="stat">
          <dt class="text-sm text-ash">Ouro devolvido</dt>
          <dd class="font-bold text-gold">{{ formatDecimal(profession.goldReturned) }}</dd>
        </div>
      </template>
    </dl>

    <template v-if="props.showProducts && show('products')">
      <ItemChips v-if="products.length" :entries="visible(products)" label="Produtos obtidos" />
      <p v-else class="text-sm text-ash">Nenhum produto obtido.</p>
    </template>

    <ul v-if="progress.length && show('xp')" class="grid gap-1 text-sm" aria-label="Experiência de profissão">
      <li v-for="entry in visible(progress)" :key="entry.professionId">
        <strong>{{ entry.name }}</strong>: +{{ entry.experienceText }} XP.
        <span v-if="entry.leveled" class="font-bold text-moss">Subiu do nível {{ entry.levelBefore }} para o {{ entry.level }}.</span>
        <span v-else class="text-ash">Nível {{ entry.level }}.</span>
      </li>
    </ul>

    <p v-if="profession.learnedRecipes.length && show('recipes')" class="text-sm">
      <span class="font-bold text-moss">Receitas aprendidas pela conta:</span>
      {{ visible(profession.learnedRecipes).map(recipeName).join(", ") }}.
    </p>

    <div v-if="result.consumed.length && show('consumed')" class="grid gap-1.5">
      <p class="text-sm text-ash">Insumos consumidos</p>
      <ItemChips :entries="visible(result.consumed)" label="Insumos consumidos" />
    </div>
    <div v-if="result.returned.length && show('returned')" class="grid gap-1.5">
      <p class="text-sm text-ash">Insumos devolvidos</p>
      <ItemChips :entries="visible(result.returned)" label="Insumos devolvidos" />
    </div>
    <ItemPagination v-if="compact" v-model:page="page" :total-pages="pages" label="Páginas do resultado de profissão" />
  </div>
</template>

<style scoped>
.stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
  gap: 0.375rem;
}

.stat {
  padding: 0.625rem;
  border: 1px solid var(--color-iron);
  background: var(--color-ink);
}
</style>
