<script setup lang="ts">
import { type Activity, type Character, type LiveActivityScene, liveActivityScene, type ReplayCombatant } from "@medieval-rpg/contracts";
import { computed, onMounted, onUnmounted, ref, shallowRef, useId, watch } from "vue";
import { describeError, request } from "../api/client";
import { useSimplifiedCombat } from "../composables/simplifiedCombat";
import { characterClassName, classPresentation, monsterNames } from "../content/labels";
import { equippedBy } from "../equipment";
import { useFieldMap } from "../field/registry";
import { liveMapLocation } from "../field/selection";
import { wavePresence, waveStatus } from "../field/waves";
import { type BattleTimeline, frameAt } from "../replay/timeline";
import { useActivitiesStore } from "../stores/activities";
import { useDropsStore } from "../stores/drops";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";
import { useSessionStore } from "../stores/session";
import FieldStill from "./FieldStill.vue";
import ReplayStage from "./ReplayStage.vue";

const props = defineProps<{ activityId: string; character?: Character | undefined; party?: Activity["party"]; locationId?: string | null | undefined }>();
const emit = defineEmits<{ finished: [] }>();
const session = useSessionStore();
const activities = useActivitiesStore();
const inventory = useInventoryStore();
const drops = useDropsStore();
const roster = useRosterStore();
const simplified = useSimplifiedCombat();
const scene = shallowRef<LiveActivityScene | null>(null);
const error = ref("");
const playbackMs = ref(0);
let timer: ReturnType<typeof setTimeout> | undefined;
let controller: AbortController | null = null;
const fresh = ref(false);
let queuedScene: LiveActivityScene | null = null;
let presentedEncounter: number | undefined;
let watchCurrent = false;
let observed: string | null = null;
let lastSettlementAt = Date.now();
let settling = false;
let settlementPending = false;
/** Abates do trecho já refletidos no resumo da atividade. */
let settledKills = 0;
let settledEncounter: number | undefined;

function loadConfirmedDrops(next: LiveActivityScene, signal: AbortSignal): void {
  // Num trecho de ondas cada abate já rende ouro e itens: a queda também pede a liquidação.
  const kills = next.phase === "combat" && next.encounter.waves
    ? next.encounter.events.filter(({ kind }) => kind === "knockout").length : 0;
  const key = next.phase === "combat" ? `combat:${next.encounter.encounterIndex}:${next.encounter.completed === true}:${kills}`
    : `${next.phase}:${next.phase === "finished" ? "" : next.stage?.index ?? ""}`;
  const terminal = next.phase === "finished" || (next.phase === "combat" && next.encounter.completed === true);
  if (key !== observed && (observed !== null || terminal)) settlementPending = true;
  observed = key;
  const now = Date.now();
  if (now - lastSettlementAt >= 12_000) settlementPending = true;
  // Observação pode pular ondas curtas. A liquidação cobre o intervalo inteiro
  // no servidor, com uma requisição em andamento e cadência limitada.
  if (!settlementPending || settling || (next.phase !== "finished" && now - lastSettlementAt < 2_500)) return;
  settling = true;
  settlementPending = false;
  lastSettlementAt = now;
  const token = session.token;
  const previousDropId = drops.entries[0]?.id;
  const rewarded = kills > settledKills || (next.phase === "combat" && next.encounter.encounterIndex !== settledEncounter);
  void drops.load(props.activityId, signal).then((updated) => {
    const current = updated && token !== null && token === session.token;
    if (current && kills > 0 && rewarded) {
      settledKills = kills;
      settledEncounter = next.phase === "combat" ? next.encounter.encounterIndex : undefined;
      // XP, ouro e abates do resumo acompanham o que a cena já mostrou.
      void activities.refreshOpen(props.activityId, signal).catch(() => undefined);
    }
    if (current && (previousDropId !== drops.entries[0]?.id || (kills > 0 && rewarded))) {
      void inventory.load().catch(() => undefined);
    }
    if (!updated) settlementPending = true;
  }).finally(() => { settling = false; });
}

function present(next: LiveActivityScene): void {
  const current = scene.value;
  if (!simplified.value && current?.phase === "combat" && current.encounter.completed
    && current.encounter.encounterIndex !== presentedEncounter
    && (next.phase !== "combat" || next.encounter.encounterIndex !== current.encounter.encounterIndex)) {
    queuedScene = next;
    return;
  }
  if (next.phase !== "combat" || current?.phase !== "combat" || next.encounter.encounterIndex !== current.encounter.encounterIndex) {
    playbackMs.value = 0;
  }
  queuedScene = null;
  scene.value = next;
  if (next.phase === "finished") emit("finished");
}

function afterEncounter(): void {
  presentedEncounter = encounter.value?.encounterIndex;
  if (queuedScene) present(queuedScene);
}

async function refresh(signal: AbortSignal): Promise<void> {
  let delay = 500;
  try {
    const current = scene.value;
    const watching = watchCurrent && !simplified.value && !props.party?.length && current?.phase === "combat"
      && !current.encounter.completed ? `?watchingEncounter=${current.encounter.encounterIndex}` : "";
    const next = await request(`/activities/${props.activityId}/scene${watching}`, liveActivityScene, { token: session.token, signal });
    if (signal.aborted) return;
    fresh.value = true;
    watchCurrent = true;
    error.value = "";
    loadConfirmedDrops(next, signal);
    present(next);
    if (next.phase === "finished") return;
    if (next.phase !== "combat") delay = Math.max(150, Math.min(1200, next.remainingMs + 25));
  } catch (cause) {
    if (signal.aborted) return;
    error.value = describeError(cause);
    delay = 4000;
  }
  timer = setTimeout(() => void refresh(signal), delay);
}

function visibility(): void {
  clearTimeout(timer);
  controller?.abort();
  fresh.value = false;
  watchCurrent = false;
  if (!document.hidden) {
    controller = new AbortController();
    void refresh(controller.signal);
  }
}
onMounted(() => {
  document.addEventListener("visibilitychange", visibility);
  visibility();
});
onUnmounted(() => {
  controller?.abort();
  clearTimeout(timer);
  document.removeEventListener("visibilitychange", visibility);
});

const encounter = computed(() => scene.value?.phase === "combat" ? scene.value.encounter : null);
watch(simplified, (enabled) => {
  if (enabled && queuedScene) present(queuedScene);
});
const presence = computed(() => encounter.value?.waves ? wavePresence(encounter.value.waves) : undefined);
/** Onda e inimigos no instante que a cena mostra; no modo simplificado, no estado atual. */
const waves = computed(() => {
  const current = encounter.value;
  return current?.waves ? waveStatus(current.waves, current.events, simplified.value ? current.durationMs : playbackMs.value) : null;
});
const onFieldLabel = computed(() => {
  const count = waves.value?.onField.length ?? 0;
  return count === 0 ? "Campo limpo" : count === 1 ? "1 inimigo em campo" : `${count} inimigos em campo`;
});
/** Num trecho de ondas a lista de PV traz o herói e quem está de pé; os caídos viram uma contagem. */
const listed = computed(() => {
  const fighters = encounter.value?.combatants ?? [];
  const standing = waves.value;
  return standing ? fighters.filter(({ id, side }) => side === "player" || standing.onField.includes(id)) : fighters;
});
const dungeonStage = computed(() => {
  const current = scene.value;
  return current && current.phase !== "finished" ? current.stage : undefined;
});
const stageLabel = computed(() => {
  const stage = dungeonStage.value;
  if (stage === undefined) return null;
  const room = `Sala ${stage.index + 1} de ${stage.total}`;
  return stage.index + 1 === stage.total ? `${room} · Chefe` : room;
});
const stance = computed(() => {
  const phase = scene.value?.phase;
  return !phase || phase === "finished" ? "waiting" : phase;
});
const title = computed(() => {
  if (encounter.value?.dungeonCleared && (simplified.value || playbackMs.value >= encounter.value.durationMs)) return "Dungeon concluída";
  if (waves.value) return `Onda ${Math.max(1, waves.value.wave)} de ${waves.value.total}`;
  if (encounter.value && props.party) return "Combate em trio";
  if (encounter.value) return monsterNames[encounter.value.monsterId] ?? encounter.value.monsterId;
  if (scene.value?.phase === "recovering") return "Recuperando forças";
  if (scene.value?.phase === "searching") return "Procurando inimigos";
  if (scene.value?.phase === "finished") return "Atividade encerrada";
  return "Entrando no campo";
});
const timeline = computed<BattleTimeline>(() => {
  if (encounter.value) {
    // Atividades anteriores ao registro visual podem usar o inventário enquanto estão em andamento.
    return { ...encounter.value, combatants: encounter.value.combatants.map((fighter) =>
      fighter.side === "player" && fighter.equipmentAppearance === undefined
        ? { ...fighter, equipmentAppearance: [...equippedBy(inventory.inventory, fighter.id).values()] } : fighter) };
  }
  if (props.party) {
    const combatants = props.party.flatMap(({ characterId, position }): ReplayCombatant[] => {
      const member = roster.find(characterId);
      if (member === undefined) return [];
      return [{
        id: member.id, side: "player", position, classId: member.classId, monsterId: null, level: member.level,
        ...member.resources, maxHp: member.attributes.secondaryStats.maxHp, maxMp: member.attributes.secondaryStats.maxMp,
        equipmentAppearance: [...equippedBy(inventory.inventory, member.id).values()],
      }];
    });
    return { durationMs: 0, events: [], combatants };
  }
  const hero = props.character;
  if (hero === undefined) return { durationMs: 0, events: [], combatants: [] };
  const equipped = [...equippedBy(inventory.inventory, hero.id).values()];
  const phase = scene.value;
  const appearance = phase?.phase === "searching" || phase?.phase === "recovering" ? phase.equipmentAppearance : undefined;
  return { durationMs: 0, events: [], combatants: [{
    id: hero.id, side: "player", classId: hero.classId, monsterId: null, level: hero.level,
    ...hero.resources, maxHp: hero.attributes.secondaryStats.maxHp, maxMp: hero.attributes.secondaryStats.maxMp,
    equipmentAppearance: appearance ?? equipped,
  }] };
});
/** Formato do último combate visto: uma dungeon anterior, sem ondas, fica no campo fixo também entre as salas. */
const encounterWaves = ref<boolean>();
watch(encounter, (next) => { if (next) encounterWaves.value = !!next.waves; });
const { map: fieldMap, pending: fieldPending } = useFieldMap(() => liveMapLocation(props.locationId, !!props.party, encounterWaves.value));
const statsOpen = ref(false);
const statsId = useId();
const frame = computed(() => frameAt(timeline.value, simplified.value ? timeline.value.durationMs : playbackMs.value));

function nameOf(id: string): string {
  const fighter = timeline.value.combatants.find((entry) => entry.id === id);
  return fighter ? fighterName(fighter) : id;
}

function fighterName(fighter: ReplayCombatant): string {
  if (fighter.monsterId) return monsterNames[fighter.monsterId] ?? fighter.monsterId;
  return characterClassName(roster.find(fighter.id)) ?? (fighter.classId ? classPresentation[fighter.classId].name : "Personagem");
}
</script>

<template>
  <figure class="battle" aria-label="Campo de batalha" :data-phase="stance">
    <div v-if="fieldPending" class="field-wait" aria-hidden="true" />
    <ReplayStage v-else-if="!simplified" :key="fieldMap?.id ?? 'fixed'" :replay="timeline" :name-of="nameOf" :speed="1"
      :playing="fresh && !error && stance !== 'waiting'" :scene-key="encounter ? String(encounter.encounterIndex) : stance" :stance="stance"
      :location-id="locationId" :map="fieldMap" :presence="presence" :room="dungeonStage?.index" @progress="playbackMs = $event"
      @end="afterEncounter" />
    <FieldStill v-else-if="fieldMap" :map="fieldMap" :room="party ? dungeonStage?.index : undefined" />
    <figcaption class="battle-hud hud-card pixel-frame">
      <div class="battle-title min-w-0">
        <p class="text-sm text-ash">{{ stageLabel ?? (encounter ? `Encontro ${encounter.encounterIndex + 1}` : party ? "Trio" : characterClassName(character)) }}</p>
        <h2 class="font-display text-heading leading-tight text-parchment">{{ title }}</h2>
        <p v-if="waves" class="battle-count text-sm text-bone">{{ onFieldLabel }}</p>
      </div>
      <button v-if="encounter && !simplified" type="button" class="health-toggle" :aria-expanded="statsOpen"
        :aria-controls="statsId" aria-label="PV dos combatentes" @click="statsOpen = !statsOpen">
        PV <span aria-hidden="true">{{ statsOpen ? "−" : "+" }}</span>
      </button>
      <label class="battle-simple">
        <input v-model="simplified" type="checkbox" class="size-4 accent-[var(--color-gold)]">
        <span><span class="sr-only md:not-sr-only">Modo </span>simplificado</span>
      </label>
      <p v-if="encounter" v-show="simplified || statsOpen" :id="statsId" class="battle-stats">
        <span v-for="fighter in listed" :key="fighter.id">
          {{ fighterName(fighter) }}
          <strong>{{ frame.combatants.get(fighter.id)?.hp }} / {{ fighter.maxHp }} PV</strong>
        </span>
        <span v-if="waves?.fallen.length" class="text-ash">Inimigos caídos<strong>{{ waves.fallen.length }}</strong></span>
      </p>
      <p v-if="error" role="status" class="battle-error text-sm text-ember">{{ error }} Reconectando…</p>
    </figcaption>
  </figure>
</template>

<style scoped>
.battle { display: contents; }
.battle-hud {
  grid-area: 1 / 1;
  justify-self: start;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0 .625rem;
  max-width: 100%;
  max-height: 100%;
  overflow-y: auto;
  padding: .375rem .75rem;
}
.battle-title { line-height: 1.1; }
.battle-simple, .health-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2.75rem;
  gap: .375rem;
  cursor: pointer;
  font-size: .875rem;
}
.health-toggle {
  min-width: 2.75rem;
  color: var(--color-gold-bright);
  font-weight: 700;
  border-inline: 1px solid var(--color-iron);
  padding-inline: .5rem;
}
.battle-simple { grid-column: 3; }
.battle-stats, .battle-error { grid-column: 1 / -1; }
.battle-stats {
  display: grid;
  gap: .375rem;
  margin-top: .375rem;
  padding-block: .5rem .25rem;
  border-top: 1px solid var(--color-iron);
  font-size: .875rem;
}
.battle-stats > span { display: flex; justify-content: space-between; gap: .5rem; }
.battle-stats strong { color: var(--color-parchment); white-space: nowrap; }
@media (width < 48rem) {
  .battle-hud { width: min(100%, 30rem); justify-self: center; gap: 0 .375rem; padding-inline: .5rem; }
  .battle-title h2 { font-size: 1.125rem; }
  .battle-simple { font-size: .8125rem; }
  .battle-simple > span::first-letter { text-transform: uppercase; }
}
</style>
