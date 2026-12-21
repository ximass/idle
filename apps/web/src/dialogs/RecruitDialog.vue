<script setup lang="ts">
import { type ClassId, characterSlots } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { describeError } from "../api/client";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import ClassSigil from "../components/ClassSigil.vue";
import { classPresentation, playableClasses } from "../content/labels";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";

const ui = useUiStore();
const roster = useRosterStore();
const router = useRouter();

const classId = ref<ClassId | null>(null);
const pending = ref(false);
const failure = ref<string | null>(null);

const takenClasses = computed(() => new Set((roster.characters ?? []).map((entry) => entry.classId)));
const slot = computed(() => {
  if (ui.recruitSlot !== null && !roster.bySlot.has(ui.recruitSlot)) return ui.recruitSlot;
  return characterSlots.find((candidate) => !roster.bySlot.has(candidate)) ?? null;
});
const canSubmit = computed(() => classId.value !== null && !takenClasses.value.has(classId.value) && slot.value !== null && !pending.value);

watch(() => ui.recruitOpen, (open) => {
  if (!open) return;
  failure.value = null;
  classId.value = playableClasses.find((id) => !takenClasses.value.has(id)) ?? null;
});

async function submit(): Promise<void> {
  if (!canSubmit.value || classId.value === null || slot.value === null) return;
  pending.value = true;
  failure.value = null;
  try {
    const created = await roster.create({ classId: classId.value, slot: slot.value });
    ui.recruitOpen = false;
    await router.push({ name: "character", params: { id: created.id } });
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <AdaptiveDialog
    v-model:open="ui.recruitOpen"
    title="Recrutar personagem"
    description="Uma vaga por classe na equipe."
  >
    <form id="recruit-form" class="grid gap-5" novalidate @submit.prevent="submit">
      <fieldset>
        <legend class="mb-1.5 font-bold">Classe</legend>
        <div class="grid grid-cols-2 gap-2">
          <label
            v-for="id in playableClasses"
            :key="id"
            class="option pixel-frame grid min-h-11 min-w-0 cursor-pointer content-center gap-1 p-2"
            :class="{ selected: classId === id, taken: takenClasses.has(id) }"
          >
            <input
              v-model="classId"
              class="sr-only"
              type="radio"
              name="class"
              :value="id"
              :disabled="takenClasses.has(id)"
            >
            <span class="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <ClassSigil :class-id="id" size="xs" />
              <span class="class-name min-w-0 font-display text-parchment">{{ classPresentation[id].name }}</span>
            </span>
            <span v-if="takenClasses.has(id)" class="text-sm leading-tight text-ash">Já está na equipe.</span>
          </label>
        </div>
        <p v-if="classId" class="mt-3 border-l-2 border-gold pl-3 text-parchment" aria-live="polite">
          <strong>{{ classPresentation[classId].name }}:</strong> {{ classPresentation[classId].summary }}
        </p>
      </fieldset>

      <p v-if="slot === null" class="text-ember">A equipe já tem três personagens.</p>
      <p v-if="failure" role="alert" class="text-ember">{{ failure }}</p>
    </form>

    <template #footer>
      <button type="button" class="btn btn-secondary pixel-frame" @click="ui.recruitOpen = false">Cancelar</button>
      <button type="submit" form="recruit-form" class="btn btn-primary pixel-frame" :disabled="!canSubmit">
        {{ pending ? "Recrutando…" : "Recrutar" }}
      </button>
    </template>
  </AdaptiveDialog>
</template>

<style scoped>
.option {
  --frame-fill: var(--color-slate);
}

.option.selected {
  --frame-line: var(--color-gold);
  --frame-width: 2px;
}

.class-name {
  font-size: clamp(1.125rem, 4.5vw, 1.375rem);
  line-height: 1.15;
}

.option.taken {
  cursor: not-allowed;
  opacity: 0.6;
}
</style>
