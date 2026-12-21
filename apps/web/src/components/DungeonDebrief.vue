<script setup lang="ts">
import { type Activity, type DungeonDebrief, dungeonDebrief } from "@medieval-rpg/contracts";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { positionLabels } from "../activity";
import { request } from "../api/client";
import { classPresentation, itemPresentation, rarityPresentation } from "../content/labels";
import { formatDecimal } from "../format";
import { useRosterStore } from "../stores/roster";
import { useSessionStore } from "../stores/session";
import ItemArtIcon from "./ItemArtIcon.vue";

const props = defineProps<{ activity: Activity }>();
const roster = useRosterStore();
const session = useSessionStore();
const report = ref<DungeonDebrief | null>(null);
const failed = ref(false);
const retry = ref(0);
let lastRequestedMs: number | undefined;
let ticker: ReturnType<typeof setInterval> | undefined;
const rarityOrder = ["legendary", "epic", "rare", "uncommon", "common"] as const;
const topDrop = computed(() => (props.activity.result.equipmentDrops ?? [])
  .filter(({ rarity }) => rarity !== null)
  .toSorted((a, b) => rarityOrder.indexOf(a.rarity ?? "common") - rarityOrder.indexOf(b.rarity ?? "common")
    || a.definitionId.localeCompare(b.definitionId))[0]);
const incompleteRarity = computed(() => (props.activity.result.equipmentDrops ?? []).some(({ rarity }) => rarity === null));
const stateLabel = { victory: "Chefe derrotado", defeat: "Derrota", draw: "Empate" } as const;

// O combate pode sincronizar a cada onda; o balanço não precisa de um replay a cada atualização da cena.
onMounted(() => {
  ticker = setInterval(() => {
    if (!props.activity.finishedAt && lastRequestedMs !== props.activity.processedMs) retry.value++;
  }, 30_000);
});
onUnmounted(() => clearInterval(ticker));

watch([() => props.activity.id, () => props.activity.finishedAt, retry],
  async ([id], previous, onCleanup) => {
    if (id !== previous?.[0]) report.value = null;
    failed.value = false;
    lastRequestedMs = props.activity.processedMs;
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    try {
      report.value = await request(`/activities/${encodeURIComponent(id)}/dungeon-debrief`, dungeonDebrief, {
        token: session.token, signal: controller.signal,
      });
    } catch {
      if (!controller.signal.aborted) failed.value = true;
    }
  }, { immediate: true });
</script>

<template>
  <section class="debrief pixel-frame my-4 grid gap-3 p-4" aria-labelledby="dungeon-debrief-title">
    <div>
      <p class="text-xs font-bold uppercase tracking-widest text-gold">{{ activity.finishedAt ? "Atividade encerrada" : "Último resultado confirmado" }}</p>
      <h2 id="dungeon-debrief-title" class="text-heading">Balanço da dungeon</h2>
    </div>
    <p v-if="failed" role="status" class="text-sm text-ash">
      Não foi possível atualizar o balanço.
      <button type="button" class="min-h-11 font-bold text-gold underline underline-offset-4" @click="retry++">Tentar de novo</button>
    </p>
    <p v-else-if="!report" role="status" class="text-sm text-ash">Carregando o balanço…</p>
    <template v-if="report">
      <dl class="debrief-stats grid grid-cols-2 gap-2 text-sm">
        <div>
          <dt>Etapa mais alta na atividade</dt>
          <dd v-if="report.furthestStage !== null">
            {{ report.progressComplete ? "" : "Pelo menos " }}{{ report.furthestStage }} de {{ report.totalStages }}
          </dd>
          <dd v-else>{{ report.progressComplete ? "Nenhuma etapa confirmada" : "Sem registro" }}</dd>
        </div>
        <div>
          <dt>Última tentativa concluída</dt>
          <dd v-if="report.lastRun">{{ stateLabel[report.lastRun.outcome] }} · etapa {{ report.lastRun.stage }}</dd>
          <dd v-else>{{ activity.finishedAt ? "Sem registro completo" : "Ainda não confirmada" }}</dd>
        </div>
        <div>
          <dt>Poções usadas / reservadas no início</dt>
          <dd v-if="report.potions">{{ formatDecimal(report.potions.used) }} / {{ formatDecimal(report.potions.reserved) }}</dd>
          <dd v-else>Sem registro</dd>
        </div>
        <div>
          <dt>{{ incompleteRarity ? "Equipamento mais raro entre os identificados" : "Equipamento mais raro na atividade" }}</dt>
          <dd v-if="topDrop && topDrop.rarity" class="flex min-w-0 items-center gap-1.5">
            <ItemArtIcon :definition-id="topDrop.definitionId" :fallback="itemPresentation(topDrop.definitionId).icon" :size="12" />
            <span :class="rarityPresentation[topDrop.rarity].className">
              {{ itemPresentation(topDrop.definitionId).name }} · {{ rarityPresentation[topDrop.rarity].name }}
            </span>
          </dd>
          <dd v-else>{{ activity.result.equipmentGrants.length ? "Raridade indisponível" : "Nenhum equipamento" }}</dd>
        </div>
      </dl>
      <div class="rounded-sm border border-iron bg-ink p-3">
        <h3 class="font-bold text-parchment">Primeira queda aliada</h3>
        <p v-if="report.firstFall" class="mt-1 text-sm text-ash">
          {{ report.firstFall.scope === "last-run" ? "Na última tentativa concluída" : "No último encontro registrado" }}
          <template v-if="report.firstFall.stage !== null"> · etapa {{ report.firstFall.stage }}</template>
        </p>
        <p v-if="report.firstFall?.characters.length === 0" class="text-sm">Nenhuma queda aliada nesse recorte.</p>
        <p v-else-if="!report.firstFall" class="mt-1 text-sm text-ash">Ainda não há registro suficiente para identificar quem caiu primeiro.</p>
        <template v-else>
          <p v-if="report.firstFall.characters.length > 1" class="text-sm">Queda simultânea:</p>
          <ul class="mt-1 flex flex-wrap gap-2" aria-label="Primeiros heróis a cair">
            <li v-for="{ id, classId, position } in report.firstFall.characters" :key="id" class="text-sm">
              <strong>{{ classId ? classPresentation[classId].name : "Herói" }}</strong>
              <span v-if="position" class="text-ash"> · {{ positionLabels[position] }}</span>
            </li>
          </ul>
          <p class="mt-2 text-sm text-ash">
            Antes de repetir, confira a posição e a build PvE desse herói. A ordem das quedas não identifica sozinha a causa da derrota.
          </p>
          <div v-if="activity.finishedAt" class="mt-1 flex flex-wrap gap-x-3 gap-y-1">
            <RouterLink v-for="{ id, classId } in report.firstFall.characters.filter(({ id }) => roster.find(id))" :key="id"
              :to="{ name: 'character', params: { id }, query: { aba: 'habilidades' } }"
              class="inline-flex min-h-11 items-center font-bold text-gold underline underline-offset-4">
              {{ classId ? `Revisar build de ${classPresentation[classId].name}` : "Revisar build do herói" }}
            </RouterLink>
          </div>
        </template>
      </div>
    </template>
  </section>
</template>

<style scoped>
.debrief {
  --frame-fill: var(--color-crypt);
  --frame-line: var(--color-iron-strong);
}

.debrief-stats > div { min-width: 0; padding: .55rem; background: var(--color-ink); border-top: 1px solid var(--color-iron); }
.debrief-stats dt { color: var(--color-ash); overflow-wrap: anywhere; }
.debrief-stats dd { font-weight: 750; color: var(--color-parchment); overflow-wrap: anywhere; }
</style>
