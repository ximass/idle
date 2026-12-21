<script setup lang="ts">
import type { ActivityDrop, EquipmentInstance } from "@medieval-rpg/contracts";
import { computed, nextTick, onMounted, onUnmounted, provide, ref, shallowRef, watch, watchEffect } from "vue";
import { type RouteLocationNormalized, type RouteLocationRaw, useRoute, useRouter } from "vue-router";
import { describeError } from "../api/client";
import { connectPresence } from "../api/presence";
import { clearNotice, hudNotice, showNotice } from "../composables/hudNotice";
import { useNavBadges } from "../composables/navBadges";
import { activityCategory, isCombatActivity, isProfessionActivity } from "../activity";
import { itemPresentation } from "../content/labels";
import QuestClaimDialog from "../dialogs/QuestClaimDialog.vue";
import QuestListDialog from "../dialogs/QuestListDialog.vue";
import RecruitDialog from "../dialogs/RecruitDialog.vue";
import RenewDialog from "../dialogs/RenewDialog.vue";
import ReportDialog from "../dialogs/ReportDialog.vue";
import { moreItems, navItems } from "../navigation";
import { resolveStageRoute } from "../router";
import { type StageContext, stageKey } from "../stage";
import { useActivitiesStore } from "../stores/activities";
import { useBadgesStore } from "../stores/badges";
import { useDropsStore } from "../stores/drops";
import { useInventoryStore } from "../stores/inventory";
import { useMarketStore } from "../stores/market";
import { useQuestsStore } from "../stores/quests";
import { useRosterStore } from "../stores/roster";
import { useSessionStore } from "../stores/session";
import { useUiStore } from "../stores/ui";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import CombatDropRail from "./CombatDropRail.vue";
import DropDetails from "./DropDetails.vue";
import DropHistory from "./DropHistory.vue";
import GameDock from "./GameDock.vue";
import GamePanel from "./GamePanel.vue";
import PixelIcon from "./PixelIcon.vue";
import ItemArtIcon from "./ItemArtIcon.vue";
import StageHud from "./StageHud.vue";

const route = useRoute();
const router = useRouter();
const session = useSessionStore();
const roster = useRosterStore();
const inventory = useInventoryStore();
const market = useMarketStore();
const activities = useActivitiesStore();
const drops = useDropsStore();
const quests = useQuestsStore();
const badgeStore = useBadgesStore();
const ui = useUiStore();
const badges = useNavBadges();

const moreOpen = ref(false);
const menuTitle = ref("Mais");
const dropsOpen = ref(false);
const selectedDrop = ref<EquipmentInstance | null>(null);
const unavailableDrop = ref<string | null>(null);
const notice = ref<ActivityDrop | null>(null);
const failure = ref<string | null>(null);
let noticeTimer: ReturnType<typeof setTimeout> | undefined;
let selection = 0;
let disposed = false;

// Palco persistente: a última rota de palco segue montada enquanto um painel está aberto, e a cena não reinicia.
const stageRoute = shallowRef<RouteLocationNormalized | null>(null);
watch(() => router.currentRoute.value, (to) => {
  if (to.meta.layer !== "panel") stageRoute.value = to;
}, { immediate: true, flush: "sync" });
// Acesso direto a um painel: o palco de fundo é o Acampamento.
if (stageRoute.value === null) {
  void resolveStageRoute("/").then((resolved) => {
    if (stageRoute.value === null && !disposed) stageRoute.value = resolved;
  });
}

const stage: StageContext = {
  route: computed(() => stageRoute.value ?? route),
  async replace(to: RouteLocationRaw): Promise<void> {
    if (route.meta.layer !== "panel") {
      await router.replace(to);
      return;
    }
    const resolved = await resolveStageRoute(to);
    if (!disposed && route.meta.layer === "panel") stageRoute.value = resolved;
  },
};
provide(stageKey, stage);

function closePanel(): void {
  const target = stageRoute.value;
  void router.push(target === null ? { name: "home" } : { name: target.name ?? "home", params: target.params, query: target.query, hash: target.hash });
}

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

// Outros componentes (relatório de retorno) pedem a lista de drops pelo store de interface.
watch(() => ui.dropsRequest, openDrops);

// Diário de missões aberto pelo HUD; receber uma missão pronta abre a confirmação.
const claimOpen = ref(false);
const claimId = ref<string | null>(null);
function claimQuest(questId: string): void {
  ui.questsOpen = false;
  claimId.value = questId;
  claimOpen.value = true;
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

/** Coleta e fabricação não são expedições: o detalhe da atividade pertence às profissões. */
const professionActivity = computed(() => {
  const { id } = route.params;
  const activity = route.name === "expedition" && typeof id === "string" ? activities.byCharacter.get(id) : undefined;
  return activity !== undefined && isProfessionActivity(activity) ? activity : undefined;
});

const combatDropActivityId = computed(() => {
  const { id, activityId } = route.params;
  const activity = route.name === "expedition" && typeof id === "string" ? activities.byCharacter.get(id)
    : route.name === "dungeon" && typeof activityId === "string"
      ? activities.active.find(entry => entry.id === activityId && activityCategory(entry) === "dungeon")
      : undefined;
  return isCombatActivity(activity) ? activity?.id : undefined;
});
const combatDrops = computed(() => combatDropActivityId.value === undefined ? []
  : drops.entries.filter(entry => entry.activityId === combatDropActivityId.value));

const section = computed(() => {
  if (route.name === "character") return "team";
  if (professionActivity.value !== undefined) return "professions";
  if (route.name === "expedition" || route.name === "dungeon" || route.name === "replay" || route.name === "dungeon-replay") return "expeditions";
  if (route.name === "arena-replay" || route.name === "ranked-replay") return "arena";
  if (route.name === "arena-ranking") return "arena";
  return route.name;
});
const moreActive = computed(() => moreItems.some(({ name }) => name === section.value));

/** Seções abrem como painéis sobre o palco; atividades (combate, coleta, acampamento) ocupam a tela. */
const panelOpen = computed(() => route.meta.layer === "panel");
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
    // Avisos e atalhos do HUD: missão atual, localidades (reinício rápido) e avisos da dock; falhas não bloqueiam o jogo.
    void quests.load().catch(() => undefined);
    void activities.loadLocations().catch(() => undefined);
    // O retorno reconcilia as atividades antes do relatório, que só lista o que foi liquidado.
    await activities.sync();
    void badgeStore.refresh();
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

function openMenu(title: string): void {
  menuTitle.value = title;
  moreOpen.value = true;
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
  <div class="game" :class="{ 'has-combat-drop-rail': combatDropActivityId !== undefined }">
    <h1 v-if="!panelOpen" class="sr-only">{{ title }}</h1>
    <StageHud :drops-open="dropsOpen" :data-covered="panelOpen" :data-drop-rail="combatDropActivityId !== undefined"
      @drops="openDrops" @menu="openMenu('Conta')" />

    <main class="game-main">
      <div class="stage-host" :inert="panelOpen" :data-covered="panelOpen">
        <RouterView v-if="stageRoute" :route="stageRoute" />
      </div>
      <GamePanel v-if="panelOpen" :title="title" :gold="inventory.inventory?.gold ?? null"
        :expanded="route.name === 'capital' || route.name === 'guide'" @close="closePanel">
        <RouterView />
      </GamePanel>
    </main>

    <CombatDropRail v-if="combatDropActivityId !== undefined" :key="combatDropActivityId" class="stage-drop-rail"
      :entries="combatDrops" :open="dropsOpen" :unread="drops.hasUnread" :loaded="drops.loaded" :failed="drops.failed"
      :newest-id="notice?.id" @history="openDrops" @inspect="inspectDrop" />

    <div v-if="failure" role="alert" class="sync-failure hud-card pixel-frame">
      <p class="min-w-0 flex-1 text-ember">{{ failure }}</p>
      <button type="button" class="btn btn-secondary pixel-frame" @click="load">Tentar de novo</button>
    </div>

    <div v-if="hudNotice" class="hud-notice hud-card pixel-frame" :class="{ error: hudNotice.tone === 'error' }"
      :role="hudNotice.tone === 'error' ? 'alert' : 'status'" data-testid="hud-notice">
      <p class="min-w-0 flex-1 break-words">{{ hudNotice.text }}</p>
      <button type="button" class="notice-close" aria-label="Dispensar aviso" @click="clearNotice"><PixelIcon name="close" /></button>
    </div>

    <p class="sr-only" role="status">{{ notice ? `Novo drop: ${itemPresentation(notice.itemId).name}.` : "" }}</p>
    <button v-if="notice && !dropsOpen" type="button" class="drop-notice btn btn-secondary pixel-frame"
      @click="openDrops">
      <ItemArtIcon :definition-id="notice.itemId" :fallback="itemPresentation(notice.itemId).icon" class="text-gold" />
      <span class="min-w-0 break-words">Novo drop: <strong>{{ itemPresentation(notice.itemId).name }}</strong></span>
    </button>

    <GameDock :section="section" :more-active="moreActive" :more-open="moreOpen" @more="openMenu('Mais')" />

    <AdaptiveDialog v-model:open="moreOpen" :title="menuTitle">
      <nav aria-label="Outras seções" class="more-links mb-3 grid grid-cols-2 gap-1">
        <RouterLink
          v-for="item in moreItems"
          :key="item.name"
          :to="{ name: item.name }"
          class="more-link"
          :aria-current="section === item.name ? 'page' : undefined"
          @click="moreOpen = false"
        >
          <PixelIcon :name="item.icon" />
          <span class="min-w-0 wrap-anywhere">{{ item.label }}</span>
          <span v-if="badges[item.name]" class="nav-badge" :data-testid="item.name === 'market' ? 'market-expired-badge-more' : `nav-badge-${item.name}-more`">
            {{ badges[item.name]?.count }}<span class="sr-only">{{ badges[item.name]?.label }}</span>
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

    <AdaptiveDialog v-model:open="dropsOpen" title="Drops recentes" width="wide">
      <DropHistory v-if="dropsOpen" :entries="drops.entries" :loaded="drops.loaded" :failed="drops.failed" @select="inspectDrop" @retry="drops.load" />
    </AdaptiveDialog>
    <DropDetails :item="selectedDrop" @close="selectedDrop = null" />
    <AdaptiveDialog :open="unavailableDrop !== null" title="Drop indisponível"
      @update:open="(open) => { if (!open) unavailableDrop = null; }">
      <p>{{ unavailableDrop }}</p>
    </AdaptiveDialog>

    <QuestListDialog v-model:open="ui.questsOpen" @claim="claimQuest" />
    <QuestClaimDialog v-model:open="claimOpen" :quest-id="claimId" @done="(message) => showNotice(message)" />
    <RecruitDialog />
    <RenewDialog />
    <ReportDialog />
  </div>
</template>

<style scoped>
.game {
  --combat-bar-bottom: calc(var(--dock-h) + .25rem);
  position: relative;
  height: 100dvh;
  min-width: 0;
  overflow: hidden;
  background: var(--color-ink);
}

/* Atalhos sob os retratos e a missão ocupam uma segunda linha do HUD. */
.game:has(.restart-tab) {
  --combat-top: calc(var(--hud-top-h) + 3.125rem);
}

@media (width < 48rem) {
  .game:has(.quest-tab) {
    --combat-top: calc(var(--hud-top-h) + 3.125rem);
  }
}

.game-main {
  position: absolute;
  inset: 0;
}

.stage-host {
  position: absolute;
  inset: 0;
}

/* No celular o painel é uma tela própria: o palco fica escondido atrás, sem ser desmontado. */
@media (width < 48rem) {
  .stage-host[data-covered="true"],
  .game :deep(.hud-top[data-covered="true"]) {
    visibility: hidden;
  }
}

/* No desktop os retratos e a conta continuam acessíveis; a segunda linha invadiria a janela.
 * Ações de atividade continuam no palco e na equipe de Mundo. */
@media (width >= 48rem) {
  .game :deep(.hud-top[data-covered="true"] .restart-tab) {
    visibility: hidden;
  }
}

.sync-failure {
  position: absolute;
  z-index: 42;
  top: calc(var(--hud-top-h) + 0.25rem);
  left: 50%;
  display: flex;
  width: min(32rem, calc(100% - 1rem));
  translate: -50% 0;
  align-items: center;
  gap: 0.75rem;
  padding: 0.5rem 0.75rem;
  --frame-line: var(--color-blood);
}

.hud-notice {
  position: absolute;
  z-index: 43;
  top: calc(var(--hud-top-h) + 3.5rem);
  left: 50%;
  display: flex;
  width: min(26rem, calc(100% - 1rem));
  translate: -50% 0;
  align-items: center;
  gap: 0.5rem;
  padding: 0.375rem 0.375rem 0.375rem 0.75rem;
  --frame-line: var(--color-moss);
}

.hud-notice.error {
  --frame-line: var(--color-blood);
  color: var(--color-ember);
}

.notice-close {
  display: grid;
  min-width: 2.75rem;
  min-height: 2.75rem;
  place-items: center;
  color: var(--color-ash);
  cursor: pointer;
}

.drop-notice {
  position: absolute;
  z-index: 44;
  right: 0.7rem;
  bottom: calc(var(--dock-h) + 0.5rem);
  max-width: min(19rem, calc(100vw - 1.4rem));
  padding: 0.45rem 0.7rem;
  text-align: left;
}

.game:has(.combat-frame) .drop-notice {
  bottom: calc(var(--dock-h) + 4rem);
}

.stage-drop-rail { display: none; }

@media (width >= 64rem) and (height >= 25rem) {
  .has-combat-drop-rail .drop-notice,
  .game :deep(.hud-top[data-drop-rail="true"] .drops-shortcut) {
    display: none;
  }

  .stage-drop-rail {
    position: absolute;
    z-index: 34;
    inset: auto clamp(.5rem, 1.25vw, 1rem) calc(var(--combat-bar-bottom) + 3.875rem) auto;
    display: flex;
    width: min(17rem, 23vw);
  }
}

@media (width >= 80rem) {
  .game { --combat-bar-bottom: .75rem; }
}

@media (width < 48rem) {
  .game:has(.combat-frame) .drop-notice {
    top: calc(var(--combat-top, var(--hud-top-h)) + 4rem);
    bottom: auto;
  }
}

.more-link {
  display: flex;
  min-height: 2.75rem;
  align-items: center;
  gap: 0.4rem;
  padding: 0.35rem 0.4rem;
  border-left: 3px solid transparent;
  background: var(--color-ink);
  color: var(--color-ash);
  font-weight: 700;
}

.more-link :deep(svg),
.more-link .nav-badge { flex: none; }

.more-link:hover {
  color: var(--color-bone);
}

.more-link[aria-current="page"] {
  border-left-color: var(--color-gold);
  background: var(--color-slate);
  color: var(--color-parchment);
}

.more-link[aria-current="page"] svg {
  color: var(--color-gold);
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

/* O menu só lista seções fora da dock; no desktop todas estão na dock. */
@media (width >= 48rem) {
  .more-links {
    display: none;
  }
}
</style>
