import {
  type Activity, type ActivityPace, activity as activitySchema, activityList, type CraftingQueueEntry, type Location, locationList, offlineReport, type OfflineReport, type TrioFormation,
} from "@medieval-rpg/contracts";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { isCombatActivity } from "../activity";
import { describeError, request } from "../api/client";
import { useDropsStore } from "./drops";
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
  /** Aviso de um início bem-sucedido, por exemplo reserva reduzida por falta de estoque. */
  readonly note: string | null;
}

/** Como reiniciar um personagem: a localidade, a reserva já limitada ao estoque e a chave da tentativa. */
export interface RenewalPlan {
  readonly locationId: string;
  readonly reserved: readonly ReservedItem[];
  readonly potionThresholdPercent?: number | undefined;
  /** Ausente em localidades sem ritmos. */
  readonly pace?: ActivityPace | undefined;
  readonly key: string;
  readonly note?: string | null;
  readonly onStarted?: () => void;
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
  /** Instante (relógio do navegador) da última sincronização concluída com sucesso. */
  const lastSyncedAt = ref<number | null>(null);
  /** Instante em que o resultado de uma atividade aberta foi relido sozinho, sem sincronizar a conta. */
  const refreshedAt = ref(new Map<string, number>());
  let reportBaseline: string | null = null;

  const active = computed(() => [...new Map([...byCharacter.value.values()]
    .filter((entry) => entry.finishedAt === null).map((entry) => [entry.id, entry])).values()]);

  function isActive(characterId: string): boolean {
    return byCharacter.value.get(characterId)?.finishedAt === null;
  }

  /** Atividade de combate aberta: as mudanças de build a encerram; coleta e fabricação não (D-309). */
  function isCombatActive(characterId: string): boolean {
    return isCombatActivity(byCharacter.value.get(characterId));
  }

  function indexActivity(target: Map<string, Activity>, entry: Activity): void {
    if (entry.party === undefined) {
      target.set(entry.characterId, entry);
      return;
    }
    for (const { characterId, result } of entry.party) {
      target.set(characterId, { ...entry, characterId, result });
    }
  }

  function remember(entry: Activity, started = false): void {
    const next = new Map(byCharacter.value);
    // Encerrar uma atividade histórica não deve substituir uma atividade mais nova do personagem.
    const updates = new Map<string, Activity>();
    indexActivity(updates, entry);
    for (const [id, update] of updates) {
      const known = next.get(id);
      if (known === undefined || known.id === update.id || (started && update.startedAt >= known.startedAt)) next.set(id, update);
    }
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
      const before = byCharacter.value;
      const latest = await request("/activities/latest", activityList, { token: session.token });
      const open = new Map(latest.filter((entry) => entry.finishedAt === null).map((entry) => [entry.id, entry]));
      const reconciled = await Promise.all([...open.keys()].map((id) =>
        request(`/activities/${id}`, activitySchema, { token: session.token })));
      const next = new Map(latest.map((entry) => [entry.characterId, entry]));
      for (const entry of reconciled) {
        const updates = new Map<string, Activity>();
        indexActivity(updates, entry);
        for (const [id, update] of updates) if (next.get(id)?.id === update.id) next.set(id, update);
      }
      // Um início confirmado durante a consulta tem precedência sobre a lista lida antes dele.
      for (const [id, known] of byCharacter.value) {
        if (before.get(id) === known) continue;
        const fetched = next.get(id);
        if (!fetched || (known.id !== fetched.id && known.startedAt >= fetched.startedAt) ||
          (known.id === fetched.id && known.finishedAt !== null && fetched.finishedAt === null)) next.set(id, known);
      }
      for (const [id, removed] of before) {
        if (!byCharacter.value.has(id) && next.get(id)?.id === removed.id) next.delete(id);
      }
      byCharacter.value = next;
      loaded.value = true;
      await Promise.all([useRosterStore().load(), useInventoryStore().load()]);
      void useDropsStore().load();
      lastSyncedAt.value = Date.now();
    } finally {
      syncing.value = false;
    }
  }

  /**
   * Atualiza só o resultado de uma atividade em andamento, sem recarregar a conta. O encerramento fica para `sync`:
   * a cena ainda pode estar mostrando o golpe final.
   */
  async function refreshOpen(id: string, signal?: AbortSignal): Promise<void> {
    const entry = await request(`/activities/${id}`, activitySchema, { token: session.token, ...(signal === undefined ? {} : { signal }) });
    if (entry.finishedAt !== null) return;
    remember(entry);
    refreshedAt.value = new Map(refreshedAt.value).set(id, Date.now());
  }

  async function start(
    characterId: string, locationId: string, reserved: readonly ReservedItem[], idempotencyKey: string,
    potionThresholdPercent?: number, pace?: ActivityPace,
  ): Promise<Activity> {
    const started = await request("/activities", activitySchema, {
      method: "POST", body: { characterId, locationId, reserved, potionThresholdPercent, pace }, token: session.token, idempotencyKey,
    });
    remember(started, true);
    await useInventoryStore().load();
    return started;
  }

  async function startTrio(
    formation: TrioFormation, locationId: string, reserved: readonly ReservedItem[], idempotencyKey: string,
    potionThresholdPercent?: number,
  ): Promise<Activity> {
    const started = await request("/activities/trio", activitySchema, {
      method: "POST", body: { formation, locationId, reserved, potionThresholdPercent }, token: session.token, idempotencyKey,
    });
    remember(started, true);
    // A sincronização da conta pode atualizar o inventário se esta consulta falhar.
    void useInventoryStore().load().catch(() => undefined);
    return started;
  }

  /** Coleta e fabricação (M4.01): o servidor confirma o início; a fila de fabricação reserva insumos e ouro. */
  async function startGathering(characterId: string, nodeId: string, idempotencyKey: string): Promise<Activity> {
    const started = await request("/professions/gathering", activitySchema, {
      method: "POST", body: { characterId, nodeId }, token: session.token, idempotencyKey,
    });
    remember(started, true);
    return started;
  }

  async function startCrafting(
    characterId: string, queue: readonly CraftingQueueEntry[], idempotencyKey: string,
  ): Promise<Activity> {
    const started = await request("/professions/crafting", activitySchema, {
      method: "POST", body: { characterId, queue }, token: session.token, idempotencyKey,
    });
    remember(started, true);
    // A reserva já foi confirmada; uma falha ao reler o inventário não desfaz o início.
    void useInventoryStore().load().catch(() => undefined);
    return started;
  }

  async function stop(id: string): Promise<void> {
    remember(await request(`/activities/${id}/stop`, activitySchema, { method: "POST", token: session.token }));
    await Promise.all([useRosterStore().load(), useInventoryStore().load()]);
    void useDropsStore().load();
  }

  /**
   * Renovação coletiva: cada personagem recebe sucesso ou falha individual (D-216). O plano de cada um é resolvido só
   * na vez dele, com o estoque já descontado das reservas dos anteriores; `string` recusa o personagem com a mensagem.
   */
  async function renew(characterIds: readonly string[], plan: (characterId: string) => RenewalPlan | string) {
    const outcomes: RenewalOutcome[] = [];
    for (const characterId of characterIds) {
      try {
        const resolved = plan(characterId);
        if (typeof resolved === "string") {
          outcomes.push({ characterId, ok: false, message: resolved, note: null });
          continue;
        }
        await start(characterId, resolved.locationId, resolved.reserved, resolved.key, resolved.potionThresholdPercent, resolved.pace);
        resolved.onStarted?.();
        outcomes.push({ characterId, ok: true, message: null, note: resolved.note ?? null });
      } catch (error) {
        outcomes.push({ characterId, ok: false, message: describeError(error), note: null });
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

  async function forgetDismissedCharacter(characterId: string): Promise<void> {
    const previous = byCharacter.value.get(characterId);
    const activeTrio = previous?.party !== undefined && previous.finishedAt === null ? previous : undefined;
    if (activeTrio !== undefined) {
      const closed = await request(`/activities/${activeTrio.id}`, activitySchema, { token: session.token }).catch(() => null);
      if (closed !== null && closed.finishedAt !== null) remember(closed);
    }
    const next = new Map(byCharacter.value);
    next.delete(characterId);
    // O DELETE encerra o trio mesmo se a leitura dos resultados ainda estiver indisponível.
    if (activeTrio !== undefined) {
      for (const [id, entry] of next) {
        if (entry.id === activeTrio.id && entry.finishedAt === null) next.delete(id);
      }
    }
    byCharacter.value = next;
  }

  function reset(): void {
    byCharacter.value = new Map();
    loaded.value = false;
    lastSyncedAt.value = null;
    refreshedAt.value = new Map();
    locations.value = null;
    report.value = null;
    reportBaseline = null;
  }

  return {
    byCharacter, locations, report, syncing, loaded, lastSyncedAt, refreshedAt, active, isActive, isCombatActive,
    loadLocations, sync, refreshOpen, start, startTrio, startGathering, startCrafting, stop, renew, loadReport, acknowledgeReport, forgetDismissedCharacter, reset,
  };
});
