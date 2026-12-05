<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ApiRequestError, describeError } from "../api/client";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import QuestReward from "../components/QuestReward.vue";
import { itemPresentation } from "../content/labels";
import { createIntentKeys, outcomeUnknown } from "../equipment";
import { formatDecimal } from "../format";
import { useQuestsStore } from "../stores/quests";

/**
 * Confirmação da reivindicação de uma missão. A recompensa é única por conta e quem a registra é o servidor. Cada tentativa usa
 * uma chave idempotente, reaproveitada enquanto o resultado for desconhecido (falha de rede ou do servidor): se a primeira
 * tentativa já tinha sido gravada, a repetição devolve o mesmo resultado, sem pagar duas vezes. Uma recusa (409, por exemplo
 * missão já reivindicada ou objetivo não cumprido) encerra a tentativa, relê a cadeia e mostra a mensagem da API.
 */
const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ questId: string | null }>();
const emit = defineEmits<{ done: [message: string] }>();

const quests = useQuestsStore();
const intents = createIntentKeys();
const pending = ref(false);
const failure = ref<string | null>(null);
const refused = ref(false);

const quest = computed(() => quests.quests.find(({ id }) => id === props.questId) ?? null);
const claimable = computed(() => quest.value?.state === "claimable");

watch(open, (value) => {
  if (value) {
    failure.value = null;
    refused.value = false;
  }
});

function rewardMessage(result: Awaited<ReturnType<typeof quests.claim>>): string {
  const parts = [
    ...(result.reward.gold === "0" ? [] : [`${formatDecimal(result.reward.gold)} de ouro`]),
    ...result.reward.stacks.map(({ itemId, quantity }) => `${formatDecimal(quantity)} × ${itemPresentation(itemId).name}`),
  ];
  return `Recompensa recebida: ${parts.join(", ")}.`;
}

async function confirm(): Promise<void> {
  const current = quest.value;
  if (current === null || pending.value || !claimable.value) return;
  const intent = `claim:${current.id}`;
  pending.value = true;
  failure.value = null;
  refused.value = false;
  try {
    const result = await quests.claim(current.id, intents.get(intent));
    intents.settle(intent);
    open.value = false;
    emit("done", rewardMessage(result));
  } catch (error) {
    failure.value = describeError(error);
    if (!outcomeUnknown(error)) intents.settle(intent);
    if (error instanceof ApiRequestError && error.status === 409) {
      // O estado mudou no servidor (outra aba, por exemplo): nada foi pago agora. Relê a cadeia para refletir o estado real.
      refused.value = true;
      await quests.load().catch(() => undefined);
    }
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <AdaptiveDialog v-model:open="open" title="Receber recompensa">
    <div v-if="quest" class="grid gap-4">
      <div>
        <p class="font-bold text-parchment">{{ quest.title }}</p>
        <p class="text-sm text-ash">{{ quest.description }}</p>
      </div>
      <div class="grid gap-1.5">
        <p class="text-sm font-bold text-ash">Você recebe</p>
        <QuestReward :reward="quest.reward" />
        <p class="text-sm text-ash">A recompensa é única por conta e vai direto para o ouro e o inventário compartilhados.</p>
      </div>
      <div v-if="failure" role="alert" class="grid gap-1">
        <p class="text-ember">{{ failure }}</p>
        <p v-if="refused" class="text-sm text-bone">Nada foi pago agora. A lista de missões foi atualizada.</p>
      </div>
    </div>
    <p v-else role="status" class="text-ash">Missão indisponível.</p>

    <template #footer>
      <button type="button" class="btn btn-secondary pixel-frame" @click="open = false">Cancelar</button>
      <button type="button" class="btn btn-primary pixel-frame" :disabled="pending || !claimable" @click="confirm">
        {{ pending ? "Enviando…" : "Confirmar recebimento" }}
      </button>
    </template>
  </AdaptiveDialog>
</template>
