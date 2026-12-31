<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import plazaArtwork from "../assets/capital-plaza.png";
import CapitalNpcSprite from "../components/CapitalNpcSprite.vue";
import CapitalNpcStation from "../components/CapitalNpcStation.vue";
import EnhancementSection from "../components/EnhancementSection.vue";
import FilterChips from "../components/FilterChips.vue";
import MerchantSection from "../components/MerchantSection.vue";
import PixelIcon from "../components/PixelIcon.vue";
import type { IconName } from "../components/icons";
import RecipeVendorSection from "../components/RecipeVendorSection.vue";
import RecyclingSection from "../components/RecyclingSection.vue";

/**
 * Capital: os três NPCs da conta (D-317). O Ferreiro aprimora e recicla equipamentos, o Mercador compra itens em troca de ouro e o
 * Vendedor de receitas vende as receitas de origem NPC. Inventário e ouro são da conta, então a tela não depende de personagem.
 */
const route = useRoute();
const router = useRouter();

const npcs: readonly { readonly id: "ferreiro" | "mercador" | "receitas"; readonly label: string; readonly icon: IconName; readonly summary: string }[] = [
  { id: "ferreiro", label: "Ferreiro", icon: "anvil", summary: "Aprimora equipamentos até +10 e recicla itens em pó de aprimoramento." },
  { id: "mercador", label: "Mercador", icon: "coin", summary: "Compra materiais e equipamentos livres em troca de ouro." },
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

// O tipo de venda do Mercador fica na query `venda`, para links e recarregamentos preservarem a aba.
const saleKind = computed({
  get: () => (route.query.venda === "equipamentos" ? "equipment" as const : "materials" as const),
  set: (next: "materials" | "equipment") => void router.replace({ query: { ...route.query, venda: next === "materials" ? undefined : "equipamentos" } }),
});

function selectNpc(next: NpcId): void {
  void router.replace({ query: { ...route.query, npc: next === "ferreiro" ? undefined : next } });
}

// Os próprios NPCs da praça são as abas; setas e Home/End percorrem a cena.
function onTabKey(event: KeyboardEvent): void {
  if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  const index = npcs.findIndex((entry) => entry.id === npc.value);
  const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? npcs.length - 1
    : (index + (event.key === "ArrowRight" ? 1 : npcs.length - 1)) % npcs.length;
  const next = npcs[nextIndex];
  if (next === undefined) return;
  selectNpc(next.id);
  document.getElementById(`npc-${next.id}`)?.focus();
}
</script>

<template>
  <div class="capital mx-auto">
    <div class="town-column">
      <div class="plaza pixel-frame" :data-npc-focus="npc" :style="{ '--plaza-artwork': 'url(' + plazaArtwork + ')' }">
        <div class="plaza-caption">
          <p class="plaza-name">Praça dos Ofícios</p>
          <p>Escolha um personagem para falar.</p>
        </div>
        <div aria-hidden="true" class="atmosphere">
          <span class="station-light station-light--forge" />
          <span class="station-light station-light--market" />
          <span class="station-light station-light--recipes" />
          <i v-for="spark in 5" :key="spark" :style="{ '--spark': spark }" />
          <b class="lantern" />
        </div>
        <div role="tablist" aria-label="NPCs da Capital" class="npc-lineup" @keydown="onTabKey">
          <button
            v-for="entry in npcs"
            :id="`npc-${entry.id}`"
            :key="entry.id"
            type="button"
            role="tab"
            class="npc"
            :class="`npc--${entry.id}`"
            :aria-selected="npc === entry.id"
            aria-controls="capital-service"
            :tabindex="npc === entry.id ? 0 : -1"
            @click="selectNpc(entry.id)"
          >
            <span class="npc-actor">
              <CapitalNpcSprite :npc="entry.id" />
              <CapitalNpcStation :npc="entry.id" />
            </span>
            <span class="npc-plaque">
              <PixelIcon :name="entry.icon" />
              <span>{{ entry.label }}</span>
            </span>
          </button>
        </div>
      </div>

      <div class="service-intro">
        <div v-if="current" class="service-emblem" aria-hidden="true"><PixelIcon :name="current.icon" /></div>
        <div>
          <h2 class="text-heading">{{ current?.label }}</h2>
          <p class="mt-1 max-w-[60ch] text-sm text-ash">{{ current?.summary }}</p>
        </div>
      </div>
    </div>

    <section id="capital-service" role="tabpanel" tabindex="0" :aria-labelledby="`npc-${npc}`" class="service-panel pt-4">
      <div class="service-controls mt-4">
        <template v-if="npc === 'ferreiro'">
          <FilterChips v-model="service" :options="services" label="Serviço do Ferreiro" />
          <div class="service-controls mt-4">
            <EnhancementSection v-if="service === 'aprimoramento'" />
            <RecyclingSection v-else />
          </div>
        </template>
        <MerchantSection v-else-if="npc === 'mercador'" v-model:kind="saleKind" />
        <RecipeVendorSection v-else />
      </div>
    </section>
  </div>
</template>

<style scoped>
.capital { width: 100%; max-width: 94rem; container-type: inline-size; }
.plaza {
  position: relative;
  isolation: isolate;
  container-type: inline-size;
  width: 100%;
  height: clamp(13.5rem, 44cqw, 26rem);
  --frame-line: #78684a;
  --frame-fill: linear-gradient(180deg, #14150f76, transparent 33%, transparent 70%, #12120fd1), var(--plaza-artwork) center / 100% 100%;
  image-rendering: pixelated;
}
.plaza-caption {
  position: absolute;
  inset: clamp(0.45rem, 2cqw, 1rem) auto auto clamp(0.6rem, 2.2cqw, 1.25rem);
  color: var(--color-bone);
  font-size: clamp(0.76rem, 2.1cqw, 0.95rem);
  line-height: 1.2;
  text-shadow: 0 1px 2px #12110e, 0 1px 5px #12110e;
  pointer-events: none;
}
.plaza-name {
  margin-bottom: 0.15rem;
  color: var(--color-parchment);
  font-size: clamp(1.2rem, 3.7cqw, 2.1rem);
  font-weight: 800;
}
.npc-lineup { position: absolute; inset: 0; pointer-events: none; }
.npc {
  position: absolute;
  inset: auto auto clamp(0.48rem, 1.8cqw, 1.15rem) var(--npc-x);
  translate: -50% 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  justify-items: center;
  align-items: end;
  gap: clamp(0.22rem, 0.7cqw, 0.5rem);
  width: 30%;
  color: #ffead2;
  pointer-events: auto;
  --npc-focus: #f4c884;
}
.npc--ferreiro { --npc-x: 18%; --npc-ground-light: #cd8a4c; }
.npc--mercador { --npc-x: 49%; --npc-focus: #bbc598; --npc-ground-light: #aca068; }
.npc--receitas { --npc-x: 81.5%; --npc-focus: #cfbf9e; --npc-ground-light: #bb8663; }
.npc--mercador :deep(.npc-sprite) { animation-delay: -1.75s; }
.npc--receitas :deep(.npc-sprite) { animation-delay: -3.5s; }
.npc-actor {
  position: relative;
  isolation: isolate;
  width: clamp(3.3rem, 11.8cqw, 6.9rem);
}
.npc-actor::before {
  content: "";
  position: absolute;
  z-index: -1;
  inset: auto -5% 0 -9%;
  height: 14%;
  border-radius: 50%;
  background: radial-gradient(ellipse, #161410c0, #16141000 74%);
}
.npc-actor::after {
  content: "";
  position: absolute;
  inset: auto -18% -1% -18%;
  z-index: -2;
  height: 20%;
  opacity: 0.30;
  background: radial-gradient(ellipse, var(--npc-ground-light), transparent 68%);
}
.npc-actor :deep(.npc-sprite) { filter: drop-shadow(1px 2px 1px #1c1711c2); }
.npc:is(:hover, :focus-visible, [aria-selected="true"]) .npc-actor {
  --station-motion: running;
}
.npc:is(:hover, :focus-visible, [aria-selected="true"]) .npc-actor::after {
  opacity: 0.53;
}
.npc-plaque {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(0.2rem, 0.65cqw, 0.5rem);
  width: max-content;
  max-width: 100%;
  min-height: 2.75rem;
  padding: 0.24rem clamp(0.3rem, 1.3cqw, 0.9rem);
  border: 1px solid #807154;
  background: #23221ef2;
  box-shadow: 0 2px 0 #161410, inset 0 0 0 2px #16141069;
  font-size: clamp(0.8rem, 2.2cqw, 1.12rem);
  font-weight: 800;
  line-height: 1.05;
  text-align: center;
}
.npc-plaque svg { flex: none; width: clamp(0.78rem, 2.2cqw, 1.15rem); color: var(--npc-focus); }
.npc-plaque span { min-width: 0; overflow-wrap: anywhere; }
.npc[aria-selected="true"] .npc-plaque {
  border-color: var(--npc-focus);
  background: color-mix(in oklab, #23221e 81%, var(--npc-focus));
  box-shadow: 0 2px 0 #161410, inset 0 -2px var(--npc-focus);
}
.npc:hover .npc-plaque { border-color: var(--npc-focus); color: #fff6e6; }
.npc:focus-visible { outline: none; }
.npc:focus-visible .npc-plaque { outline: 2px solid #fff5dc; outline-offset: 3px; }
.atmosphere { position: absolute; inset: 0; pointer-events: none; }
.station-light {
  position: absolute;
  width: 28%;
  height: 44%;
  opacity: 0;
  transform: translate(-50%, -50%);
  background: radial-gradient(ellipse, var(--station-tint), transparent 70%);
}
.station-light--forge { top: 55%; left: 18%; --station-tint: #a8672b5a; }
.station-light--market { top: 46%; left: 49%; --station-tint: #85904b45; }
.station-light--recipes { top: 50%; left: 81%; --station-tint: #b57b4954; }
.plaza[data-npc-focus="ferreiro"] .station-light--forge,
.plaza[data-npc-focus="mercador"] .station-light--market,
.plaza[data-npc-focus="receitas"] .station-light--recipes { opacity: 1; }
.atmosphere i {
  position: absolute;
  left: calc(17% + var(--spark) * 0.7%);
  top: 48%;
  width: 2px;
  height: 2px;
  background: #ffce80;
  box-shadow: 0 0 4px #fb883f;
}
.lantern {
  position: absolute;
  top: 38%;
  left: 89.25%;
  width: clamp(0.65rem, 3cqw, 1.8rem);
  aspect-ratio: 1;
  translate: -50% -30%;
  background: radial-gradient(circle, #ffd38a61, transparent 69%);
}
.service-panel { max-width: 48rem; margin-inline: auto; }
.service-intro { display: flex; align-items: center; gap: 0.65rem; }
.service-emblem {
  display: grid;
  flex: none;
  width: 2.5rem;
  height: 2.5rem;
  place-items: center;
  border: 1px solid var(--color-iron);
  background: var(--color-slate);
  color: var(--color-gold-bright);
}
@container (max-width: 30rem) {
  .npc-plaque { min-height: 3rem; }
}
@media (prefers-reduced-motion: no-preference) {
  .atmosphere i {
    animation: forge-spark calc(1.8s + var(--spark) * 0.26s) steps(12, end) infinite;
    animation-delay: calc(var(--spark) * -0.42s);
  }
  .lantern { animation: lantern-glow 2.8s steps(6, end) infinite alternate; }
  @keyframes forge-spark {
    from { opacity: 0; transform: translateY(0); }
    24% { opacity: 0.95; }
    to { opacity: 0; transform: translate(calc(var(--spark) * 4px - 14px), -2.15rem); }
  }
  @keyframes lantern-glow { from { opacity: 0.42; } to { opacity: 0.95; } }
}
@media (prefers-reduced-motion: reduce) {
  .atmosphere i { display: none; }
}
.capital { display: grid; gap: .45rem; }
.service-panel { width: 100%; min-width: 0; padding-top: 0; }
.service-controls, .service-controls > div { margin-top: .25rem; }
.service-intro { gap: .4rem; }
.service-intro p { margin-top: 0; }
.service-intro .service-emblem { width: 1.8rem; height: 1.8rem; }
.capital :deep(.item-pagination) { margin-top: .25rem; padding-top: .25rem; }
.capital :deep(.grid.gap-4), .capital :deep(.grid.gap-6) { gap: .35rem; }
@media (min-width: 62rem) {
  .capital { grid-template-columns: minmax(19rem, .84fr) minmax(0, 1.16fr); align-items: start; gap: clamp(.8rem, 1.5vw, 1.5rem); }
  .plaza { height: auto; aspect-ratio: 1.8; }
  .npc-actor { width: clamp(4.5rem, 17cqw, 8.5rem); }
  .service-panel { max-width: none; }
  .service-intro { border-left: 3px solid var(--color-gold); padding: .5rem .6rem; gap: .6rem; margin-top: .5rem; background: var(--color-slate); }
  .service-controls { margin-top: 0; }
  .capital :deep(ul.ledger-cards) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 61.99rem) {
  .plaza { height: clamp(6.45rem, 14dvh, 10rem); }
  .plaza-caption { top: .2rem; left: .5rem; }
  .plaza-caption p + p { display: none; }
  .plaza-name { font-size: .9rem; }
  .npc { bottom: .25rem; gap: 0; }
  .npc-actor { width: clamp(2.8rem, 6dvh, 4.3rem); }
  /* Sobra mais altura para as listas do atendimento. */
  .service-panel :deep(.chip) { min-height: 2.25rem; }
  .npc-plaque { min-height: 2.5rem; font-size: .8rem; }
  .service-intro { position: absolute; width: 1px; height: 1px; clip-path: inset(50%); overflow: hidden; }
}
.capital :deep(.ledger-switch) { display: flex; gap: .375rem; }
.capital :deep(.ledger-switch button) { padding: .25rem .5rem; min-height: 2.25rem; border-bottom: 2px solid var(--color-iron); color: var(--color-ash); }
.capital :deep(.ledger-switch button[aria-pressed="true"]) { border-color: var(--color-gold); color: var(--color-parchment); }
@media (min-width: 62rem) and (max-height: 43rem) { .plaza { max-height: 45dvh; } }
</style>
