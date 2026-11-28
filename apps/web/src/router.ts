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
        { path: "equipe", name: "team", component: () => import("./views/TeamView.vue"), meta: { title: "Equipe" } },
        {
          path: "equipe/:id",
          name: "character",
          component: () => import("./views/CharacterView.vue"),
          props: true,
          meta: { title: "Personagem" },
        },
        {
          path: "equipe/:id/combate/:activityId",
          name: "replay",
          component: () => import("./views/ReplayView.vue"),
          props: true,
          meta: { title: "Último combate" },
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
