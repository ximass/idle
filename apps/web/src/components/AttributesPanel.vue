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

/** Move pontos no rascunho; o ganho nunca passa dos pontos restantes nem o rascunho fica negativo. */
function change(stat: PrimaryStat, amount: number): void {
  const delta = Math.max(-draft[stat], Math.min(amount, remaining.value));
  if (delta === 0) return;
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
    <div class="book-head">
      <label class="chapter-field"><span class="sr-only">Grupo de atributos</span><select v-model="chapter" class="field"><option value="primary">Distribuir pontos</option><option value="combat">Atributos de combate</option></select></label>
      <p v-if="chapter === 'primary'" class="font-bold" :class="remaining > 0 ? 'text-gold' : 'text-ash'">
        {{ remaining === 1 ? "1 ponto livre" : `${remaining} pontos livres` }}
      </p>
    </div>
    <section v-if="chapter === 'primary'" aria-labelledby="primary-title">
      <h3 id="primary-title" class="sr-only">Atributos primários</h3>
      <p v-if="props.character.attributes.availablePoints === 0" class="text-sm text-ash">
        Cada nível concede dois pontos livres para distribuir.
      </p>

      <ul class="mt-2 divide-y divide-iron border-y border-iron">
        <li v-for="stat in primaryStatOrder" :key="stat" class="stat-row">
          <div class="stat-text">
            <p class="font-bold">{{ statNames[stat] }}</p>
            <p class="stat-value">
              {{ formatInteger(props.character.attributes.primaryStats[stat]) }}
              <span v-if="draft[stat] > 0" class="text-sm text-gold">+{{ draft[stat] }}</span>
            </p>
            <p class="stat-hint">{{ primaryStatHints[stat] }}</p>
          </div>
          <div v-if="props.character.attributes.availablePoints > 0" class="steppers">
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
            <button
              v-if="props.character.attributes.availablePoints >= 5"
              type="button"
              class="stepper"
              :disabled="remaining === 0 || pending"
              :aria-label="`+5 pontos em ${statNames[stat]}`"
              @click="change(stat, 5)"
            >
              +5
            </button>
            <button
              type="button"
              class="stepper"
              :disabled="remaining === 0 || pending"
              :aria-label="`Máx. de pontos em ${statNames[stat]}`"
              @click="change(stat, remaining)"
            >
              Máx.
            </button>
          </div>
        </li>
      </ul>
      <p class="sr-only" aria-live="polite">{{ announcement }}</p>

      <div v-if="spent > 0" class="actions">
        <button type="button" class="btn btn-primary pixel-frame flex-[1_1_10rem] sm:flex-none" :disabled="pending" @click="apply">
          {{ pending ? "Aplicando…" : `Aplicar ${spent === 1 ? "1 ponto" : `${spent} pontos`}` }}
        </button>
        <button type="button" class="btn btn-secondary pixel-frame flex-[1_1_6rem] sm:flex-none" :disabled="pending" @click="clearDraft">
          Desfazer
        </button>
        <p v-if="activities.isCombatActive(props.character.id)" class="basis-full text-sm text-ash md:basis-auto">
          Aplicar encerra a atividade em andamento.
        </p>
      </div>
      <!-- A redefinição volta depois de aplicar ou desfazer o rascunho: as duas ações dividem a mesma linha. -->
      <div v-if="hasAllocated" v-show="spent === 0" class="actions">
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
.book-head { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:.25rem .75rem; }
.chapter-field { flex:1 1 9rem; max-width:23rem; }
.stat-row { display:flex; align-items:center; gap:.4rem; padding:.15rem 0; }
.stat-text { display:grid; flex:1; min-width:0; grid-template-columns:minmax(0,1fr) auto; align-items:baseline; column-gap:.4rem; line-height:1.18; }
.stat-value { font-size:1.125rem; font-weight:700; text-align:right; }
.stat-hint { grid-column:1 / -1; font-size:.8125rem; color:var(--color-ash); }
.steppers { display:flex; gap:.125rem; }

.stepper {
  display: grid;
  width: 2.25rem;
  height: 2.75rem;
  place-items: center;
  border: 1px solid var(--color-iron-strong);
  background: var(--color-crypt);
  color: var(--color-bone);
  font-size: 0.875rem;
  font-weight: 700;
  cursor: pointer;
}

@media (width >= 24rem) { .stepper { width: 2.75rem; } }

.stepper:not(:disabled):hover {
  border-color: var(--color-gold);
  color: var(--color-gold);
}

.stepper:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.actions { display:flex; flex-wrap:wrap; align-items:center; gap:.5rem .75rem; margin-top:.6rem; }
.attributes-book > section { margin-top:.45rem; }
.attributes-book dl { grid-template-columns:repeat(2,minmax(0,1fr)); gap:0 .8rem; }
.attributes-book dl > div { flex-wrap:wrap; gap:.1rem .4rem; padding-block:.25rem; }
@media(min-width:48rem) { .attributes-book ul { display:grid;grid-template-columns:1fr 1fr;column-gap:1rem; } }
</style>
