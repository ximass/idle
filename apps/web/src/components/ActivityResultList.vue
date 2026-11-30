<script setup lang="ts">
import type { ActivityResult } from "@medieval-rpg/contracts";
import { computed } from "vue";
import { itemPresentation } from "../content/labels";
import { formatDecimal, formatInteger } from "../format";
import PixelIcon from "./PixelIcon.vue";

const props = defineProps<{ result: ActivityResult; shared?: boolean; dungeon?: boolean }>();

const items = computed(() => {
  const grants = new Map<string, number>();
  for (const id of props.result.equipmentGrants) grants.set(id, (grants.get(id) ?? 0) + 1);
  return [
    ...props.result.loot.map(({ itemId, quantity }) => ({ id: itemId, quantity: formatDecimal(quantity) })),
    ...[...grants].map(([id, quantity]) => ({ id, quantity: formatInteger(quantity) })),
  ].map((entry) => ({ ...entry, ...itemPresentation(entry.id) }));
});
const potionsUsed = computed(() => props.result.consumed.find(({ itemId }) => itemId === "minor-health-potion")?.quantity ?? "0");
</script>

<template>
  <div class="grid gap-3">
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
      <li v-for="item in items" :key="item.id" class="flex items-center gap-1.5 border border-iron bg-ink px-2 py-1 text-sm">
        <PixelIcon :name="item.icon" :size="24" class="text-parchment" />
        <span>{{ item.name }}</span>
        <span class="font-bold">×{{ item.quantity }}</span>
      </li>
    </ul>
    <p v-else class="text-sm text-ash">Nenhum item obtido.</p>
  </div>
</template>
