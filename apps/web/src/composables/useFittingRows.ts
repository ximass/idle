import { nextTick, onBeforeUnmount, onMounted, onUpdated, ref, watch, type Ref } from "vue";
import { useLedgerCapacity } from "./useLedgerCapacity";

/** Altura do paginador das listas compactas, com a margem: é reservada mesmo quando ele não está na tela. */
const PAGER_HEIGHT = 49;

/**
 * Quantos itens de uma lista com linhas de altura fixa cabem no painel sem rolagem. Mede o que está na tela: o topo da
 * lista, a altura da linha, o número de colunas e o que vem depois dela (paginador e avisos).
 */
export function useFittingRows(list: Readonly<Ref<HTMLElement | null>>) {
  const { height } = useLedgerCapacity();
  const size = ref(1);
  let observer: ResizeObserver | undefined;

  function measure(): void {
    const element = list.value;
    const panel = element?.closest<HTMLElement>("[data-panel-scroll]");
    const row = element?.querySelector<HTMLElement>("li");
    // Listas escondidas (outra aba da seção) não têm geometria: a última medida vale até voltarem.
    if (!element || !panel || !row || row.offsetHeight === 0) return;
    // O que vem depois da lista, medido pela posição para incluir margens e espaçamentos do contêiner.
    const bottom = element.getBoundingClientRect().bottom;
    const parent = element.parentElement;
    const reserved = PAGER_HEIGHT + (parent ? Number.parseFloat(getComputedStyle(parent).rowGap) || 0 : 0);
    let last = bottom;
    let pager = 0;
    for (let next = element.nextElementSibling; next; next = next.nextElementSibling) {
      const box = next.getBoundingClientRect();
      if (box.height === 0) continue;
      last = Math.max(last, box.bottom);
      if (next.classList.contains("item-pagination")) pager = box.bottom - bottom;
    }
    // O espaço do paginador é o mesmo com ou sem ele na tela. Se variasse com o número de linhas, a medida oscilaria
    // entre "tudo cabe numa página" e "precisa paginar", travando a página num laço.
    const tail = last - bottom + Math.max(0, reserved - pager);
    const style = getComputedStyle(element);
    const gap = Number.parseFloat(style.rowGap) || 0;
    const columns = style.gridTemplateColumns === "none" ? 1 : style.gridTemplateColumns.split(" ").length;
    const top = element.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop
      - (Number.parseFloat(getComputedStyle(panel).paddingTop) || 0);
    const rows = Math.floor((height.value - top - tail - 1 + gap) / (row.offsetHeight + gap));
    size.value = Math.max(1, rows) * columns;
  }

  function observe(): void {
    observer?.disconnect();
    const element = list.value;
    const panel = element?.closest("[data-panel-scroll]");
    for (const target of [element, panel, panel?.firstElementChild]) {
      if (target) observer?.observe(target);
    }
  }

  onMounted(() => {
    observer = new ResizeObserver(measure);
    observe();
    measure();
    void document.fonts.ready.then(measure);
  });
  onUpdated(() => void nextTick(measure));
  onBeforeUnmount(() => observer?.disconnect());
  // A lista pode surgir depois da montagem (catálogo ou inventário carregando).
  watch(list, () => { observe(); measure(); }, { flush: "post" });
  watch(height, measure, { flush: "post" });

  return size;
}
