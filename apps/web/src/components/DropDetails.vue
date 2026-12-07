<script setup lang="ts">
import type { EquipmentInstance } from "@medieval-rpg/contracts";
import { computed, useId } from "vue";
import { classPresentation, itemPresentation, slotPresentation } from "../content/labels";
import { eligibility, equippedBy } from "../equipment";
import { pairModifiers } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import ClassSigil from "./ClassSigil.vue";
import ItemSummary from "./ItemSummary.vue";

const props = defineProps<{ item: EquipmentInstance | null }>();
const emit = defineEmits<{ close: [] }>();
const inventory = useInventoryStore();
const roster = useRosterStore();
const activities = useActivitiesStore();
const heroesId = useId();

const open = computed({
  get: () => props.item !== null,
  set: (value) => {
    if (!value && props.item !== null) emit("close");
  },
});

function itemName(item: EquipmentInstance): string {
  const name = itemPresentation(item.definitionId).name;
  return item.enhancementLevel > 0 ? `${name} +${item.enhancementLevel}` : name;
}

const title = computed(() => props.item === null ? "Detalhes do drop" : itemName(props.item));
const wearers = computed(() => {
  const item = props.item;
  if (item === null) return [];
  const stock = inventory.inventory;
  return (roster.characters ?? []).map((hero) => {
    const current = equippedBy(stock, hero.id).get(item.slot);
    const currentUnavailable = stock?.unavailableEquipment.some(({ equipped }) =>
      equipped?.characterId === hero.id && equipped.slot === item.slot) ?? false;
    const requirement = eligibility(item, hero);
    return {
      hero,
      name: classPresentation[hero.classId].name,
      requirement,
      alreadyEquipped: item.equipped?.characterId === hero.id,
      equippedElsewhere: item.equipped !== null && item.equipped.characterId !== hero.id,
      currentName: current ? itemName(current) : stock === null ? "Inventário ainda não carregado"
        : currentUnavailable ? "Item indisponível" : "Espaço vazio",
      comparisonAvailable: stock !== null && !currentUnavailable,
      pairs: stock === null || currentUnavailable ? [] : pairModifiers(current?.modifiers ?? [], item.modifiers),
    };
  });
});
</script>

<template>
  <AdaptiveDialog v-model:open="open" :title="title">
    <div v-if="props.item" class="grid gap-4">
      <ItemSummary :item="props.item" hide-name />

      <section :aria-labelledby="heroesId" class="border-t border-iron pt-4">
        <h3 :id="heroesId" class="text-heading">Comparar com seus heróis</h3>
        <p class="mt-1 text-sm text-ash">
          Veja os bônus no mesmo espaço. Abrir a ficha não troca nenhum equipamento; as restrições da build são conferidas na troca.
        </p>
        <p v-if="roster.characters === null" class="mt-3 text-sm text-ash">Carregando heróis…</p>
        <p v-else-if="wearers.length === 0" class="mt-3 text-sm text-ash">Nenhum herói recrutado para comparar.</p>
        <ul v-else class="mt-2 grid gap-2">
          <li v-for="wearer in wearers" :key="wearer.hero.id" class="min-w-0 border border-iron bg-ink p-3">
            <div class="flex items-start gap-2">
              <ClassSigil :class-id="wearer.hero.classId" size="sm" />
              <div class="min-w-0">
                <p class="wrap-anywhere font-bold text-parchment">{{ wearer.name }} · Nível {{ wearer.hero.level }}</p>
                <p v-if="!wearer.requirement.ok" class="text-sm text-ember">{{ wearer.requirement.reason }}</p>
                <p v-else-if="wearer.alreadyEquipped" class="text-sm text-moss">Já equipado neste herói.</p>
                <p v-else-if="wearer.equippedElsewhere" class="text-sm text-gold">Compatível. Em uso por outro herói.</p>
                <p v-else class="text-sm text-moss">Classe e nível compatíveis.</p>
              </div>
            </div>

            <template v-if="wearer.requirement.ok && !wearer.alreadyEquipped">
              <p class="mt-2 wrap-anywhere text-sm text-ash">
                {{ slotPresentation[props.item.slot].name }}:
                <strong class="text-bone">{{ wearer.currentName }}</strong>
              </p>
              <table v-if="wearer.comparisonAvailable && wearer.pairs.length" class="mt-1 w-full table-fixed text-sm">
                <caption class="sr-only">Bônus de equipamento de {{ wearer.name }}</caption>
                <thead class="text-ash">
                  <tr>
                    <th scope="col" class="w-1/2 text-left">Bônus</th>
                    <th scope="col" class="text-right">Atual</th>
                    <th scope="col" class="text-right">Drop</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-iron">
                  <tr v-for="pair in wearer.pairs" :key="pair.key">
                    <th scope="row" class="py-1 pr-1 text-left font-normal wrap-anywhere">{{ pair.name }}</th>
                    <td class="text-right wrap-anywhere text-ash">{{ pair.before }}</td>
                    <td class="text-right wrap-anywhere"
                      :class="pair.direction === 'gain' ? 'text-moss' : pair.direction === 'loss' ? 'text-ember' : 'text-bone'">
                      <span v-if="pair.direction === 'gain'" class="sr-only">Aumenta para </span>
                      <span v-else-if="pair.direction === 'loss'" class="sr-only">Diminui para </span>
                      {{ pair.after }}
                    </td>
                  </tr>
                </tbody>
              </table>
              <p v-else-if="wearer.comparisonAvailable" class="mt-1 text-sm text-ash">Sem diferença de bônus neste espaço.</p>
              <p v-else class="mt-1 text-sm text-ash">Não foi possível comparar o equipamento atual.</p>
              <p v-if="activities.isCombatActive(wearer.hero.id)" class="mt-1 text-sm text-gold">
                Trocar equipamento encerraria a atividade de combate. A ficha pede confirmação.
              </p>
            </template>

            <RouterLink
              :to="{ name: 'character', params: { id: wearer.hero.id }, query: { aba: 'equipamento' } }"
              class="btn btn-secondary pixel-frame mt-2"
              :aria-label="`Ver equipamento de ${wearer.name}`"
              @click="emit('close')"
            >
              Ver equipamento
            </RouterLink>
          </li>
        </ul>
      </section>
    </div>
  </AdaptiveDialog>
</template>
