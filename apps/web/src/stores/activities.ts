import {
  type Activity, activity as activitySchema, activityList, type Location, locationList, offlineReport, type OfflineReport,
} from "@medieval-rpg/contracts";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { describeError, request } from "../api/client";
import { useInventoryStore } from "./inventory";
import { useRosterStore } from "./roster";
import { useSessionStore } from "./session";

/** Item reservado para a atividade; os candidatos vêm de `reservableItems` da localidade. */
export interface ReservedItem {
  readonly itemId: string;
  readonly quantity: string;
}

export interface RenewalOutcome {
  readonly characterId: string;
  readonly ok: boolean;
  readonly message: string | null;
}

/**
 * Hipótese experimental (D-223 deixa a frequência em aberto): só abrir o relatório quando a última
 * visualização tiver ao menos 10 minutos. Intervalos menores aparecem apenas no painel da atividade.
 */
export const reportMinimumGapMs = 10 * 60_000;

function reportKey(accountId: string): string {
  return `medieval-rpg.report-seen.${accountId}`;
}

function readSeen(accountId: string): string | null {
  try {
    return localStorage.getItem(reportKey(accountId));
  } catch {
    return null;
  }
}

function writeSeen(accountId: string, value: string): void {
  try {
    localStorage.setItem(reportKey(accountId), value);
  } catch {
    // Sem armazenamento, o relatório volta a cobrir o período desde a última abertura da página.
  }
}

/**
 * Atividades e relatório offline. O servidor reconcilia o período a cada consulta; a interface só
 * exibe o estado confirmado e os resultados liquidados.
 */
export const useActivitiesStore = defineStore("activities", () => {
  const session = useSessionStore();
  /** Última atividade conhecida de cada personagem, ativa ou encerrada nesta sessão. */
  const byCharacter = ref(new Map<string, Activity>());
  const locations = ref<Location[] | null>(null);
  const report = ref<OfflineReport | null>(null);
  const syncing = ref(false);
  const loaded = ref(false);
  let reportBaseline: string | null = null;

  const active = computed(() => [...byCharacter.value.values()].filter((entry) => entry.finishedAt === null));

  function isActive(characterId: string): boolean {
    return byCharacter.value.get(characterId)?.finishedAt === null;
  }

  function remember(entry: Activity): void {
    const next = new Map(byCharacter.value);
    next.set(entry.characterId, entry);
    byCharacter.value = next;
  }

  async function loadLocations(): Promise<void> {
    if (locations.value === null) locations.value = await request("/activities/locations", locationList, { token: session.token });
  }

  /**
   * Carrega a última atividade de cada personagem e reconcilia as abertas; depois atualiza
   * personagens e inventário com o resultado liquidado.
   */
  async function sync(): Promise<void> {
    syncing.value = true;
    try {
      const latest = await request("/activities/latest", activityList, { token: session.token });
      const reconciled = await Promise.all(latest.map((entry) => entry.finishedAt !== null ? entry
        : request(`/activities/${entry.id}`, activitySchema, { token: session.token })));
      byCharacter.value = new Map(reconciled.map((entry) => [entry.characterId, entry]));
      loaded.value = true;
      await Promise.all([useRosterStore().load(), useInventoryStore().load()]);
    } finally {
      syncing.value = false;
    }
  }

  async function start(
    characterId: string, locationId: string, reserved: readonly ReservedItem[], idempotencyKey: string,
  ): Promise<Activity> {
    const started = await request("/activities", activitySchema, {
      method: "POST", body: { characterId, locationId, reserved }, token: session.token, idempotencyKey,
    });
    remember(started);
    await useInventoryStore().load();
    return started;
  }

  async function stop(id: string): Promise<void> {
    remember(await request(`/activities/${id}/stop`, activitySchema, { method: "POST", token: session.token }));
    await Promise.all([useRosterStore().load(), useInventoryStore().load()]);
  }

  /** Renovação coletiva: cada personagem recebe sucesso ou falha individual (D-216). */
  async function renew(characterIds: readonly string[], locationId: string, keys: (characterId: string) => string) {
    const outcomes: RenewalOutcome[] = [];
    for (const characterId of characterIds) {
      try {
        await start(characterId, locationId, [], keys(characterId));
        outcomes.push({ characterId, ok: true, message: null });
      } catch (error) {
        outcomes.push({ characterId, ok: false, message: describeError(error) });
      }
    }
    return outcomes;
  }

  /** Busca o relatório desde a última visualização registrada neste navegador. */
  async function loadReport(): Promise<void> {
    const accountId = session.account?.id;
    if (accountId === undefined) return;
    const seen = readSeen(accountId);
    const since = seen ?? new Date().toISOString();
    const result = await request(`/activities/report?since=${encodeURIComponent(since)}`, offlineReport, { token: session.token });
    reportBaseline = result.generatedAt;
    if (seen === null) {
      writeSeen(accountId, result.generatedAt);
      return;
    }
    const gap = Date.parse(result.generatedAt) - Date.parse(result.since);
    if (result.characters.length === 0 || gap < reportMinimumGapMs) {
      writeSeen(accountId, result.generatedAt);
      report.value = null;
      return;
    }
    report.value = result;
  }

  function acknowledgeReport(): void {
    const accountId = session.account?.id;
    if (accountId !== undefined && reportBaseline !== null) writeSeen(accountId, reportBaseline);
    report.value = null;
  }

  function forget(characterId: string): void {
    const next = new Map(byCharacter.value);
    next.delete(characterId);
    byCharacter.value = next;
  }

  function reset(): void {
    byCharacter.value = new Map();
    loaded.value = false;
    locations.value = null;
    report.value = null;
    reportBaseline = null;
  }

  return {
    byCharacter, locations, report, syncing, loaded, active, isActive,
    loadLocations, sync, start, stop, renew, loadReport, acknowledgeReport, forget, reset,
  };
});
