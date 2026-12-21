import { computed, ref, watch, type Ref } from "vue";

/** Paginate the final, already filtered and sorted item list. */
export function useItemPagination<T>(items: Readonly<Ref<readonly T[]>>, pageSize: number) {
  const current = ref(1);
  const totalPages = computed(() => Math.max(1, Math.ceil(items.value.length / pageSize)));
  const clamp = (value: number) => Math.min(totalPages.value, Math.max(1, Math.trunc(value) || 1));
  const page = computed({
    get: () => clamp(current.value),
    set: (value: number) => { current.value = clamp(value); },
  });
  const pageItems = computed(() => {
    const start = (page.value - 1) * pageSize;
    return items.value.slice(start, start + pageSize);
  });

  // Preserve the open page after an action, unless its last row disappeared.
  watch(totalPages, () => { current.value = page.value; });
  return { page, totalPages, pageItems, resetPage: () => { current.value = 1; } };
}
