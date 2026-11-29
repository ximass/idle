import { expect, type Locator, type Page, test } from "@playwright/test";

const shotsDir = "test-results/screens";

/** Tela visível e página inteira; elementos fixos aparecem deslocados só na captura inteira. */
export async function capture(page: Page, name: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  const base = `${shotsDir}/${test.info().project.name}/${name}`;
  await page.screenshot({ path: `${base}.png`, animations: "disabled" });
  if (await page.locator("dialog[open]").count() === 0) {
    await page.screenshot({ path: `${base}-inteira.png`, fullPage: true, animations: "disabled" });
  }
}

/** Nenhuma tela pode gerar rolagem horizontal, inclusive em 320 px. */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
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

