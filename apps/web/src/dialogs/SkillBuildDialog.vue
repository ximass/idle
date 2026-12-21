<script setup lang="ts">
import { type CharacterBuild, type CharacterSkillProgress, type SkillLoadoutRequest, skillLoadoutRequest } from "@medieval-rpg/contracts";
import { computed, ref, useId, watch } from "vue";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import ItemPagination from "../components/ItemPagination.vue";
import SkillArtIcon from "../components/SkillArtIcon.vue";
import { useItemPagination } from "../composables/useItemPagination";
import { weaponRequirement } from "../content/labels";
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
const sections = [
  { id: "active", label: "Ativas" }, { id: "passive", label: "Passivas" },
  { id: "ultimate", label: "Supremas" }, { id: "priority", label: "Prioridade e condições" },
] as const;
const section = ref<(typeof sections)[number]["id"]>("active");
const category = computed(() => choices.value.filter(skill => skill.kind === section.value));
const { page, totalPages, pageItems, resetPage } = useItemPagination(category, 3);
const focusedAction = ref("");
const actionIndex = computed(() => Math.max(0, actions.value.findIndex(action => action.skillId === focusedAction.value)));
const editingAction = computed(() => actions.value[actionIndex.value]);
watch(section, resetPage);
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
  section.value = "active";
  focusedAction.value = "";
  resetPage();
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
    <form :id="formId" class="grid gap-3" @submit.prevent="save">
      <div class="grid gap-1 text-sm text-ash">
        <label :for="`${formId}-section`">Configurar</label>
        <select :id="`${formId}-section`" v-model="section" class="field text-bone">
          <option v-for="entry in sections" :key="entry.id" :value="entry.id">{{ entry.label }}</option>
        </select>
      </div>
      <fieldset v-if="section !== 'priority'" :disabled="pending">
        <legend class="font-bold text-parchment">Habilidades equipadas</legend>
        <p class="mt-1 text-sm text-ash">
          {{ counts.active }}/{{ limits.active }} ativas · {{ counts.passive }}/{{ limits.passive }} passivas ·
          {{ counts.ultimate }}/{{ limits.ultimate }} suprema
        </p>
        <p v-if="!category.length" class="mt-2 text-ash">Nenhuma habilidade aprendida nesta categoria.</p>
        <ul v-else class="mt-2 divide-y divide-iron border-y border-iron">
          <li v-for="skill in pageItems" :key="skill.id">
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
              <SkillArtIcon :skill-id="skill.id" :size="24" class="shrink-0" />
              <span class="min-w-0">
                <span :id="`${formId}-name-${skill.id}`" class="block font-bold">{{ skill.name }}</span>
                <span :id="`${formId}-description-${skill.id}`">
                  <span class="block text-sm text-ash">{{ skillPresentation[skill.id]?.description }}</span>
                  <span v-if="!compatible(skill)" class="block text-sm text-ember">
                    Requer {{ weaponRequirement(skill) }}.
                  </span>
                </span>
              </span>
            </label>
          </li>
        </ul>
        <ItemPagination v-model:page="page" :total-pages="totalPages" label="Habilidades desta categoria" />
      </fieldset>

      <fieldset v-else :disabled="pending">
        <legend class="font-bold text-parchment">Prioridade das ações</legend>
        <p class="mt-1 text-sm text-ash">Em combate, a primeira ação disponível que atende à condição é usada.</p>
        <p v-if="!editingAction" class="mt-2 text-ash">Equipe uma habilidade ativa ou suprema para definir sua prioridade.</p>
        <div v-else class="mt-2 grid gap-2">
            <div class="flex items-center gap-2">
              <select class="field min-w-0 flex-1" aria-label="Ação para configurar" :value="editingAction.skillId"
                @change="focusedAction = ($event.target as HTMLSelectElement).value">
                <option v-for="(action, index) in actions" :key="action.skillId" :value="action.skillId">{{ index + 1 }}. {{ skillById.get(action.skillId)?.name }}</option>
              </select>
              <button
                type="button" class="reorder" :disabled="actionIndex === 0"
                :aria-label="`Aumentar prioridade de ${skillById.get(editingAction.skillId)?.name}`" @click="focusedAction = editingAction.skillId; move(actionIndex, -1)"
              >↑</button>
              <button
                type="button" class="reorder" :disabled="actionIndex === actions.length - 1"
                :aria-label="`Diminuir prioridade de ${skillById.get(editingAction.skillId)?.name}`" @click="focusedAction = editingAction.skillId; move(actionIndex, 1)"
              >↓</button>
            </div>
            <label class="grid gap-1 text-sm text-ash">
              Condição de uso
              <select v-model="editingAction.kind" class="field text-bone">
                <option value="always">Sempre que disponível</option>
                <option value="self-hp-below">Vida própria abaixo de</option>
                <option value="ally-hp-below">Membro da equipe com pouca vida</option>
              </select>
            </label>
            <label v-if="editingAction.kind !== 'always'" class="grid gap-1 text-sm text-ash">
              Limite de vida (%)
              <input v-model.number="editingAction.threshold" class="field text-bone" type="number" min="0" max="100" step="0.01" required>
            </label>
        </div>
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
