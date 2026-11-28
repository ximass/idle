<script setup lang="ts">
import { type EncounterReplay, encounterReplay } from "@medieval-rpg/contracts";
import { computed, onMounted, ref, watch } from "vue";
import { ApiRequestError, describeError, request } from "../api/client";
import PixelIcon from "../components/PixelIcon.vue";
import ReplayStage from "../components/ReplayStage.vue";
import { classPresentation, monsterNames } from "../content/labels";
import { formatDuration } from "../format";
import { frameAt, type ReplaySpeed, replaySpeeds } from "../replay/timeline";
import { useRosterStore } from "../stores/roster";
import { useSessionStore } from "../stores/session";

const props = defineProps<{ id: string; activityId: string }>();
const session = useSessionStore();
const roster = useRosterStore();

const simplifiedKey = "medieval-rpg.replay-simplified";
function readSimplified(): boolean {
  try {
    return localStorage.getItem(simplifiedKey) === "1";
  } catch {
    return false;
  }
}

const replay = ref<EncounterReplay | null>(null);
const failure = ref<string | null>(null);
const empty = ref(false);
const simplified = ref(readSimplified());
const playing = ref(false);
const speed = ref<ReplaySpeed>(1);
const atMs = ref(0);
const ended = ref(false);
const stage = ref<InstanceType<typeof ReplayStage> | null>(null);

watch(simplified, (value) => {
  try {
    localStorage.setItem(simplifiedKey, value ? "1" : "0");
  } catch {
    // Preferência apenas desta visita.
  }
  playing.value = false;
});

onMounted(async () => {
  try {
    replay.value = await request(`/activities/${props.activityId}/replay`, encounterReplay, { token: session.token });
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) empty.value = true;
    else failure.value = describeError(error);
  }
});

const character = computed(() => roster.find(props.id));
const outcomeText = computed(() => {
  const outcome = replay.value?.outcome;
  if (outcome === "victory") return "Vitória";
  if (outcome === "defeat") return "Derrota";
  return "Empate no tempo limite";
});
const monster = computed(() => monsterNames[replay.value?.monsterId ?? ""] ?? replay.value?.monsterId ?? "");
const finalFrame = computed(() => (replay.value === null ? null : frameAt(replay.value, replay.value.durationMs)));

function nameOf(id: string): string {
  const combatant = replay.value?.combatants.find((entry) => entry.id === id);
  if (combatant?.side === "player") return character.value?.name ?? (combatant.classId ? classPresentation[combatant.classId].name : "Personagem");
  return monster.value;
}

const log = computed(() => (replay.value?.events ?? []).map((event, index) => {
  const time = `${(event.atMs / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
  let text: string;
  if (event.kind === "knockout") text = `${nameOf(event.combatantId)} caiu.`;
  else if (event.kind === "heal") text = `${nameOf(event.sourceId)} curou ${event.amount} de vida.`;
  else if (!event.hit) text = `${nameOf(event.sourceId)} errou o ataque.`;
  else text = `${nameOf(event.sourceId)} causou ${event.damage} de dano${event.critical ? " crítico" : ""}${event.blocked ? ", com bloqueio" : ""}.`;
  return { key: index, time, text };
}));

function toggle(): void {
  if (ended.value) {
    ended.value = false;
    atMs.value = 0;
  }
  playing.value = !playing.value;
}

function skip(): void {
  if (replay.value === null) return;
  playing.value = false;
  stage.value?.seek(replay.value.durationMs);
  atMs.value = replay.value.durationMs;
  ended.value = true;
}

function onEnd(): void {
  playing.value = false;
  ended.value = true;
}
</script>

<template>
  <div class="mx-auto max-w-3xl">
    <RouterLink
      :to="{ name: 'character', params: { id: props.id } }"
      class="inline-flex min-h-11 items-center gap-1 font-bold text-ash hover:text-bone"
    >
      <PixelIcon name="back" />
      {{ character?.name ?? "Personagem" }}
    </RouterLink>

    <p v-if="failure" role="alert" class="mt-4 text-ember">{{ failure }}</p>
    <div v-else-if="empty" class="mt-4">
      <h2 class="text-heading">Nenhum combate concluído ainda</h2>
      <p class="mt-2 text-ash">O último encontro aparece aqui depois que o servidor liquidar o primeiro trecho da atividade.</p>
    </div>
    <p v-else-if="replay === null" class="mt-4 text-ash">Carregando o combate…</p>

    <template v-else>
      <header class="mt-3">
        <h2 class="text-title">{{ character?.name ?? "Personagem" }} contra {{ monster }}</h2>
        <p class="text-ash">
          Encontro {{ replay.encounterIndex + 1 }}, aos {{ formatDuration(replay.startedAtMs) }} de atividade.
          Duração de {{ (replay.durationMs / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) }} s.
        </p>
      </header>

      <div class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <label class="inline-flex min-h-11 cursor-pointer items-center gap-2 font-bold">
          <input v-model="simplified" type="checkbox" class="size-5 accent-[var(--color-gold)]">
          Modo simplificado
        </label>
        <template v-if="!simplified">
          <button type="button" class="btn btn-primary pixel-frame" @click="toggle">
            {{ playing ? "Pausar" : ended ? "Repetir" : atMs > 0 ? "Continuar" : "Reproduzir" }}
          </button>
          <div role="radiogroup" aria-label="Velocidade" class="flex gap-1">
            <label v-for="option in replaySpeeds" :key="option" class="speed" :class="{ active: speed === option }">
              <input v-model="speed" class="sr-only" type="radio" name="replay-speed" :value="option">
              {{ option }}x
            </label>
          </div>
          <button type="button" class="btn btn-secondary pixel-frame" :disabled="ended" @click="skip">Ir ao resultado</button>
        </template>
      </div>

      <div v-if="!simplified" class="mt-4">
        <ReplayStage
          ref="stage"
          :replay="replay"
          :speed="speed"
          :playing="playing"
          @progress="atMs = $event"
          @end="onEnd"
        />
        <div class="mt-1 h-1 bg-iron" aria-hidden="true">
          <div class="h-full bg-gold" :style="{ width: `${(atMs / Math.max(1, replay.durationMs)) * 100}%` }" />
        </div>
      </div>

      <section v-if="simplified || ended" class="mt-5" aria-labelledby="replay-result" aria-live="polite">
        <h3 id="replay-result" class="text-heading">{{ outcomeText }}</h3>
        <ul v-if="finalFrame" class="mt-2 grid gap-1 text-sm">
          <li v-for="combatant in replay.combatants" :key="combatant.id">
            {{ nameOf(combatant.id) }}: {{ finalFrame.combatants.get(combatant.id)?.hp ?? 0 }} / {{ combatant.maxHp }} de vida
          </li>
        </ul>
      </section>

      <section v-if="simplified" class="mt-5" aria-labelledby="replay-log">
        <h3 id="replay-log" class="text-heading">Eventos</h3>
        <ol class="mt-2 divide-y divide-iron border-y border-iron text-sm">
          <li v-for="entry in log" :key="entry.key" class="flex gap-3 py-1.5">
            <span class="w-14 shrink-0 text-ash">{{ entry.time }}</span>
            <span class="min-w-0">{{ entry.text }}</span>
          </li>
        </ol>
      </section>
    </template>
  </div>
</template>

<style scoped>
.speed {
  display: inline-grid;
  min-width: 2.75rem;
  min-height: 2.75rem;
  place-items: center;
  border: 1px solid var(--color-iron-strong);
  color: var(--color-ash);
  font-weight: 700;
  cursor: pointer;
}

.speed.active {
  border-color: var(--color-gold);
  background: var(--color-slate);
  color: var(--color-parchment);
}

.speed:has(:focus-visible) {
  outline: 2px solid var(--color-gold-bright);
  outline-offset: 2px;
}
</style>
