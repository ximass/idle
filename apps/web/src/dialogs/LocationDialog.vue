<script setup lang="ts">
import type { LocationEncounter, TrioFormation } from "@medieval-rpg/contracts";
import { computed, ref, useId, watch } from "vue";
import { useRouter } from "vue-router";
import { activityPlace, battlefieldHash, dungeonRoute, isProfessionActivity, runningLabel } from "../activity";
import { describeError } from "../api/client";
import ActivityStartForm from "../components/ActivityStartForm.vue";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import ClassSigil from "../components/ClassSigil.vue";
import DungeonStartForm from "../components/DungeonStartForm.vue";
import EncounterCategory from "../components/EncounterCategory.vue";
import PixelIcon from "../components/PixelIcon.vue";
import ItemArtIcon from "../components/ItemArtIcon.vue";
import {
  classPresentation, combatLimitText, type EncounterCategory as Category, isDungeon, itemPresentation, locationName, locationPresentation, monsterNames,
} from "../content/labels";
import { formatBps, formatInteger } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";

const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ locationId: string | null; defaultDungeon?: boolean; previous?: TrioFormation | undefined }>();
const emit = defineEmits<{ started: [characterId: string] }>();

const router = useRouter();
const activities = useActivitiesStore();
const roster = useRosterStore();
const inventory = useInventoryStore();
const ui = useUiStore();
/** Segundo passo das expedições solo: o personagem escolhido para partir. */
const chosenId = ref<string | null>(null);
const starting = ref(false);
const section = ref<"team" | "area" | "encounters" | "supplies">("team");
const encounterIndex = ref(0);
const dropPage = ref(1);
watch(encounterIndex, () => { dropPage.value = 1; });
const dungeonPending = ref(false);
const dungeonFormId = useId();

const locationFailure = ref("");
async function loadLocations(): Promise<void> {
  locationFailure.value = "";
  try {
    await activities.loadLocations();
  } catch (error) {
    locationFailure.value = describeError(error);
  }
}

watch(open, (value) => {
  if (!value) return;
  chosenId.value = null;
  section.value = "team";
  encounterIndex.value = 0;
  dropPage.value = 1;
  if (activities.locations === null) void loadLocations();
});

const location = computed(() => activities.locations?.find(({ id }) => id === props.locationId)
  ?? (props.defaultDungeon ? activities.locations?.find(({ mode }) => mode === "trio") : undefined));
const dungeon = computed(() => location.value?.mode === "trio");
const title = computed(() => location.value ? locationName(location.value.id) : props.defaultDungeon ? "Dungeon" : "Localidade");
const chosen = computed(() => chosenId.value === null ? undefined : roster.find(chosenId.value));

const members = computed(() => (roster.characters ?? []).map((character) => {
  const activity = activities.byCharacter.get(character.id);
  const busy = activity?.finishedAt === null;
  const tooLow = character.level < (location.value?.minimumLevel ?? 1);
  let status = "Livre";
  if (busy) status = `${runningLabel(activity)}: ${activityPlace(activity)}`;
  else if (tooLow) status = `Requer nível ${location.value?.minimumLevel}`;
  return { character, status, ready: !busy && !tooLow, restart: Boolean(activity?.finishedAt) && !isProfessionActivity(activity) };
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

/** Categoria mostrada no chip: o chefe da dungeon é sempre "Chefe"; salas comuns da dungeon dispensam o chip. */
function categoryOf(encounter: LocationEncounter): Category | undefined {
  const category = encounter.boss ? "boss" : encounter.category;
  return dungeon.value && category === "common" ? undefined : category;
}

/** Texto ao lado do chip. O chefe é identificado só pelo chip: a parcela de 100% de um chefe único não diz nada. */
function encounterTitle(encounter: LocationEncounter): string | null {
  if (categoryOf(encounter) === "boss") return null;
  if (encounter.stage !== undefined) return `Sala ${encounter.stage}`;
  return `${formatBps(encounter.chanceBps)} dos ${location.value?.paces ? "inimigos" : "encontros"}`;
}

function encounterName(encounter: LocationEncounter): string {
  return encounterTitle(encounter) ?? "Chefe";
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

async function onDungeonStarted(activityId: string): Promise<void> {
  open.value = false;
  await router.push(dungeonRoute(activityId, battlefieldHash));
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
    :title="title"
    :description="location && section === 'area' ? locationPresentation[location.id]?.summary ?? '' : ''"
  >
    <div v-if="activities.locations === null && locationFailure">
      <p role="alert" class="text-ember">{{ locationFailure }}</p>
      <button type="button" class="btn btn-secondary pixel-frame mt-2" @click="loadLocations">Tentar de novo</button>
    </div>
    <p v-else-if="activities.locations === null" role="status" class="text-ash">Carregando localidades…</p>
    <p v-else-if="location === undefined" class="text-ash">Esta localidade não está disponível agora.</p>

    <div v-else-if="chosen" class="grid grid-cols-[minmax(0,1fr)] gap-2">
      <div class="flex items-center justify-between gap-2 border-b border-iron pb-1">
      <button
        type="button"
        class="inline-flex min-h-11 items-center gap-1 justify-self-start font-bold text-ash hover:text-bone"
        :disabled="starting"
        @click="chosenId = null"
      >
        <PixelIcon name="back" />
        Trocar personagem
      </button>
      <div class="flex items-center gap-2">
        <ClassSigil :class-id="chosen.classId" size="xs" />
        <p class="min-w-0">
          <span class="block truncate font-bold text-parchment">{{ classPresentation[chosen.classId].name }}</span>
          <span class="text-sm text-ash">Nível {{ chosen.level }}</span>
        </p>
      </div>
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

    <div v-else class="location-sheet">
      <nav class="region-tabs" aria-label="Seções da localidade">
        <button type="button" :aria-pressed="section === 'team'" @click="section = 'team'">{{ dungeon && ready.length === 3 ? "Formação" : "Equipe" }}</button>
        <button v-if="dungeon && ready.length === 3 && location.reservableItems.length" type="button" :aria-pressed="section === 'supplies'" @click="section = 'supplies'">Poções</button>
        <button type="button" :aria-pressed="section === 'encounters'" @click="section = 'encounters'">{{ dungeon ? "Salas" : "Encontros" }}</button>
        <button type="button" :aria-pressed="section === 'area'" @click="section = 'area'">Região</button>
      </nav>
      <dl v-if="section === 'area'" class="facts">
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

      <section v-if="section === 'team' && (!dungeon || ready.length < 3)" aria-labelledby="location-party">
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
                <p class="truncate font-bold text-parchment">{{ classPresentation[member.character.classId].name }}</p>
                <p class="text-sm" :class="member.ready ? 'text-moss' : 'text-ash'">
                  Nível {{ member.character.level }} · {{ member.status }}
                </p>
              </div>
              <button
                v-if="!dungeon && member.ready"
                type="button"
                class="btn btn-primary pixel-frame !px-3"
                  :aria-label="`Enviar ${classPresentation[member.character.classId].name}`"
                @click="chosenId = member.character.id"
              >Enviar</button>
            </li>
          </ul>
          <p v-if="dungeon" class="mt-3 text-sm text-ash">
            A dungeon exige três personagens livres de nível {{ location.minimumLevel }}+. Prontos: {{ ready.length }} de 3.
          </p>
          <p v-else-if="ready.length === 0" class="mt-3 text-sm text-ash">
            Nenhum personagem livre agora. Encerre uma atividade ou aguarde o fim de uma expedição.
          </p>
        </template>
      </section>
      <DungeonStartForm
        v-if="dungeon"
        v-show="section === 'team' || section === 'supplies'"
        :section="section === 'supplies' ? 'supplies' : 'formation'"
        @invalid-supplies="section = 'supplies'"
        @show-supplies="section = 'supplies'"
        :key="location.id"
        v-model:pending="dungeonPending"
        :form-id="dungeonFormId"
        :open="open"
        :location="location"
        :ready="ready.map(({ character }) => character)"
        :previous="props.previous"
        @started="onDungeonStarted"
      />
      <section v-if="section === 'encounters'" aria-labelledby="location-encounters">
        <h3 id="location-encounters" class="font-sans text-base font-bold text-ash">
          {{ dungeon ? `Salas da run (${location.encounters.length})` : "Encontros" }}
        </h3>
        <p class="mt-1 text-sm text-ash">
          {{ dungeon
            ? "Os inimigos de cada sala chegam em ondas. A sala paga ouro e itens quando todas caem, e o chefe conclui a run. A atividade termina após três runs fracassadas seguidas."
            : location.paces
              ? "Cada inimigo das ondas é sorteado. Cada abate rende ouro e sorteia cada item de forma independente."
              : "Cada vitória sorteia o ouro e cada item de forma independente." }}
        </p>
        <div v-if="location.encounters.length > 1" class="encounter-picker">
          <button type="button" aria-label="Encontro anterior" :disabled="encounterIndex === 0" @click="encounterIndex--">‹</button>
          <select v-model="encounterIndex" class="field" aria-label="Escolher encontro">
            <option v-for="(encounter, i) in location.encounters" :key="i" :value="i">
              {{ i + 1 }} / {{ location.encounters.length }} · {{ monsterGroups(encounter).map(group => group.name).join(", ") }}
            </option>
          </select>
          <button type="button" aria-label="Próximo encontro" :disabled="encounterIndex >= location.encounters.length - 1" @click="encounterIndex++">›</button>
        </div>
        <ol class="mt-2 grid">
          <li v-for="(encounter, index) in location.encounters.slice(encounterIndex, encounterIndex + 1)" :key="index" class="encounter pixel-frame" :class="{ boss: categoryOf(encounter) === 'boss' }"
            :data-category="encounter.category">
            <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p class="flex flex-wrap items-center gap-x-2 font-bold text-parchment">
                <EncounterCategory :category="categoryOf(encounter)" />
                <span v-if="encounterTitle(encounter)">{{ encounterTitle(encounter) }}</span>
              </p>
              <p class="text-sm text-ash">
                <template v-if="encounter.experience > 0">{{ formatInteger(encounter.experience) }} XP · </template>
                {{ gold(encounter) }} de ouro
              </p>
            </div>
            <p class="mt-1" data-testid="encounter-monsters">
              <span v-if="encounter.waves" class="block text-sm font-bold text-ash">{{ encounter.waves === 1 ? "1 onda" : `${encounter.waves} ondas` }}</span>
              <template v-for="(group, position) in monsterGroups(encounter)" :key="group.key">
                <template v-if="position > 0">, </template>
                <span class="text-bone"><template v-if="group.count > 1">{{ group.count }}× </template>{{ group.name }}</span>
                <span class="text-sm text-ash"> (nível {{ group.level }})</span>
              </template>
            </p>
            <p v-if="encounter.maxDurationMs" class="limit mt-1 text-sm" data-testid="combat-limit">
              O combate {{ categoryOf(encounter) === "boss" ? "do chefe " : "" }}dura {{ combatLimitText(encounter.maxDurationMs) }}.
            </p>
            <table class="drops mt-2">
              <caption class="sr-only">Itens de {{ encounterName(encounter) }}</caption>
              <thead class="sr-only">
                <tr><th scope="col">Item</th><th scope="col">Chance</th></tr>
              </thead>
              <tbody>
                <tr v-for="drop in encounter.drops.slice((dropPage - 1) * 3, dropPage * 3)" :key="drop.itemId">
                  <th scope="row">
                    <span class="drop-name">
                      <ItemArtIcon :definition-id="drop.itemId" :fallback="itemPresentation(drop.itemId).icon" :size="12" class="text-parchment" />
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
            <nav v-if="encounter.drops.length > 3" class="drop-pages" aria-label="Itens do encontro">
              <button type="button" :disabled="dropPage <= 1" @click="dropPage--">‹ Anterior</button>
              <select v-model="dropPage" aria-label="Página de itens" class="drop-jump">
                <option v-for="n in Math.ceil(encounter.drops.length / 3)" :key="n" :value="n">Pág. {{ n }}/{{ Math.ceil(encounter.drops.length / 3) }}</option>
              </select>
              <button type="button" :disabled="dropPage * 3 >= encounter.drops.length" @click="dropPage++">Próxima ›</button>
            </nav>
          </li>
        </ol>
      </section>

      <section v-if="section === 'area' && !dungeon && location.reservableItems.length" aria-labelledby="location-supplies">
        <h3 id="location-supplies" class="font-sans text-base font-bold text-ash">Reserva de consumíveis</h3>
        <p class="mt-1 text-sm">
          <template v-for="(itemId, index) in location.reservableItems" :key="itemId">
            <template v-if="index > 0">, </template>
            {{ itemPresentation(itemId).name }} ({{ stock(itemId) }} na conta)
          </template>
        </p>
      </section>

    </div>
    <template v-if="dungeon && (section === 'team' || section === 'supplies')" #footer>
      <button type="submit" :form="dungeonFormId" class="btn btn-primary pixel-frame" :disabled="dungeonPending || ready.length < 3">
        <PixelIcon name="party" />
        {{ dungeonPending ? "Iniciando…" : "Entrar na dungeon" }}
      </button>
    </template>
  </AdaptiveDialog>
</template>

<style scoped>
.location-sheet { display: grid; gap: .65rem; }
.region-tabs { display: flex; flex-wrap: wrap; gap: .25rem; border-bottom: 1px solid var(--color-iron); }
.region-tabs button, .drop-pages button { min-height: 2.75rem; padding-inline: .5rem; font-weight: 700; color: var(--color-ash); }
.region-tabs button[aria-pressed="true"] { box-shadow: inset 0 -2px var(--color-gold); color: var(--color-gold); }
.encounter-picker { display: grid; grid-template-columns: 2.75rem minmax(0,1fr) 2.75rem; align-items: center; gap: .25rem; margin-top: .35rem; }
.encounter-picker button, .drop-jump { min-height: 2.75rem; color: var(--color-parchment); background: var(--color-coal); border: 1px solid var(--color-iron); }
.encounter-picker button { font-size: 1.25rem; }
.encounter-picker button:disabled { opacity: .45; }
.encounter-picker select { min-width: 0; min-height: 2.75rem; }
.drop-pages { display: flex; align-items: center; justify-content: space-between; font-size: .875rem; }
.drop-pages button:disabled { opacity: .5; }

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

.limit {
  color: var(--color-bone);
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
