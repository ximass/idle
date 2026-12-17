<script setup lang="ts">
import { type Activity, type Character, type LiveActivityScene, liveActivityScene, type ReplayCombatant } from "@medieval-rpg/contracts";
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import { describeError, request } from "../api/client";
import { useSimplifiedCombat } from "../composables/simplifiedCombat";
import { characterClassName, classPresentation, monsterNames } from "../content/labels";
import { equippedBy } from "../equipment";
import { battlefieldOf, battlefieldTextures } from "../replay/sprites";
import { type BattleTimeline, frameAt } from "../replay/timeline";
import { useDropsStore } from "../stores/drops";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";
import { useSessionStore } from "../stores/session";
import ReplayStage from "./ReplayStage.vue";

const props = defineProps<{ activityId: string; character?: Character | undefined; party?: Activity["party"]; locationId?: string | null | undefined }>();
const emit = defineEmits<{ finished: [] }>();
const session = useSessionStore();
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
let observed: string | null = null;
let lastSettlementAt = Date.now();
let settling = false;
let settlementPending = false;

function loadConfirmedDrops(next: LiveActivityScene, signal: AbortSignal): void {
  const key = next.phase === "combat" ? `combat:${next.encounter.encounterIndex}:${next.encounter.completed === true}`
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
  void drops.load(props.activityId, signal).then((updated) => {
    if (updated && token !== null && token === session.token && previousDropId !== drops.entries[0]?.id) {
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
    const next = await request(`/activities/${props.activityId}/scene`, liveActivityScene, { token: session.token, signal });
    if (signal.aborted) return;
    fresh.value = true;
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
const stageLabel = computed(() => {
  const current = scene.value;
  const stage = current && current.phase !== "finished" ? current.stage : undefined;
  if (stage === undefined) return null;
  return stage.index + 1 === stage.total ? `Chefe · etapa ${stage.total} de ${stage.total}` : `Etapa ${stage.index + 1} de ${stage.total}`;
});
const stance = computed(() => {
  const phase = scene.value?.phase;
  return !phase || phase === "finished" ? "waiting" : phase;
});
const title = computed(() => {
  if (encounter.value?.dungeonCleared && (simplified.value || playbackMs.value >= encounter.value.durationMs)) return "Dungeon concluída";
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
/** Sem o canvas (modo simplificado), a caixa da cena mostra só o cenário. */
const field = computed(() => `url("${battlefieldTextures[battlefieldOf(props.locationId, timeline.value.combatants.map(({ monsterId }) => monsterId))]}")`);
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
    <div class="battle-frame scene-fit" :style="simplified ? { backgroundImage: field } : undefined">
      <ReplayStage v-if="!simplified" :replay="timeline" :name-of="nameOf" :speed="1" :playing="fresh && !error && stance !== 'waiting'"
        :scene-key="encounter ? String(encounter.encounterIndex) : stance" :stance="stance" :location-id="locationId"
        @progress="playbackMs = $event" @end="afterEncounter" />
    </div>
    <figcaption class="battle-hud hud-card pixel-frame">
      <div class="battle-title min-w-0">
        <p class="text-sm text-ash">{{ stageLabel ?? (encounter ? `Encontro ${encounter.encounterIndex + 1}` : party ? "Trio" : characterClassName(character)) }}</p>
        <h2 class="font-display text-heading leading-tight text-parchment">{{ title }}</h2>
      </div>
      <label class="battle-simple inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ash">
        <input v-model="simplified" type="checkbox" class="accent-[var(--color-gold)]">
        Modo simplificado
      </label>
      <p v-if="encounter" class="battle-stats">
        <span v-for="fighter in encounter.combatants" :key="fighter.id">
          {{ fighterName(fighter) }}
          <strong>{{ frame.combatants.get(fighter.id)?.hp }} / {{ fighter.maxHp }} PV</strong>
        </span>
      </p>
      <p v-if="error" role="status" class="battle-error text-sm text-ember">{{ error }} Reconectando…</p>
    </figcaption>
  </figure>
</template>

<style scoped>
/* O figure só agrupa: a caixa da cena e o HUD participam direto do layout do palco. */
.battle { display: contents; }
.battle-frame {
  margin: 0;
  overflow: hidden;
  background: var(--color-slate) center / cover;
  border: 1px solid var(--color-iron);
}
.battle-hud {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0 .75rem;
  margin: .375rem .75rem 0;
  padding: .125rem .75rem .5rem;
}
.battle-simple { font-size: .8125rem; }
.battle-stats, .battle-error { grid-column: 1 / -1; }
.battle-stats { display: flex; flex-wrap: wrap; gap: 0 .85rem; font-size: .875rem; }
.battle-stats strong { margin-left: .25rem; color: var(--color-parchment); white-space: nowrap; }

@media (width >= 64rem) {
  .battle-hud {
    position: absolute;
    z-index: 4;
    top: .75rem;
    left: .75rem;
    width: min(24rem, 44%);
    margin: 0;
    padding: .5rem .85rem;
  }
}
</style>
