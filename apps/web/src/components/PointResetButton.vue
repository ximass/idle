<script setup lang="ts">
import { type PointResetKind, type PointResetQuote, pointResetQuote } from "@medieval-rpg/contracts";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { ApiRequestError, describeError, request } from "../api/client";
import { createIntentKeys } from "../equipment";
import { formatDecimal, formatInteger } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";
import { useSessionStore } from "../stores/session";
import AdaptiveDialog from "./AdaptiveDialog.vue";

const props = defineProps<{ characterId: string; kind: PointResetKind; disabled?: boolean }>();
const emit = defineEmits<{ completed: [] }>();
const session = useSessionStore();
const roster = useRosterStore();
const inventory = useInventoryStore();
const activities = useActivitiesStore();
const intents = createIntentKeys();
const open = ref(false);
const loading = ref(false);
const pending = ref(false);
const quote = ref<PointResetQuote | null>(null);
const failure = ref<string | null>(null);
const refreshFailure = ref<string | null>(null);
let quoteRequest: AbortController | undefined;

const path = computed(() => `/characters/${props.characterId}/resets/${props.kind}`);
const title = computed(() => props.kind === "skills" ? "Redefinir habilidades" : "Redefinir atributos");
const insufficient = computed(() => quote.value !== null &&
  BigInt(quote.value.goldBalance) < BigInt(quote.value.goldCost));

async function loadQuote(): Promise<void> {
  quoteRequest?.abort();
  const controller = new AbortController();
  quoteRequest = controller;
  loading.value = true;
  failure.value = null;
  try {
    const result = await request(path.value, pointResetQuote, { token: session.token, signal: controller.signal });
    if (!controller.signal.aborted) quote.value = result;
  } catch (error) {
    if (!controller.signal.aborted) failure.value = describeError(error);
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
}

watch(open, (visible) => {
  if (visible) {
    quote.value = null;
    void loadQuote();
  } else {
    quoteRequest?.abort();
  }
});
onBeforeUnmount(() => quoteRequest?.abort());

async function confirmReset(): Promise<void> {
  const current = quote.value;
  if (current === null || current.points === 0 || insufficient.value || pending.value) return;
  pending.value = true;
  failure.value = null;
  refreshFailure.value = null;
  try {
    await request(path.value, null, {
      method: "POST", token: session.token, body: { quote: current.quote },
      idempotencyKey: intents.get(current.quote),
    });
  } catch (error) {
    failure.value = describeError(error);
    if (error instanceof ApiRequestError && error.status === 409) {
      intents.settle(current.quote);
      quote.value = null;
    }
    pending.value = false;
    return;
  }

  intents.settle(current.quote);
  open.value = false;
  emit("completed");
  try {
    if (current.affectsPve && activities.isCombatActive(props.characterId)) await activities.sync();
    else await Promise.all([roster.load(), inventory.load()]);
  } catch {
    refreshFailure.value = "Pontos redefinidos. Recarregue a página para atualizar os dados.";
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <button type="button" class="btn btn-secondary pixel-frame" :disabled="disabled || pending" @click="open = true">
    {{ title }}
  </button>
  <p v-if="refreshFailure" role="alert" class="mt-2 text-sm text-ember">{{ refreshFailure }}</p>

  <AdaptiveDialog v-model:open="open" :title="title">
    <p v-if="loading" role="status" class="text-ash">Consultando o custo…</p>
    <template v-else-if="quote">
      <template v-if="quote.points > 0">
        <p v-if="kind === 'skills'">As habilidades aprendidas serão esquecidas e as configurações PvE e PvP serão esvaziadas.</p>
        <p v-else>Os pontos livres que você distribuiu voltam a ficar disponíveis.</p>
        <dl class="my-4 divide-y divide-iron border-y border-iron">
          <div class="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
            <dt>Pontos devolvidos</dt>
            <dd class="font-bold">{{ formatInteger(quote.points) }}</dd>
          </div>
          <div class="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
            <dt>Custo</dt>
            <dd class="font-bold text-gold">{{ formatDecimal(quote.goldCost) }} de ouro</dd>
          </div>
          <div class="flex flex-wrap items-baseline justify-between gap-x-4 py-2 text-ash">
            <dt>Saldo da conta</dt>
            <dd>{{ formatDecimal(quote.goldBalance) }} de ouro</dd>
          </div>
        </dl>
        <p v-if="insufficient" role="alert" class="text-ember">Ouro insuficiente para redefinir os pontos.</p>
        <p v-else-if="quote.affectsPve" class="text-sm text-ash">Se houver uma expedição em andamento, ela será encerrada com as recompensas obtidas.</p>
      </template>
      <p v-else class="text-ash">Ainda não há pontos investidos para devolver.</p>
    </template>
    <p v-if="failure" role="alert" class="mt-3 text-ember">{{ failure }}</p>

    <template #footer>
      <button type="button" class="btn btn-secondary pixel-frame" @click="open = false">Cancelar</button>
      <button
        v-if="!quote && !loading"
        type="button" class="btn btn-primary pixel-frame" :disabled="pending" @click="loadQuote"
      >Atualizar cotação</button>
      <button
        v-else
        type="button" class="btn btn-danger pixel-frame"
        :disabled="loading || !quote || quote.points === 0 || insufficient || pending"
        @click="confirmReset"
      >{{ pending ? "Redefinindo…" : title }}</button>
    </template>
  </AdaptiveDialog>
</template>
