<script setup lang="ts">
import type { Character, PrimaryStats, SecondaryStats } from "@medieval-rpg/contracts";
import { computed, reactive, ref, watch } from "vue";
import { describeError } from "../api/client";
import { primaryStatHints, primaryStatOrder, statNames } from "../content/labels";
import { formatInteger, formatSecondary } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";
import PixelIcon from "./PixelIcon.vue";
import PointResetButton from "./PointResetButton.vue";

const chapter = ref<"primary" | "combat">("primary");
const props = defineProps<{ character: Character }>();
const roster = useRosterStore();
const activities = useActivitiesStore();

type PrimaryStat = keyof PrimaryStats;

const draft = reactive<Record<PrimaryStat, number>>({ strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 });
const pending = ref(false);
const failure = ref<string | null>(null);
const announcement = ref("");

const spent = computed(() => primaryStatOrder.reduce((total, stat) => total + draft[stat], 0));
const remaining = computed(() => props.character.attributes.availablePoints - spent.value);
const hasAllocated = computed(() => primaryStatOrder.some((stat) => props.character.attributes.allocated[stat] > 0));

function clearDraft(): void {
  for (const stat of primaryStatOrder) draft[stat] = 0;
}

watch(() => props.character.id, clearDraft);

function onReset(): void {
  clearDraft();
  failure.value = null;
  announcement.value = "Pontos de atributos devolvidos.";
}

function change(stat: PrimaryStat, delta: 1 | -1): void {
  if (delta === 1 && remaining.value <= 0) return;
  if (delta === -1 && draft[stat] <= 0) return;
  draft[stat] += delta;
  announcement.value = `${statNames[stat]}: ${draft[stat] > 0 ? `mais ${draft[stat]}` : "sem alteração"}. ${remaining.value} restantes.`;
}

async function apply(): Promise<void> {
  pending.value = true;
  failure.value = null;
  const allocated = props.character.attributes.allocated;
  try {
    await roster.allocate(props.character.id, {
      strength: allocated.strength + draft.strength,
      intelligence: allocated.intelligence + draft.intelligence,
      vitality: allocated.vitality + draft.vitality,
      agility: allocated.agility + draft.agility,
      spirit: allocated.spirit + draft.spirit,
    });
    clearDraft();
    announcement.value = "Pontos aplicados.";
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    pending.value = false;
  }
}

const secondaryOrder: readonly (keyof SecondaryStats)[] = [
  "maxHp", "maxMp", "physicalAttack", "magicAttack", "physicalDefense", "magicDefense",
  "healingPower", "attackSpeedBonusBps", "evasionChanceBps", "criticalChanceBps", "blockChanceBps",
  "manaRegenBpsPerSecond",
];
</script>

<template>
  <div class="attributes-book">
    <label class="block"><span class="sr-only">Grupo de atributos</span><select v-model="chapter" class="field"><option value="primary">Distribuir pontos</option><option value="combat">Atributos de combate</option></select></label>
    <section v-if="chapter === 'primary'" aria-labelledby="primary-title">
      <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 id="primary-title" class="text-heading">Atributos primários</h3>
        <p class="font-bold" :class="remaining > 0 ? 'text-gold' : 'text-ash'">
          {{ remaining === 1 ? "1 ponto livre" : `${remaining} pontos livres` }}
        </p>
      </div>
      <p v-if="props.character.attributes.availablePoints === 0" class="mt-1 text-sm text-ash">
        Cada nível concede dois pontos livres para distribuir.
      </p>

      <ul class="mt-3 divide-y divide-iron border-y border-iron">
        <li v-for="stat in primaryStatOrder" :key="stat" class="flex items-center gap-3 py-2.5">
          <div class="min-w-0 flex-1">
            <p class="font-bold">{{ statNames[stat] }}</p>
            <p class="text-sm text-ash">{{ primaryStatHints[stat] }}</p>
          </div>
          <p class="text-right text-lg font-bold">
            {{ formatInteger(props.character.attributes.primaryStats[stat]) }}
            <span v-if="draft[stat] > 0" class="block text-sm text-gold">+{{ draft[stat] }}</span>
          </p>
          <div v-if="props.character.attributes.availablePoints > 0" class="flex gap-1">
            <button
              type="button"
              class="stepper"
              :disabled="draft[stat] === 0 || pending"
              :aria-label="`Remover ponto de ${statNames[stat]}`"
              @click="change(stat, -1)"
            >
              <PixelIcon name="minus" />
            </button>
            <button
              type="button"
              class="stepper"
              :disabled="remaining === 0 || pending"
              :aria-label="`Adicionar ponto em ${statNames[stat]}`"
              @click="change(stat, 1)"
            >
              <PixelIcon name="plus" />
            </button>
          </div>
        </li>
      </ul>
      <p class="sr-only" aria-live="polite">{{ announcement }}</p>

      <div v-if="spent > 0" class="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" class="btn btn-primary pixel-frame flex-[1_1_10rem] sm:flex-none" :disabled="pending" @click="apply">
          {{ pending ? "Aplicando…" : `Aplicar ${spent === 1 ? "1 ponto" : `${spent} pontos`}` }}
        </button>
        <button type="button" class="btn btn-secondary pixel-frame flex-[1_1_8rem] sm:flex-none" :disabled="pending" @click="clearDraft">
          Desfazer
        </button>
        <p v-if="activities.isCombatActive(props.character.id)" class="basis-full text-sm text-ash">
          Aplicar encerra a atividade em andamento.
        </p>
      </div>
      <div v-if="hasAllocated" class="mt-4">
        <PointResetButton
          :key="character.id" :character-id="character.id" kind="attributes" :disabled="pending" @completed="onReset"
        />
      </div>
      <p v-if="failure" role="alert" class="mt-3 text-ember">{{ failure }}</p>
    </section>

    <section v-else aria-labelledby="secondary-title">
      <h3 id="secondary-title" class="text-heading">Atributos de combate</h3>
      <p class="mt-1 text-sm text-ash">Valores atuais com o equipamento.</p>
      <dl class="mt-3 grid gap-x-8 sm:grid-cols-2">
        <div v-for="stat in secondaryOrder" :key="stat" class="flex items-baseline justify-between gap-3 border-b border-iron py-2">
          <dt class="text-ash">{{ statNames[stat] }}</dt>
          <dd class="font-bold">{{ formatSecondary(stat, props.character.attributes.secondaryStats[stat]) }}</dd>
        </div>
      </dl>
    </section>
  </div>
</template>

<style scoped>
.stepper {
  display: grid;
  width: 2.75rem;
  height: 2.75rem;
  place-items: center;
  border: 1px solid var(--color-iron-strong);
  background: var(--color-crypt);
  color: var(--color-bone);
}

.stepper:not(:disabled):hover {
  border-color: var(--color-gold);
  color: var(--color-gold);
}

.stepper:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.attributes-book > section { margin-top:.45rem; }
.attributes-book li { padding:.15rem 0; }
.attributes-book li p { line-height:1.18; }
.attributes-book dl { grid-template-columns:repeat(2,minmax(0,1fr)); gap:0 .8rem; }
.attributes-book dl > div { flex-wrap:wrap; gap:.1rem .4rem; padding-block:.25rem; }
@media(width >= 48rem) { .attributes-book > label { max-width:23rem; } }
@media(min-width:48rem) { .attributes-book ul { display:grid;grid-template-columns:1fr 1fr;column-gap:1rem; } }
</style>
