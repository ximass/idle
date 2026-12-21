/** Rola o contêiner do painel aberto: elemento alvo (com respiro) ou topo. A página em si nunca rola. */
export const panelScrollAttribute = "data-panel-scroll";

export function scrollPanelTo(target: HTMLElement | null): void {
  const scroller = document.querySelector<HTMLElement>(`[${panelScrollAttribute}]`);
  if (scroller === null) return;
  if (target === null) {
    scroller.scrollTo({ top: 0 });
    return;
  }
  const offset = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  const anchorInset = Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
  scroller.scrollTo({ top: Math.max(0, scroller.scrollTop + offset - 16 - anchorInset) });
}
