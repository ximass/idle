<script setup lang="ts">
import { type CharacterBuild, type CharacterSkillProgress, type SkillLoadoutRequest, skillLoadoutRequest } from "@medieval-rpg/contracts";
import { computed, ref, useId, watch } from "vue";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import PixelIcon from "../components/PixelIcon.vue";
import { itemPresentation } from "../content/labels";
import { skillPresentation } from "../content/skills";

type Skill = CharacterSkillProgress["skills"][number];
type Action = SkillLoadoutRequest["actions"][number];
type DraftAction = { skillId: string; kind: Action["condition"]["kind"]; threshold: number | string };

const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{
  build: CharacterBuild;
  skills: Skill[];
  activeExpedition: boolean;
  pending: boolean;
  failure: string | null;
  conflict: boolean;
}>();
const emit = defineEmits<{ save: [input: SkillLoadoutRequest]; reload: [] }>();

const formId = useId();
const actions = ref<DraftAction[]>([]);
const passives = ref<string[]>([]);
const revision = ref(0);
const savedLoadout = ref("");
const skillById = computed(() => new Map(props.skills.map((skill) => [skill.id, skill])));
const selected = computed(() => new Set([...actions.value.map(({ skillId }) => skillId), ...passives.value]));
const choices = computed(() => props.skills.filter(({ rank }) => rank > 0));
const limits = { active: 3, passive: 2, ultimate: 1 };
const counts = computed(() => {
  const result = { active: 0, passive: 0, ultimate: 0 };
  for (const id of selected.value) {
    const kind = skillById.value.get(id)?.kind;
    if (kind !== undefined) result[kind]++;
  }
  return result;
});

watch(open, (isOpen) => {
  if (!isOpen) return;
  const build = props.build;
  revision.value = build.revision;
  actions.value = build.actions.map(({ skillId, condition }) => ({
    skillId,
    kind: condition.kind,
    threshold: condition.kind === "always" ? 50 : condition.thresholdBps / 100,
  }));
  passives.value = build.passives.map(({ skillId }) => skillId);
  savedLoadout.value = JSON.stringify(input.value);
});

const input = computed(() => skillLoadoutRequest.safeParse({
  revision: revision.value,
  actions: actions.value.map(({ skillId, kind, threshold }) => ({
    skillId,
    condition: kind === "always" ? { kind } : {
      kind, thresholdBps: typeof threshold === "number" ? Math.round(threshold * 100) : undefined,
    },
  })),
  passives: passives.value,
}).data);
const changed = computed(() => input.value !== undefined && JSON.stringify(input.value) !== savedLoadout.value);

function compatible(skill: Skill): boolean {
  return skill.allowedWeaponIds?.includes(props.build.weaponId) ?? true;
}

function toggle(skill: Skill): void {
  if (selected.value.has(skill.id)) {
    if (skill.kind === "passive") passives.value = passives.value.filter((id) => id !== skill.id);
    else actions.value = actions.value.filter(({ skillId }) => skillId !== skill.id);
    return;
  }
  if (!compatible(skill) || counts.value[skill.kind] >= limits[skill.kind]) return;
  if (skill.kind === "passive") passives.value.push(skill.id);
  else actions.value.push({ skillId: skill.id, kind: "always", threshold: 50 });
}

function move(index: number, delta: -1 | 1): void {
  const current = actions.value[index];
  const neighbor = actions.value[index + delta];
  if (current === undefined || neighbor === undefined) return;
  actions.value[index] = neighbor;
  actions.value[index + delta] = current;
}

function save(): void {
  if (input.value && changed.value && !props.pending && !props.conflict) emit("save", input.value);
}
</script>

<template>
  <AdaptiveDialog
    v-model:open="open"
    :title="`Editar configuração ${build.mode === 'pve' ? 'PvE' : 'PvP'}`"
    :description="build.mode === 'pve' && activeExpedition
      ? 'Salvar alterações encerra a expedição em andamento com as recompensas já obtidas.' : ''"
  >
    <form :id="formId" class="grid gap-5" @submit.prevent="save">
      <fieldset :disabled="pending">
        <legend class="font-bold text-parchment">Habilidades equipadas</legend>
        <p class="mt-1 text-sm text-ash">
          {{ counts.active }}/{{ limits.active }} ativas · {{ counts.passive }}/{{ limits.passive }} passivas ·
          {{ counts.ultimate }}/{{ limits.ultimate }} suprema
        </p>
        <ul class="mt-2 divide-y divide-iron border-y border-iron">
          <li v-for="skill in choices" :key="skill.id">
            <label class="flex min-h-11 items-center gap-3 py-1.5">
              <input
                type="checkbox"
                class="size-5 shrink-0 accent-gold"
                :aria-labelledby="`${formId}-name-${skill.id}`"
                :aria-describedby="`${formId}-description-${skill.id}`"
                :checked="selected.has(skill.id)"
                :disabled="!selected.has(skill.id) && (!compatible(skill) || counts[skill.kind] >= limits[skill.kind])"
                @change="toggle(skill)"
              >
              <PixelIcon
                :name="skillPresentation[skill.id]?.icon ?? 'sword'"
                :class="skillPresentation[skill.id]?.tone ?? 'text-gold'"
              />
              <span class="min-w-0">
                <span :id="`${formId}-name-${skill.id}`" class="block font-bold">{{ skill.name }}</span>
                <span :id="`${formId}-description-${skill.id}`">
                  <span class="block text-sm text-ash">{{ skillPresentation[skill.id]?.description }}</span>
                  <span v-if="!compatible(skill)" class="block text-sm text-ember">
                    Requer {{ skill.allowedWeaponIds?.map((id) => itemPresentation(id).name.toLocaleLowerCase("pt-BR")).join(" ou ") }}.
                  </span>
                </span>
              </span>
            </label>
          </li>
        </ul>
      </fieldset>

      <fieldset v-if="actions.length" :disabled="pending">
        <legend class="font-bold text-parchment">Prioridade das ações</legend>
        <p class="mt-1 text-sm text-ash">Em combate, a primeira ação disponível que atende à condição é usada.</p>
        <ol class="mt-3 grid gap-3">
          <li v-for="(action, index) in actions" :key="action.skillId" class="pixel-frame grid min-w-0 gap-2 p-3">
            <div class="flex items-center gap-2">
              <span class="min-w-0 flex-1 font-bold">{{ index + 1 }}. {{ skillById.get(action.skillId)?.name }}</span>
              <button
                type="button" class="reorder" :disabled="index === 0"
                :aria-label="`Aumentar prioridade de ${skillById.get(action.skillId)?.name}`" @click="move(index, -1)"
              >↑</button>
              <button
                type="button" class="reorder" :disabled="index === actions.length - 1"
                :aria-label="`Diminuir prioridade de ${skillById.get(action.skillId)?.name}`" @click="move(index, 1)"
              >↓</button>
            </div>
            <label class="grid gap-1 text-sm text-ash">
              Condição de uso
              <select v-model="action.kind" class="field text-bone">
                <option value="always">Sempre que disponível</option>
                <option value="self-hp-below">Vida própria abaixo de</option>
                <option value="ally-hp-below">Membro da equipe com pouca vida</option>
              </select>
            </label>
            <label v-if="action.kind !== 'always'" class="grid gap-1 text-sm text-ash">
              Limite de vida (%)
              <input v-model.number="action.threshold" class="field text-bone" type="number" min="0" max="100" step="0.01" required>
            </label>
          </li>
        </ol>
      </fieldset>

      <div v-if="failure">
        <p role="alert" class="text-ember">{{ failure }}</p>
        <button v-if="conflict" type="button" class="btn btn-secondary pixel-frame mt-2" @click="emit('reload')">
          Recarregar configuração
        </button>
      </div>
    </form>
    <template #footer>
      <button type="button" class="btn btn-secondary pixel-frame" @click="open = false">Cancelar</button>
      <button
        type="submit" :form="formId" class="btn btn-primary pixel-frame" :disabled="pending || conflict || !changed"
      >{{ pending ? "Salvando…" : "Salvar configuração" }}</button>
    </template>
  </AdaptiveDialog>
</template>

<style scoped>
.reorder {
  width: 2.75rem;
  height: 2.75rem;
  flex: none;
  border: 1px solid var(--color-iron-strong);
  color: var(--color-gold-bright);
  font-size: 1.25rem;
}

.reorder:disabled {
  opacity: 0.35;
}
</style>
