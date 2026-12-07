import { type ActivityDrop, activityDropFeed } from "@medieval-rpg/contracts";
import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";
import { request } from "../api/client";
import { useSessionStore } from "./session";

export const useDropsStore = defineStore("drops", () => {
  const session = useSessionStore();
  const entries = ref<readonly ActivityDrop[]>([]);
  const loaded = ref(false);
  const failed = ref(false);
  const newest = ref<ActivityDrop | null>(null);
  const unread = ref(0);
  const seen = new Set<string>();
  let requestSequence = 0;
  let appliedSequence = 0;
  let publishing: Promise<boolean> | null = null;
  const hasUnread = computed(() => unread.value > 0);

  watch(() => session.account?.id, () => {
    appliedSequence = requestSequence;
    publishing = null;
    entries.value = [];
    seen.clear();
    newest.value = null;
    unread.value = 0;
    loaded.value = false;
    failed.value = false;
  }, { flush: "sync" });

  async function fetchDrops(activityId?: string, signal?: AbortSignal): Promise<boolean> {
    const { account, token } = session;
    if (!account || !token) return false;
    const sequence = ++requestSequence;
    const current = () => session.account?.id === account.id && session.token === token && sequence > appliedSequence;
    try {
      const result = activityId === undefined ? await request("/activity-drops", activityDropFeed, { token })
        : await request(`/activity-drops/${encodeURIComponent(activityId)}/settle`, activityDropFeed,
          { token, method: "POST", ...(signal === undefined ? {} : { signal }) });
      if (!current()) return false;
      appliedSequence = sequence;
      const arrivals = loaded.value ? result.filter(({ id }) => !seen.has(id)) : [];
      if (arrivals[0]) {
        newest.value = arrivals[0];
        unread.value += arrivals.length;
      }
      seen.clear();
      for (const { id } of result) seen.add(id);
      entries.value = result;
      loaded.value = true;
      failed.value = false;
      return true;
    } catch {
      if (!signal?.aborted && current()) failed.value = true;
      return false;
    }
  }

  function load(activityId?: string, signal?: AbortSignal): Promise<boolean> {
    // Uma abertura do painel durante a liquidação espera o mesmo resultado,
    // em vez de competir com uma leitura anterior ao commit.
    if (activityId === undefined && publishing) return publishing;
    const pending = fetchDrops(activityId, signal);
    if (activityId !== undefined) {
      publishing = pending;
      void pending.finally(() => { if (publishing === pending) publishing = null; });
    }
    return pending;
  }

  function markRead(): void {
    unread.value = 0;
    newest.value = null;
  }

  return { entries, failed, loaded, newest, unread, hasUnread, load, markRead };
});
