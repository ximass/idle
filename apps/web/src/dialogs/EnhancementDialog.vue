<script setup lang="ts">
import type { EnhancementAttempt, EnhancementQuote } from "@medieval-rpg/contracts";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { activityNoun, isProfessionActivity } from "../activity";
import { ApiRequestError, describeError } from "../api/client";
import FilterChips from "../components/FilterChips.vue";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import EnhancementTag from "../components/EnhancementTag.vue";
import ItemSummary from "../components/ItemSummary.vue";
import { characterClassName, itemPresentation, slotPresentation } from "../content/labels";
import { createIntentKeys, outcomeUnknown } from "../equipment";
import { formatBps, formatDecimal, pairModifiers } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useCapitalStore } from "../stores/capital";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";

/**
 * Aprimoramento de uma instância no Ferreiro (D-313 a D-314, D-319). A cotação vem do servidor e cada clique é uma
 * tentativa com a própria chave idempotente: repetir a mesma tentativa após uma falha de rede reutiliza a chave e nunca
 * gera um segundo sorteio.
 */
const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ equipmentId: string | null }>();
/** O jogador saiu do diálogo por um atalho: quem o abriu também se fecha. */
const emit = defineEmits<{ leave: [] }>();

const capital = useCapitalStore();
const inventory = useInventoryStore();
const roster = useRosterStore();
const activities = useActivitiesStore();
const intents = createIntentKeys();

/** 10.000 BPS equivalem a 100%: o sorteio do servidor vai de 0 a 9.999. */
const BPS_SCALE = 10_000;

const quote = ref<EnhancementQuote | null>(null);
const quoteFailure = ref<string | null>(null);
const loading = ref(false);
const pending = ref(false);
const failure = ref<string | null>(null);
/** Resposta 409: a cotação mudou, o saldo não cobre ou o item mudou; a interface relê a cotação e o jogador confere de novo. */
const reread = ref(false);
const attempt = ref<EnhancementAttempt | null>(null);
let sequence = 0;

async function loadQuote(): Promise<void> {
  const id = props.equipmentId;
  const current = ++sequence;
  if (id === null || !open.value) return;
  loading.value = true;
  quoteFailure.value = null;
  try {
    const loaded = await capital.quote(id);
    if (current === sequence) quote.value = loaded;
  } catch (error) {
    if (current === sequence) quoteFailure.value = describeError(error);
  } finally {
    if (current === sequence) loading.value = false;
  }
}

watch([open, () => props.equipmentId], ([isOpen], [wasOpen, previousId]) => {
  if (!isOpen) {
    sequence++;
    return;
  }
  if (!wasOpen || previousId !== props.equipmentId) {
    quote.value = null;
    attempt.value = null;
    failure.value = null;
    reread.value = false;
  }
  void loadQuote();
}, { immediate: true });
onBeforeUnmount(() => {
  sequence++;
});

const item = computed(() => inventory.inventory?.equipment.find(({ id }) => id === props.equipmentId) ?? null);
const name = computed(() => (quote.value === null ? "Equipamento" : itemPresentation(quote.value.definitionId).name));
const title = computed(() => `Aprimorar: ${name.value}`);
const next = computed(() => quote.value?.next ?? null);
const changes = computed(() => (next.value === null ? [] : pairModifiers(next.value.modifiersBefore, next.value.modifiersAfter)));

const chance = computed(() => {
  const bps = next.value?.successBps ?? 0;
  const label = bps >= 7_000 ? "Alta" : bps >= 3_000 ? "Média" : "Baixa";
  return { text: formatBps(bps), label, width: `${Math.min(100, (bps / BPS_SCALE) * 100)}%` };
});

function shortfall(needed: string, available: string): string | null {
  const missing = BigInt(needed) - BigInt(available);
  return missing > 0n ? missing.toString() : null;
}
const goldMissing = computed(() => (next.value === null || quote.value === null ? null : shortfall(next.value.goldCost, quote.value.available.gold)));
const dustMissing = computed(() => (next.value === null || quote.value === null ? null : shortfall(next.value.dustCost, quote.value.available.dust)));

const shortfallText = computed(() => {
  if (dustMissing.value !== null) {
    return `${goldMissing.value !== null ? "Ouro e pó insuficientes." : "Pó de aprimoramento insuficiente."} O pó só vem da reciclagem de equipamentos no Ferreiro.`;
  }
  return goldMissing.value !== null ? "Ouro insuficiente." : "Saldo insuficiente.";
});

function leave(): void {
  open.value = false;
  emit("leave");
}

const holder = computed(() => {
  const equipped = quote.value?.equipped ?? null;
  if (equipped === null) return null;
  const character = roster.find(equipped.characterId);
  const current = activities.byCharacter.get(equipped.characterId);
  return {
    name: characterClassName(character) ?? "outro personagem",
    slot: slotPresentation[equipped.slot].name.toLowerCase(),
    combat: activities.isCombatActive(equipped.characterId),
    noun: current === undefined ? "atividade" : activityNoun(current),
    profession: current !== undefined && current.finishedAt === null && isProfessionActivity(current),
  };
});

const canTry = computed(() => next.value !== null && quote.value?.sufficient === true && !pending.value && !loading.value);

async function tryEnhance(): Promise<void> {
  const target = quote.value;
  const step = next.value;
  if (!canTry.value || target === null || step === null) return;
  // A chave vale para esta cotação exata: com outro custo ou chance, o corpo muda e a tentativa é outra.
  const intent = `enhance:${target.equipmentId}:${step.targetLevel}:${step.goldCost}:${step.dustCost}`;
  pending.value = true;
  failure.value = null;
  reread.value = false;
  try {
    attempt.value = await capital.enhance(
      target.equipmentId, { targetLevel: step.targetLevel, goldCost: step.goldCost, dustCost: step.dustCost }, intents.get(intent),
    );
    intents.settle(intent);
    section.value = "result";
  } catch (error) {
    failure.value = describeError(error);
    reread.value = error instanceof ApiRequestError && error.status === 409;
    if (!outcomeUnknown(error)) intents.settle(intent);
  } finally {
    pending.value = false;
  }
  await loadQuote();
}
const section = ref<"attempt" | "item" | "result">("attempt");
const sections = computed(() => [{ id: "attempt", label: "Tentativa" }, { id: "item", label: "Item" }, ...(attempt.value ? [{ id: "result", label: "Resultado" } as const] : [])] as const);
watch(open, () => { section.value = "attempt"; });
</script>

<template>
  <AdaptiveDialog width="wide" v-model:open="open" :title="title">
    <p v-if="quote === null && quoteFailure === null" role="status" class="text-ash">Consultando o Ferreiro…</p>
    <div v-else-if="quote === null" role="alert">
      <p class="text-ember">{{ quoteFailure }}</p>
      <button type="button" class="btn btn-secondary pixel-frame mt-3" @click="loadQuote">Tentar de novo</button>
    </div>

    <div v-else class="enh-layout grid gap-2">
      <FilterChips v-model="section" :options="sections" label="Seção do aprimoramento" />
      <template v-if="section === 'item'">
      <ItemSummary v-if="item" :item="item" />
      <p v-else class="font-bold text-parchment">
        {{ name }} <EnhancementTag :level="quote.currentLevel" />
      </p>

        <section v-if="next" aria-labelledby="enh-attrs" class="grid gap-1">
          <h3 id="enh-attrs" class="font-sans text-base font-bold text-ash">Atributos do item</h3>
          <table v-if="changes.length" class="attrs">
            <caption class="sr-only">Atributos antes e depois, se a tentativa der certo</caption>
            <thead>
              <tr><th scope="col">Atributo</th><th scope="col">Agora</th><th scope="col">Se der certo</th></tr>
            </thead>
            <tbody>
              <tr v-for="change in changes" :key="change.key">
                <th scope="row">{{ change.name }}</th>
                <td>{{ change.before }}</td>
                <td :class="change.direction === 'gain' ? 'font-bold text-moss' : ''">{{ change.after }}</td>
              </tr>
            </tbody>
          </table>
          <p v-else class="text-ash">Este item não tem atributos que o aprimoramento altere.</p>
        </section>
      </template>
      <section v-else-if="section === 'result' && attempt" aria-labelledby="enh-result" class="result" :class="attempt.success ? 'won' : 'lost'" role="status">
        <h3 id="enh-result" class="font-sans text-base font-bold" :class="attempt.success ? 'text-moss' : 'text-ember'">
          {{ attempt.success ? "Sucesso" : "Falhou" }}
        </h3>
        <p v-if="attempt.success">{{ name }} subiu de +{{ attempt.levelBefore }} para +{{ attempt.levelAfter }}.</p>
        <p v-else>{{ name }} continua em +{{ attempt.levelAfter }}: nenhum nível foi perdido.</p>
        <p class="text-sm text-ash">
          Sorteio {{ formatDecimal(String(attempt.roll)) }} de {{ formatDecimal(String(BPS_SCALE)) }}; dava certo abaixo de
          {{ formatDecimal(String(attempt.successBps)) }}. Gasto: {{ formatDecimal(attempt.goldSpent) }} de ouro e
          {{ formatDecimal(attempt.dustSpent) }} de pó.
        </p>
      </section>
      <template v-else>
      <p class="font-bold" data-testid="enhancement-level">
        Aprimoramento atual: <span class="text-gold">+{{ quote.currentLevel }}</span> de +{{ quote.maxLevel }}
      </p>

      <p v-if="quoteFailure" role="alert" class="text-ember">{{ quoteFailure }}</p>

      <div v-if="failure" role="alert" class="grid gap-1">
        <p class="text-ember">{{ failure }}</p>
        <p v-if="reread" class="text-sm text-bone">
          Nada foi gasto. A cotação foi atualizada: confira o custo e a chance antes de tentar de novo.
        </p>
      </div>



      <section v-if="holder" aria-label="Em uso" class="holder grid gap-1 text-sm">
        <p>Equipado em {{ holder.name }}, {{ holder.slot }}.</p>
        <p v-if="holder.combat" class="notice">
          A tentativa encerra a {{ holder.noun }} de {{ holder.name }}, mesmo se falhar. Recompensas já obtidas são mantidas.
        </p>
        <p v-else-if="holder.profession" class="text-sm text-ash">A coleta ou a fabricação de {{ holder.name }} continua.</p>
      </section>

      <template v-if="next">
        <section aria-labelledby="enh-chance" class="grid gap-1">
          <h3 id="enh-chance" class="font-sans text-base font-bold text-ash">Tentativa para +{{ next.targetLevel }}</h3>
          <p class="flex flex-wrap items-baseline justify-between gap-x-3">
            <span class="font-bold">Chance de sucesso</span>
            <span class="font-bold text-parchment" data-testid="enhancement-chance">{{ chance.text }} <span class="text-sm font-normal text-ash">({{ chance.label }})</span></span>
          </p>
          <div
            class="bar"
            role="meter"
            aria-label="Chance de sucesso"
            :aria-valuenow="next.successBps"
            aria-valuemin="0"
            :aria-valuemax="BPS_SCALE"
            :aria-valuetext="`${chance.text}, chance ${chance.label.toLowerCase()}`"
          >
            <div class="fill" :style="{ width: chance.width }" />
          </div>
        </section>

        <p class="notice" data-testid="enhancement-risk">
          Falhar consome ouro e pó. O item e o nível atual são preservados.
        </p>

        <section aria-labelledby="enh-cost" class="grid gap-1">
          <h3 id="enh-cost" class="font-sans text-base font-bold text-ash">Custo da tentativa</h3>
          <ul class="grid gap-0">
            <li class="need">
              <span class="min-w-0 flex-1 basis-24">Ouro</span>
              <span class="text-sm text-ash">Precisa de {{ formatDecimal(next.goldCost) }}, tem {{ formatDecimal(quote.available.gold) }}.</span>
              <strong v-if="goldMissing" class="text-sm text-ember">Faltam {{ formatDecimal(goldMissing) }}.</strong>
              <strong v-else class="text-sm text-moss">Suficiente.</strong>
            </li>
            <li class="need">
              <span class="min-w-0 flex-1 basis-24">Pó de aprimoramento</span>
              <span class="text-sm text-ash">Precisa de {{ formatDecimal(next.dustCost) }}, tem {{ formatDecimal(quote.available.dust) }}.</span>
              <strong v-if="dustMissing" class="text-sm text-ember">Faltam {{ formatDecimal(dustMissing) }}.</strong>
              <strong v-else class="text-sm text-moss">Suficiente.</strong>
            </li>
          </ul>
          <p v-if="!quote.sufficient" role="alert" class="mt-1 text-ember">{{ shortfallText }}</p>
          <RouterLink v-if="dustMissing" class="btn btn-secondary pixel-frame justify-self-start" :to="{ path: '/capital', query: { servico: 'reciclagem' } }" @click="leave">
            Ir para a Reciclagem
          </RouterLink>
        </section>


      </template>
      <p v-else class="text-gold" role="status">Este item já está no aprimoramento máximo (+{{ quote.maxLevel }}).</p>

      </template>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary pixel-frame" @click="open = false">Voltar</button>
      <button v-if="section !== 'attempt'" type="button" class="btn btn-primary pixel-frame" @click="section = 'attempt'">Ver tentativa</button>
      <button v-else type="button" class="btn btn-primary pixel-frame" :disabled="!canTry" @click="tryEnhance">
        <template v-if="pending">Tentando…</template>
        <template v-else-if="next">Tentar aprimorar para +{{ next.targetLevel }}</template>
        <template v-else>Aprimoramento máximo</template>
      </button>
    </template>
  </AdaptiveDialog>
</template>

<style scoped>
.notice {
  padding: 0.625rem 0.75rem;
  border-left: 3px solid var(--color-gold);
  background: var(--color-slate);
}

.need {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.125rem 0.625rem;
  padding: 0.375rem 0;
  border-bottom: 1px solid var(--color-iron);
}

.bar {
  height: 8px;
  border: 1px solid var(--color-iron);
  background: var(--color-ink);
}

.fill {
  height: 100%;
  background-color: var(--color-gold);
}

.attrs {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9375rem;
}

.attrs th,
.attrs td {
  padding: 0.375rem 0.5rem 0.375rem 0;
  border-bottom: 1px solid var(--color-iron);
  text-align: left;
}

.attrs thead th {
  color: var(--color-ash);
  font-weight: 700;
}

.attrs tbody th {
  font-weight: 400;
}

.result {
  display: grid;
  gap: 0.25rem;
  padding: 0.625rem 0.75rem;
  border-left: 3px solid var(--color-iron-strong);
  background: var(--color-slate);
}

.result.won {
  border-left-color: var(--color-moss);
}

.result.lost {
  border-left-color: var(--color-blood);
}
@media (min-width:48rem) {
  .enh-layout { grid-template-columns:repeat(2,minmax(0,1fr)); column-gap:1rem; align-items:start; }
  .enh-layout > :first-child, .enh-layout > [role="alert"], .enh-layout > [role="status"], .enh-layout > [data-testid="enhancement-level"], .enh-layout > [data-testid="enhancement-risk"], .enh-layout > .holder {grid-column:1/-1}
  .enh-layout > [aria-labelledby="enh-cost"] {grid-column:1/-1;}
  .enh-layout > [aria-labelledby="enh-cost"] ul {grid-template-columns:1fr 1fr;gap:1rem;}
}
.enh-layout .need {display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:.5rem;padding:.15rem 0;}
.enh-layout .need > :nth-child(2) {grid-column:1/-1; grid-row:2;}
.enh-layout .notice {padding:.3rem .5rem; font-size:.875rem;}
</style>
