import type { InjectionKey, Ref } from "vue";
import { computed, inject } from "vue";
import type { RouteLocationNormalized, RouteLocationRaw } from "vue-router";
import { useRoute, useRouter } from "vue-router";

/**
 * Palco persistente do jogo: a última rota de palco continua montada enquanto um painel está aberto.
 * Os componentes do palco leem a rota do palco, não a rota global, que pode ser a de um painel.
 */
export interface StageContext {
  readonly route: Readonly<Ref<RouteLocationNormalized>>;
  /** Troca a rota do palco; com um painel aberto, só o palco muda e o painel permanece. */
  replace(to: RouteLocationRaw): Promise<void>;
}

export const stageKey: InjectionKey<StageContext> = Symbol("stage");

export function useStage(): StageContext {
  const injected = inject(stageKey, null);
  if (injected !== null) return injected;
  const route = useRoute();
  const router = useRouter();
  return { route: computed(() => route), replace: async (to) => { await router.replace(to); } };
}
