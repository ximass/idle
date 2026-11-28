<script lang="ts">
import type { EquipmentInstance, InventoryStack, UnavailableEquipment } from "@medieval-rpg/contracts";

export type InventoryEntry =
  | { readonly kind: "equipment"; readonly key: string; readonly item: EquipmentInstance }
  | { readonly kind: "unavailable"; readonly key: string; readonly item: UnavailableEquipment }
  | { readonly kind: "stack"; readonly key: string; readonly stack: InventoryStack };
</script>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { describeError } from "../api/client";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import ClassSigil from "../components/ClassSigil.vue";
import ItemSummary from "../components/ItemSummary.vue";
import PixelIcon from "../components/PixelIcon.vue";
import { classPresentation, itemPresentation, slotPresentation } from "../content/labels";
import { createIntentKeys, eligibility, equippedBy } from "../equipment";
import { compareModifiers, formatDecimal } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";

const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ entry: InventoryEntry | null }>();

const inventory = useInventoryStore();
const roster = useRosterStore();
const activities = useActivitiesStore();
const intents = createIntentKeys();
const pending = ref<string | null>(null);
const failure = ref<string | null>(null);

watch(open, (value) => {
  if (value) failure.value = null;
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
  return itemPresentation(entry.kind === "equipment" ? entry.item.definitionId : entry.stack.itemId).name;
});

const owner = computed(() => {
  const equipped = item.value?.equipped;
  return equipped ? { character: roster.find(equipped.characterId), slot: equipped.slot } : null;
});

const wearers = computed(() => {
  const target = item.value;
  if (target === null) return [];
  return (roster.characters ?? []).map((character) => {
    const current = equippedBy(inventory.inventory, character.id).get(target.slot);
    return {
      character,
      current,
      eligibility: eligibility(target, character),
      changes: compareModifiers(target.modifiers, current?.modifiers ?? []),
    };
  });
});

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
  <AdaptiveDialog v-model:open="open" :title="title">
    <div v-if="item" class="grid gap-6">
      <ItemSummary :item="item" />

      <section v-if="owner" aria-labelledby="item-owner">
        <h3 id="item-owner" class="font-sans text-base font-bold text-ash">Em uso</h3>
        <p class="mt-1">
          {{ owner.character?.name ?? "Outro personagem" }}, {{ slotPresentation[owner.slot].name.toLowerCase() }}.
        </p>
        <button
          v-if="owner.character"
          type="button"
          class="btn btn-secondary pixel-frame mt-3"
          :disabled="pending !== null"
          @click="setItem(owner.character.id, null)"
        >
          {{ pending ? "Removendo…" : `Remover de ${owner.character.name}` }}
        </button>
      </section>

      <section v-else aria-labelledby="item-wearers">
        <h3 id="item-wearers" class="font-sans text-base font-bold text-ash">Equipar em</h3>
        <ul v-if="wearers.length" class="mt-2 divide-y divide-iron border-y border-iron">
          <li v-for="wearer in wearers" :key="wearer.character.id" class="flex flex-wrap items-center gap-3 py-3">
            <ClassSigil :class-id="wearer.character.classId" />
            <div class="min-w-0 flex-[1_1_10rem]">
              <p class="truncate font-bold text-parchment">{{ wearer.character.name }}</p>
              <p class="text-sm text-ash">
                {{ classPresentation[wearer.character.classId].name }}, nível {{ wearer.character.level }}
              </p>
              <p v-if="!wearer.eligibility.ok" class="text-sm text-ember">{{ wearer.eligibility.reason }}</p>
              <p v-else-if="activities.isActive(wearer.character.id)" class="text-sm text-gold">Em atividade; equipar encerra a atividade.</p>
              <p v-else-if="wearer.current" class="text-sm text-ash">
                Substitui {{ itemPresentation(wearer.current.definitionId).name }}<template v-if="wearer.changes.length">:
                  <span v-for="(change, index) in wearer.changes" :key="change.key" :class="change.direction === 'gain' ? 'text-moss' : 'text-ember'">
                    {{ change.text }}{{ index < wearer.changes.length - 1 ? ", " : "" }}
                  </span>
                </template>
              </p>
            </div>
            <button
              v-if="wearer.eligibility.ok"
              type="button"
              class="btn btn-primary pixel-frame"
              :disabled="pending !== null"
              @click="setItem(wearer.character.id, item.id)"
            >
              {{ pending === wearer.character.id ? "Equipando…" : "Equipar" }}
            </button>
          </li>
        </ul>
        <p v-else class="mt-1 text-ash">Recrute um personagem para usar este item.</p>
      </section>

      <p v-if="failure" role="alert" class="text-ember">{{ failure }}</p>
    </div>

    <div v-else-if="props.entry?.kind === 'unavailable'" class="grid gap-2">
      <p>Este equipamento não consta no catálogo desta versão do jogo, por isso seus detalhes não podem ser exibidos.</p>
      <p class="text-sm text-ash">Ele continua na sua conta e não pode ser equipado enquanto estiver indisponível.</p>
    </div>

    <div v-else-if="props.entry?.kind === 'stack'" class="flex gap-3">
      <span class="grid size-12 shrink-0 place-items-center border border-iron bg-ink text-parchment" aria-hidden="true">
        <PixelIcon :name="itemPresentation(props.entry.stack.itemId).icon" />
      </span>
      <div class="min-w-0">
        <p class="text-lg font-bold">{{ formatDecimal(props.entry.stack.quantity) }} unidades</p>
        <p v-if="itemPresentation(props.entry.stack.itemId).kind === 'consumable'" class="mt-1 text-ash">
          Reservado ao iniciar uma atividade. O que não for usado volta ao inventário no encerramento.
        </p>
        <p v-else class="mt-1 text-ash">Material obtido nas atividades.</p>
      </div>
    </div>
  </AdaptiveDialog>
</template>
