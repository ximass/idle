<script lang="ts">
import type { EquipmentInstance, InventoryStack, UnavailableEquipment } from "@medieval-rpg/contracts";

export type InventoryEntry =
  | { readonly kind: "equipment"; readonly key: string; readonly item: EquipmentInstance }
  | { readonly kind: "unavailable"; readonly key: string; readonly item: UnavailableEquipment }
  | { readonly kind: "stack"; readonly key: string; readonly stack: InventoryStack };
</script>

<script setup lang="ts">
import { ENHANCEMENT_MAX_LEVEL } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { describeError } from "../api/client";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import ClassSigil from "../components/ClassSigil.vue";
import ItemSummary from "../components/ItemSummary.vue";
import PixelIcon from "../components/PixelIcon.vue";
import { characterClassName, classPresentation, itemPresentation, slotPresentation } from "../content/labels";
import { createIntentKeys, eligibility, equippedBy } from "../equipment";
import { compareModifiers, formatDecimal } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useInventoryStore } from "../stores/inventory";
import { useMarketStore } from "../stores/market";
import { useRosterStore } from "../stores/roster";
import EnhancementDialog from "./EnhancementDialog.vue";
import MarketListingDialog, { type ListingTarget } from "./MarketListingDialog.vue";

const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ entry: InventoryEntry | null }>();

const inventory = useInventoryStore();
const roster = useRosterStore();
const activities = useActivitiesStore();
const market = useMarketStore();
const router = useRouter();
const intents = createIntentKeys();
const pending = ref<string | null>(null);
const failure = ref<string | null>(null);
const enhanceOpen = ref(false);
const listingOpen = ref(false);

watch(open, (value) => {
  if (value) failure.value = null;
  else {
    enhanceOpen.value = false;
    listingOpen.value = false;
  }
});

// O inventário recarregado após equipar substitui a instância exibida.
const item = computed(() => {
  const entry = props.entry;
  if (entry?.kind !== "equipment") return null;
  return inventory.inventory?.equipment.find((candidate) => candidate.id === entry.item.id) ?? entry.item;
});

const title = computed(() => {
  const entry = props.entry;
  if (entry === null) return "Item";
  if (entry.kind === "unavailable") return "Item indisponível";
  const name = itemPresentation(entry.kind === "equipment" ? entry.item.definitionId : entry.stack.itemId).name;
  return item.value !== null && item.value.enhancementLevel > 0 ? `${name} +${item.value.enhancementLevel}` : name;
});

const owner = computed(() => {
  const equipped = item.value?.equipped;
  return equipped ? { character: roster.find(equipped.characterId), slot: equipped.slot } : null;
});

const wearers = computed(() => {
  const target = item.value;
  if (target === null) return [];
  return (roster.characters ?? []).map((character) => {
    const current = equippedBy(inventory.inventory, character.id).get(target.slot);
    return {
      character,
      current,
      eligibility: eligibility(target, character),
      changes: compareModifiers(target.modifiers, current?.modifiers ?? []),
    };
  });
});

/** Alvo do anúncio: a instância exibida ou a pilha; itens indisponíveis não são anunciáveis. */
const listingTarget = computed<ListingTarget | null>(() => {
  const entry = props.entry;
  if (entry?.kind === "stack") return { kind: "stack", itemId: entry.stack.itemId };
  return item.value === null ? null : { kind: "equipment", equipmentId: item.value.id };
});
const stackListed = computed(() => props.entry?.kind === "stack" && market.openStackItems.has(props.entry.stack.itemId));

/** Depois de criado, leva à lista de anúncios da conta, onde a mensagem de confirmação aparece. */
async function onCreated(): Promise<void> {
  open.value = false;
  await router.push({ name: "market", query: { aba: "anuncios" } });
}

async function setItem(characterId: string, equipmentId: string | null): Promise<void> {
  const target = item.value;
  if (target === null) return;
  const intent = `${characterId}:${target.slot}:${equipmentId ?? "none"}`;
  pending.value = characterId;
  failure.value = null;
  try {
    await roster.setEquipment(characterId, target.slot, equipmentId, intents.get(intent));
    intents.settle(intent);
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    pending.value = null;
  }
}
</script>

<template>
  <AdaptiveDialog v-model:open="open" :title="title">
    <div v-if="item" class="grid gap-6">
      <ItemSummary :item="item" />

      <section aria-labelledby="item-enhancement">
        <h3 id="item-enhancement" class="font-sans text-base font-bold text-ash">Aprimoramento</h3>
        <p class="mt-1">
          <span class="font-bold text-gold">+{{ item.enhancementLevel }}</span> de +{{ ENHANCEMENT_MAX_LEVEL }}.
          <template v-if="item.enhancementLevel >= ENHANCEMENT_MAX_LEVEL">Aprimoramento máximo.</template>
          <template v-else>Cada tentativa gasta ouro e pó; falhar não destrói o item nem reduz o nível.</template>
        </p>
        <button
          type="button"
          class="btn btn-secondary pixel-frame mt-3"
          :disabled="item.enhancementLevel >= ENHANCEMENT_MAX_LEVEL"
          aria-haspopup="dialog"
          @click="enhanceOpen = true"
        >
          Aprimorar no Ferreiro
        </button>
      </section>

      <section aria-labelledby="item-market">
        <h3 id="item-market" class="font-sans text-base font-bold text-ash">Mercado</h3>
        <p class="mt-1">Anuncie este item a preço fixo para outros jogadores. Uma taxa é descontada do que você receber.</p>
        <p v-if="owner" class="mt-1 text-sm text-gold" data-testid="item-announce-hint">Desequipe antes de anunciar.</p>
        <button
          type="button"
          class="btn btn-secondary pixel-frame mt-3"
          :disabled="owner !== null"
          aria-haspopup="dialog"
          @click="listingOpen = true"
        >
          Anunciar no Mercado
        </button>
      </section>

      <section v-if="owner" aria-labelledby="item-owner">
        <h3 id="item-owner" class="font-sans text-base font-bold text-ash">Em uso</h3>
        <p class="mt-1">
          {{ characterClassName(owner.character) ?? "Outro personagem" }}, {{ slotPresentation[owner.slot].name.toLowerCase() }}.
        </p>
        <button
          v-if="owner.character"
          type="button"
          class="btn btn-secondary pixel-frame mt-3"
          :disabled="pending !== null"
          @click="setItem(owner.character.id, null)"
        >
          {{ pending ? "Removendo…" : `Remover de ${classPresentation[owner.character.classId].name}` }}
        </button>
      </section>

      <section v-else aria-labelledby="item-wearers">
        <h3 id="item-wearers" class="font-sans text-base font-bold text-ash">Equipar em</h3>
        <ul v-if="wearers.length" class="mt-2 divide-y divide-iron border-y border-iron">
          <li v-for="wearer in wearers" :key="wearer.character.id" class="flex flex-wrap items-center gap-3 py-3">
            <ClassSigil :class-id="wearer.character.classId" />
            <div class="min-w-0 flex-[1_1_10rem]">
              <p class="truncate font-bold text-parchment">{{ classPresentation[wearer.character.classId].name }}</p>
              <p class="text-sm text-ash">
                Nível {{ wearer.character.level }}
              </p>
              <p v-if="!wearer.eligibility.ok" class="text-sm text-ember">{{ wearer.eligibility.reason }}</p>
              <p v-else-if="activities.isCombatActive(wearer.character.id)" class="text-sm text-gold">Em atividade; equipar encerra a atividade.</p>
              <p v-else-if="wearer.current" class="text-sm text-ash">
                Substitui {{ itemPresentation(wearer.current.definitionId).name }}<template v-if="wearer.changes.length">:
                  <span v-for="(change, index) in wearer.changes" :key="change.key" :class="change.direction === 'gain' ? 'text-moss' : 'text-ember'">
                    {{ change.text }}{{ index < wearer.changes.length - 1 ? ", " : "" }}
                  </span>
                </template>
              </p>
            </div>
            <button
              v-if="wearer.eligibility.ok"
              type="button"
              class="btn btn-primary pixel-frame"
              :disabled="pending !== null"
              @click="setItem(wearer.character.id, item.id)"
            >
              {{ pending === wearer.character.id ? "Equipando…" : "Equipar" }}
            </button>
          </li>
        </ul>
        <p v-else class="mt-1 text-ash">Recrute um personagem para usar este item.</p>
      </section>

      <p v-if="failure" role="alert" class="text-ember">{{ failure }}</p>
    </div>

    <div v-else-if="props.entry?.kind === 'unavailable'" class="grid gap-2">
      <p>Este equipamento não consta no catálogo desta versão do jogo, por isso seus detalhes não podem ser exibidos.</p>
      <p class="text-sm text-ash">Ele continua na sua conta e não pode ser equipado enquanto estiver indisponível.</p>
    </div>

    <div v-else-if="props.entry?.kind === 'stack'" class="flex gap-3">
      <span class="grid size-12 shrink-0 place-items-center border border-iron bg-ink text-parchment" aria-hidden="true">
        <PixelIcon :name="itemPresentation(props.entry.stack.itemId).icon" />
      </span>
      <div class="min-w-0">
        <p class="text-lg font-bold">{{ formatDecimal(props.entry.stack.quantity) }} unidades</p>
        <p v-if="itemPresentation(props.entry.stack.itemId).kind === 'consumable'" class="mt-1 text-ash">
          Reservado ao iniciar uma atividade. O que não for usado volta ao inventário no encerramento.
        </p>
        <p v-else class="mt-1 text-ash">Material obtido nas atividades.</p>
        <p v-if="stackListed" class="mt-2 text-sm text-gold" data-testid="item-announce-hint">
          Você já tem um anúncio deste item. Cancele ou recolha o anúncio atual no Mercado para anunciar de novo.
        </p>
        <button
          type="button"
          class="btn btn-secondary pixel-frame mt-3"
          :disabled="stackListed"
          aria-haspopup="dialog"
          @click="listingOpen = true"
        >
          Anunciar no Mercado
        </button>
      </div>
    </div>
  </AdaptiveDialog>
  <EnhancementDialog v-model:open="enhanceOpen" :equipment-id="item?.id ?? null" />
  <MarketListingDialog v-model:open="listingOpen" :target="listingTarget" @created="onCreated" />
</template>
