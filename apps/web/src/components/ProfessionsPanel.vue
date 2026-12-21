<script setup lang="ts">
import type { Character } from "@medieval-rpg/contracts";
import { computed, ref } from "vue";
import { activityPlace, isProfessionActivity, runningLabel } from "../activity";
import { useActivitiesStore } from "../stores/activities";
import ProfessionLevels from "./ProfessionLevels.vue";

/** Aba Profissões da ficha: níveis individuais e atalho para coletar ou fabricar. */
const props = defineProps<{ character: Character }>();
const group = ref<"gathering" | "crafting">("gathering");
const activities = useActivitiesStore();

const current = computed(() => activities.byCharacter.get(props.character.id) ?? null);
const professionNow = computed(() => current.value !== null && current.value.finishedAt === null && isProfessionActivity(current.value)
  ? `${runningLabel(current.value)}: ${activityPlace(current.value)}.` : null);
</script>

<template>
  <div class="grid gap-4">
    <p class="max-w-[60ch] text-ash">
      O nível de cada profissão é individual. As receitas aprendidas pertencem à conta, mas fabricar exige o nível de quem fabrica.
    </p>
    <p v-if="professionNow" class="font-bold text-moss">{{ professionNow }}</p>
    <label class="block"><span class="sr-only">Grupo de profissões</span><select class="field" v-model="group"><option value="gathering">Níveis de coleta</option><option value="crafting">Níveis de fabricação</option></select></label>
    <ProfessionLevels :character-id="character.id" :kind="group" />
    <div>
      <RouterLink
        :to="{ name: 'professions', query: { personagem: character.id } }"
        class="btn btn-primary pixel-frame"
      >
        {{ professionNow ? "Ver atividade de profissão" : "Coletar ou fabricar" }}
      </RouterLink>
    </div>
  </div>
</template>
