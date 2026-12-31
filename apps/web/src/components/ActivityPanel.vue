<script setup lang="ts">
import type { Activity, Character } from "@medieval-rpg/contracts";
import { computed, nextTick, ref, useId, watch } from "vue";
import { activityEndLabels, activityPlace, battlefieldHash, isProfessionActivity, positionLabels, savedFormation } from "../activity";
import { formatDecimal, formatInteger } from "../format";
import { describeError } from "../api/client";
import { battlefieldFor, battlefieldTextures } from "../replay/sprites";
import { useStage } from "../stage";
import { characterClassName, classPresentation, isDungeon, locationName } from "../content/labels";
import LocationDialog from "../dialogs/LocationDialog.vue";
import { reservedText, useRestart } from "../composables/restart";
import { paceText } from "../pace";
import { useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";
import ActivityResultList from "./ActivityResultList.vue";
import ActivityStartForm from "./ActivityStartForm.vue";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import CampScene from "./CampScene.vue";
import CharacterOverview from "./CharacterOverview.vue";
import LiveCombat from "./LiveCombat.vue";
import ProfessionActivityPanel from "./ProfessionActivityPanel.vue";
import CombatFrame from "./CombatFrame.vue";
import PixelIcon from "./PixelIcon.vue";
import SyncStamp from "./SyncStamp.vue";

const props = defineProps<{ current: Activity | null; character?: Character }>();
const stage = useStage();
const activities = useActivitiesStore();
const roster = useRosterStore();
const restart = useRestart();

const party = computed(() => props.current?.party);
const previous = computed(() => savedFormation(party.value));
const dungeon = computed(() => isDungeon(props.current?.locationId ?? null));
const profession = computed(() => isProfessionActivity(props.current));
const activeLabel = computed(() => dungeon.value ? "Na dungeon" : "Em expedição");
const replayRoute = computed(() => dungeon.value
  ? { name: "dungeon-replay", params: { activityId: props.current?.id } }
  : { name: "replay", params: { id: props.character?.id, activityId: props.current?.id } });
const trioOpen = ref(false);
const trioAvailable = computed(() => roster.characters?.length === 3 && roster.characters.every(({ id }) => !activities.isActive(id)));

/** Reinício de um clique do herói livre, acima do formulário: repete a última atividade com a configuração lembrada. */
const restartKind = computed(() => props.character && restart.isFree(props.character.id) ? restart.kindOf(props.character.id) : "none");
const restarting = computed(() => props.character !== undefined && restart.pending.value.has(props.character.id));
const restartNote = ref<string | null>(null);
const restartFailure = ref<string | null>(null);
const restartHint = computed(() => {
  const id = props.character?.id;
  if (id === undefined) return "";
  if (restartKind.value === "trio") {
    const locationId = props.current?.locationId ?? "";
    return `Os três heróis voltam a ${locationName(locationId)}, na mesma formação, ${reservedText(restart.dungeonSupplies(locationId).reserved)}.`;
  }
  if (restartKind.value === "profession") return "Abre as Profissões com este personagem selecionado; nada começa sozinho.";
  const preview = restart.soloPreview(id);
  if (preview === null) return "";
  const pace = preview.pace ? `, ritmo ${paceText[preview.pace].name}` : "";
  return `${locationName(preview.locationId)}${pace}, ${reservedText(preview.reserved)}.${preview.paceNote ? ` ${preview.paceNote}` : ""}`;
});

async function restartNow(): Promise<void> {
  if (props.character === undefined) return;
  restartNote.value = null;
  restartFailure.value = null;
  const result = await restart.restartAndGo(props.character.id);
  if (!result.ok) restartFailure.value = result.message;
  else if (result.kind === "solo") {
    restartNote.value = result.note;
    await focusBattlefield();
  }
}

/** O formulário completo do herói livre fica recolhido quando o reinício de um clique já está à mão. */
const formOpen = ref(false);
const formId = useId();
watch(() => props.current?.id, () => { formOpen.value = false; });

const starting = ref(false);
const failure = ref<string | null>(null);
const battlefield = ref<HTMLElement | null>(null);
const backdrop = computed(() => battlefieldTextures[battlefieldFor(props.current?.locationId)]);
/** Resumo compacto do resultado confirmado, ao lado dos botões; o detalhe completo fica na gaveta. */
const summary = computed(() => {
  const result = props.current?.result;
  if (!result) return [];
  return [
    dungeon.value ? { label: "Runs", value: formatInteger(result.clears ?? 0) } : { label: "XP", value: formatDecimal(result.experience) },
    { label: "Ouro", value: formatDecimal(result.gold) },
    // Na expedição cada vitória é um monstro derrotado; um trecho de ondas rende várias.
    { label: dungeon.value ? "Vitórias" : "Abates", value: formatInteger(result.victories) },
    { label: "Derrotas", value: formatInteger(result.defeats + result.draws) },
  ];
});

/** O palco não rola: o campo de batalha só recebe o foco, para leitores de tela e teclado. */
async function focusBattlefield(): Promise<void> {
  await nextTick();
  battlefield.value?.focus({ preventScroll: true });
}

watch([battlefield, () => stage.route.value.hash, trioOpen], async ([field, hash, dialogOpen]) => {
  if (!field || hash !== battlefieldHash || dialogOpen) return;
  await nextTick();
  if (field !== battlefield.value || stage.route.value.hash !== battlefieldHash) return;
  field.focus({ preventScroll: true });
}, { flush: "post" });

const detailsOpen = ref(false);
const detailsSection = ref("party");
watch(detailsOpen, opened => { if (opened) detailsSection.value = "party"; });
watch(() => props.current?.finishedAt, () => { detailsOpen.value = false; });
const stopOpen = ref(false);
const stopping = ref(false);
const stopFailure = ref<string | null>(null);

async function stop(): Promise<void> {
  if (props.current === null) return;
  stopping.value = true;
  stopFailure.value = null;
  try {
    await activities.stop(props.current.id);
    stopOpen.value = false;
  } catch (error) {
    stopFailure.value = describeError(error);
  } finally {
    stopping.value = false;
  }
}

async function refreshFinished(): Promise<void> {
  try {
    await activities.sync();
  } catch (error) {
    failure.value = describeError(error);
  }
}

function clock(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
}
</script>

<template>
  <div>
    <ProfessionActivityPanel v-if="profession && character && current && current.finishedAt === null" :character="character" stage />

    <section v-else-if="!starting && current && current.finishedAt === null" id="campo-de-batalha" ref="battlefield" tabindex="-1"
      class="battlefield" aria-labelledby="activity-current">
      <CombatFrame :backdrop="backdrop">
        <template #default>
          <LiveCombat v-if="current.stopMs === null" :key="current.id"
            :activity-id="current.id" :character="character" :party="party" :location-id="current.locationId" @finished="refreshFinished" />
        </template>

        <template #bar>
          <div class="activity-bar">
            <div class="activity-status hud-card pixel-frame">
              <div class="min-w-0">
                <h2 id="activity-current" class="text-heading leading-tight">{{ locationName(current.locationId) }}</h2>
                <p class="text-sm text-ash">
                  <span>{{ current.stopMs === null ? activeLabel : "Encerrando atividade" }}</span>
                  <span v-if="current.pace">&#32;· {{ paceText[current.pace].name }}</span>
                </p>
              </div>
              <SyncStamp :activity-id="current.id" />
              <dl class="summary" aria-label="Resultado confirmado">
                <div v-for="entry in summary" :key="entry.label">
                  <dt>{{ entry.label }}</dt>
                  <dd :class="{ 'text-gold': entry.label === 'Ouro' }">{{ entry.value }}</dd>
                </div>
              </dl>
              <p v-if="failure" role="alert" class="col-span-full text-ember">{{ failure }}</p>
            </div>
            <div class="combat-actions">
              <button type="button" class="btn btn-secondary pixel-frame" aria-haspopup="dialog" @click="detailsOpen = true">
                <PixelIcon name="book" :size="12" /> Detalhes
              </button>
              <RouterLink :to="replayRoute" class="btn btn-secondary pixel-frame" aria-label="Replay do último combate">
                <PixelIcon name="dualArrow" :size="12" /> Replay
              </RouterLink>
              <button type="button" class="btn btn-danger pixel-frame" aria-label="Parar atividade" @click="stopOpen = true">
                Parar
              </button>
            </div>
          </div>
        </template>
      </CombatFrame>

      <AdaptiveDialog v-model:open="detailsOpen" title="Detalhes e resultado">
        <label class="mb-2 grid gap-1 text-sm text-ash">
          Ver detalhes
          <select v-model="detailsSection" class="field">
            <option value="party">{{ party ? "Formação" : "Personagem" }}</option>
            <option value="result">Resultado confirmado</option>
            <option v-if="$slots['details-bottom']" value="debrief">Balanço da dungeon</option>
          </select>
        </label>
        <div class="drawer-card">
          <template v-if="detailsSection === 'party'">
            <CharacterOverview v-if="character" :character="character" hud />
            <slot name="details-top" />
            <ul v-if="party" :class="dungeon ? 'dungeon-formation border-y border-iron py-2.5' : 'flex flex-wrap gap-x-4 gap-y-1'"
              class="text-sm" aria-label="Formação do trio">
              <li v-for="{ characterId, position } in party" :key="characterId" class="wrap-anywhere">
                <span class="text-ash">{{ positionLabels[position] }}</span>
                <strong :class="dungeon ? 'text-parchment' : 'ml-1'">{{ characterClassName(roster.find(characterId)) ?? "Personagem" }}</strong>
              </li>
            </ul>
            <p v-if="current.pace" class="text-sm text-ash">Ritmo: <strong>{{ paceText[current.pace].name }}</strong>.</p>
            <p class="text-sm text-ash">
              Iniciada em {{ clock(current.startedAt) }}.
              <template v-if="party && current.expiresAt"> Limite em {{ clock(current.expiresAt) }}.</template>
            </p>
            <p class="text-sm text-ash">
              {{ party ? "Uma mudança de build PvE em qualquer integrante encerra a atividade do trio." : "Trocar equipamento ou aplicar pontos também encerra a atividade." }}
            </p>
          </template>
          <template v-if="detailsSection === 'result'">
            <h3 class="font-bold text-ash">{{ party ? "Resultado do trio" : "Resultado confirmado até agora" }}</h3>
            <div>
              <p v-if="dungeon" class="mb-2 text-sm text-ash">Ouro e itens vão para a conta. A dungeon não concede experiência.</p>
              <p v-else-if="party && character" class="mb-2 text-sm text-ash">Ouro e itens são compartilhados. A experiência exibida é de {{ classPresentation[character.classId].name }}.</p>
              <ActivityResultList :result="current.result" :dungeon="dungeon" compact />
            </div>
          </template>
          <slot v-if="detailsSection === 'debrief'" name="details-bottom" />
        </div>
      </AdaptiveDialog>
    </section>

    <div v-else class="free-stage">
      <CampScene :character-id="character?.id" />
      <div class="free-overlay">
        <!-- A moldura não rola: o fundo do `pixel-frame` acompanharia o conteúdo e deixaria o cartão cinza. -->
        <div class="free-card hud-card pixel-frame">
          <div class="free-scroll grid gap-5">
            <slot name="details-top" />
            <div v-if="character" class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <CharacterOverview :character="character" hud />
              <RouterLink :to="{ name: 'expeditions' }" class="font-bold text-gold underline underline-offset-4 hover:text-gold-bright">
                Escolher local
              </RouterLink>
            </div>
            <section v-if="character && restartKind !== 'none'" class="restart-card" aria-labelledby="activity-restart" data-testid="restart-card">
              <h3 id="activity-restart" class="sr-only">Reiniciar</h3>
              <button type="button" class="btn btn-primary pixel-frame w-full justify-center" :disabled="restarting" :aria-busy="restarting ? 'true' : undefined"
                @click="restartNow">
                {{ restarting ? "Reiniciando…" : restartKind === "trio" ? "Reiniciar dungeon" : restartKind === "profession" ? "Reiniciar em Profissões" : "Reiniciar expedição" }}
              </button>
              <p v-if="restartHint" class="mt-1 text-sm text-ash">{{ restartHint }}</p>
              <p v-if="restartNote" role="status" class="mt-1 text-sm text-gold">{{ restartNote }}</p>
              <p v-if="restartFailure" role="alert" class="mt-1 text-ember">{{ restartFailure }}</p>
            </section>

            <section v-if="current?.finishedAt" aria-labelledby="activity-last">
              <component :is="dungeon ? 'h2' : 'h3'" id="activity-last" :class="dungeon ? 'text-title' : 'text-heading'">
                {{ dungeon ? locationName(current.locationId) : "Última atividade" }}
              </component>
              <p class="mt-1 text-ash"><template v-if="!dungeon">{{ activityPlace(current) }}, </template>{{ dungeon ? "Encerrada" : "encerrada" }} em {{ clock(new Date(Date.parse(current.startedAt) + current.processedMs).toISOString()) }}.</p>
              <p v-if="current.pace" class="mt-1 text-ash">Ritmo: {{ paceText[current.pace].name }}.</p>
              <p v-if="current.endReason" class="mt-1 font-bold text-bone">{{ activityEndLabels[current.endReason] }}</p>
              <div class="mt-3">
                <ActivityResultList :result="current.result" :dungeon="dungeon" />
              </div>
              <RouterLink
                v-if="!profession"
                :to="replayRoute"
                class="mt-3 inline-block text-sm font-bold text-gold underline underline-offset-4"
              >
                Ver último combate
              </RouterLink>
              <RouterLink
                v-else
                :to="{ name: 'professions', query: { personagem: current.characterId } }"
                class="mt-3 inline-block text-sm font-bold text-gold underline underline-offset-4"
              >
                Abrir profissões
              </RouterLink>
            </section>

            <button v-if="party && trioAvailable" class="btn btn-secondary pixel-frame justify-self-start" type="button"
              aria-haspopup="dialog" @click="trioOpen = true">{{ dungeon ? "Repetir dungeon" : "Entrar na dungeon" }}</button>

            <section v-if="character" aria-labelledby="activity-start">
              <button v-if="restartKind !== 'none'" type="button" class="btn btn-secondary pixel-frame" :aria-expanded="formOpen"
                :aria-controls="formId" @click="formOpen = !formOpen">
                Alterar configuração
                <span aria-hidden="true">{{ formOpen ? "▴" : "▾" }}</span>
              </button>
              <!-- `v-show`: o formulário segue montado e carrega as localidades usadas pela dica do reinício. -->
              <div v-show="restartKind === 'none' || formOpen" :id="formId" :class="{ 'mt-3': restartKind !== 'none' }">
                <h3 id="activity-start" class="text-heading">{{ party ? "Expedição solo" : current?.finishedAt && !profession ? "Reiniciar atividade" : "Iniciar atividade" }}</h3>
                <ActivityStartForm
                  v-model:starting="starting"
                  :character="character"
                  :restart="Boolean(current?.finishedAt && !party && !profession)"
                  @started="focusBattlefield"
                />
              </div>
            </section>
            <slot name="details-bottom" />
          </div>
        </div>
      </div>
    </div>

    <LocationDialog v-model:open="trioOpen" :location-id="dungeon ? current?.locationId ?? null : null"
      default-dungeon :previous="previous" />
    <AdaptiveDialog
      v-model:open="stopOpen"
      title="Parar a atividade?"
      :description="party ? 'O servidor liquida o período até agora e libera os três integrantes.' : 'O servidor liquida o período até agora e libera o personagem.'"
    >
      <ul class="grid list-disc gap-1.5 pl-5">
        <li>Recompensas de encontros concluídos ficam com você.</li>
        <li>Um encontro em andamento é encerrado sem recompensa.</li>
        <li>Poções reservadas e não usadas voltam ao inventário.</li>
      </ul>
      <p v-if="stopFailure" role="alert" class="mt-4 text-ember">{{ stopFailure }}</p>
      <template #footer>
        <button type="button" class="btn btn-secondary pixel-frame" @click="stopOpen = false">Continuar atividade</button>
        <button type="button" class="btn btn-danger pixel-frame" :disabled="stopping" @click="stop">
          {{ stopping ? "Parando…" : "Parar atividade" }}
        </button>
      </template>
    </AdaptiveDialog>
  </div>
</template>

<style scoped>
.battlefield { position: absolute; inset: 0; }
.battlefield:focus { outline: none; }
.activity-bar {
  display: grid;
  width: min(100%, 30rem);
  align-items: end;
  gap: .375rem;
}
.activity-status {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: .25rem .75rem;
  padding: .375rem .75rem;
}
.activity-status h2 { font-size: 1.25rem; }
.combat-actions {
  display: flex;
  gap: .375rem;
}
.combat-actions .btn { flex: 1 1 auto; gap: .375rem; padding-inline: .625rem; }
.summary { display: none; }
.summary > div { display: flex; flex-direction: column; line-height: 1.2; }
.summary dt { color: var(--color-ash); font-size: .8125rem; }
.summary dd { font-weight: 700; }
@media (width >= 48rem) {
  .activity-bar {
    display: flex;
    justify-content: space-between;
    width: 100%;
  }
  .activity-status { width: min(17.5rem, 37%); }
  .summary {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: .25rem .5rem;
    padding-block: .375rem .125rem;
    border-top: 1px solid var(--color-iron);
    overflow-wrap: anywhere;
  }
  .combat-actions .btn { min-height: 3.5rem; padding-inline: .75rem; }
}
@media (width >= 86rem) {
  .combat-actions .btn { padding-inline: 1.125rem; }
}
.drawer-card { display: grid; gap: .75rem; container-type: inline-size; }
.dungeon-formation { display: grid; gap: .375rem 1rem; }
.dungeon-formation li { display: grid; grid-template-columns: 8rem minmax(0, 1fr); column-gap: .5rem; }
@container (min-width: 27rem) {
  .dungeon-formation { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .dungeon-formation li { grid-template-columns: minmax(0, 1fr); }
}

/* Herói livre ou atividade encerrada: o acampamento ao fundo e um cartão rolável por cima. */
.free-stage { position: absolute; inset: 0; }
.free-overlay {
  position: absolute;
  z-index: 3;
  inset: var(--camp-label-bottom, var(--hud-top-h)) 0 var(--dock-h);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 0.5rem;
  overflow-y: auto;
  overscroll-behavior: contain;
  pointer-events: none;
}
.free-card {
  display: flex;
  flex-direction: column;
  width: min(100%, 36rem);
  margin-top: auto;
  max-height: 100%;
  pointer-events: auto;
}
.free-scroll {
  min-height: 0;
  margin: 2px;
  padding: calc(1rem - 2px);
  overflow-y: auto;
  overscroll-behavior: contain;
}
@media (width >= 64rem) {
  .free-overlay { justify-content: flex-start; align-items: stretch; padding: 0.75rem 1rem 1rem; }
  .free-card { align-self: flex-end; margin-top: 0; max-height: 100%; }
}
</style>
