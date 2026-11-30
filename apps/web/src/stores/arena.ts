import {
  type ArenaOverview, arenaConfiguration, arenaOverview, type TrainingMatch, type TrainingOpponent, type TrioFormation,
  trainingMatch, trainingMatchList,
} from "@medieval-rpg/contracts";
import { defineStore } from "pinia";
import { ref } from "vue";
import { request } from "../api/client";
import { useSessionStore } from "./session";

export const useArenaStore = defineStore("arena", () => {
  const session = useSessionStore();
  const overview = ref<ArenaOverview | null>(null);
  const history = ref<TrainingMatch[] | null>(null);
  /** Instante, no relógio do navegador, em que o intervalo informado pelo servidor termina. */
  const readyAt = ref(0);

  async function loadOverview(): Promise<void> {
    const next = await request("/arena", arenaOverview, { token: session.token });
    overview.value = next;
    readyAt.value = Date.now() + next.trainingAvailableInMs;
  }

  async function load(): Promise<void> {
    const [, nextHistory] = await Promise.all([
      loadOverview(),
      request("/arena/training", trainingMatchList, { token: session.token }),
    ]);
    history.value = nextHistory;
  }

  async function configure(formation: TrioFormation): Promise<void> {
    const revision = overview.value?.configuration?.revision ?? 0;
    const configuration = await request("/arena/configuration", arenaConfiguration, {
      method: "PUT", body: { formation, revision }, token: session.token,
    });
    if (overview.value !== null) overview.value = { ...overview.value, configuration };
  }

  /** O servidor captura os snapshots, simula e devolve o resultado confirmado. */
  async function train(opponent: TrainingOpponent, idempotencyKey: string): Promise<TrainingMatch> {
    const match = await request("/arena/training", trainingMatch, {
      method: "POST", body: { opponent }, token: session.token, idempotencyKey,
    });
    const limit = overview.value?.rules.historyLimit ?? 20;
    history.value = [match, ...(history.value ?? []).filter(({ id }) => id !== match.id)].slice(0, limit);
    readyAt.value = Date.now() + (overview.value?.rules.trainingIntervalMs ?? 0);
    return match;
  }

  return { overview, history, readyAt, load, loadOverview, configure, train };
});
