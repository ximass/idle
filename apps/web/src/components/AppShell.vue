<script setup lang="ts">
import type { ActivityDrop, EquipmentInstance } from "@medieval-rpg/contracts";
import { computed, nextTick, onMounted, onUnmounted, ref, watch, watchEffect } from "vue";
import { useRoute } from "vue-router";
import { describeError } from "../api/client";
import { connectPresence } from "../api/presence";
import { activityCategory, isProfessionActivity } from "../activity";
import { itemPresentation } from "../content/labels";
import RecruitDialog from "../dialogs/RecruitDialog.vue";
import RenewDialog from "../dialogs/RenewDialog.vue";
import ReportDialog from "../dialogs/ReportDialog.vue";
import { useActivitiesStore } from "../stores/activities";
import { useDropsStore } from "../stores/drops";
import { useInventoryStore } from "../stores/inventory";
import { useMarketStore } from "../stores/market";
import { useRosterStore } from "../stores/roster";
import { useSessionStore } from "../stores/session";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import DropDetails from "./DropDetails.vue";
import DropHistory from "./DropHistory.vue";
import GoldAmount from "./GoldAmount.vue";
import type { IconName } from "./icons";
import PixelIcon from "./PixelIcon.vue";

const route = useRoute();
const session = useSessionStore();
const roster = useRosterStore();
const inventory = useInventoryStore();
const market = useMarketStore();
const activities = useActivitiesStore();
const drops = useDropsStore();

const moreOpen = ref(false);
const dropsOpen = ref(false);
const selectedDrop = ref<EquipmentInstance | null>(null);
const unavailableDrop = ref<string | null>(null);
const notice = ref<ActivityDrop | null>(null);
const failure = ref<string | null>(null);
let noticeTimer: ReturnType<typeof setTimeout> | undefined;
let selection = 0;

watch(() => drops.newest, (next) => {
  clearTimeout(noticeTimer);
  notice.value = next;
  if (next) noticeTimer = setTimeout(() => { notice.value = null; }, 7_000);
});

function openDrops(): void {
  drops.markRead();
  dropsOpen.value = true;
  void drops.load();
}

async function inspectDrop(drop: Extract<ActivityDrop, { kind: "equipment" }>): Promise<void> {
  const intent = ++selection;
  const accountId = session.account?.id;
  // O item pode ter sido equipado, vendido ou aprimorado depois que caiu.
  const refreshed = await inventory.load().then(() => true, () => false);
  if (disposed || intent !== selection || accountId !== session.account?.id) return;
  const item = refreshed ? inventory.inventory?.equipment.find(({ id }) => id === drop.equipmentId) : undefined;
  dropsOpen.value = false;
  drops.markRead();
  await nextTick();
  if (disposed || intent !== selection) return;
  if (item) selectedDrop.value = item;
  else unavailableDrop.value = refreshed
    ? "A peça deste drop não está mais disponível na sua Bolsa."
    : "Não foi possível confirmar a peça na sua Bolsa. Tente novamente.";
}

interface NavItem {
  readonly name: "home" | "expeditions" | "professions" | "capital" | "market" | "arena" | "team" | "inventory" | "guide";
  readonly label: string;
  readonly icon: IconName;
  /** Abaixo de 48rem, itens fora da barra inferior ficam no menu Mais. */
  readonly tab: boolean;
}

const navItems: readonly NavItem[] = [
  { name: "home", label: "Acampamento", icon: "keep", tab: true },
  { name: "expeditions", label: "Mundo", icon: "sword", tab: true },
  { name: "team", label: "Heróis", icon: "party", tab: true },
  { name: "inventory", label: "Bolsa", icon: "bag", tab: true },
  { name: "arena", label: "Arena", icon: "target", tab: true },
  { name: "professions", label: "Profissões", icon: "pickaxe", tab: false },
  { name: "capital", label: "Capital", icon: "coin", tab: false },
  { name: "market", label: "Mercado", icon: "scales", tab: false },
  { name: "guide", label: "Guia", icon: "book", tab: false },
];
const tabItems = navItems.filter(({ tab }) => tab);
const moreItems = navItems.filter(({ tab }) => !tab);

/** Coleta e fabricação não são expedições: o detalhe da atividade pertence às profissões. */
const professionActivity = computed(() => {
  const { id } = route.params;
  const activity = route.name === "expedition" && typeof id === "string" ? activities.byCharacter.get(id) : undefined;
  return activity !== undefined && isProfessionActivity(activity) ? activity : undefined;
});

const section = computed(() => {
  if (route.name === "character") return "team";
  if (professionActivity.value !== undefined) return "professions";
  if (route.name === "expedition" || route.name === "dungeon" || route.name === "replay" || route.name === "dungeon-replay") return "expeditions";
  if (route.name === "arena-replay" || route.name === "ranked-replay") return "arena";
  if (route.name === "arena-ranking") return "arena";
  return route.name;
});
const moreActive = computed(() => moreItems.some(({ name }) => name === section.value));
// O detalhe de coleta ou fabricação aberto pela rota de expedição recebe o título da atividade.
const title = computed(() => {
  if (professionActivity.value !== undefined) {
    return activityCategory(professionActivity.value) === "gathering" ? "Coleta" : "Fabricação";
  }
  return route.meta.title ?? "";
});
watchEffect(() => {
  document.title = title.value ? `${title.value} | RPG Idle Medieval` : "RPG Idle Medieval";
});

/** Intervalo moderado de polling enquanto a página está visível (REST antes de WebSocket). */
const syncIntervalMs = 60_000;
let timer: ReturnType<typeof setInterval> | undefined;
let disconnectPresence: (() => void) | undefined;
let loading = false;
let loadQueued = false;
let disposed = false;

async function syncAccount(includeReport: boolean): Promise<void> {
  if (disposed) return;
  if (loading) {
    loadQueued ||= includeReport;
    return;
  }
  loading = true;
  failure.value = null;
  try {
    if (includeReport) await Promise.all([roster.load(), inventory.load()]);
    // Anúncios vencidos aguardam recolhimento: o aviso na navegação não pode depender de abrir o mercado.
    void market.loadMine().catch(() => undefined);
    // O retorno reconcilia as atividades antes do relatório, que só lista o que foi liquidado.
    await activities.sync();
    if (includeReport) await activities.loadReport();
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    loading = false;
    if (loadQueued) {
      loadQueued = false;
      void load();
    }
  }
}

function load(): Promise<void> {
  return syncAccount(true);
}

function refresh(): void {
  if (!document.hidden && !activities.syncing) void syncAccount(false);
}

async function logout(): Promise<void> {
  moreOpen.value = false;
  await session.logout();
}

onMounted(() => {
  if (session.token !== null) disconnectPresence = connectPresence(session.token, () => void load());
  void load();
  timer = setInterval(refresh, syncIntervalMs);
  document.addEventListener("visibilitychange", refresh);
});

onUnmounted(() => {
  disposed = true;
  clearInterval(timer);
  clearTimeout(noticeTimer);
  disconnectPresence?.();
  document.removeEventListener("visibilitychange", refresh);
});
</script>

<template>
  <div class="shell min-h-dvh">
    <aside class="rail hidden md:flex">
      <RouterLink to="/" class="flex items-center gap-2.5 px-5 py-5 text-gold">
        <PixelIcon name="sword" :size="24" />
        <span class="font-display text-heading leading-none text-parchment">RPG Idle Medieval</span>
      </RouterLink>
      <nav aria-label="Principal" class="grid gap-1 px-3">
        <RouterLink
          v-for="item in navItems"
          :key="item.name"
          :to="{ name: item.name }"
          class="rail-link"
          :class="{ 'rail-secondary': !item.tab, 'rail-divider': item.name === 'professions' }"
          :aria-current="section === item.name ? 'page' : undefined"
        >
          <PixelIcon :name="item.icon" />
          <span>{{ item.label }}</span>
          <span v-if="item.name === 'market' && market.expiredCount > 0" class="nav-badge" data-testid="market-expired-badge">
            {{ market.expiredCount }}<span class="sr-only"> anúncios expirados aguardando recolhimento</span>
          </span>
        </RouterLink>
      </nav>
      <div class="mt-auto border-t border-iron px-5 py-4">
        <p class="truncate font-bold text-parchment" data-testid="account-username" :title="session.account?.email">{{ session.account?.username }}</p>
        <button type="button" class="mt-2 font-bold text-bone underline decoration-iron-strong underline-offset-4 hover:decoration-gold" @click="logout">
          Sair
        </button>
      </div>
    </aside>

    <div class="flex min-w-0 flex-col">
      <header class="topbar">
        <h1
          class="min-w-0 text-heading md:text-title"
          :class="route.name === 'arena-ranking' || route.name === 'guide' ? 'leading-none' : 'truncate'"
        >
          {{ title }}
        </h1>
        <div class="flex shrink-0 items-center gap-2">
          <GoldAmount :amount="inventory.inventory?.gold ?? null" />
          <button
            type="button"
            class="drops-shortcut btn btn-secondary pixel-frame px-2.5"
            aria-label="Ver drops"
            aria-haspopup="dialog"
            :aria-expanded="dropsOpen"
            @click="openDrops"
          >
            <PixelIcon name="chest" />
            <span class="hidden min-[24rem]:inline">Drops</span>
            <span v-if="drops.hasUnread" class="tab-dot" aria-hidden="true" />
          </button>
          <button type="button" class="more-toggle relative grid min-h-11 min-w-11 place-items-center md:hidden"
            :class="{ current: moreActive }" aria-label="Mais" aria-haspopup="dialog" :aria-expanded="moreOpen"
            @click="moreOpen = true">
            <PixelIcon name="more" />
            <span v-if="market.expiredCount > 0" class="tab-dot" data-testid="market-expired-dot" aria-hidden="true" />
          </button>
        </div>
      </header>
      <main class="min-w-0 flex-1 px-4 pt-5 pb-28 md:px-8 md:pb-12">
        <div v-if="failure" role="alert" class="pixel-frame mb-5 flex flex-wrap items-center gap-3 p-4 [--frame-line:var(--color-blood)]">
          <p class="min-w-0 flex-1 text-ember">{{ failure }}</p>
          <button type="button" class="btn btn-secondary pixel-frame" @click="load">Tentar de novo</button>
        </div>
        <RouterView />
      </main>
    </div>

    <aside class="drops-panel hidden p-4 xl:block" aria-labelledby="drops-panel-title">
      <h2 id="drops-panel-title" class="mb-3 flex items-center gap-2 text-heading">
        <PixelIcon name="chest" class="text-gold" /> Drops recentes
      </h2>
      <DropHistory :entries="drops.entries" :loaded="drops.loaded" :failed="drops.failed" :newest-id="notice?.id"
        @select="inspectDrop" @retry="drops.load" />
    </aside>
    <p class="sr-only" role="status">{{ notice ? `Novo drop: ${itemPresentation(notice.itemId).name}.` : "" }}</p>
    <button v-if="notice && !dropsOpen" type="button" class="drop-notice btn btn-secondary pixel-frame"
      @click="openDrops">
      <PixelIcon name="spark" class="text-gold" />
      <span class="min-w-0 break-words">Novo drop: <strong>{{ itemPresentation(notice.itemId).name }}</strong></span>
    </button>

    <nav aria-label="Principal" class="tabbar">
      <RouterLink
        v-for="item in tabItems"
        :key="item.name"
        :to="{ name: item.name }"
        class="tab"
        :aria-current="section === item.name ? 'page' : undefined"
      >
        <PixelIcon :name="item.icon" />
        <span>{{ item.label }}</span>
      </RouterLink>
    </nav>

    <AdaptiveDialog v-model:open="moreOpen" title="Mais">
      <nav aria-label="Outras seções" class="more-links mb-4 grid gap-1">
        <RouterLink
          v-for="item in moreItems"
          :key="item.name"
          :to="{ name: item.name }"
          class="rail-link"
          :aria-current="section === item.name ? 'page' : undefined"
          @click="moreOpen = false"
        >
          <PixelIcon :name="item.icon" />
          <span>{{ item.label }}</span>
          <span v-if="item.name === 'market' && market.expiredCount > 0" class="nav-badge" data-testid="market-expired-badge-more">
            {{ market.expiredCount }}<span class="sr-only"> anúncios expirados aguardando recolhimento</span>
          </span>
        </RouterLink>
      </nav>
      <p class="text-sm text-ash">Conectado como</p>
      <p class="break-all font-bold" data-testid="account-username">{{ session.account?.username }}</p>
      <p class="break-all text-sm text-ash">{{ session.account?.email }}</p>
      <template #footer>
        <button type="button" class="btn btn-secondary pixel-frame" @click="logout">Sair da conta</button>
      </template>
    </AdaptiveDialog>

    <AdaptiveDialog v-model:open="dropsOpen" title="Drops recentes">
      <DropHistory v-if="dropsOpen" :entries="drops.entries" :loaded="drops.loaded" :failed="drops.failed" @select="inspectDrop" @retry="drops.load" />
    </AdaptiveDialog>
    <DropDetails :item="selectedDrop" @close="selectedDrop = null" />
    <AdaptiveDialog :open="unavailableDrop !== null" title="Drop indisponível"
      @update:open="(open) => { if (!open) unavailableDrop = null; }">
      <p>{{ unavailableDrop }}</p>
    </AdaptiveDialog>

    <RecruitDialog />
    <RenewDialog />
    <ReportDialog />
  </div>
</template>

<style scoped>
@media (width >= 48rem) {
  .shell {
    display: grid;
    grid-template-columns: 14rem minmax(0, 1fr);
  }
}

@media (width >= 80rem) {
  .shell {
    grid-template-columns: 15rem minmax(0, 1fr) 13rem;
  }

  .drops-shortcut,
  .drop-notice {
    display: none;
  }
}

.rail,
.drops-panel {
  position: sticky;
  top: 0;
  height: 100dvh;
  overflow-y: auto;
  background: var(--color-crypt);
}

.rail {
  flex-direction: column;
  border-right: 1px solid var(--color-iron);
}

.drops-panel {
  border-left: 1px solid var(--color-iron);
}
.drops-shortcut { position: relative; }
.drop-notice {
  position: fixed;
  z-index: 15;
  right: .7rem;
  bottom: calc(4rem + env(safe-area-inset-bottom));
  max-width: min(19rem, calc(100vw - 1.4rem));
  padding: .45rem .7rem;
  text-align: left;
}
@media (48rem <= width < 80rem) {
  .drop-notice { bottom: 1rem; }
}

.rail-link {
  display: flex;
  min-height: 2.75rem;
  align-items: center;
  gap: 0.75rem;
  padding: 0.5rem 0.75rem;
  border-left: 3px solid transparent;
  color: var(--color-ash);
  font-weight: 700;
}

.nav-badge {
  min-width: 1.5rem;
  margin-left: auto;
  padding: 0 0.375rem;
  background: var(--color-gold);
  color: var(--color-ink);
  font-size: 0.875rem;
  line-height: 1.5rem;
  text-align: center;
}

.tab-dot {
  position: absolute;
  top: 0.5rem;
  left: calc(50% + 0.5rem);
  width: 0.625rem;
  height: 0.625rem;
  background: var(--color-gold-bright);
}

.rail-link:hover {
  color: var(--color-bone);
}

.rail-secondary { font-size: 0.9rem; min-height: 2.5rem; }
.rail-divider { margin-top: 0.65rem; border-top: 1px solid var(--color-iron); padding-top: 0.7rem; }
.more-toggle.current { color: var(--color-gold-bright); }

.rail-link[aria-current="page"] {
  border-left-color: var(--color-gold);
  background: var(--color-slate);
  color: var(--color-parchment);
}

.rail-link[aria-current="page"] svg {
  color: var(--color-gold);
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  min-height: 3.5rem;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.5rem 1rem;
  border-bottom: 1px solid var(--color-iron);
  background: var(--color-ink);
}

@media (width >= 48rem) {
  .topbar {
    min-height: 4.5rem;
    padding-inline: 2rem;
  }
}

.tabbar {
  position: fixed;
  inset: auto 0 0;
  z-index: 20;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  padding-bottom: env(safe-area-inset-bottom);
  border-top: 1px solid var(--color-iron);
  background: var(--color-crypt);
}

/* Estilos sem camada vencem os utilitários do Tailwind; a visibilidade fica aqui. */
@media (width >= 48rem) {
  .tabbar {
    display: none;
  }
}

.tab {
  display: flex;
  min-height: 3.5rem;
  min-width: 0;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.125rem;
  border-top: 3px solid transparent;
  color: var(--color-ash);
  font-size: 0.75rem;
  font-weight: 700;
}

@media (width < 23rem) {
  .tab { font-size: 0.6875rem; }
}

.tab[aria-current="page"],
.tab.current {
  border-top-color: var(--color-gold);
  color: var(--color-parchment);
}

.tab[aria-current="page"] svg,
.tab.current svg {
  color: var(--color-gold);
}

/* O menu Mais só lista seções fora da barra inferior; acima de 48rem elas estão no menu lateral. */
@media (width >= 48rem) {
  .more-links {
    display: none;
  }
}
</style>
