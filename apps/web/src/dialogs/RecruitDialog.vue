<script setup lang="ts">
import { type ClassId, characterName, characterSlots } from "@medieval-rpg/contracts";
import { computed, ref, useId, watch } from "vue";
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

const name = ref("");
const classId = ref<ClassId | null>(null);
const nameTouched = ref(false);
const pending = ref(false);
const failure = ref<string | null>(null);
const nameId = useId();
const nameHelpId = useId();

const takenClasses = computed(() => new Set((roster.characters ?? []).map((entry) => entry.classId)));
const slot = computed(() => {
  if (ui.recruitSlot !== null && !roster.bySlot.has(ui.recruitSlot)) return ui.recruitSlot;
  return characterSlots.find((candidate) => !roster.bySlot.has(candidate)) ?? null;
});
const nameValid = computed(() => characterName.safeParse(name.value).success);
const canSubmit = computed(() => nameValid.value && classId.value !== null && slot.value !== null && !pending.value);

watch(() => ui.recruitOpen, (open) => {
  if (!open) return;
  name.value = "";
  nameTouched.value = false;
  failure.value = null;
  classId.value = playableClasses.find((id) => !takenClasses.value.has(id)) ?? null;
});

async function submit(): Promise<void> {
  nameTouched.value = true;
  if (!canSubmit.value || classId.value === null || slot.value === null) return;
  pending.value = true;
  failure.value = null;
  try {
    const created = await roster.create({ name: name.value, classId: classId.value, slot: slot.value });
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
    description="Cada classe pode aparecer uma vez na equipe. Para trocar de classe, dispense o personagem e recrute outro."
  >
    <form id="recruit-form" class="grid gap-5" novalidate @submit.prevent="submit">
      <div>
        <label :for="nameId" class="mb-1.5 block font-bold">Nome</label>
        <input
          :id="nameId"
          v-model="name"
          class="field"
          maxlength="32"
          autocomplete="off"
          autofocus
          :aria-invalid="nameTouched && !nameValid"
          :aria-describedby="nameHelpId"
          @blur="nameTouched = true"
        >
        <p :id="nameHelpId" class="mt-1 text-sm" :class="nameTouched && !nameValid ? 'text-ember' : 'text-ash'">
          {{ nameTouched && !nameValid ? "Informe um nome de 1 a 32 caracteres." : "Até 32 caracteres." }}
        </p>
      </div>

      <fieldset>
        <legend class="mb-1.5 font-bold">Classe</legend>
        <div class="grid gap-2">
          <label
            v-for="id in playableClasses"
            :key="id"
            class="option pixel-frame flex cursor-pointer items-center gap-3 p-3"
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
            <ClassSigil :class-id="id" />
            <span class="min-w-0 flex-1">
              <span class="block font-display text-heading text-parchment">{{ classPresentation[id].name }}</span>
              <span class="block text-sm text-ash">
                {{ takenClasses.has(id) ? "Já está na equipe." : classPresentation[id].summary }}
              </span>
            </span>
            <span v-if="classId === id" class="text-sm font-bold text-gold">Escolhida</span>
          </label>
        </div>
      </fieldset>

      <p v-if="slot === null" class="text-ember">A equipe já tem três personagens.</p>
      <p v-if="failure" role="alert" class="text-ember">{{ failure }}</p>
    </form>

    <template #footer>
      <button type="button" class="btn btn-secondary pixel-frame" @click="ui.recruitOpen = false">Cancelar</button>
      <button type="submit" form="recruit-form" class="btn btn-primary pixel-frame" :disabled="pending || slot === null">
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

.option.taken {
  cursor: not-allowed;
  opacity: 0.6;
}
</style>
