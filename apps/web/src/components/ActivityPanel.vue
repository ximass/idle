<script setup lang="ts">
import type { Activity, Character } from "@medieval-rpg/contracts";
import { computed, nextTick, ref, watch } from "vue";
import { activityEndLabels, activityPlace, battlefieldHash, isProfessionActivity, positionLabels, savedFormation } from "../activity";
import { formatDecimal, formatInteger } from "../format";
import { describeError } from "../api/client";
import { battlefieldFor, battlefieldTextures } from "../replay/sprites";
import { useStage } from "../stage";
import { characterClassName, classPresentation, isDungeon, itemPresentation, locationName } from "../content/labels";
import LocationDialog from "../dialogs/LocationDialog.vue";
import { useRestart } from "../composables/restart";
import { useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";
import ActivityResultList from "./ActivityResultList.vue";
import ActivityStartForm from "./ActivityStartForm.vue";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import CampScene from "./CampScene.vue";
import CharacterOverview from "./CharacterOverview.vue";
import LiveCombat from "./LiveCombat.vue";
import ProfessionActivityPanel from "./ProfessionActivityPanel.vue";
import StageFrame from "./StageFrame.vue";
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
  if (restartKind.value === "trio") return `Os três heróis voltam a ${locationName(props.current?.locationId ?? null)}, na mesma formação.`;
  if (restartKind.value === "profession") return "Abre as Profissões com este personagem selecionado; nada começa sozinho.";
  const preview = restart.soloPreview(id);
  if (preview === null) return "";
  const potions = preview.reserved.map(({ itemId, quantity }) => `${quantity} × ${itemPresentation(itemId).name}`);
  return `${locationName(preview.locationId)}${potions.length ? `, reservando ${potions.join(", ")}` : ", sem poções reservadas"}.`;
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
    { label: "Vitórias", value: formatInteger(result.victories) },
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
      <StageFrame :backdrop="backdrop" drawer-label="Detalhes e resultado">
        <template #scene>
          <LiveCombat v-if="current.stopMs === null" :key="current.id"
            :activity-id="current.id" :character="character" :party="party" :location-id="current.locationId" @finished="refreshFinished" />
        </template>

        <template #bar>
          <div class="activity-bar hud-card pixel-frame">
            <CharacterOverview v-if="character" :character="character" hud />
            <div class="min-w-0">
              <h2 id="activity-current" class="text-heading leading-tight">{{ locationName(current.locationId) }}</h2>
              <p class="text-sm text-ash">{{ current.stopMs === null ? activeLabel : "Encerrando atividade" }}</p>
            </div>
            <dl class="summary" aria-label="Resultado confirmado">
              <div v-for="entry in summary" :key="entry.label">
                <dt>{{ entry.label }}</dt>
                <dd :class="{ 'text-gold': entry.label === 'Ouro' }">{{ entry.value }}</dd>
              </div>
            </dl>
            <p v-if="failure" role="alert" class="w-full text-ember">{{ failure }}</p>
            <div class="flex flex-wrap gap-2">
              <RouterLink :to="replayRoute" class="btn btn-secondary pixel-frame">Ver último combate</RouterLink>
              <SyncStamp />
              <button type="button" class="btn btn-danger pixel-frame" @click="stopOpen = true">Parar atividade</button>
            </div>
          </div>
        </template>

        <template #drawer>
          <div class="drawer-card hud-card pixel-frame">
            <slot name="details-top" />
            <ul v-if="party" :class="dungeon ? 'dungeon-formation border-y border-iron py-2.5' : 'flex flex-wrap gap-x-4 gap-y-1'"
              class="text-sm" aria-label="Formação do trio">
              <li v-for="{ characterId, position } in party" :key="characterId" class="wrap-anywhere">
                <span class="text-ash">{{ positionLabels[position] }}</span>
                <strong :class="dungeon ? 'text-parchment' : 'ml-1'">{{ characterClassName(roster.find(characterId)) ?? "Personagem" }}</strong>
              </li>
            </ul>
            <p class="text-sm text-ash">
              Iniciada em {{ clock(current.startedAt) }}.
              <template v-if="party && current.expiresAt"> Limite em {{ clock(current.expiresAt) }}.</template>
            </p>
            <component :is="dungeon ? 'h3' : 'h3'" class="font-bold text-ash">{{ party ? "Resultado do trio" : "Resultado confirmado até agora" }}</component>
            <div>
              <p v-if="dungeon" class="mb-2 text-sm text-ash">Ouro e itens vão para a conta. A dungeon não concede experiência.</p>
              <p v-else-if="party && character" class="mb-2 text-sm text-ash">Ouro e itens são compartilhados. A experiência exibida é de {{ classPresentation[character.classId].name }}.</p>
              <ActivityResultList :result="current.result" :dungeon="dungeon" />
            </div>
            <p class="text-sm text-ash">
              {{ party ? "Uma mudança de build PvE em qualquer integrante encerra a atividade do trio." : "Trocar equipamento ou aplicar pontos também encerra a atividade." }}
            </p>
            <slot name="details-bottom" />
          </div>
        </template>
      </StageFrame>
    </section>

    <div v-else class="free-stage">
      <CampScene :character-id="character?.id" />
      <div class="free-overlay">
        <div class="free-card hud-card pixel-frame grid gap-5">
          <slot name="details-top" />
          <div v-if="character" class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <CharacterOverview :character="character" hud />
            <RouterLink :to="{ name: 'expeditions' }" class="font-bold text-gold underline underline-offset-4 hover:text-gold-bright">
              Escolher local
            </RouterLink>
          </div>
          <section v-if="current?.finishedAt" aria-labelledby="activity-last">
            <component :is="dungeon ? 'h2' : 'h3'" id="activity-last" :class="dungeon ? 'text-title' : 'text-heading'">
              {{ dungeon ? locationName(current.locationId) : "Última atividade" }}
            </component>
            <p class="mt-1 text-ash"><template v-if="!dungeon">{{ activityPlace(current) }}, </template>{{ dungeon ? "Encerrada" : "encerrada" }} em {{ clock(new Date(Date.parse(current.startedAt) + current.processedMs).toISOString()) }}.</p>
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

          <section v-if="character" aria-labelledby="activity-start">
            <h3 id="activity-start" class="text-heading">{{ party ? "Expedição solo" : current?.finishedAt && !profession ? "Reiniciar atividade" : "Iniciar atividade" }}</h3>
            <ActivityStartForm
              v-model:starting="starting"
              :character="character"
              :restart="Boolean(current?.finishedAt && !party && !profession)"
              @started="focusBattlefield"
            />
          </section>
          <slot name="details-bottom" />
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
.activity-bar .btn { padding-inline: 0.875rem; }
.activity-bar {
  display: flex;
  width: min(100%, 64rem);
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  padding: 0.625rem 0.875rem;
}
.summary { display: flex; flex-wrap: wrap; gap: 0.25rem 1rem; }
.summary > div { display: flex; flex-direction: column; line-height: 1.15; }
.summary dt { color: var(--color-ash); font-size: 0.75rem; }
.summary dd { font-weight: 700; }
/* Em telas médias o resumo sai da faixa para a ação caber numa linha; o detalhe segue na gaveta. */
@media (64rem <= width < 80rem) { .summary { display: none; } }
.drawer-card { display: grid; gap: 0.75rem; padding: 0.875rem; container-type: inline-size; }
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
  width: min(100%, 36rem);
  margin-top: auto;
  max-height: 100%;
  padding: 1rem;
  overflow-y: auto;
  overscroll-behavior: contain;
  pointer-events: auto;
}
@media (width >= 64rem) {
  .free-overlay { justify-content: flex-start; align-items: stretch; padding: 0.75rem 1rem 1rem; }
  .free-card { align-self: flex-end; margin-top: 0; max-height: 100%; }
}
</style>
