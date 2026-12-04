import { createRouter, createWebHistory } from "vue-router";
import { battlefieldHash } from "./activity";
import { useSessionStore } from "./stores/session";

declare module "vue-router" {
  interface RouteMeta {
    title?: string;
    guest?: boolean;
  }
}

export const router = createRouter({
  history: createWebHistory(),
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition;
    if ((to.name === "expedition" || to.name === "dungeon") && to.hash === battlefieldHash) return;
    if (to.name === "guide" && to.hash) {
      const topic = document.getElementById(to.hash.slice(1));
      if (topic) {
        if (to.name === from.name) topic.focus({ preventScroll: true });
        return { el: topic, top: 84 };
      }
    }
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
        { path: "", name: "home", component: () => import("./views/HomeView.vue"), meta: { title: "Início" } },
        {
          path: "expedicoes",
          name: "expeditions",
          component: () => import("./views/ExpeditionsView.vue"),
          meta: { title: "Expedições" },
        },
        {
          path: "expedicoes/:id",
          name: "expedition",
          component: () => import("./views/ExpeditionView.vue"),
          props: true,
          meta: { title: "Expedição" },
        },
        {
          path: "dungeons/:activityId",
          name: "dungeon",
          component: () => import("./views/DungeonView.vue"),
          props: true,
          meta: { title: "Dungeon" },
        },
        {
          path: "profissoes",
          name: "professions",
          component: () => import("./views/ProfessionsView.vue"),
          meta: { title: "Profissões" },
        },
        {
          path: "capital",
          name: "capital",
          component: () => import("./views/CapitalView.vue"),
          meta: { title: "Capital" },
        },
        {
          path: "mercado",
          name: "market",
          component: () => import("./views/MarketView.vue"),
          meta: { title: "Mercado" },
        },
        { path: "equipe", name: "team", component: () => import("./views/TeamView.vue"), meta: { title: "Equipe" } },
        {
          path: "equipe/:id",
          name: "character",
          component: () => import("./views/CharacterView.vue"),
          props: true,
          meta: { title: "Personagem" },
        },
        {
          path: "expedicoes/:id/combate/:activityId",
          alias: "/equipe/:id/combate/:activityId",
          name: "replay",
          component: () => import("./views/ReplayView.vue"),
          props: true,
          meta: { title: "Último combate" },
        },
        {
          path: "dungeons/:activityId/combate",
          name: "dungeon-replay",
          component: () => import("./views/ReplayView.vue"),
          props: (route) => ({ activityId: route.params.activityId, dungeon: true }),
          meta: { title: "Último combate" },
        },
        { path: "arena", name: "arena", component: () => import("./views/ArenaView.vue"), meta: { title: "Arena" } },
        {
          path: "arena/ranking",
          name: "arena-ranking",
          component: () => import("./views/ArenaRankingView.vue"),
          meta: { title: "Ranking da arena" },
        },
        {
          path: "arena/treinos/:matchId",
          name: "arena-replay",
          component: () => import("./views/ArenaReplayView.vue"),
          props: true,
          meta: { title: "Treino" },
        },
        {
          path: "arena/ranqueada/:matchId",
          name: "ranked-replay",
          component: () => import("./views/ArenaReplayView.vue"),
          props: (route) => ({ matchId: route.params.matchId, ranked: true }),
          meta: { title: "Replay" },
        },
        {
          path: "inventario",
          name: "inventory",
          component: () => import("./views/InventoryView.vue"),
          meta: { title: "Inventário" },
        },
        {
          path: "guia",
          name: "guide",
          component: () => import("./views/GuideView.vue"),
          meta: { title: "Guia do jogo" },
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
