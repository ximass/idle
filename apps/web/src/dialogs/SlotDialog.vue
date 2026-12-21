<script setup lang="ts">
import type { Character, EquipmentSlot } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { describeError } from "../api/client";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import ItemPagination from "../components/ItemPagination.vue";
import ItemSummary from "../components/ItemSummary.vue";
import { useItemPagination } from "../composables/useItemPagination";
import { slotPresentation } from "../content/labels";
import { createIntentKeys, eligibility, equippedBy } from "../equipment";
import { compareModifiers } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";

const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ character: Character; slotId: EquipmentSlot | null }>();

const inventory = useInventoryStore();
const roster = useRosterStore();
const activities = useActivitiesStore();
const intents = createIntentKeys();
const pending = ref<string | null>(null);
const failure = ref<string | null>(null);

const title = computed(() => (props.slotId === null ? "Equipamento" : slotPresentation[props.slotId].name));
const current = computed(() => (props.slotId === null ? undefined : equippedBy(inventory.inventory, props.character.id).get(props.slotId)));
const candidates = computed(() => (inventory.inventory?.equipment ?? [])
  .filter((item) => item.equipped === null && item.slot === props.slotId));
const { page, pageItems, totalPages, resetPage } = useItemPagination(candidates, 8);
const rows = computed(() => pageItems.value.map((item) => ({
    item,
    eligibility: eligibility(item, props.character),
    changes: compareModifiers(item.modifiers, current.value?.modifiers ?? []),
  })));
watch([open, () => props.slotId, () => props.character.id], resetPage);

watch(open, (value) => {
  if (value) failure.value = null;
});

async function setItem(equipmentId: string | null): Promise<void> {
  if (props.slotId === null) return;
  const intent = `${props.character.id}:${props.slotId}:${equipmentId ?? "none"}`;
  pending.value = equipmentId ?? "none";
  failure.value = null;
  try {
    await roster.setEquipment(props.character.id, props.slotId, equipmentId, intents.get(intent));
    intents.settle(intent);
    open.value = false;
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    pending.value = null;
  }
}
</script>

<template>
  <AdaptiveDialog v-model:open="open" :title="title">
    <div v-if="props.slotId" class="grid gap-6">
      <p v-if="activities.isCombatActive(props.character.id)" class="border-l-2 border-gold pl-3 text-sm">
      Trocar o equipamento encerra a atividade em andamento. As recompensas dos encontros concluídos são mantidas.
      </p>
      <section aria-labelledby="slot-current">
        <h3 id="slot-current" class="font-sans text-base font-bold text-ash">Equipado agora</h3>
        <div v-if="current" class="mt-2 grid gap-3">
          <ItemSummary :item="current" />
          <button
            type="button"
            class="btn btn-secondary pixel-frame justify-self-start"
            :disabled="pending !== null"
            @click="setItem(null)"
          >
            {{ pending === "none" ? "Removendo…" : "Remover" }}
          </button>
        </div>
        <p v-else class="mt-1">
          Nada.
          <template v-if="props.slotId === 'main-hand'">Sem arma, o personagem usa o ataque básico da classe.</template>
        </p>
      </section>

      <section aria-labelledby="slot-candidates">
        <h3 id="slot-candidates" class="font-sans text-base font-bold text-ash">Livres no inventário</h3>
        <ul v-if="candidates.length" class="mt-2 divide-y divide-iron border-y border-iron">
          <li v-for="entry in rows" :key="entry.item.id" class="grid gap-3 py-3">
            <ItemSummary :item="entry.item" />
            <p v-if="current && entry.changes.length" class="text-sm">
              <span class="text-ash">Em relação ao atual: </span>
              <span v-for="(change, index) in entry.changes" :key="change.key" :class="change.direction === 'gain' ? 'text-moss' : 'text-ember'">
                {{ change.text }}{{ index < entry.changes.length - 1 ? ", " : "" }}
              </span>
            </p>
            <p v-if="!entry.eligibility.ok" class="text-sm text-ember">{{ entry.eligibility.reason }}</p>
            <button
              v-else
              type="button"
              class="btn btn-primary pixel-frame justify-self-start"
              :disabled="pending !== null"
              @click="setItem(entry.item.id)"
            >
              {{ pending === entry.item.id ? "Equipando…" : current ? "Trocar por este" : "Equipar" }}
            </button>
          </li>
        </ul>
        <p v-else class="mt-1 text-ash">Nenhum item livre para este espaço. Novos itens chegam com as recompensas das atividades.</p>
        <ItemPagination v-model:page="page" :total-pages="totalPages" label="Paginação dos equipamentos livres" />
      </section>

      <p v-if="failure" role="alert" class="text-ember">{{ failure }}</p>
    </div>
  </AdaptiveDialog>
</template>
