import { expect, type Locator, type Page, test } from "@playwright/test";

const shotsDir = "test-results/screens";

/**
 * Tela visível e, quando um painel está aberto, o conteúdo inteiro do painel.
 * A página nunca rola (o jogo ocupa a viewport): a captura longa usa o contêiner `[data-panel-scroll]`.
 */
export async function capture(page: Page, name: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  const base = `${shotsDir}/${test.info().project.name}/${name}`;
  await page.screenshot({ path: `${base}.png`, animations: "disabled" });
  if (await page.locator("dialog[open]").count() > 0) return;
  const scroller = page.locator("[data-panel-scroll]");
  const viewport = page.viewportSize();
  if (viewport === null || await scroller.count() === 0) return;
  const { scrollHeight, clientHeight } = await scroller.first().evaluate((element) => ({
    scrollHeight: element.scrollHeight, clientHeight: element.clientHeight,
  }));
  if (scrollHeight <= clientHeight) return;
  // A viewport cresce só durante a captura, para o painel mostrar todo o conteúdo sem rolar.
  await page.setViewportSize({ width: viewport.width, height: Math.min(viewport.height + scrollHeight - clientHeight, 8000) });
  try {
    await page.screenshot({ path: `${base}-inteira.png`, animations: "disabled" });
  } finally {
    await page.setViewportSize(viewport);
  }
}

/** Painel secundário aberto sobre o palco (modal grande a partir de 48rem, tela cheia abaixo). */
export function panelOf(page: Page): Locator {
  return page.locator("[data-panel-scroll]");
}

/** Saldo de ouro visível: no HUD do palco ou, no celular com painel aberto, no cabeçalho do painel. */
export function goldBalance(page: Page, amount: string): Locator {
  return page.getByText(`Ouro: ${amount}`).filter({ visible: true });
}

/** Nenhuma tela pode gerar rolagem horizontal, inclusive em 320 px (página e contêiner de painel). */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const { scrollWidth, clientWidth, panel } = await page.evaluate(() => {
    const scroller = document.querySelector("[data-panel-scroll]");
    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      panel: scroller === null ? 0 : scroller.scrollWidth - scroller.clientWidth,
    };
  });
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  expect(panel).toBeLessThanOrEqual(0);
}

export function isSheetLayout(page: Page): boolean {
  return (page.viewportSize()?.width ?? 0) < 768;
}

/** Bottom sheet encostado na base abaixo de 768 px; modal centralizado acima. */
export async function expectAdaptiveDialog(page: Page, dialog: Locator): Promise<void> {
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(260);
  const viewport = page.viewportSize();
  const box = await dialog.boundingBox();
  if (viewport === null || box === null) throw new Error("Diálogo sem geometria.");
  if (isSheetLayout(page)) {
    expect(Math.round(box.width)).toBe(viewport.width);
    expect(Math.abs(box.y + box.height - viewport.height)).toBeLessThanOrEqual(1);
  } else {
    expect(box.width).toBeLessThan(viewport.width);
    expect(Math.abs(box.x - (viewport.width - box.x - box.width))).toBeLessThanOrEqual(1);
    expect(box.y).toBeGreaterThan(0);
    expect(box.y + box.height).toBeLessThan(viewport.height);
  }
  await expectNoHorizontalOverflow(page);
}

