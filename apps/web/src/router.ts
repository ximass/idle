import { createRouter, createWebHistory } from "vue-router";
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
    return savedPosition ?? (to.path === from.path ? undefined : { top: 0 });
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
        { path: "arena", name: "arena", component: () => import("./views/ArenaView.vue"), meta: { title: "Arena" } },
        {
          path: "arena/treinos/:matchId",
          name: "arena-replay",
          component: () => import("./views/ArenaReplayView.vue"),
          props: true,
          meta: { title: "Treino" },
        },
        {
          path: "inventario",
          name: "inventory",
          component: () => import("./views/InventoryView.vue"),
          meta: { title: "Inventário" },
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
