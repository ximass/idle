<script setup lang="ts">
import {
  type BuildMode, type Character, type CharacterBuild, type CharacterSkillProgress, MAX_SKILL_RANK,
  type SkillLoadoutRequest, characterBuild, characterDetail, characterSkillProgress,
} from "@medieval-rpg/contracts";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { ApiRequestError, describeError, request } from "../api/client";
import SkillBuildDialog from "../dialogs/SkillBuildDialog.vue";
import { formatBps } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useBadgesStore } from "../stores/badges";
import { useSessionStore } from "../stores/session";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import SkillArtIcon from "./SkillArtIcon.vue";
import SkillCatalog from "./SkillCatalog.vue";
import SkillFacts from "./SkillFacts.vue";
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
const summaryOpen = ref(false);
let loadController: AbortController | undefined;

const build = computed(() => builds.value.find((entry) => entry.mode === mode.value));
const chosen = computed(() => progress.value?.skills.find(({ id }) => id === chosenSkill.value));
const chosenInPve = computed(() => builds.value.some((entry) => entry.mode === "pve" && hasSkill(entry, chosenSkill.value ?? "")));
const canSpend = (skill: CharacterSkillProgress["skills"][number]) =>
  (progress.value?.availablePoints ?? 0) > 0 && props.character.level >= skill.requiredLevel && skill.rank < MAX_SKILL_RANK;
const skillNames = computed(() => new Map(progress.value?.skills.map(({ id, name }) => [id, name])));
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
  <div class="skill-book grid gap-2">
    <p v-if="loading && progress === null" role="status" class="text-ash">Carregando habilidades…</p>
    <div v-if="loadFailure" class="flex flex-wrap items-center gap-3">
      <p role="alert" class="text-ember">{{ loadFailure }}</p>
      <button type="button" class="btn btn-secondary pixel-frame" :disabled="loading" @click="load">Recarregar habilidades</button>
    </div>

    <template v-if="progress">
      <section aria-labelledby="skills-title" class="catalog">
        <header class="catalog-head">
          <h3 id="skills-title" class="text-heading">Habilidades da classe</h3>
          <p :class="progress.availablePoints > 0 ? 'text-gold' : 'text-ash'">
            {{ progress.availablePoints === 1 ? "1 ponto de habilidade" : `${progress.availablePoints} pontos de habilidade` }}
          </p>
        </header>
        <SkillCatalog :character="character" :skills="progress.skills" :equipped-modes="equippedModes" @inspect="openRank" />
        <div class="catalog-actions">
          <button type="button" class="btn btn-secondary pixel-frame" aria-haspopup="dialog" @click="summaryOpen = true">Configuração de combate</button>
          <PointResetButton v-if="progress.skills.some(({ rank }) => rank > 0)"
            :character-id="character.id" kind="skills" :disabled="pending || loading" @completed="onReset" />
        </div>
      </section>

      <AdaptiveDialog v-model:open="summaryOpen" title="Configuração de combate">
        <div role="group" aria-label="Modo de combate" class="flex gap-1">
          <button
            v-for="(label, key) in modeNames" :key="key" type="button" class="mode-button"
            :aria-pressed="mode === key" :disabled="pending" @click="mode = key"
          >{{ label }}</button>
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
                  <SkillArtIcon :skill-id="action.skillId" />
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
                  <SkillArtIcon :skill-id="passive.skillId" />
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
      </AdaptiveDialog>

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
      :title="chosen.name"
    >
      <SkillFacts :skill="chosen" :class-level="character.level" :equipped-modes="equippedModes(chosen.id)" />
      <p class="mt-3 border-t border-iron pt-2 font-bold" :class="canSpend(chosen) ? 'text-gold' : 'text-ash'">
        <template v-if="chosen.rank === MAX_SKILL_RANK">Rank máximo alcançado.</template>
        <template v-else-if="chosen.requiredLevel > character.level">Disponível a partir do nível {{ chosen.requiredLevel }}.</template>
        <template v-else-if="progress?.availablePoints === 0">Ganhe níveis para acumular pontos de habilidade.</template>
        <template v-else>{{ chosen.rank === 0 ? "Aprender" : "Aprimorar" }}: use 1 ponto de habilidade para chegar ao rank {{ chosen.rank + 1 }}.</template>
      </p>
      <p
        v-if="canSpend(chosen) && activities.isCombatActive(character.id) && chosenInPve"
        class="mt-2 text-ash"
      >A expedição em andamento será encerrada com as recompensas já obtidas.</p>
      <p v-if="errorText" role="alert" class="mt-2 text-ember">{{ errorText }}</p>
      <template #footer>
        <button type="button" class="btn btn-secondary pixel-frame" @click="rankOpen = false">{{ canSpend(chosen) ? "Cancelar" : "Voltar" }}</button>
        <button v-if="chosen.rank < MAX_SKILL_RANK" type="button" class="btn btn-primary pixel-frame" :disabled="pending || loading || loadFailure !== null || !canSpend(chosen)" @click="spendPoint">
          {{ pending ? "Salvando…" : "Usar 1 ponto" }}
        </button>
      </template>
    </AdaptiveDialog>
  </div>
</template>

<style scoped>
.catalog { display: grid; gap: .65rem; }
.catalog-head, .catalog-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem .65rem; }
.catalog-head { justify-content: space-between; }
.catalog-head p { font-size: .95rem; font-weight: 700; }
.catalog-actions { padding-top: .4rem; border-top: 1px solid var(--color-iron); }
.catalog-actions :deep(.btn) { min-height: 2.5rem; padding-inline: .7rem; }
.kind-tag { display: inline-flex; border: 1px solid var(--color-gold); padding: 0 .3rem; color: var(--color-gold); font-size: .75rem; }
@media (max-width: 28rem), (max-height: 43rem) {
  .catalog { gap: .35rem; }
  .catalog-head h3 { font-size: 1.1rem; }
  .catalog-head p { font-size: .8125rem; }
  .catalog-actions :deep(.btn) { min-height: 2.3rem; padding-inline: .5rem; font-size: .875rem; }
}
@media (max-width: 360px) {
  .catalog, .catalog-head { gap: .15rem; }
  .catalog-actions { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: .25rem; padding-top: .2rem; }
  .catalog-actions :deep(.btn) { width: 100%; min-height: 2rem; padding: .2rem .25rem; font-size: .8125rem; line-height: 1.05; }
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

@media (max-height: 43rem) {
  .strategy { gap: .4rem; margin-top: .5rem; }
  .strategy ol, .strategy ul { gap: .2rem; margin-top: .25rem; }
  .action-slot, .empty-slot { min-height: 2rem; padding-block: .15rem; }
}
</style>
