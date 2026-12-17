import { createRouter, createWebHistory, type RouteLocationNormalized, type RouteLocationRaw } from "vue-router";
import { scrollPanelTo } from "./panelScroll";
import { useSessionStore } from "./stores/session";

declare module "vue-router" {
  interface RouteMeta {
    title?: string;
    guest?: boolean;
    /** `stage`: atividade central em tela cheia; `panel`: seção secundária sobreposta ao palco. */
    layer?: "stage" | "panel";
  }
}

export const router = createRouter({
  history: createWebHistory(),
  scrollBehavior(to, from) {
    // A página nunca rola dentro do jogo: o palco ocupa a tela e os painéis rolam por dentro.
    if (to.meta.layer === "panel") {
      if (to.name === "guide" && to.hash) {
        const topic = document.getElementById(to.hash.slice(1));
        if (topic) {
          if (to.name === from.name) topic.focus({ preventScroll: true });
          scrollPanelTo(topic);
          return false;
        }
      }
      if (to.path !== from.path) scrollPanelTo(null);
      return false;
    }
    if (to.meta.layer === "stage") return false;
    return to.path === from.path ? undefined : { top: 0 };
  },
  routes: [
    {
      path: "/entrar",
      name: "auth",
      component: () => import("./views/AuthView.vue"),
      meta: { guest: true, title: "Entrar" },
    },
    {
      path: "/",
      component: () => import("./components/AppShell.vue"),
      children: [
        { path: "", name: "home", component: () => import("./views/HomeView.vue"), meta: { layer: "stage", title: "Acampamento" } },
        {
          path: "expedicoes",
          name: "expeditions",
          component: () => import("./views/ExpeditionsView.vue"),
          meta: { layer: "panel", title: "Mundo" },
        },
        {
          path: "expedicoes/:id",
          name: "expedition",
          component: () => import("./views/ExpeditionView.vue"),
          props: true,
          meta: { layer: "stage", title: "Expedição" },
        },
        {
          path: "dungeons/:activityId",
          name: "dungeon",
          component: () => import("./views/DungeonView.vue"),
          props: true,
          meta: { layer: "stage", title: "Dungeon" },
        },
        {
          path: "profissoes",
          name: "professions",
          component: () => import("./views/ProfessionsView.vue"),
          meta: { layer: "panel", title: "Profissões" },
        },
        {
          path: "capital",
          name: "capital",
          component: () => import("./views/CapitalView.vue"),
          meta: { layer: "panel", title: "Capital" },
        },
        {
          path: "mercado",
          name: "market",
          component: () => import("./views/MarketView.vue"),
          meta: { layer: "panel", title: "Mercado" },
        },
        { path: "equipe", name: "team", component: () => import("./views/TeamView.vue"), meta: { layer: "panel", title: "Heróis" } },
        {
          path: "equipe/:id",
          name: "character",
          component: () => import("./views/CharacterView.vue"),
          props: true,
          meta: { layer: "panel", title: "Ficha" },
        },
        {
          path: "expedicoes/:id/combate/:activityId",
          alias: "/equipe/:id/combate/:activityId",
          name: "replay",
          component: () => import("./views/ReplayView.vue"),
          props: true,
          meta: { layer: "stage", title: "Último combate" },
        },
        {
          path: "dungeons/:activityId/combate",
          name: "dungeon-replay",
          component: () => import("./views/ReplayView.vue"),
          props: (route) => ({ activityId: route.params.activityId, dungeon: true }),
          meta: { layer: "stage", title: "Último combate" },
        },
        { path: "arena", name: "arena", component: () => import("./views/ArenaView.vue"), meta: { layer: "panel", title: "Arena" } },
        {
          path: "arena/ranking",
          name: "arena-ranking",
          component: () => import("./views/ArenaRankingView.vue"),
          meta: { layer: "panel", title: "Ranking da arena" },
        },
        {
          path: "arena/treinos/:matchId",
          name: "arena-replay",
          component: () => import("./views/ArenaReplayView.vue"),
          props: true,
          meta: { layer: "stage", title: "Treino" },
        },
        {
          path: "arena/ranqueada/:matchId",
          name: "ranked-replay",
          component: () => import("./views/ArenaReplayView.vue"),
          props: (route) => ({ matchId: route.params.matchId, ranked: true }),
          meta: { layer: "stage", title: "Replay" },
        },
        {
          path: "inventario",
          name: "inventory",
          component: () => import("./views/InventoryView.vue"),
          meta: { layer: "panel", title: "Bolsa" },
        },
        {
          path: "guia",
          name: "guide",
          component: () => import("./views/GuideView.vue"),
          meta: { layer: "panel", title: "Guia do jogo" },
        },
      ],
    },
    { path: "/:path(.*)*", redirect: "/" },
  ],
});

router.beforeEach((to) => {
  const session = useSessionStore();
  if (session.status === "anonymous" && !to.meta.guest) return { name: "auth" };
  if (session.status === "authenticated" && to.meta.guest) return { name: "home" };
  return true;
});

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} | RPG Idle Medieval` : "RPG Idle Medieval";
});

/**
 * Rota de palco com os componentes preguiçosos já carregados, para o `RouterView` renderizá-la sem uma navegação
 * (acesso direto a um painel, ou troca do palco enquanto um painel está aberto).
 */
export async function resolveStageRoute(to: RouteLocationRaw): Promise<RouteLocationNormalized> {
  const resolved = router.resolve(to);
  for (const record of resolved.matched) {
    for (const [name, component] of Object.entries(record.components ?? {})) {
      const lazy = typeof component === "function" && !("displayName" in component) && !("props" in component) && !("__vccOpts" in component);
      if (!lazy) continue;
      const loaded: unknown = await (component as () => Promise<unknown>)();
      const module = loaded as { default?: typeof component };
      if (record.components) record.components[name] = module.default ?? (loaded as typeof component);
    }
  }
  return { ...resolved, name: resolved.name ?? "home" };
}
