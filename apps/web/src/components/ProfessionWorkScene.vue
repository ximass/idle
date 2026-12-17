<script setup lang="ts">
import type { Activity, Character } from "@medieval-rpg/contracts";
import { computed, watch } from "vue";
import { gatheringCycleEndsAt, scheduledStopAt } from "../activity";
import alchemy from "../assets/professions/alchemy.png";
import blacksmithing from "../assets/professions/blacksmithing.png";
import carpentry from "../assets/professions/carpentry.png";
import herbalism from "../assets/professions/herbalism.png";
import jewelcrafting from "../assets/professions/jewelcrafting.png";
import mining from "../assets/professions/mine.png";
import tailoring from "../assets/professions/tailoring.png";
import woodcutting from "../assets/professions/woodcutting.png";
import { classPresentation } from "../content/labels";
import { professionPresentation, recipeName } from "../content/professions";
import { equippedBy } from "../equipment";
import { formatInteger, formatShortDuration } from "../format";
import { useInventoryStore } from "../stores/inventory";
import { useProfessionsStore } from "../stores/professions";
import ProfessionWorkRig from "./ProfessionWorkRig.vue";

const emit = defineEmits<{ backdrop: [url: string | null] }>();
const props = defineProps<{ activity: Activity; character: Character; nowMs: number; gathering: boolean; stage?: boolean }>();
const inventory = useInventoryStore();
const professions = useProfessionsStore();
const info = computed(() => props.activity.profession ?? null);
const craft = computed(() => info.value?.kind === "crafting" ? info.value : null);
const collection = computed(() => info.value?.kind === "gathering" ? info.value : null);
const activeRecipe = computed(() => {
  const queue = craft.value;
  if (!queue) return null;
  let done = queue.completedUnits;
  for (const entry of queue.queue) {
    if (done < entry.quantity) return entry.recipeId;
    done -= entry.quantity;
  }
  return null;
});
watch(activeRecipe, (recipe) => {
  if (recipe && professions.catalog === null) void professions.loadCatalog().catch(() => undefined);
}, { immediate: true });
const job = computed(() => collection.value?.professionId
  ?? professions.catalog?.recipes.find(({ id }) => id === activeRecipe.value)?.professionId ?? null);
const presentation = computed(() => job.value ? professionPresentation[job.value] : null);
const stages = { mining, woodcutting, herbalism, blacksmithing, carpentry, tailoring, jewelcrafting, alchemy } as const;
const gatheringPlace = { mining: "Mina", woodcutting: "Área de corte", herbalism: "Horto" } as const;
const art = computed(() => job.value ? stages[job.value] : null);
const background = computed(() => art.value ? `url(${art.value})` : "none");
// O palco usa a mesma pintura, escurecida, para preencher a sobra ao redor da cena.
watch(art, (url) => emit("backdrop", url), { immediate: true });
const sceneTitle = computed(() => props.gathering
  ? (job.value === "mining" || job.value === "woodcutting" || job.value === "herbalism") ? gatheringPlace[job.value] : "Frente de coleta"
  : "Oficina");
const mineral = computed(() => collection.value?.nodeId.includes("silver") ? "silver"
  : collection.value?.nodeId.includes("iron") ? "iron" : "copper");
const worn = computed(() => [...equippedBy(inventory.inventory, props.character.id).values()]
  .filter(({ slot }) => slot !== "main-hand" && slot !== "off-hand"));
const cycleLeft = computed(() => {
  if (!collection.value) return null;
  const endsAt = scheduledStopAt(props.activity) ?? gatheringCycleEndsAt(props.activity, props.nowMs);
  return endsAt === null ? null : Math.max(0, endsAt - props.nowMs);
});
const moving = computed(() => {
  const { expiresAt, stopMs } = props.activity;
  if (!info.value || (expiresAt && Date.parse(expiresAt) <= props.nowMs)) return false;
  if (stopMs !== null) return props.gathering && cycleLeft.value !== null && cycleLeft.value > 0;
  return props.gathering || activeRecipe.value !== null;
});
</script>

<template>
  <figure class="work-scene pixel-frame" :class="{ 'scene-fit': stage }" aria-label="Cena da profissão"
    :data-job="job ?? 'workshop'" :style="{ '--work-art': background }">
    <div class="scene-label">
      <p class="scene-kicker">{{ sceneTitle }}</p>
      <p class="scene-title">{{ presentation?.name ?? (gathering ? "Coleta" : "Bancada de fabricação") }}</p>
      <p class="scene-detail">
        {{ classPresentation[character.classId].name }}<template v-if="activeRecipe"> · {{ recipeName(activeRecipe) }}</template>
      </p>
    </div>
    <div class="tableau">
      <ProfessionWorkRig :key="job ?? 'unknown'" :job="job" :mineral="mineral" :working="moving"
        :class-id="character.classId" :equipment="worn" />
    </div>
    <figcaption class="scene-hud">
      <template v-if="craft">
        <div class="hud-line"><span>Produção confirmada</span><strong>{{ formatInteger(craft.completedUnits) }} / {{ formatInteger(craft.units) }}</strong></div>
        <div class="bar" role="meter" aria-label="Unidades concluídas da fila" :aria-valuenow="craft.completedUnits"
          :aria-valuemin="0" :aria-valuemax="craft.units">
          <div class="fill" :style="{ width: `${Math.min(100, craft.completedUnits / craft.units * 100)}%` }" />
        </div>
      </template>
      <div v-else-if="collection" class="hud-line">
        <span><strong>{{ formatInteger(collection.completedCycles) }}</strong> ciclos registrados</span>
        <span v-if="cycleLeft !== null && cycleLeft > 0">Ciclo atual: ~{{ formatShortDuration(cycleLeft) }}</span>
        <span v-else>Aguardando confirmação</span>
      </div>
      <p v-else>Progresso indisponível</p>
    </figcaption>
  </figure>
</template>

<style scoped>
.work-scene {
  container-type: inline-size;
  isolation: isolate;
  display: grid;
  grid-template-rows: 1fr auto;
  align-items: start;
  margin: 0;
  --frame-line: #756547;
  --frame-fill: linear-gradient(165deg, #151714bf, #15171425 42%, transparent 65%), var(--work-art) center 57% / cover #1c201b;
  image-rendering: pixelated;
}
.scene-label { z-index: 3; position: relative; padding: .65rem clamp(.7rem, 2.4cqw, 1.2rem); max-width: 100%; line-height: 1.17; text-shadow: 0 1px 3px #151510; }
.scene-kicker { color: var(--color-gold-bright); font-weight: 800; font-size: .72rem; letter-spacing: .12em; text-transform: uppercase; }
.scene-title { color: var(--color-parchment); font-size: clamp(1.3rem, 4.2cqw, 2.35rem); font-weight: 800; }
.scene-detail { color: var(--color-bone); font-size: .85rem; overflow-wrap: anywhere; }
.tableau { position: absolute; z-index: 2; inset: 0 0 2.5rem; pointer-events: none; }
/* Em painel (Profissões): altura própria. No palco: caixa 16:9 que acompanha a tela. */
.work-scene:not(.scene-fit) { position: relative; min-height: clamp(13.75rem, 28vw, 20rem); }
.work-scene.scene-fit { min-height: 13.75rem; aspect-ratio: auto; }
@media (width >= 48rem) { .scene-fit .tableau :deep(.rig) { scale: 1.3; } }
@media (width >= 64rem) {
  .work-scene.scene-fit { min-height: 0; aspect-ratio: 16 / 9; }
  .scene-fit .tableau :deep(.rig) { scale: 1.9; }
}
.scene-hud {
  z-index: 3; display: grid; min-height: 2.45rem; align-content: center; gap: .25rem; position: relative;
  padding: .35rem .72rem; background: #151911ed; border-top: 1px solid #71624d;
  color: var(--color-bone); font-size: .82rem;
}
.hud-line { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .15rem .5rem; }
.hud-line strong { color: var(--color-gold-bright); }
.bar { height: .35rem; background: var(--color-slate); border: 1px solid var(--color-iron); }
.fill { height: 100%; background: var(--color-moss); }
</style>
