<script setup lang="ts">
import type { LocationEncounter } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import ActivityStartForm from "../components/ActivityStartForm.vue";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import ClassSigil from "../components/ClassSigil.vue";
import PixelIcon from "../components/PixelIcon.vue";
import {
  classPresentation, isDungeon, itemPresentation, locationName, locationPresentation, monsterNames,
} from "../content/labels";
import { formatBps, formatInteger } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";

const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ locationId: string | null }>();
const emit = defineEmits<{ enterDungeon: []; started: [characterId: string] }>();

const activities = useActivitiesStore();
const roster = useRosterStore();
const inventory = useInventoryStore();
const ui = useUiStore();
/** Segundo passo das expedições solo: o personagem escolhido para partir. */
const chosenId = ref<string | null>(null);
const starting = ref(false);

watch(open, (value) => {
  if (value) chosenId.value = null;
});

const location = computed(() => (activities.locations ?? []).find(({ id }) => id === props.locationId));
const dungeon = computed(() => isDungeon(props.locationId));
const chosen = computed(() => chosenId.value === null ? undefined : roster.find(chosenId.value));

const members = computed(() => (roster.characters ?? []).map((character) => {
  const activity = activities.byCharacter.get(character.id);
  const busy = activity?.finishedAt === null;
  const tooLow = character.level < (location.value?.minimumLevel ?? 1);
  let status = "Livre";
  if (busy) status = `${isDungeon(activity.locationId) ? "Na dungeon" : "Em expedição"}: ${locationName(activity.locationId)}`;
  else if (tooLow) status = `Requer nível ${location.value?.minimumLevel}`;
  return { character, status, ready: !busy && !tooLow, restart: Boolean(activity?.finishedAt) };
}));
const ready = computed(() => members.value.filter(({ ready: value }) => value));

function monsterGroups(encounter: LocationEncounter) {
  const groups: { id: string; level: number; count: number }[] = [];
  for (const { id, level } of encounter.monsters) {
    const group = groups.find((entry) => entry.id === id && entry.level === level);
    if (group) group.count++;
    else groups.push({ id, level, count: 1 });
  }
  return groups.map(({ id, level, count }) => ({
    key: `${id}-${level}`, name: monsterNames[id] ?? id, level, count,
  }));
}

function encounterTitle(encounter: LocationEncounter): string {
  if (encounter.boss) return "Chefe";
  if (encounter.stage !== undefined) return `Etapa ${encounter.stage}`;
  return `${formatBps(encounter.chanceBps)} dos encontros`;
}

function gold({ gold: range }: LocationEncounter): string {
  return range.min === range.max ? formatInteger(range.min) : `${formatInteger(range.min)}–${formatInteger(range.max)}`;
}

function stock(itemId: string): string {
  return inventory.inventory?.stacks.find((entry) => entry.itemId === itemId)?.quantity ?? "0";
}

function recruit(): void {
  open.value = false;
  ui.openRecruit();
}

function onStarted(): void {
  const id = chosenId.value;
  open.value = false;
  if (id !== null) emit("started", id);
}
</script>

<template>
  <AdaptiveDialog
    v-model:open="open"
    :title="props.locationId ? locationName(props.locationId) : 'Localidade'"
    :description="props.locationId ? locationPresentation[props.locationId]?.summary ?? '' : ''"
  >
    <p v-if="location === undefined" class="text-ash">Esta localidade não está disponível agora.</p>

    <div v-else-if="chosen" class="grid grid-cols-[minmax(0,1fr)] gap-3">
      <button
        type="button"
        class="inline-flex min-h-11 items-center gap-1 justify-self-start font-bold text-ash hover:text-bone"
        :disabled="starting"
        @click="chosenId = null"
      >
        <PixelIcon name="back" />
        Escolher outro personagem
      </button>
      <div class="flex items-center gap-3">
        <ClassSigil :class-id="chosen.classId" size="xs" />
        <p class="min-w-0">
          <span class="block truncate font-bold text-parchment">{{ chosen.name }}</span>
          <span class="text-sm text-ash">{{ classPresentation[chosen.classId].name }}, nível {{ chosen.level }}</span>
        </p>
      </div>
      <ActivityStartForm
        :key="chosen.id"
        v-model:starting="starting"
        :character="chosen"
        :restart="members.find(({ character }) => character.id === chosen?.id)?.restart ?? false"
        :initial-location-id="location.id"
        @started="onStarted"
      />
    </div>

    <div v-else class="grid grid-cols-[minmax(0,1fr)] gap-6">
      <dl class="facts">
        <div>
          <dt>Grupo</dt>
          <dd>{{ dungeon ? "Trio de classes distintas" : "Solo" }}</dd>
        </div>
        <div>
          <dt>Nível mínimo</dt>
          <dd>{{ location.minimumLevel }}</dd>
        </div>
        <div>
          <dt>Recompensas</dt>
          <dd>{{ dungeon ? "Ouro e itens, sem XP" : "XP, ouro e itens" }}</dd>
        </div>
        <div>
          <dt>Duração</dt>
          <dd>{{ dungeon ? "Até 12 h desde o início" : "Até 12 h por ausência" }}</dd>
        </div>
      </dl>

      <section aria-labelledby="location-party">
        <h3 id="location-party" class="font-sans text-base font-bold text-ash">
          {{ dungeon ? "Trio" : "Enviar personagem" }}
        </h3>
        <div v-if="(roster.characters ?? []).length === 0" class="mt-2">
          <p class="text-ash">Recrute um personagem para explorar esta localidade.</p>
          <button type="button" class="btn btn-primary pixel-frame mt-3" @click="recruit">Recrutar personagem</button>
        </div>
        <template v-else>
          <ul class="mt-2 divide-y divide-iron border-y border-iron">
            <li v-for="member in members" :key="member.character.id" class="flex flex-wrap items-center gap-3 py-2.5">
              <ClassSigil :class-id="member.character.classId" size="xs" />
              <div class="min-w-0 flex-[1_1_9rem]">
                <p class="truncate font-bold text-parchment">{{ member.character.name }}</p>
                <p class="text-sm" :class="member.ready ? 'text-moss' : 'text-ash'">
                  {{ classPresentation[member.character.classId].name }}, nível {{ member.character.level }} · {{ member.status }}
                </p>
              </div>
              <button
                v-if="!dungeon && member.ready"
                type="button"
                class="btn btn-primary pixel-frame !px-3"
                :aria-label="`Enviar ${member.character.name}`"
                @click="chosenId = member.character.id"
              >Enviar</button>
            </li>
          </ul>
          <template v-if="dungeon">
            <p class="mt-3 text-sm" :class="ready.length >= 3 ? 'text-moss' : 'text-ash'">
              {{ ready.length >= 3
                ? "Três personagens prontos para formar o trio."
                : `A dungeon exige três personagens livres de nível ${location.minimumLevel}+. Prontos: ${ready.length} de 3.` }}
            </p>
            <button
              type="button"
              class="btn btn-primary pixel-frame mt-3"
              :disabled="ready.length < 3"
              aria-haspopup="dialog"
              @click="emit('enterDungeon')"
            >
              <PixelIcon name="party" />
              Montar trio
            </button>
          </template>
          <p v-else-if="ready.length === 0" class="mt-3 text-sm text-ash">
            Nenhum personagem livre agora. Encerre uma atividade ou aguarde o fim de uma expedição.
          </p>
        </template>
      </section>
      <section aria-labelledby="location-encounters">
        <h3 id="location-encounters" class="font-sans text-base font-bold text-ash">
          {{ dungeon ? `Etapas da run (${location.encounters.length})` : "Encontros" }}
        </h3>
        <p class="mt-1 text-sm text-ash">
          {{ dungeon
            ? "As etapas seguem sempre esta ordem. Cada etapa vencida sorteia ouro e itens; vencer o chefe conclui a run."
            : "Cada encontro é sorteado ao fim da busca. Cada vitória sorteia o ouro e cada item de forma independente." }}
        </p>
        <ol class="mt-3 grid gap-3">
          <li v-for="(encounter, index) in location.encounters" :key="index" class="encounter pixel-frame" :class="{ boss: encounter.boss }">
            <div class="flex flex-wrap items-baseline justify-between gap-x-3">
              <p class="font-bold" :class="encounter.boss ? 'text-ember' : 'text-parchment'">
                <PixelIcon v-if="encounter.boss" name="tusk" :size="12" class="mr-1 inline align-baseline" />
                {{ encounterTitle(encounter) }}
              </p>
              <p class="text-sm text-ash">
                <template v-if="encounter.experience > 0">{{ formatInteger(encounter.experience) }} XP · </template>
                {{ gold(encounter) }} de ouro
              </p>
            </div>
            <p class="mt-1">
              <template v-for="(group, position) in monsterGroups(encounter)" :key="group.key">
                <template v-if="position > 0">, </template>
                <span class="text-bone">{{ group.name }}</span><template v-if="group.count > 1"> ×{{ group.count }}</template>
                <span class="text-sm text-ash"> (nível {{ group.level }})</span>
              </template>
            </p>
            <table class="drops mt-2">
              <caption class="sr-only">Itens de {{ encounterTitle(encounter) }}</caption>
              <thead class="sr-only">
                <tr><th scope="col">Item</th><th scope="col">Chance</th></tr>
              </thead>
              <tbody>
                <tr v-for="drop in encounter.drops" :key="drop.itemId">
                  <th scope="row">
                    <span class="drop-name">
                      <PixelIcon :name="itemPresentation(drop.itemId).icon" :size="12" class="text-parchment" />
                      <span>{{ itemPresentation(drop.itemId).name }}<template v-if="drop.quantity > 1"> ×{{ drop.quantity }}</template></span>
                      <span v-if="drop.kind === 'equipment'" class="tag">Equipamento</span>
                    </span>
                  </th>
                  <td :class="drop.chanceBps >= 10_000 ? 'text-moss' : 'text-bone'">
                    {{ drop.chanceBps >= 10_000 ? "Garantido" : formatBps(drop.chanceBps) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </li>
        </ol>
      </section>

      <section v-if="location.reservableItems.length" aria-labelledby="location-supplies">
        <h3 id="location-supplies" class="font-sans text-base font-bold text-ash">Reserva de consumíveis</h3>
        <p class="mt-1 text-sm">
          <template v-for="(itemId, index) in location.reservableItems" :key="itemId">
            <template v-if="index > 0">, </template>
            {{ itemPresentation(itemId).name }} ({{ stock(itemId) }} na conta)
          </template>
        </p>
      </section>

    </div>
  </AdaptiveDialog>
</template>

<style scoped>
.facts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem 1rem;
}

@media (width >= 48rem) {
  .facts {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

.facts dt {
  color: var(--color-ash);
  font-size: 0.8125rem;
  font-weight: 700;
}

.facts dd {
  margin: 0;
  color: var(--color-parchment);
  font-weight: 700;
  line-height: 1.2;
}

.encounter {
  --frame-fill: var(--color-crypt);
  padding: 0.75rem;
}

.encounter.boss {
  --frame-line: var(--color-blood);
}

.drops {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.875rem;
}

.drops th,
.drops td {
  padding: 0.25rem 0;
  border-top: 1px solid var(--color-iron);
}

.drops th {
  font-weight: 400;
  text-align: left;
}

.drop-name {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
}

.drops td {
  width: 5.5rem;
  font-weight: 700;
  text-align: right;
  vertical-align: middle;
}

.tag {
  padding: 0 0.25rem;
  border: 1px solid var(--color-iron-strong);
  color: var(--color-ash);
  font-size: 0.6875rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
</style>
