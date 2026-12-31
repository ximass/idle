import type { EquipmentRarity } from "@medieval-rpg/contracts";
import { computed, ref, type Ref } from "vue";
import { searchable } from "../capital";

export interface SelectableGear {
  readonly id: string;
  /** Nome já normalizado com `searchable`. */
  readonly searchName: string;
  readonly rarityId: EquipmentRarity;
  readonly enhancementLevel: number;
  /** Item que não pode ser escolhido (equipado). */
  readonly locked: boolean;
}

/**
 * Busca, filtro de raridade e escolha de equipamentos para vender ou reciclar. A escolha sobrevive a filtros e páginas e
 * respeita o limite do lote. A seleção em massa segue a ordem exibida e nunca marca itens aprimorados ou equipados.
 * Recebe as linhas já ordenadas; são milhares, então toda consulta usa `Map` ou `Set`.
 */
export function useGearSelection<T extends SelectableGear>(rows: Readonly<Ref<readonly T[]>>, limit: number) {
  const query = ref("");
  const rarity = ref<EquipmentRarity | "all">("all");
  const selected = ref<string[]>([]);

  const needle = computed(() => searchable(query.value));
  const filtered = computed(() => rows.value.filter((row) =>
    (rarity.value === "all" || row.rarityId === rarity.value) && row.searchName.includes(needle.value)));
  const byId = computed(() => new Map(rows.value.map((row) => [row.id, row])));
  // Itens que sumiram do inventário (vendidos, reciclados) ou foram equipados saem da seleção.
  const ids = computed(() => selected.value.filter((id) => byId.value.get(id)?.locked === false));
  const chosen = computed(() => new Set(ids.value));
  const chosenRows = computed(() => rows.value.filter(({ id }) => chosen.value.has(id)));
  const enhancedCount = computed(() => chosenRows.value.filter(({ enhancementLevel }) => enhancementLevel > 0).length);
  const atLimit = computed(() => ids.value.length >= limit);
  const bulkIds = computed(() => {
    const room = limit - ids.value.length;
    const next: string[] = [];
    for (const row of filtered.value) {
      if (next.length >= room) break;
      if (!row.locked && row.enhancementLevel === 0 && !chosen.value.has(row.id)) next.push(row.id);
    }
    return next;
  });
  const skipsEnhanced = computed(() => filtered.value.some((row) => !row.locked && row.enhancementLevel > 0));

  function toggle(id: string, checked: boolean): void {
    if (!checked) selected.value = ids.value.filter((entry) => entry !== id);
    else if (!chosen.value.has(id) && !atLimit.value) selected.value = [...ids.value, id];
  }
  function selectBulk(): void {
    selected.value = [...ids.value, ...bulkIds.value];
  }
  function clear(): void {
    selected.value = [];
  }

  return { query, rarity, filtered, ids, chosen, chosenRows, enhancedCount, atLimit, bulkIds, skipsEnhanced, toggle, selectBulk, clear };
}
