<script setup lang="ts">
import {
  type BuildMode, type Character, type CharacterBuild, type CharacterSkillProgress, MAX_SKILL_RANK,
  type SkillLoadoutRequest, characterBuild, characterDetail, characterSkillProgress,
} from "@medieval-rpg/contracts";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { ApiRequestError, describeError, request } from "../api/client";
import { itemPresentation } from "../content/labels";
import { skillPresentation } from "../content/skills";
import SkillBuildDialog from "../dialogs/SkillBuildDialog.vue";
import { formatBps } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useSessionStore } from "../stores/session";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import PixelIcon from "./PixelIcon.vue";
import PointResetButton from "./PointResetButton.vue";

const props = defineProps<{ character: Character }>();
const session = useSessionStore();
const activities = useActivitiesStore();
const progress = ref<CharacterSkillProgress | null>(null);
const builds = ref<CharacterBuild[]>([]);
const mode = ref<BuildMode>("pve");
const loading = ref(false);
const loadFailure = ref<string | null>(null);
const pending = ref(false);
const mutationFailure = ref<ApiRequestError | string | null>(null);
const announcement = ref("");
const rankOpen = ref(false);
const chosenSkill = ref<string | null>(null);
const buildOpen = ref(false);
let loadController: AbortController | undefined;

const build = computed(() => builds.value.find((entry) => entry.mode === mode.value));
const chosen = computed(() => progress.value?.skills.find(({ id }) => id === chosenSkill.value));
const chosenInPve = computed(() => builds.value.some((entry) => entry.mode === "pve" && hasSkill(entry, chosenSkill.value ?? "")));
const canSpend = (skill: CharacterSkillProgress["skills"][number]) =>
  (progress.value?.availablePoints ?? 0) > 0 && props.character.level >= skill.requiredLevel && skill.rank < MAX_SKILL_RANK;
const skillNames = computed(() => new Map(progress.value?.skills.map(({ id, name }) => [id, name])));
const catalog = computed(() => progress.value?.skills.map((skill) => ({ ...skill, presentation: skillPresentation[skill.id] })));
const skillKinds = { active: "Ativa", passive: "Passiva", ultimate: "Suprema" };
const modeNames = { pve: "PvE", pvp: "PvP" };
const errorText = computed(() => mutationFailure.value instanceof ApiRequestError
  ? mutationFailure.value.message : mutationFailure.value);

function hasSkill(entry: CharacterBuild, id: string): boolean {
  return entry.actions.some(({ skillId }) => skillId === id) || entry.passives.some(({ skillId }) => skillId === id);
}

function conditionText({ condition }: CharacterBuild["actions"][number]): string {
  if (condition.kind === "always") return "Sempre que disponível";
  const target = condition.kind === "self-hp-below" ? "Vida própria" : "Vida de um membro da equipe";
  return `${target} abaixo de ${formatBps(condition.thresholdBps)}`;
}

async function load(): Promise<void> {
  loadController?.abort();
  const controller = new AbortController();
  loadController = controller;
  loading.value = true;
  loadFailure.value = null;
  const path = `/characters/${props.character.id}`;
  const options = { token: session.token, signal: controller.signal };
  try {
    const [skills, character] = await Promise.all([
      request(`${path}/skills`, characterSkillProgress, options),
      request(path, characterDetail, options),
    ]);
    if (controller.signal.aborted) return;
    progress.value = skills;
    builds.value = character.builds;
  } catch (error) {
    if (!controller.signal.aborted) loadFailure.value = describeError(error);
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
}

onMounted(load);
onBeforeUnmount(() => loadController?.abort());
watch(() => props.character.level, () => {
  if (!pending.value && !rankOpen.value && !buildOpen.value) void load();
});

function openRank(id: string): void {
  mutationFailure.value = null;
  chosenSkill.value = id;
  rankOpen.value = true;
}

function openBuild(): void {
  mutationFailure.value = null;
  buildOpen.value = true;
}

async function refreshActivity(): Promise<void> {
  try {
    await activities.sync();
  } catch {
    mutationFailure.value = "A alteração foi salva. Recarregue a página para atualizar a atividade.";
  }
}

async function spendPoint(): Promise<void> {
  const skill = chosen.value;
  if (!skill || !canSpend(skill) || pending.value) return;
  pending.value = true;
  mutationFailure.value = null;
  const equipped = builds.value.filter((entry) => hasSkill(entry, skill.id));
  try {
    const updated = await request(`/characters/${props.character.id}/skills/${skill.id}`, characterSkillProgress, {
      method: "PUT", token: session.token, body: { rank: skill.rank + 1 },
    });
    progress.value = updated;
    rankOpen.value = false;
    const rank = updated.skills.find(({ id }) => id === skill.id)?.rank;
    announcement.value = rank === undefined ? "Habilidade atualizada." : `${skill.name} chegou ao rank ${rank}.`;
    if (equipped.some((entry) => entry.mode === "pve") && activities.isActive(props.character.id)) await refreshActivity();
    if (equipped.length > 0) await load();
  } catch (error) {
    mutationFailure.value = describeError(error);
  } finally {
    pending.value = false;
  }
}

async function saveBuild(input: SkillLoadoutRequest): Promise<void> {
  if (pending.value) return;
  pending.value = true;
  mutationFailure.value = null;
  const target = mode.value;
  try {
    const saved = await request(`/characters/${props.character.id}/builds/${target}`, characterBuild, {
      method: "PUT", token: session.token, body: input,
    });
    builds.value = builds.value.map((entry) => entry.mode === target ? saved : entry);
    buildOpen.value = false;
    announcement.value = `Configuração ${modeNames[target]} salva.`;
    if (target === "pve" && activities.isActive(props.character.id)) {
      await refreshActivity();
      await load();
    }
  } catch (error) {
    mutationFailure.value = error instanceof ApiRequestError ? error : describeError(error);
  } finally {
    pending.value = false;
  }
}

function reloadBuild(): void {
  buildOpen.value = false;
  mutationFailure.value = null;
  void load();
}

function onReset(): void {
  mutationFailure.value = null;
  announcement.value = "Pontos de habilidades devolvidos.";
  void load();
}
</script>

<template>
  <div class="grid gap-7">
    <p v-if="loading && progress === null" role="status" class="text-ash">Carregando habilidades…</p>
    <div v-if="loadFailure" class="flex flex-wrap items-center gap-3">
      <p role="alert" class="text-ember">{{ loadFailure }}</p>
      <button type="button" class="btn btn-secondary pixel-frame" :disabled="loading" @click="load">Recarregar habilidades</button>
    </div>

    <template v-if="progress">
      <section aria-labelledby="skills-title">
        <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 id="skills-title" class="text-heading">Habilidades da classe</h3>
          <p class="font-bold" :class="progress.availablePoints > 0 ? 'text-gold' : 'text-ash'">
            {{ progress.availablePoints === 1 ? "1 ponto de habilidade" : `${progress.availablePoints} pontos de habilidade` }}
          </p>
        </div>
        <p v-if="progress.availablePoints === 0" class="mt-1 text-sm text-ash">Ganhe níveis para acumular pontos de habilidade.</p>
        <ul class="mt-3 divide-y divide-iron border-y border-iron">
          <li v-for="skill in catalog" :key="skill.id" class="skill-row grid gap-x-3 gap-y-2 py-3">
            <span class="skill-icon pixel-frame grid size-10 place-items-center" :class="skill.presentation?.tone ?? 'text-gold'">
              <PixelIcon :name="skill.presentation?.icon ?? 'sword'" />
            </span>
            <div class="min-w-0">
              <p class="font-bold text-parchment">{{ skill.name }}</p>
              <p class="text-sm text-ash">
                {{ skillKinds[skill.kind] }} · Nível {{ skill.requiredLevel }} ·
                {{ skill.rank === 0 ? "Não aprendida" : `Rank ${skill.rank}/${MAX_SKILL_RANK}` }}
              </p>
              <p v-if="skill.presentation" class="mt-1 text-sm">{{ skill.presentation.description }}</p>
              <p v-if="skill.allowedWeaponIds?.length" class="text-sm text-ash">
                Usa {{ skill.allowedWeaponIds.map((id) => itemPresentation(id).name.toLocaleLowerCase("pt-BR")).join(" ou ") }}
              </p>
            </div>
            <button
              v-if="skill.rank < MAX_SKILL_RANK"
              type="button"
              class="skill-action btn btn-secondary pixel-frame justify-self-start !px-3"
              :aria-label="`${skill.rank === 0 ? 'Aprender' : 'Aprimorar'} ${skill.name}`"
              :disabled="!canSpend(skill) || pending || loading || loadFailure !== null"
              @click="openRank(skill.id)"
            >
              {{ skill.rank === 0 ? "Aprender" : "Aprimorar" }}
            </button>
          </li>
        </ul>
        <div v-if="progress.skills.some(({ rank }) => rank > 0)" class="mt-4">
          <PointResetButton
            :character-id="character.id" kind="skills" :disabled="pending || loading" @completed="onReset"
          />
        </div>
      </section>

      <section aria-labelledby="combat-build-title" class="build-summary pixel-frame p-4">
        <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h3 id="combat-build-title" class="text-heading">Configuração de combate</h3>
          <div role="group" aria-label="Modo de combate" class="flex gap-1">
            <button
              v-for="(label, key) in modeNames" :key="key" type="button" class="mode-button"
              :aria-pressed="mode === key" :disabled="pending" @click="mode = key"
            >{{ label }}</button>
          </div>
        </div>
        <template v-if="build">
          <p v-if="build.actions.length + build.passives.length === 0" class="mt-2 text-sm text-ash">
            Nenhuma habilidade equipada no {{ modeNames[mode] }}.
          </p>
          <ol v-if="build.actions.length" aria-label="Prioridade das ações" class="mt-3 list-decimal space-y-2 pl-5">
            <li v-for="action in build.actions" :key="action.skillId">
              <span class="font-bold">{{ skillNames.get(action.skillId) ?? action.skillId }}</span>
              <p class="text-sm text-ash">{{ conditionText(action) }}</p>
            </li>
          </ol>
          <p v-if="build.passives.length" class="mt-3 text-sm">
            <span class="text-ash">Passivas</span>
            {{ build.passives.map(({ skillId }) => skillNames.get(skillId) ?? skillId).join(", ") }}
          </p>
          <button
            type="button" class="btn btn-secondary pixel-frame mt-4"
            :disabled="!progress.skills.some(({ rank }) => rank > 0) || pending || loading || loadFailure !== null" @click="openBuild"
          >Editar configuração {{ modeNames[mode] }}</button>
        </template>
      </section>

      <SkillBuildDialog
        v-if="build"
        v-model:open="buildOpen"
        :build="build"
        :skills="progress.skills"
        :active-expedition="activities.isActive(character.id)"
        :pending="pending"
        :failure="errorText"
        :conflict="mutationFailure instanceof ApiRequestError && mutationFailure.status === 409"
        @save="saveBuild"
        @reload="reloadBuild"
      />
    </template>

    <p role="status" class="text-moss" :class="{ 'sr-only': !announcement }">{{ announcement }}</p>
    <p v-if="errorText && !rankOpen && !buildOpen" role="alert" class="text-ember">{{ errorText }}</p>

    <AdaptiveDialog
      v-if="chosen"
      v-model:open="rankOpen"
      :title="`${chosen.rank === 0 ? 'Aprender' : 'Aprimorar'} ${chosen.name}`"
    >
      <p>Use 1 ponto de habilidade para chegar ao rank {{ chosen.rank + 1 }}.</p>
      <p
        v-if="activities.isActive(character.id) && chosenInPve"
        class="mt-2 text-ash"
      >A expedição em andamento será encerrada com as recompensas já obtidas.</p>
      <p v-if="errorText" role="alert" class="mt-2 text-ember">{{ errorText }}</p>
      <template #footer>
        <button type="button" class="btn btn-secondary pixel-frame" @click="rankOpen = false">Cancelar</button>
        <button type="button" class="btn btn-primary pixel-frame" :disabled="pending || !canSpend(chosen)" @click="spendPoint">
          {{ pending ? "Salvando…" : "Usar 1 ponto" }}
        </button>
      </template>
    </AdaptiveDialog>
  </div>
</template>

<style scoped>
.build-summary {
  --frame-fill: var(--color-crypt);
}

.skill-row {
  grid-template-columns: 2.5rem minmax(0, 1fr);
  align-items: start;
}

.skill-icon {
  --frame-fill: var(--color-crypt);
}

.skill-action {
  grid-column: 2;
}

@media (width >= 48rem) {
  .skill-row {
    grid-template-columns: 2.5rem minmax(0, 1fr) auto;
  }

  .skill-action {
    grid-column: 3;
  }
}

.mode-button {
  min-width: 3rem;
  min-height: 2.75rem;
  border-bottom: 2px solid transparent;
  color: var(--color-ash);
  font-weight: 700;
}

.mode-button[aria-pressed="true"] {
  border-bottom-color: var(--color-gold);
  color: var(--color-parchment);
}
</style>
