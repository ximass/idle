<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { runningLabel } from "../activity";
import { campBackground, useCamp } from "../composables/camp";
import { equippedBy } from "../equipment";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";
import CharacterSprite from "./CharacterSprite.vue";

/**
 * Cenário do Acampamento em tela cheia: atrás do HUD, com os heróis e a fogueira. Sem `characterId`, mostra a equipe
 * (a atividade em foco ou quem está livre); com ele, apenas aquele herói à beira da fogueira.
 */
const props = defineProps<{ characterId?: string | undefined }>();
const inventory = useInventoryStore();
const roster = useRosterStore();
const camp = useCamp();
const { members, away, free, focus } = camp;

const solo = computed(() => props.characterId === undefined ? null : members.value.find(({ character }) => character.id === props.characterId) ?? null);
const foreground = computed(() => props.characterId === undefined ? camp.foreground.value : solo.value ? [solo.value] : []);
const field = computed(() => props.characterId === undefined && focus.value !== undefined);
const background = computed(() => props.characterId === undefined ? camp.background.value : campBackground);

/**
 * Publica no contêiner do palco a borda inferior do título (`--camp-label-bottom`, em px): os cartões sobrepostos usam
 * esse valor como topo e rolam por dentro, para nunca cobrir o título em telas baixas ou estreitas.
 */
const root = ref<HTMLElement | null>(null);
const label = ref<HTMLElement | null>(null);
let observer: ResizeObserver | undefined;
function publishLabelBottom(): void {
  const host = root.value?.parentElement;
  const box = label.value;
  if (!host || !box) return;
  host.style.setProperty("--camp-label-bottom", `${Math.ceil(box.getBoundingClientRect().bottom - host.getBoundingClientRect().top)}px`);
}
onMounted(() => {
  publishLabelBottom();
  if (typeof ResizeObserver === "undefined" || !root.value?.parentElement || !label.value) return;
  observer = new ResizeObserver(publishLabelBottom);
  observer.observe(label.value);
  observer.observe(root.value.parentElement);
});
onBeforeUnmount(() => {
  observer?.disconnect();
  root.value?.parentElement?.style.removeProperty("--camp-label-bottom");
});
const sceneTitle = computed(() => props.characterId === undefined ? camp.sceneTitle.value : "À beira da fogueira");
</script>

<template>
  <div ref="root" class="camp">
    <h2 id="home-team-title" class="sr-only">Sua equipe agora</h2>
    <div class="scenery" :class="{ field }" :style="{ '--camp-background': 'url(' + background + ')' }" />
    <div ref="label" class="stage-label">
      <p class="eyebrow">{{ props.characterId === undefined && focus?.activity ? runningLabel(focus.activity) : "Acampamento" }}</p>
      <h3 class="stage-name">{{ sceneTitle }}</h3>
      <template v-if="props.characterId === undefined">
        <p v-if="members.length" class="text-sm text-bone">
          {{ away.length }} em atividade · {{ free }} {{ free === 1 ? "livre" : "livres" }}
        </p>
        <p v-else-if="roster.characters !== null" class="text-sm text-bone">Recrute seu primeiro herói para partir em aventura.</p>
      </template>
    </div>
    <div class="scene-actors" aria-hidden="true">
      <div v-for="{ character } in foreground" :key="character.id" class="actor">
        <CharacterSprite :class-id="character.classId"
          :equipment="[...equippedBy(inventory.inventory, character.id).values()]" label="" />
      </div>
    </div>
    <div v-if="!field" class="campfire" aria-hidden="true">
      <i /><b />
      <span v-for="ember in 5" :key="ember" class="camp-ember" :style="{ '--ember': ember }" />
    </div>
  </div>
</template>

<style scoped>
.camp { position: absolute; inset: 0; overflow: hidden; isolation: isolate; }
.scenery {
  position: absolute;
  inset: 0;
  z-index: -1;
  background: linear-gradient(145deg, #0b0d16d0 0%, #0b0d1668 48%, #0b0d1636 75%), var(--camp-background) center 64% / cover no-repeat;
  image-rendering: pixelated;
}
.scenery.field { background-position: center, center 62%; }
.stage-label {
  position: absolute;
  z-index: 2;
  /* Abaixo das ações penduradas no HUD (Reiniciar e Missão). */
  top: calc(var(--hud-top-h) + 2.75rem);
  left: 0;
  width: fit-content;
  max-width: 100%;
  padding: 0.5rem clamp(0.9rem, 3vw, 1.75rem);
  text-shadow: 1px 2px 4px #101217;
}
.eyebrow { color: var(--color-gold-bright); letter-spacing: 0.1em; text-transform: uppercase; font-size: 0.74rem; font-weight: 800; }
.stage-name { font-size: clamp(1.65rem, 5vw, 3.1rem); line-height: 1; margin-block: 0.15rem 0.3rem; overflow-wrap: anywhere; }
.scene-actors {
  --s: 0.8;
  position: absolute;
  z-index: 1;
  inset: calc(var(--hud-top-h) + 9rem) 0 auto;
  display: flex;
  justify-content: center;
  align-items: end;
  gap: 0.25rem;
}
.actor { position: relative; width: calc(160px * var(--s)); height: calc(128px * var(--s) * 0.8); }
.actor :deep(.sprite) { position: absolute; bottom: 0; left: 50%; translate: -50% 0; transform-origin: bottom center; scale: var(--s); filter: drop-shadow(0 4px 4px #0d0c0bdd); }
.campfire { position: absolute; inset: calc(var(--hud-top-h) + 10.5rem) auto auto calc(50% + 6rem); z-index: 2; width: 2.25rem; height: 2rem; translate: -50% 0; background: radial-gradient(ellipse, #e0a34158 0%, transparent 70%); }
.campfire i, .campfire b { position: absolute; inset: auto 25% 12%; display: block; height: 1.55rem; background: #ed9c42; clip-path: polygon(0 60%, 23% 60%, 23% 28%, 46% 28%, 46% 0, 68% 0, 68% 42%, 100% 42%, 100% 84%, 77% 84%, 77% 100%, 23% 100%, 23% 84%, 0 84%); }
.campfire b { height: 0.9rem; inset-inline: 34%; background: #ffe5a0; }
.campfire i { animation: flame-breathe 1.7s steps(4, end) infinite alternate; transform-origin: bottom; }
.campfire b { animation: flame-breathe 1.05s steps(3, end) infinite alternate-reverse; transform-origin: bottom; }
.camp-ember {
  position: absolute;
  left: calc(30% + var(--ember) * 8%);
  bottom: 0.75rem;
  width: 2px;
  height: 2px;
  background: #ffca76;
  animation: ember-rise calc(1.7s + var(--ember) * 0.21s) steps(13, end) infinite;
  animation-delay: calc(var(--ember) * -0.48s);
}
@keyframes flame-breathe { from { transform: scaleY(0.86); } to { transform: scaleY(1.12); } }
@keyframes ember-rise {
  from { opacity: 0; transform: translate(0, 0); }
  18% { opacity: 0.78; }
  to { opacity: 0; transform: translate(calc((var(--ember) - 2) * 5px), -2.3rem); }
}
@media (prefers-reduced-motion: reduce) {
  .campfire i, .campfire b { animation: none; }
  .camp-ember { display: none; }
}
@media (width >= 48rem) {
  .scene-actors { --s: 1.15; top: auto; bottom: calc(var(--dock-h) + 2.5rem); }
  .campfire { scale: 1.6; top: auto; bottom: calc(var(--dock-h) + 2.5rem); left: calc(50% + 9rem); }
}
@media (width >= 80rem) {
  .scene-actors { --s: 1.5; }
  .campfire { scale: 2; left: calc(50% + 12rem); }
}
</style>
