<script setup lang="ts">
import { characterSlots } from "@medieval-rpg/contracts";
import { computed, ref } from "vue";
import { runningLabel } from "../activity";
import { ApiRequestError, describeError } from "../api/client";
import { useRestart } from "../composables/restart";
import { showNotice } from "../composables/hudNotice";
import { classPresentation } from "../content/labels";
import { createIntentKeys, outcomeUnknown } from "../equipment";
import { questRewardMessage } from "../quests";
import { useStage } from "../stage";
import { useActivitiesStore } from "../stores/activities";
import { useDropsStore } from "../stores/drops";
import { useInventoryStore } from "../stores/inventory";
import { useQuestsStore } from "../stores/quests";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";
import ClassSigil from "./ClassSigil.vue";
import GoldAmount from "./GoldAmount.vue";
import PixelIcon from "./PixelIcon.vue";

/** Faixa superior do HUD: retratos do elenco (troca o foco do palco) e ouro, drops e conta. */
defineProps<{ dropsOpen: boolean }>();
const emit = defineEmits<{ drops: []; menu: [] }>();
const stage = useStage();
const roster = useRosterStore();
const activities = useActivitiesStore();
const inventory = useInventoryStore();
const drops = useDropsStore();
const ui = useUiStore();
const restart = useRestart();
const quests = useQuestsStore();
const questIntents = createIntentKeys();
const claiming = ref(false);

const heroes = computed(() => characterSlots.flatMap((slot) => {
  const character = roster.bySlot.get(slot);
  return character === undefined ? [] : [character];
}));
const canRecruit = computed(() => roster.characters !== null && heroes.value.length < characterSlots.length);

/** Heróis que o palco mostra agora: o da expedição ou do replay, ou todos os integrantes da dungeon. */
const focused = computed(() => {
  const route = stage.route.value;
  if (route.name === "expedition" || route.name === "replay") return new Set([String(route.params.id)]);
  if (route.name === "dungeon" || route.name === "dungeon-replay") {
    const activityId = route.params.activityId;
    const entry = [...activities.byCharacter.values()].find(({ id }) => id === activityId);
    return new Set(entry?.party?.map(({ characterId }) => characterId) ?? []);
  }
  return new Set<string>();
});

function nameOf(character: (typeof heroes.value)[number]): string {
  return classPresentation[character.classId].name;
}

/** Texto visível e nome acessível da ação do retrato de um herói livre. */
function restartLabel(character: (typeof heroes.value)[number]): string {
  const kind = restart.kindOf(character.id);
  const name = nameOf(character);
  if (kind === "trio") return `Reiniciar dungeon do trio (${name})`;
  if (kind === "solo") return `Reiniciar expedição de ${name}`;
  if (kind === "profession") return `Reiniciar profissão de ${name}: abrir Profissões`;
  return `Iniciar: abrir o palco de ${name}`;
}

/** Um clique: repete a última atividade do herói livre. Profissão e "sem atividade" só levam à tela certa. */
async function restartHero(character: (typeof heroes.value)[number]): Promise<void> {
  const result = await restart.restartAndGo(character.id);
  if (!result.ok) {
    if (result.message !== null) showNotice(`${nameOf(character)}: ${result.message}`, "error");
    return;
  }
  if (result.kind === "trio") showNotice(`Trio de volta à dungeon.${result.note ? ` ${result.note}` : ""}`);
  else if (result.kind === "solo") showNotice(`${nameOf(character)}: expedição reiniciada.${result.note ? ` ${result.note}` : ""}`);
}

/** Missão atual da cadeia: com recompensa pronta o clique resgata; senão abre o Diário de missões. */
const quest = computed(() => quests.current);
const questReady = computed(() => quest.value?.state === "claimable");

async function questAction(): Promise<void> {
  const current = quest.value;
  if (current === null || claiming.value) return;
  if (current.state !== "claimable") {
    ui.questsOpen = true;
    return;
  }
  const intent = `claim:${current.id}`;
  claiming.value = true;
  try {
    const result = await quests.claim(current.id, questIntents.get(intent));
    questIntents.settle(intent);
    showNotice(questRewardMessage(result));
  } catch (error) {
    showNotice(describeError(error), "error");
    if (!outcomeUnknown(error)) questIntents.settle(intent);
    // O estado mudou no servidor (outra aba, por exemplo): nada foi pago agora; relê a cadeia.
    if (error instanceof ApiRequestError && error.status === 409) await quests.load().catch(() => undefined);
  } finally {
    claiming.value = false;
  }
}

function ratio(value: number, max: number): string {
  return `${max <= 0 ? 0 : Math.round(Math.min(1, Math.max(0, value / max)) * 100)}%`;
}

function describe(character: (typeof heroes.value)[number]): string {
  const { secondaryStats: stats } = character.attributes;
  const activity = activities.byCharacter.get(character.id);
  const state = activity && activity.finishedAt === null ? runningLabel(activity) : "Livre";
  return `${classPresentation[character.classId].name}, nível ${character.level}. Vida ${character.resources.hp} de ${stats.maxHp}, `
    + `mana ${character.resources.mp} de ${stats.maxMp}. ${state}.`;
}
</script>

<template>
  <header class="hud-top">
    <div class="hud-left">
      <RouterLink :to="{ name: 'home' }" class="hud-camp hud-card pixel-frame" aria-label="Início do jogo" title="Fogueira">
        <PixelIcon name="keep" />
      </RouterLink>
      <div v-for="character in heroes" :key="character.id" class="hero-slot">
        <RouterLink :to="{ name: 'expedition', params: { id: character.id } }"
          class="hero-chip hud-card pixel-frame" :aria-label="describe(character)"
          :aria-current="focused.has(character.id) ? 'true' : undefined">
          <ClassSigil :class-id="character.classId" size="xs" />
          <span class="level" aria-hidden="true">{{ character.level }}</span>
          <span class="chip-meta" aria-hidden="true">
            <span class="chip-name">{{ classPresentation[character.classId].name }} <small>Nv. {{ character.level }}</small></span>
            <span class="mini-bar hp"><i :style="{ width: ratio(character.resources.hp, character.attributes.secondaryStats.maxHp) }" /></span>
            <span class="mini-bar mp"><i :style="{ width: ratio(character.resources.mp, character.attributes.secondaryStats.maxMp) }" /></span>
          </span>
          <span v-if="activities.byCharacter.get(character.id)?.finishedAt === null" class="busy" aria-hidden="true" />
        </RouterLink>
        <button v-if="restart.isFree(character.id)" type="button" class="restart-tab hud-card pixel-frame"
          :aria-label="restartLabel(character)" :disabled="restart.pending.value.has(character.id)"
          :aria-busy="restart.pending.value.has(character.id) ? 'true' : undefined" data-testid="restart-hero"
          @click="restartHero(character)">
          <span aria-hidden="true">{{ restart.pending.value.has(character.id) ? "…" : restart.kindOf(character.id) === "none" ? "Iniciar" : "Reiniciar" }}</span>
        </button>
      </div>
      <button v-if="canRecruit" type="button" class="hero-chip add hud-card pixel-frame" aria-label="Recrutar herói" aria-haspopup="dialog"
        @click="ui.openRecruit()">
        <PixelIcon name="plus" />
        <span class="chip-add-label">Recrutar</span>
      </button>
    </div>

    <div class="hud-right">
      <button v-if="quest" type="button" class="quest-tab hud-card pixel-frame" :class="{ ready: questReady }" data-testid="hud-quest"
        :aria-label="questReady ? `Missão pronta: ${quest.title}. Receber recompensa` : `Missão: ${quest.title}. Abrir diário de missões`"
        :aria-haspopup="questReady ? undefined : 'dialog'" :disabled="claiming" @click="questAction">
        <PixelIcon :name="questReady ? 'check' : 'book'" aria-hidden="true" />
        <span aria-hidden="true">{{ claiming ? "…" : questReady ? "Receber" : "Missão" }}</span>
        <span v-if="questReady" class="tab-dot" aria-hidden="true" />
      </button>
      <GoldAmount class="hud-gold hud-card pixel-frame" :amount="inventory.inventory?.gold ?? null" />
      <button type="button" class="drops-shortcut hud-btn hud-card pixel-frame" aria-label="Ver drops" aria-haspopup="dialog"
        :aria-expanded="dropsOpen" @click="emit('drops')">
        <PixelIcon name="chest" />
        <span class="drops-label">Drops</span>
        <span v-if="drops.hasUnread" class="tab-dot" aria-hidden="true" />
      </button>
      <button type="button" class="account-toggle hud-btn hud-card pixel-frame" aria-label="Conta" aria-haspopup="dialog" @click="emit('menu')">
        <PixelIcon name="more" />
      </button>
    </div>
  </header>
</template>

<style scoped>
.hud-top {
  position: absolute;
  z-index: 40;
  inset: 0 0 auto;
  display: flex;
  min-height: var(--hud-top-h);
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
  padding: calc(0.375rem + env(safe-area-inset-top, 0px)) 0.5rem 0;
  pointer-events: none;
}

.hud-top > * {
  pointer-events: auto;
}

.hud-left,
.hud-right {
  display: flex;
  min-width: 0;
  align-items: flex-start;
  gap: 0.375rem;
}

.hud-right {
  position: relative;
}

.hero-slot {
  position: relative;
}

/* Reiniciar fica sob o retrato. Em retrato, a missão também usa a segunda linha. */
.restart-tab,
.quest-tab {
  position: absolute;
  top: 3.5rem;
  display: inline-flex;
  min-height: 2.75rem;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  padding: 0 0.125rem;
  color: var(--color-gold-bright);
  font-size: 0.6875rem;
  font-weight: 800;
  white-space: nowrap;
  cursor: pointer;
}

.restart-tab {
  left: 0;
  width: 100%;
  min-width: 3rem;
}

.quest-tab {
  right: 0;
  min-width: 2.75rem;
  padding-inline: 0.5rem;
  color: var(--color-bone);
}

.quest-tab.ready {
  --frame-line: var(--color-gold-bright);
  --frame-width: 2px;
  color: var(--color-gold-bright);
}

.restart-tab:hover,
.quest-tab:hover {
  --frame-line: var(--color-gold);
}

.restart-tab:disabled,
.quest-tab:disabled {
  cursor: progress;
  opacity: 0.7;
}

.hud-camp {
  display: none;
  min-width: 2.75rem;
  min-height: 2.75rem;
  place-items: center;
  color: var(--color-gold);
}

.hud-camp:hover {
  color: var(--color-gold-bright);
}

/* Retrato compacto: sigilo, nível e duas barras finas; o rótulo acessível traz os números. */
.hero-chip {
  position: relative;
  display: grid;
  width: 3rem;
  min-height: 3.25rem;
  justify-items: center;
  align-content: start;
  gap: 0.1875rem;
  padding: 0.1875rem;
  color: var(--color-bone);
}

.hero-chip:hover {
  --frame-line: var(--color-gold);
}

.hero-chip[aria-current] {
  --frame-line: var(--color-gold-bright);
  --frame-width: 2px;
  --frame-fill: rgb(35 41 47 / 0.95);
}

.level {
  position: absolute;
  top: 0.0625rem;
  right: 0.0625rem;
  min-width: 1rem;
  padding: 0 0.125rem;
  background: var(--color-ink);
  color: var(--color-gold-bright);
  font-size: 0.6875rem;
  font-weight: 800;
  line-height: 1rem;
  text-align: center;
}

.busy {
  position: absolute;
  top: 0.1875rem;
  left: 0.1875rem;
  width: 0.5rem;
  height: 0.5rem;
  background: var(--color-moss);
}

.chip-meta {
  display: grid;
  width: 100%;
  gap: 0.1875rem;
}

.chip-name {
  display: none;
}

.mini-bar {
  display: block;
  height: 0.25rem;
  background: var(--color-ink);
  border: 1px solid var(--color-iron);
}

.mini-bar i {
  display: block;
  height: 100%;
}

.mini-bar.hp i { background: var(--color-blood); }
.mini-bar.mp i { background: var(--color-lapis); }

.hero-chip.add {
  place-items: center;
  align-content: center;
  color: var(--color-gold);
}

.chip-add-label {
  display: none;
}

.hud-gold {
  min-height: 2.75rem;
  align-items: center;
  padding: 0 0.5rem;
  font-size: 0.9375rem;
}

.hud-btn {
  position: relative;
  display: inline-flex;
  min-width: 2.75rem;
  min-height: 2.75rem;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  padding: 0 0.5rem;
  color: var(--color-bone);
  font-weight: 700;
  cursor: pointer;
}

.hud-btn:hover {
  --frame-line: var(--color-gold);
}

.drops-label,
.account-toggle {
  display: none;
}

.tab-dot {
  position: absolute;
  top: 0.25rem;
  right: 0.25rem;
  width: 0.625rem;
  height: 0.625rem;
  background: var(--color-gold-bright);
}

@media (width >= 48rem) {
  .hud-top {
    padding: 0.75rem 1rem 0;
  }

  .hud-left,
  .hud-right {
    gap: 0.5rem;
  }

  .hud-camp {
    display: grid;
  }

  .quest-tab {
    position: relative;
    top: auto;
  }

  .account-toggle {
    display: inline-flex;
  }
}

@media (width >= 64rem) {
  .hero-chip {
    width: min(11rem, 14vw);
    min-height: 3.5rem;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    justify-items: stretch;
    gap: 0.5rem;
    padding: 0.25rem 0.5rem 0.25rem 0.25rem;
  }

  .level {
    display: none;
  }

  .chip-name {
    display: block;
    overflow: hidden;
    font-weight: 700;
    line-height: 1.1;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chip-name small {
    color: var(--color-ash);
    font-size: 0.75rem;
  }

  .busy {
    top: 0.3125rem;
    right: 0.3125rem;
    left: auto;
  }

  .hero-chip.add {
    width: auto;
    grid-template-columns: auto auto;
    justify-content: center;
    padding-inline: 0.875rem;
  }

  .chip-add-label {
    display: inline;
    font-weight: 700;
  }

  .drops-label {
    display: inline;
  }
}
</style>
