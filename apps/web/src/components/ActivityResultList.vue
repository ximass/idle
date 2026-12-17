<script setup lang="ts">
import type { ActivityResult } from "@medieval-rpg/contracts";
import { computed, ref } from "vue";
import { itemPresentation, rarityPresentation } from "../content/labels";
import { formatDecimal, formatInteger } from "../format";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import ItemArtIcon from "./ItemArtIcon.vue";
import ItemSummary from "./ItemSummary.vue";
import PixelIcon from "./PixelIcon.vue";
import ProfessionResult from "./ProfessionResult.vue";

const props = defineProps<{ result: ActivityResult; shared?: boolean; dungeon?: boolean }>();

const equipmentDrops = computed(() => {
  if (props.result.equipmentDrops !== undefined) return props.result.equipmentDrops;
  const grants = new Map<string, number>();
  for (const id of props.result.equipmentGrants) grants.set(id, (grants.get(id) ?? 0) + 1);
  return [...grants].map(([definitionId, quantity]) => ({
    definitionId, definitionVersion: null, rarity: null, quantity, details: null,
  }));
});
const items = computed(() => [
  ...props.result.loot.map(({ itemId, quantity }) => ({
    key: itemId, quantity: formatDecimal(quantity), presentation: itemPresentation(itemId), definitionId: null, equipment: null, rarity: null,
  })),
  ...equipmentDrops.value.map(({ definitionId, definitionVersion, rarity, quantity, details }) => ({
    key: JSON.stringify([definitionId, definitionVersion, rarity]),
    quantity: formatInteger(quantity),
    presentation: itemPresentation(definitionId),
    definitionId,
    equipment: details && rarity ? { definitionId, rarity, ...details } : null,
    rarity: rarity === null ? { name: "Raridade indisponível", className: "text-ash" } : rarityPresentation[rarity],
  })),
]);
const selectedKey = ref<string | null>(null);
const open = ref(false);
const selected = computed(() => items.value.find(({ key }) => key === selectedKey.value));

function showItem(key: string): void {
  selectedKey.value = key;
  open.value = true;
}

/** Resultados só de coleta e fabricação não exibem os contadores de combate. */
const combat = computed(() => props.result.profession === undefined || props.result.experience !== "0"
  || props.result.gold !== "0" || props.result.victories + props.result.defeats + props.result.draws + props.result.interrupted > 0);
const potionsUsed = computed(() => props.result.profession === undefined
  ? props.result.consumed.find(({ itemId }) => itemId === "minor-health-potion")?.quantity ?? "0" : "0");
</script>

<template>
  <div class="grid gap-3">
    <ProfessionResult v-if="result.profession" :result="result" :show-products="!combat" />
    <template v-if="combat">
      <dl class="grid grid-cols-2 gap-px border border-iron bg-iron"
        :class="shared && !dungeon ? 'min-[30rem]:grid-cols-3' : 'min-[30rem]:grid-cols-4'">
        <div v-if="dungeon" class="bg-ink p-2.5">
          <dt class="text-sm text-ash">Runs concluídas</dt>
          <dd class="font-bold">{{ formatInteger(props.result.clears ?? 0) }}</dd>
        </div>
        <div v-else-if="!shared" class="bg-ink p-2.5">
          <dt class="text-sm text-ash">Experiência</dt>
          <dd class="font-bold">{{ formatDecimal(props.result.experience) }} XP</dd>
        </div>
        <div class="bg-ink p-2.5">
          <dt class="text-sm text-ash">Ouro</dt>
          <dd class="font-bold text-gold">{{ formatDecimal(props.result.gold) }}</dd>
        </div>
        <div class="bg-ink p-2.5">
          <dt class="text-sm text-ash">Vitórias</dt>
          <dd class="font-bold">{{ formatInteger(props.result.victories) }}</dd>
        </div>
        <div class="bg-ink p-2.5">
          <dt class="text-sm text-ash">Derrotas e empates</dt>
          <dd class="font-bold">{{ formatInteger(props.result.defeats + props.result.draws) }}</dd>
        </div>
      </dl>
      <p v-if="props.result.level" class="text-sm">Nível alcançado: <strong>{{ props.result.level }}</strong></p>
      <p v-if="potionsUsed !== '0'" class="text-sm text-ash">Poções usadas: {{ formatDecimal(potionsUsed) }}</p>
      <ul v-if="items.length" class="flex flex-wrap gap-2" aria-label="Itens obtidos">
        <li v-for="item in items" :key="item.key" class="min-w-0 max-w-full">
          <button type="button" aria-haspopup="dialog"
            class="flex min-h-11 max-w-full items-center gap-2 border border-iron bg-ink px-2 py-1 text-left text-sm hover:border-gold hover:bg-crypt"
            @click="showItem(item.key)">
            <ItemArtIcon :definition-id="item.definitionId" :fallback="item.presentation.icon" class="text-parchment" />
            <span class="min-w-0 leading-tight wrap-anywhere">
              <span class="block">{{ item.presentation.name }}</span>
              <span v-if="item.rarity" class="block font-bold" :class="item.rarity.className">{{ item.rarity.name }}</span>
            </span>
            <span class="shrink-0 font-bold">×{{ item.quantity }}</span>
            <PixelIcon name="plus" :size="12" class="text-ash" />
          </button>
        </li>
      </ul>
      <p v-else class="text-sm text-ash">Nenhum item obtido.</p>
      <AdaptiveDialog v-model:open="open" :title="selected?.presentation.name ?? 'Item obtido'">
        <div v-if="selected" class="grid gap-3">
          <ItemSummary v-if="selected.equipment" :item="selected.equipment" hide-name />
          <div v-else class="flex items-center gap-3">
            <span class="grid size-12 shrink-0 place-items-center border border-iron bg-ink text-parchment">
              <ItemArtIcon :definition-id="selected.definitionId" :fallback="selected.presentation.icon" :size="36" />
            </span>
            <div>
              <template v-if="selected.rarity">
                <p class="font-bold" :class="selected.rarity.className">{{ selected.rarity.name }}</p>
                <p class="text-sm text-ash">Detalhes do equipamento indisponíveis.</p>
              </template>
              <template v-else-if="selected.presentation.kind === 'consumable'">
                <p class="font-bold">Consumível</p>
                <p class="text-sm text-ash">Pode ser reservado para atividades PvE.</p>
              </template>
              <p v-else class="font-bold">Material</p>
            </div>
          </div>
          <p class="border-t border-iron pt-3 text-sm text-ash">Quantidade obtida <strong class="text-bone">{{ selected.quantity }}</strong></p>
        </div>
      </AdaptiveDialog>
    </template>
  </div>
</template>
