<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import EnhancementSection from "../components/EnhancementSection.vue";
import FilterChips from "../components/FilterChips.vue";
import MerchantSection from "../components/MerchantSection.vue";
import PixelIcon from "../components/PixelIcon.vue";
import type { IconName } from "../components/icons";
import RecipeVendorSection from "../components/RecipeVendorSection.vue";
import RecyclingSection from "../components/RecyclingSection.vue";

/**
 * Capital: os três NPCs da conta (D-317). O Ferreiro aprimora e recicla equipamentos, o Mercador compra e vende o básico e o
 * Vendedor de receitas vende as receitas de origem NPC. Inventário e ouro são da conta, então a tela não depende de personagem.
 */
const route = useRoute();
const router = useRouter();

const npcs: readonly { readonly id: "ferreiro" | "mercador" | "receitas"; readonly label: string; readonly icon: IconName; readonly summary: string }[] = [
  { id: "ferreiro", label: "Ferreiro", icon: "anvil", summary: "Aprimora equipamentos até +10 e recicla itens em pó de aprimoramento." },
  { id: "mercador", label: "Mercador", icon: "coin", summary: "Vende poções e materiais básicos e compra materiais e equipamentos livres." },
  { id: "receitas", label: "Vendedor de receitas", icon: "book", summary: "Vende receitas de profissão que não se aprendem subindo de nível." },
];
type NpcId = (typeof npcs)[number]["id"];

const services = [
  { id: "aprimoramento", label: "Aprimoramento" },
  { id: "reciclagem", label: "Reciclagem" },
] as const;
type ServiceId = (typeof services)[number]["id"];

const npc = computed<NpcId>(() => npcs.find(({ id }) => id === route.query.npc)?.id ?? "ferreiro");
const current = computed(() => npcs.find(({ id }) => id === npc.value) ?? npcs[0]);
const service = computed({
  get: (): ServiceId => services.find(({ id }) => id === route.query.servico)?.id ?? "aprimoramento",
  set: (next: ServiceId) => void router.replace({ query: { ...route.query, servico: next === "aprimoramento" ? undefined : next } }),
});

function selectNpc(next: NpcId): void {
  void router.replace({ query: { ...route.query, npc: next === "ferreiro" ? undefined : next } });
}

// Setas trocam de aba, conforme o padrão de tablist da WAI-ARIA.
function onTabKey(event: KeyboardEvent): void {
  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
  const index = npcs.findIndex((entry) => entry.id === npc.value);
  const next = npcs[(index + (event.key === "ArrowRight" ? 1 : npcs.length - 1)) % npcs.length];
  if (next === undefined) return;
  selectNpc(next.id);
  document.getElementById(`npc-${next.id}`)?.focus();
}
</script>

<template>
  <div class="mx-auto max-w-3xl">
    <p class="max-w-[60ch] text-ash">
      Na Capital, três NPCs atendem a conta inteira. O ouro e o inventário são compartilhados por todos os personagens.
    </p>

    <div role="tablist" aria-label="NPCs da Capital" class="tabs mt-4 flex" @keydown="onTabKey">
      <button
        v-for="entry in npcs"
        :id="`npc-${entry.id}`"
        :key="entry.id"
        type="button"
        role="tab"
        class="tab-button"
        :aria-selected="npc === entry.id"
        :aria-controls="`npc-panel-${entry.id}`"
        :tabindex="npc === entry.id ? 0 : -1"
        @click="selectNpc(entry.id)"
      >
        <PixelIcon :name="entry.icon" />
        <span>{{ entry.label }}</span>
      </button>
    </div>

    <section :id="`npc-panel-${npc}`" role="tabpanel" :aria-labelledby="`npc-${npc}`" class="pt-5">
      <h2 class="text-heading">{{ current?.label }}</h2>
      <p class="mt-1 max-w-[60ch] text-sm text-ash">{{ current?.summary }}</p>

      <div class="mt-4">
        <template v-if="npc === 'ferreiro'">
          <FilterChips v-model="service" :options="services" label="Serviço do Ferreiro" />
          <div class="mt-4">
            <EnhancementSection v-if="service === 'aprimoramento'" />
            <RecyclingSection v-else />
          </div>
        </template>
        <MerchantSection v-else-if="npc === 'mercador'" />
        <RecipeVendorSection v-else />
      </div>
    </section>
  </div>
</template>

<style scoped>
.tabs {
  border-bottom: 1px solid var(--color-iron);
}

.tab-button {
  display: inline-flex;
  min-height: 2.75rem;
  min-width: 0;
  flex: 1 1 0;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.125rem;
  margin-bottom: -1px;
  padding: 0.375rem 0.25rem;
  border-bottom: 3px solid transparent;
  color: var(--color-ash);
  font-weight: 700;
  line-height: 1.1;
  text-align: center;
}

@media (width >= 30rem) {
  .tab-button {
    flex-direction: row;
    gap: 0.5rem;
    padding: 0 0.875rem;
  }
}

@media (width >= 48rem) {
  .tab-button {
    flex: 0 1 auto;
  }
}

.tab-button:hover {
  color: var(--color-bone);
}

.tab-button[aria-selected="true"] {
  border-bottom-color: var(--color-gold);
  color: var(--color-parchment);
}
</style>
