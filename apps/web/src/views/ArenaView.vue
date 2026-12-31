<script setup lang="ts">
import { type ClassId, combatPosition, type CombatPosition, type TrioFormation } from "@medieval-rpg/contracts";
import ArenaChapters from "../components/ArenaChapters.vue";
import { computed, onMounted, onUnmounted, ref, useId, watch } from "vue";
import { ApiRequestError, describeError } from "../api/client";
import { trainingOutcomeLabels } from "../arena";
import ItemPagination from "../components/ItemPagination.vue";
import { useItemPagination } from "../composables/useItemPagination";
import ArenaFormationSlot from "../components/ArenaFormationSlot.vue";
import ClassSigil from "../components/ClassSigil.vue";
import PixelIcon from "../components/PixelIcon.vue";
import RankedArena from "../components/RankedArena.vue";
import { characterClassName, classPresentation, playableClasses } from "../content/labels";
import { createIntentKeys, equippedBy } from "../equipment";
import { useInventoryStore } from "../stores/inventory";
import { useArenaStore } from "../stores/arena";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";

const arena = useArenaStore();
const roster = useRosterStore();
const inventory = useInventoryStore();
const ui = useUiStore();
const intents = createIntentKeys();
const formationId = useId();
const trainingId = useId();

const chapter = ref<"formation" | "training" | "ranked" | "history">("formation");
const chapters = computed(() => [
  {value:"formation", label:"Formação"}, {value:"training",label:"Treino"},
  ...(arena.overview?.rankedEnabled ? [{value:"ranked",label:"Ranqueada"} as const] : []),
  {value:"history",label:"Histórico"},
] as const);
const historyRows = computed(() => arena.history ?? []);
const { page: historyPage, pageItems: recent, totalPages: historyPages } = useItemPagination(historyRows, 3);
const loadFailure = ref<string | null>(null);
const formation = ref<TrioFormation>({ front: "", middle: "", rear: "" });
const saving = ref(false);
const formationFailure = ref("");
const formationSaved = ref(false);
/** Escolhas do jogador ainda não salvas; enquanto falso, a formação acompanha o servidor e a equipe. */
const touched = ref(false);
const composition = ref<Record<CombatPosition, ClassId>>({ front: "paladin", middle: "rogue", rear: "archer" });
const level = ref("1");
const training = ref(false);
const trainingFailure = ref("");
const lastMatchId = ref<string | null>(null);
const clock = ref(Date.now());
let ticker: ReturnType<typeof setInterval> | undefined;

const characters = computed(() => (roster.characters ?? []).toSorted((a, b) => a.slot - b.slot));
const formationMembers = computed(() => Object.fromEntries(combatPosition.options.map((position) => {
  const character = roster.find(formation.value[position]);
  return [position, {
    classId: character?.classId,
    equipment: Array.from(equippedBy(inventory.inventory, formation.value[position]).values()),
  }] as const;
})));
const saved = computed(() => arena.overview?.configuration ?? null);
const savedValid = computed(() => saved.value !== null
  && Object.values(saved.value.formation).every((id) => characters.value.some((character) => character.id === id)));
const dirty = computed(() => !savedValid.value
  || combatPosition.options.some((position) => saved.value?.formation[position] !== formation.value[position]));
const complete = computed(() => new Set(Object.values(formation.value).filter(Boolean)).size === 3);
const rules = computed(() => arena.overview?.rules ?? null);
const levelValue = computed(() => (/^[0-9]{1,3}$/.test(level.value.trim()) ? Number(level.value.trim()) : Number.NaN));
const levelValid = computed(() => rules.value !== null && Number.isInteger(levelValue.value)
  && levelValue.value >= rules.value.referenceLevels.min && levelValue.value <= rules.value.referenceLevels.max);
const cooldownMs = computed(() => Math.max(0, arena.readyAt - clock.value));
const trainingReady = computed(() => levelValid.value && cooldownMs.value === 0 && !training.value && !saving.value);
/** Formação completa e ainda não salva: o treino pode salvá-la antes, sem passar pela aba Formação. */
const saveBeforeTraining = computed(() => dirty.value && complete.value && levelValid.value && cooldownMs.value === 0);
const canTrain = computed(() => trainingReady.value && (!dirty.value || complete.value));
const formationNames = computed(() => combatPosition.options.map((position) => characterName(formation.value[position])).join(", "));
const lastMatch = computed(() => arena.history?.find(({ id }) => id === lastMatchId.value) ?? null);
const maxDurationText = computed(() => {
  const ms = rules.value?.maxDurationMs ?? 0;
  return ms % 60_000 === 0 ? `${ms / 60_000} min` : `${seconds(ms)} s`;
});

function seconds(ms: number): string {
  return (ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}

function characterName(id: string): string {
  return characterClassName(roster.find(id)) ?? "Personagem excluído";
}

function opponentText({ composition: classes, level: opponentLevel }: { composition: Record<CombatPosition, ClassId>; level: number }) {
  return `${combatPosition.options.map((position) => classPresentation[classes[position]].name).join(", ")}, nível ${opponentLevel}`;
}

function resetFormation(): void {
  if (saved.value !== null && savedValid.value) {
    formation.value = { ...saved.value.formation };
  } else {
    const [front, middle, rear] = characters.value;
    formation.value = { front: front?.id ?? "", middle: middle?.id ?? "", rear: rear?.id ?? "" };
  }
  const members = Object.values(formation.value).map((id) => roster.find(id)?.level ?? 1);
  level.value = String(Math.max(1, Math.round(members.reduce((sum, value) => sum + value, 0) / members.length)));
}

async function load(): Promise<void> {
  loadFailure.value = null;
  try {
    await arena.load();
    if (!touched.value) resetFormation();
  } catch (error) {
    loadFailure.value = describeError(error);
  }
}

watch([() => roster.characters, () => arena.overview?.configuration], () => {
  if (!touched.value) resetFormation();
});

onMounted(() => {
  void load();
  ticker = setInterval(() => {
    clock.value = Date.now();
  }, 1_000);
});

onUnmounted(() => clearInterval(ticker));

function swap<T extends string>(target: Record<CombatPosition, T>, position: CombatPosition, value: T): void {
  const current = target[position];
  const occupied = combatPosition.options.find((slot) => target[slot] === value);
  if (occupied !== undefined) target[occupied] = current;
  target[position] = value;
}

function changeMember(position: CombatPosition, event: Event): void {
  if (event.target instanceof HTMLSelectElement) swap(formation.value, position, event.target.value);
  touched.value = true;
  formationSaved.value = false;
}

function changeClass(position: CombatPosition, event: Event): void {
  const value = event.target instanceof HTMLSelectElement ? event.target.value : "";
  const classId = playableClasses.find((id) => id === value);
  if (classId !== undefined) swap(composition.value, position, classId);
}

async function saveFormation(): Promise<boolean> {
  if (!complete.value || saving.value) return false;
  formationFailure.value = "";
  saving.value = true;
  try {
    await arena.configure({ ...formation.value });
    touched.value = false;
    formationSaved.value = true;
    return true;
  } catch (error) {
    formationFailure.value = describeError(error);
    return false;
  } finally {
    saving.value = false;
  }
}

async function train(): Promise<void> {
  if (!canTrain.value) return;
  trainingFailure.value = "";
  const opponent = { kind: "reference" as const, composition: { ...composition.value }, level: levelValue.value };
  const intent = JSON.stringify(opponent);
  training.value = true;
  try {
    // O servidor treina com a formação salva: sem salvar, não há treino.
    if (dirty.value && !(await saveFormation())) {
      trainingFailure.value = formationFailure.value;
      return;
    }
    const match = await arena.train(opponent, intents.get(intent));
    intents.settle(intent);
    lastMatchId.value = match.id;
    chapter.value = "history";
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 429) {
      trainingFailure.value = "Aguarde o intervalo entre treinos.";
      await arena.loadOverview().catch(() => undefined);
    } else {
      trainingFailure.value = describeError(error);
    }
  } finally {
    clock.value = Date.now();
    training.value = false;
  }
}
</script>

<template>
  <div class="arena-book mx-auto max-w-3xl">
    <RouterLink v-if="arena.overview?.rankedEnabled && (chapter === 'ranked' || characters.length < 3)" :to="{ name: 'arena-ranking' }" class="btn btn-secondary pixel-frame">
      <PixelIcon name="shield" />
      Ver ranking da arena
    </RouterLink>
    <p v-if="roster.characters === null || (arena.overview === null && !loadFailure)" role="status" class="mt-5 text-ash">
      Carregando a arena…
    </p>
    <div v-else-if="loadFailure" class="mt-5">
      <p role="alert" class="text-ember">{{ loadFailure }}</p>
      <button type="button" class="btn btn-secondary pixel-frame mt-3" @click="load">Tentar de novo</button>
    </div>

    <section v-else-if="characters.length < 3" class="mt-6" aria-labelledby="arena-empty">
      <h2 id="arena-empty" class="text-heading">A arena pede um trio</h2>
      <p class="mt-2 text-ash">Recrute três personagens de classes diferentes para formar o trio da arena.</p>
      <button type="button" class="btn btn-primary pixel-frame mt-4" @click="ui.openRecruit()">Recrutar personagem</button>
    </section>

    <template v-else>
      <ArenaChapters v-model="chapter" :options="chapters" label="Área da arena" />
      <RankedArena v-if="arena.overview?.rankedEnabled" v-show="chapter === 'ranked'" @formation="chapter = 'formation'" :formation-ready="savedValid && !dirty" />

      <section v-show="chapter === 'formation'" aria-labelledby="arena-formation">
        <h2 id="arena-formation" class="text-heading">Trio da arena</h2>
        <p class="mt-1 text-sm text-ash">
          Escolha um herói já em campo para trocar duas posições.
        </p>
        <p v-if="saved !== null && !savedValid" class="mt-2 text-sm text-ember">
          Um personagem da formação salva não está mais disponível. Salve uma nova formação.
        </p>
        <form :id="formationId" class="mt-3 grid" @submit.prevent="saveFormation">
          <fieldset :disabled="saving" class="arena-board">
            <legend class="sr-only">Posições do trio da arena</legend>
            <ArenaFormationSlot v-for="position in combatPosition.options" :key="position" :position="position"
              :control-id="`${formationId}-${position}`" :class-id="formationMembers[position]?.classId"
              :equipment="formationMembers[position]?.equipment ?? []">
              <select :id="`${formationId}-${position}`" :value="formation[position]" class="arena-select"
                @change="changeMember(position, $event)">
                <option v-for="character in characters" :key="character.id" :value="character.id">
                  {{ classPresentation[character.classId].name }}, nível {{ character.level }}
                </option>
              </select>
              <RouterLink v-if="formation[position]" class="build-link"
                :to="{ name: 'character', params: { id: formation[position] }, query: { aba: 'habilidades' } }">
                Build PvP de {{ characterName(formation[position]) }}
              </RouterLink>
            </ArenaFormationSlot>
          </fieldset>
        </form>
        <div class="mt-3 flex flex-wrap items-center gap-3">
          <button type="submit" :form="formationId" class="btn btn-primary pixel-frame" :disabled="saving || !dirty || !complete">
            {{ saving ? "Salvando…" : "Salvar formação" }}
          </button>
          <p v-if="formationSaved && !dirty" role="status" class="text-sm text-moss">Formação salva.</p>
        </div>
        <p v-if="formationFailure" role="alert" class="mt-2 text-ember">{{ formationFailure }}</p>
      </section>

      <section v-show="chapter === 'training'" aria-labelledby="arena-training">
        <h2 id="arena-training" class="text-heading">Treinar contra trio de referência</h2>
        <p class="training-rules text-sm text-ash">
          Adversários sem equipamento nem pontos livres. Vida e mana cheias, sem consumíveis. Empate em {{ maxDurationText }}. Sem Elo, prêmios ou pausa no PvE.
        </p>
        <form :id="trainingId" class="mt-3 grid" @submit.prevent="train">
          <fieldset :disabled="training" class="grid min-w-0">
            <legend class="sr-only">Trio adversário</legend>
            <div class="arena-board opponent-board">
              <ArenaFormationSlot v-for="position in combatPosition.options" :key="position" :position="position"
                :control-id="`${trainingId}-${position}`" :class-id="composition[position]">
                <select :id="`${trainingId}-${position}`" :value="composition[position]" class="arena-select"
                  @change="changeClass(position, $event)">
                  <option v-for="classId in playableClasses" :key="classId" :value="classId">
                    {{ classPresentation[classId].name }}
                  </option>
                </select>
              </ArenaFormationSlot>
            </div>
            <div class="arena-row mt-1">
              <label :for="`${trainingId}-level`" class="font-bold text-parchment">Nível dos adversários</label>
              <input :id="`${trainingId}-level`" v-model="level" class="arena-select" type="text" inputmode="numeric"
                maxlength="3" :aria-invalid="!levelValid" :aria-describedby="`${trainingId}-level-hint`">
              <p :id="`${trainingId}-level-hint`" class="build-link text-ash">
                De {{ rules?.referenceLevels.min }} a {{ rules?.referenceLevels.max }}.
              </p>
            </div>
          </fieldset>
        </form>
        <!-- Aviso e erro ficam ao lado do botão para o painel não crescer em telas baixas. -->
        <div class="mt-3 flex items-center gap-3">
          <button type="submit" :form="trainingId" class="btn btn-primary pixel-frame shrink-0" :disabled="!canTrain">
            {{ saving && training ? "Salvando…" : training ? "Treinando…" : saveBeforeTraining ? "Salvar e treinar" : "Treinar" }}
          </button>
          <div class="training-note min-w-0 flex-1">
            <p class="text-ash" role="status">
              <template v-if="trainingFailure"></template>
              <template v-else-if="dirty && !complete">Salve a formação antes de treinar.</template>
              <template v-else-if="!levelValid">Informe um nível válido.</template>
              <template v-else-if="cooldownMs > 0">Próximo treino em {{ Math.ceil(cooldownMs / 1000) }} s.</template>
              <template v-else-if="dirty">Será salva: {{ formationNames }}<template v-if="arena.overview?.rankedEnabled">, também na ranqueada</template>.</template>
            </p>
            <p v-if="trainingFailure" role="alert" class="text-ember">{{ trainingFailure }}</p>
          </div>
        </div>

      </section>
      <section v-if="chapter === 'history' && lastMatch" aria-label="Resultado do treino"><div v-if="lastMatch" class="result pixel-frame mt-4 p-4" aria-live="polite">
          <p class="text-heading" :class="`outcome-${lastMatch.outcome}`">{{ trainingOutcomeLabels[lastMatch.outcome] }}</p>
          <p class="mt-1 text-sm text-ash">
            Contra {{ opponentText(lastMatch.opponent) }}, em {{ seconds(lastMatch.durationMs) }} s.
          </p>
          <RouterLink :to="{ name: 'arena-replay', params: { matchId: lastMatch.id } }" class="btn btn-secondary pixel-frame mt-3">
            Ver combate
          </RouterLink>
        </div>
      </section>

      <section v-show="chapter === 'history'" aria-labelledby="arena-history">
        <h2 id="arena-history" class="text-heading">Treinos recentes</h2>
        <p v-if="!arena.history?.length" class="mt-2 text-sm text-ash">Nenhum treino ainda.</p>
        <template v-else>
          <p class="mt-1 text-sm text-ash">A arena guarda os {{ rules?.historyLimit }} treinos mais recentes.</p>
          <ul class="mt-3 divide-y divide-iron border-y border-iron">
            <li v-for="match in recent" :key="match.id" class="history-entry">
              <div class="flex min-w-0 items-center gap-2">
                <span class="flex shrink-0 gap-0.5" aria-hidden="true">
                  <ClassSigil v-for="position in combatPosition.options" :key="position"
                    :class-id="match.opponent.composition[position]" size="xs" />
                </span>
                <div class="min-w-0">
                  <p class="font-bold" :class="`outcome-${match.outcome}`">{{ trainingOutcomeLabels[match.outcome] }}</p>
                  <p class="text-sm text-ash wrap-anywhere">
                    {{ opponentText(match.opponent) }} · {{ seconds(match.durationMs) }} s ·
                    {{ new Date(match.createdAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) }}
                  </p>
                </div>
              </div>
              <RouterLink :to="{ name: 'arena-replay', params: { matchId: match.id } }"
                class="inline-flex min-h-11 shrink-0 items-center gap-1 font-bold text-gold underline underline-offset-4 hover:text-gold-bright">
                Ver combate
                <PixelIcon name="back" class="rotate-180" />
              </RouterLink>
            </li>
          </ul>
          <ItemPagination v-model:page="historyPage" :total-pages="historyPages" label="Páginas dos treinos" />
        </template>
      </section>
    </template>
  </div>
</template>

<style scoped>
.arena-board {
  display: grid;
  min-width: 0;
  gap: .45rem;
  padding: .5rem;
  border: 1px solid var(--color-iron);
  background:
    repeating-linear-gradient(135deg, transparent 0 15px, #c19c4810 15px 16px),
    radial-gradient(ellipse at 50% 35%, #55422155, transparent 72%),
    var(--color-ink);
}

.opponent-board {
  background:
    repeating-linear-gradient(135deg, transparent 0 15px, #9d514510 15px 16px),
    radial-gradient(ellipse at 50% 35%, #683b3655, transparent 72%),
    var(--color-ink);
}

@media (width >= 45rem) {
  .arena-board { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}

.arena-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.6fr);
  align-items: center;
  gap: .25rem .5rem;
  border-bottom: 1px solid var(--color-iron);
  padding-block: .375rem;
}

.arena-select {
  width: 100%;
  min-width: 0;
  min-height: 2.75rem;
  border: 1px solid var(--color-iron-strong);
  padding-inline: .5rem;
  background: var(--color-ink);
  color: var(--color-bone);
}

.arena-select[aria-invalid="true"] {
  border-color: var(--color-blood);
}

.build-link {
  grid-column: 2;
  font-size: .875rem;
}

a.build-link {
  display: inline-flex;
  min-height: 2.75rem;
  align-items: center;
  color: var(--color-gold);
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 4px;
}

.history-entry {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: .25rem 1rem;
  padding-block: .5rem;
}

.outcome-victory {
  color: var(--color-moss);
}

.outcome-defeat {
  color: var(--color-ember);
}

.outcome-draw {
  color: var(--color-parchment);
}

.training-rules { line-height:1.12; margin-top:.2rem; }
.training-note { font-size:.8rem; line-height:1.15; }
@media(width < 48rem), (height <= 44rem) {
 .arena-book :deep(.formation-slot) { min-height:0; }
 .arena-book :deep(.slot-label) { padding-block:.12rem; }
 .arena-book .build-link { min-height:1.25rem; }
 .arena-book .training-rules + form { margin-top:.35rem; }
 .arena-book .arena-select { min-height:2.25rem; padding:.15rem .35rem; }
 .arena-board { gap:.3rem; padding:.3rem; }
 .arena-book :deep(.slot-stage) { min-height:3.5rem; }
 .arena-book :deep(.slot-stage .sprite) { scale:.40; bottom:.32rem; }
 .arena-book h2 { font-size:1.25rem; }
}
</style>
