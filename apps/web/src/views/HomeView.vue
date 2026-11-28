<script setup lang="ts">
import { characterSlots } from "@medieval-rpg/contracts";
import { computed } from "vue";
import type { RouteLocationRaw } from "vue-router";
import PixelIcon from "../components/PixelIcon.vue";
import TeamRoster from "../components/TeamRoster.vue";
import { itemPresentation } from "../content/labels";
import { eligibility, equippedBy } from "../equipment";
import { formatDecimal } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";

const roster = useRosterStore();
const inventory = useInventoryStore();
const ui = useUiStore();
const activities = useActivitiesStore();

interface Task {
  readonly key: string;
  readonly text: string;
  readonly action: string;
  readonly to?: RouteLocationRaw;
  readonly run?: () => void;
}

const tasks = computed<Task[]>(() => {
  const characters = roster.characters ?? [];
  const list: Task[] = [];
  const idle = characters.filter((character) => {
    const current = activities.byCharacter.get(character.id);
    return current === undefined || current.finishedAt !== null;
  });
  if (idle.length > 1) {
    list.push({
      key: "renew",
      text: `${idle.length} personagens estão sem atividade.`,
      action: "Iniciar todas",
      run: () => {
        ui.renewOpen = true;
      },
    });
  } else if (idle[0] !== undefined) {
    const finished = activities.byCharacter.get(idle[0].id) !== undefined;
    list.push({
      key: `idle:${idle[0].id}`,
      text: finished ? `A atividade de ${idle[0].name} terminou.` : `${idle[0].name} está sem atividade.`,
      action: finished ? "Reiniciar" : "Iniciar",
      to: { name: "character", params: { id: idle[0].id } },
    });
  }
  for (const character of characters) {
    const points = character.attributes.availablePoints;
    if (points > 0) {
      list.push({
        key: `points:${character.id}`,
        text: `${character.name} tem ${points === 1 ? "1 ponto livre" : `${points} pontos livres`} de atributo.`,
        action: "Distribuir",
          to: { name: "character", params: { id: character.id }, query: { aba: "atributos" } },
      });
    }
  }
  for (const item of inventory.inventory?.equipment ?? []) {
    if (item.equipped !== null) continue;
    const wearer = characters.find((character) =>
      !equippedBy(inventory.inventory, character.id).has(item.slot) && eligibility(item, character).ok);
    if (wearer === undefined) continue;
    list.push({
      key: `equip:${item.id}`,
      text: `${wearer.name} pode usar ${itemPresentation(item.definitionId).name}, que está livre no inventário.`,
      action: "Equipar",
      to: { name: "character", params: { id: wearer.id }, query: { aba: "equipamento" } },
    });
  }
  const free = characterSlots.length - characters.length;
  if (roster.characters !== null && free > 0 && characters.length > 0) {
    list.push({
      key: "recruit",
      text: free === 1 ? "Há uma vaga livre na equipe." : `Há ${free} vagas livres na equipe.`,
      action: "Recrutar",
      run: () => ui.openRecruit(),
    });
  }
  return list;
});

const summary = computed(() => {
  const stock = inventory.inventory;
  if (stock === null) return null;
  const freeEquipment = stock.equipment.filter((item) => item.equipped === null).length;
  return {
    gold: formatDecimal(stock.gold),
    equipment: stock.equipment.length + stock.unavailableEquipment.length,
    freeEquipment,
    stacks: stock.stacks.length,
  };
});
</script>

<template>
  <div class="mx-auto grid max-w-3xl gap-8">
    <section v-if="roster.characters && roster.characters.length === 0" class="pt-4 md:pt-10" aria-labelledby="welcome">
      <p class="text-gold"><PixelIcon name="party" :size="48" /></p>
      <h2 id="welcome" class="mt-4 text-title md:text-[2.75rem]">Sua equipe começa aqui</h2>
      <p class="mt-3 max-w-[48ch] text-lg text-ash">
        Recrute até três personagens, cada um de uma classe. Você pode começar com um só e completar o trio depois.
      </p>
      <button type="button" class="btn btn-primary pixel-frame mt-6" @click="ui.openRecruit()">Recrutar personagem</button>
    </section>

    <template v-else>
      <section aria-labelledby="tasks-title">
        <h2 id="tasks-title" class="text-heading">Pendências</h2>
        <ul v-if="tasks.length" class="mt-3 divide-y divide-iron border-y border-iron">
          <li v-for="task in tasks" :key="task.key" class="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
            <p class="min-w-0 flex-[1_1_14rem]">{{ task.text }}</p>
            <RouterLink v-if="task.to" :to="task.to" class="btn btn-secondary pixel-frame min-h-10 py-1.5">{{ task.action }}</RouterLink>
            <button v-else type="button" class="btn btn-secondary pixel-frame min-h-10 py-1.5" @click="task.run?.()">
              {{ task.action }}
            </button>
          </li>
        </ul>
        <p v-else-if="roster.characters" class="mt-2 text-ash">Nada pendente. A equipe está pronta.</p>
      </section>

      <section class="xl:hidden" aria-labelledby="team-title">
        <div class="flex items-baseline justify-between gap-4">
          <h2 id="team-title" class="text-heading">Sua equipe</h2>
          <RouterLink :to="{ name: 'team' }" class="text-sm font-bold text-gold underline underline-offset-4">Ver equipe</RouterLink>
        </div>
        <div class="mt-3 lg:[&_ul]:grid-cols-3">
          <TeamRoster />
        </div>
      </section>

      <section v-if="summary" aria-labelledby="stock-title">
        <div class="flex items-baseline justify-between gap-4">
          <h2 id="stock-title" class="text-heading">Inventário</h2>
          <RouterLink :to="{ name: 'inventory' }" class="text-sm font-bold text-gold underline underline-offset-4">
            Abrir inventário
          </RouterLink>
        </div>
        <dl class="mt-3 grid grid-cols-1 gap-px border border-iron bg-iron min-[22rem]:grid-cols-3">
          <div class="bg-ink p-3">
            <dt class="text-sm text-ash">Ouro</dt>
            <dd class="text-xl font-bold text-gold">{{ summary.gold }}</dd>
          </div>
          <div class="bg-ink p-3">
            <dt class="text-sm text-ash">Equipamentos</dt>
            <dd class="text-xl font-bold">
              {{ summary.equipment }}
              <span class="block text-sm font-normal text-ash">{{ summary.freeEquipment }} livres</span>
            </dd>
          </div>
          <div class="bg-ink p-3">
            <dt class="text-sm text-ash">Materiais e consumíveis</dt>
            <dd class="text-xl font-bold">{{ summary.stacks }}</dd>
          </div>
        </dl>
      </section>
    </template>
  </div>
</template>
