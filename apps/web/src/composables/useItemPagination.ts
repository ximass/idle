import { computed, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from "vue";

/** Paginate the final, already filtered and sorted item list. */
export function useItemPagination<T>(items: Readonly<Ref<readonly T[]>>, pageSize: MaybeRefOrGetter<number>) {
  const current = ref(1);
  const size = computed(() => Math.max(1, Math.trunc(toValue(pageSize)) || 1));
  const totalPages = computed(() => Math.max(1, Math.ceil(items.value.length / size.value)));
  const clamp = (value: number) => Math.min(totalPages.value, Math.max(1, Math.trunc(value) || 1));
  const page = computed({
    get: () => clamp(current.value),
    set: (value: number) => { current.value = clamp(value); },
  });
  const pageItems = computed(() => {
    const start = (page.value - 1) * size.value;
    return items.value.slice(start, start + size.value);
  });
  watch(size, (next, previous) => {
    current.value = clamp(Math.floor((current.value - 1) * previous / next) + 1);
  }, { flush: "sync" });

  // Preserve the open page after an action, unless its last row disappeared.
  watch(totalPages, () => { current.value = page.value; });
  return { page, totalPages, pageItems, resetPage: () => { current.value = 1; } };
}
