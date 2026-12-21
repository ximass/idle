<script setup lang="ts">
import { type CharacterSkillProgress, MAX_SKILL_RANK } from "@medieval-rpg/contracts";
import { computed } from "vue";
import { weaponRequirement } from "../content/labels";
import { skillPresentation } from "../content/skills";
import SkillArtIcon from "./SkillArtIcon.vue";

const props = defineProps<{
  skill: CharacterSkillProgress["skills"][number];
  classLevel: number;
  equippedModes: string[];
}>();
const kinds = { active: "Ativa", passive: "Passiva", ultimate: "Suprema" };
const weapon = computed(() => weaponRequirement(props.skill));
</script>

<template>
  <div class="skill-facts">
    <header>
      <span class="fact-icon"><SkillArtIcon :skill-id="skill.id" /></span>
      <div>
        <strong>{{ kinds[skill.kind] }}</strong>
        <span class="rank" :class="{ learned: skill.rank > 0 }">
          {{ skill.rank > 0 ? "Aprendida" : "Não aprendida" }} · Rank {{ skill.rank }}/{{ MAX_SKILL_RANK }}
        </span>
      </div>
    </header>
    <p v-if="skillPresentation[skill.id]?.description">{{ skillPresentation[skill.id]?.description }}</p>
    <div class="fact-meta">
      <span :class="{ unmet: classLevel < skill.requiredLevel }">Requer nível {{ skill.requiredLevel }}</span>
      <span v-if="weapon">Usa {{ weapon }}</span>
      <span v-if="equippedModes.length" class="equipped">Equipada: {{ equippedModes.join(" e ") }}</span>
    </div>
  </div>
</template>

<style scoped>
.skill-facts { display: grid; gap: .65rem; line-height: 1.3; }
.skill-facts header { display: flex; align-items: center; gap: .6rem; }
.fact-icon { display: grid; width: 2.75rem; height: 2.75rem; place-items: center; background: var(--color-ink); border: 1px solid var(--color-iron-strong); }
.rank { display: block; font-size: .875rem; color: var(--color-ash); }
.rank.learned { color: var(--color-gold); }
.fact-meta { display: flex; flex-wrap: wrap; gap: .25rem .8rem; border-top: 1px solid var(--color-iron); padding-top: .45rem; color: var(--color-ash); font-size: .875rem; }
.fact-meta .unmet { color: var(--color-ember); }
.fact-meta .equipped { color: var(--color-moss); }
</style>
