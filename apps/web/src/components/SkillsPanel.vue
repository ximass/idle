<script setup lang="ts">
import {
  type BuildMode, type Character, type CharacterBuild, type CharacterSkillProgress, MAX_SKILL_RANK,
  type SkillLoadoutRequest, characterBuild, characterDetail, characterSkillProgress,
} from "@medieval-rpg/contracts";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { ApiRequestError, describeError, request } from "../api/client";
import { specializationPresentation, weaponRequirement } from "../content/labels";
import { skillPresentation } from "../content/skills";
import SkillBuildDialog from "../dialogs/SkillBuildDialog.vue";
import { formatBps } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useBadgesStore } from "../stores/badges";
import { useSessionStore } from "../stores/session";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import PixelIcon from "./PixelIcon.vue";
import PointResetButton from "./PointResetButton.vue";

const props = defineProps<{ character: Character }>();
const session = useSessionStore();
const activities = useActivitiesStore();
const badges = useBadgesStore();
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
/** D-220: três colunas de especialização; caminhos desconhecidos aparecem ao final, sem esconder habilidades. */
const paths = computed(() => {
  const skills = catalog.value ?? [];
  const known = specializationPresentation[props.character.classId];
  const extra = [...new Set(skills.map(({ specializationId }) => specializationId))]
    .filter((id) => !known.some((path) => path.id === id)).map((id) => ({ id, name: id }));
  return [...known, ...extra].map((path) => {
    const entries = skills.filter(({ specializationId }) => specializationId === path.id);
    return { ...path, skills: entries, learned: entries.filter(({ rank }) => rank > 0).length };
  }).filter(({ skills: entries }) => entries.length > 0);
});
const actionSlots = computed(() => {
  const actions = build.value?.actions ?? [];
  const kinds = new Map(progress.value?.skills.map(({ id, kind }) => [id, kind]));
  return {
    active: actions.filter(({ skillId }) => kinds.get(skillId) !== "ultimate").length,
    ultimate: actions.filter(({ skillId }) => kinds.get(skillId) === "ultimate").length,
  };
});
const skillKindOf = (id: string) => progress.value?.skills.find((skill) => skill.id === id)?.kind;
function equippedModes(id: string): string[] {
  return builds.value.filter((entry) => hasSkill(entry, id)).map((entry) => modeNames[entry.mode]);
}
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
// O aviso de pontos na dock acompanha o saldo que esta tela leu ou alterou.
watch(progress, (value) => { if (value !== null) badges.setSkillPoints(props.character.id, value.availablePoints); });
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
    if (equipped.some((entry) => entry.mode === "pve") && activities.isCombatActive(props.character.id)) await refreshActivity();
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
    if (target === "pve" && activities.isCombatActive(props.character.id)) {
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
        <div class="paths-wrap mt-4">
          <div class="paths">
          <section v-for="path in paths" :key="path.id" class="path" :aria-labelledby="`path-${path.id}`">
            <header class="path-header">
              <h4 :id="`path-${path.id}`" class="font-display text-heading text-parchment">{{ path.name }}</h4>
              <p class="text-sm text-ash">{{ path.learned }} de {{ path.skills.length }} aprendidas</p>
            </header>
            <ul class="grid gap-2">
              <li v-for="skill in path.skills" :key="skill.id" class="skill-card pixel-frame" :class="[skill.kind, { learned: skill.rank > 0 }]">
                <div class="flex items-start gap-2.5">
                  <span class="skill-icon pixel-frame grid size-10 shrink-0 place-items-center" :class="skill.presentation?.tone ?? 'text-gold'">
                    <PixelIcon :name="skill.presentation?.icon ?? 'sword'" />
                  </span>
                  <div class="min-w-0 flex-1">
                    <p class="font-bold leading-tight text-parchment">{{ skill.name }}</p>
                    <span class="kind-tag mt-1">{{ skillKinds[skill.kind] }}</span>
                    <p class="text-sm text-ash">
                      Nível {{ skill.requiredLevel }} ·
                      {{ skill.rank === 0 ? "Não aprendida" : `Rank ${skill.rank}/${MAX_SKILL_RANK}` }}
                    </p>
                  </div>
                </div>
                <div class="pips mt-2" aria-hidden="true">
                  <span v-for="index in MAX_SKILL_RANK" :key="index" :class="{ filled: index <= skill.rank }" />
                </div>
                <p v-if="skill.presentation" class="mt-2 text-sm">{{ skill.presentation.description }}</p>
                <p v-if="weaponRequirement(skill)" class="mt-1 text-sm text-ash">
                  Usa {{ weaponRequirement(skill) }}
                </p>
                <div class="mt-2 flex flex-wrap items-center gap-2">
                  <span v-for="label in equippedModes(skill.id)" :key="label" class="equipped-tag">
                    <PixelIcon name="check" :size="12" />
                    {{ label }}
                  </span>
                  <button
                    v-if="skill.rank < MAX_SKILL_RANK"
                    type="button"
                    class="btn btn-secondary pixel-frame ml-auto !min-h-10 !px-3"
                    :aria-label="`${skill.rank === 0 ? 'Aprender' : 'Aprimorar'} ${skill.name}`"
                    :disabled="!canSpend(skill) || pending || loading || loadFailure !== null"
                    @click="openRank(skill.id)"
                  >
                    {{ skill.rank === 0 ? "Aprender" : "Aprimorar" }}
                  </button>
                </div>
              </li>
            </ul>
          </section>
          </div>
        </div>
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
          <p class="mt-1 text-sm text-ash">
            Em combate, a primeira ação disponível cuja condição é atendida é usada. O ataque básico preenche os intervalos.
          </p>
          <div class="strategy mt-4">
            <div>
              <p class="slot-heading">
                Ordem de ações
                <span class="font-normal text-ash">{{ actionSlots.active }}/3 ativas · {{ actionSlots.ultimate }}/1 suprema</span>
              </p>
              <ol v-if="build.actions.length" aria-label="Prioridade das ações" class="mt-2 grid gap-2">
                <li v-for="(action, index) in build.actions" :key="action.skillId" class="action-slot">
                  <span class="order" aria-hidden="true">{{ index + 1 }}</span>
                  <span class="min-w-0">
                    <span class="block font-bold">
                      <span>{{ skillNames.get(action.skillId) ?? action.skillId }}</span>
                      <span v-if="skillKindOf(action.skillId) === 'ultimate'" class="kind-tag">Suprema</span>
                    </span>
                    <span class="block text-sm text-ash">{{ conditionText(action) }}</span>
                  </span>
                </li>
              </ol>
              <p v-else class="empty-slot mt-2">Nenhuma ação equipada no {{ modeNames[mode] }}.</p>
            </div>
            <div>
              <p class="slot-heading">
                Passivas
                <span class="font-normal text-ash">{{ build.passives.length }}/2</span>
              </p>
              <ul aria-label="Passivas equipadas" class="mt-2 grid gap-2">
                <li v-for="passive in build.passives" :key="passive.skillId" class="action-slot passive">
                  <PixelIcon :name="skillPresentation[passive.skillId]?.icon ?? 'shield'" class="text-gold" />
                  <span class="font-bold">{{ skillNames.get(passive.skillId) ?? passive.skillId }}</span>
                </li>
                <li v-for="index in Math.max(0, 2 - build.passives.length)" :key="`empty-${index}`" class="empty-slot">Espaço livre</li>
              </ul>
            </div>
          </div>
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
        :active-expedition="activities.isCombatActive(character.id)"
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
        v-if="activities.isCombatActive(character.id) && chosenInPve"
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

.paths-wrap {
  container-type: inline-size;
}

.paths {
  display: grid;
  gap: 1.25rem;
}

.path {
  min-width: 0;
}

.path-header {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0 0.75rem;
  margin-bottom: 0.5rem;
  padding-bottom: 0.25rem;
  border-bottom: 2px solid var(--color-iron);
}

@container (width >= 42rem) {
  .paths {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1rem;
  }
}

.skill-card {
  --frame-fill: var(--color-crypt);
  padding: 0.75rem;
}

.skill-card.learned {
  --frame-fill: var(--color-slate);
}

.skill-card.ultimate {
  --frame-line: var(--color-gold);
}

.skill-card.active {
  --kind-color: var(--color-ember);
}

.skill-card.passive {
  --kind-color: var(--color-lapis);
}

.skill-icon {
  --frame-fill: var(--color-ink);
}

.pips {
  display: flex;
  gap: 3px;
}

.pips span {
  width: 1.25rem;
  height: 0.375rem;
  background: var(--color-iron);
}

.pips span.filled {
  background: var(--color-gold);
}

.equipped-tag,
.kind-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0 0.375rem;
  border: 1px solid var(--color-moss);
  color: var(--color-moss);
  font-size: 0.75rem;
  font-weight: 700;
}

.kind-tag {
  border-color: var(--kind-color, var(--color-gold));
  color: var(--kind-color, var(--color-gold));
  vertical-align: 0.125em;
}

.strategy {
  display: grid;
  gap: 1rem;
}

@media (width >= 40rem) {
  .strategy {
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  }
}

.slot-heading {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0 0.75rem;
  color: var(--color-parchment);
  font-weight: 700;
}

.action-slot {
  display: flex;
  min-height: 3rem;
  align-items: center;
  gap: 0.75rem;
  padding: 0.5rem 0.625rem;
  border: 1px solid var(--color-iron-strong);
  background: var(--color-ink);
}

.order {
  display: grid;
  width: 1.75rem;
  height: 1.75rem;
  flex: none;
  place-items: center;
  background: var(--color-gold);
  color: var(--color-ink);
  font-weight: 700;
}

.empty-slot {
  display: flex;
  min-height: 3rem;
  align-items: center;
  padding: 0.5rem 0.625rem;
  border: 1px dashed var(--color-iron-strong);
  color: var(--color-ash);
  font-size: 0.875rem;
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
