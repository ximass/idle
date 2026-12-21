import { effectScope, nextTick, ref } from "vue";
import { assert, describe, expect, it } from "vitest";
import { useItemPagination } from "./useItemPagination";

describe("useItemPagination", () => {
  it("mantém a ordem da lista filtrada e exibe uma última página parcial", () => {
    const scope = effectScope();
    try {
      const sorted = ref(["A", "C", "D", "F", "G"]);
      const pagination = scope.run(() => useItemPagination(sorted, 2));
      assert(pagination);
      const { page, totalPages, pageItems, resetPage } = pagination;
      expect(totalPages.value).toBe(3);
      expect(pageItems.value).toEqual(["A", "C"]);
      page.value = 2;
      expect(pageItems.value).toEqual(["D", "F"]);
      page.value = 99;
      expect(pageItems.value).toEqual(["G"]);
      resetPage();
      expect(pageItems.value).toEqual(["A", "C"]);
    } finally {
      scope.stop();
    }
  });

  it("recua quando o último item é removido e não restaura uma página antiga", async () => {
    const scope = effectScope();
    try {
      const items = ref([1, 2, 3]);
      const pagination = scope.run(() => useItemPagination(items, 2));
      assert(pagination);
      const { page, totalPages, pageItems } = pagination;
      page.value = 2;
      items.value.pop();
      await nextTick();
      expect(page.value).toBe(1);
      expect(pageItems.value).toEqual([1, 2]);
      items.value.push(4);
      expect(page.value).toBe(1);
      items.value = [];
      expect(totalPages.value).toBe(1);
      expect(pageItems.value).toEqual([]);
    } finally {
      scope.stop();
    }
  });

  it("mantém o primeiro item da página anterior acessível ao mudar a altura", () => {
    const scope = effectScope();
    try {
      const size = ref(6);
      const items = ref(Array.from({ length: 15 }, (_, index) => index + 1));
      const pagination = scope.run(() => useItemPagination(items, size));
      assert(pagination);
      pagination.page.value = 3;
      expect(pagination.pageItems.value).toEqual([13, 14, 15]);
      size.value = 4;
      expect(pagination.pageItems.value).toEqual([13, 14, 15]);
      size.value = 7;
      expect(pagination.pageItems.value).toContain(13);
    } finally {
      scope.stop();
    }
  });
});
