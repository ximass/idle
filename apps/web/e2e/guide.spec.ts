import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow, isSheetLayout } from "./helpers";
import { mockApi, populatedState } from "./mock-api";

test("abre o guia pelo menu e navega por links diretos para as seções", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/");

  if (isSheetLayout(page)) {
    await page.getByRole("button", { name: "Mais" }).click();
    const menu = page.getByRole("dialog", { name: "Mais" });
    await expectAdaptiveDialog(page, menu);
    await menu.getByRole("link", { name: "Guia", exact: true }).click();
    await expect(menu).toBeHidden();
  } else {
    await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Guia", exact: true }).click();
  }

  const title = page.getByRole("heading", { name: "Guia do jogo" });
  await expect(title).toBeVisible();
  expect(await title.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await expect(page).toHaveURL(/\/guia$/);
  const index = page.getByRole("navigation", { name: "Neste guia" });
  for (const name of ["Expedições", "Dungeons", "Arena e treinamento", "Arena ranqueada e ranking"]) {
    await expect(index.getByRole("link", { name, exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name, exact: true })).toBeAttached();
  }
  await expectNoHorizontalOverflow(page);
  await capture(page, "guia-indice");

  const dungeonLink = index.getByRole("link", { name: "Dungeons", exact: true });
  await dungeonLink.press("Enter");
  const dungeon = page.getByRole("region", { name: "Dungeons" });
  const heading = dungeon.getByRole("heading", { name: "Dungeons" });
  await expect(page).toHaveURL(/\/guia#dungeons$/);
  await expect(dungeon).toBeFocused();
  await expect(dungeonLink).toHaveAttribute("aria-current", "location");
  await expect(heading).toBeInViewport();

  await page.reload();
  await expect(heading).toBeInViewport();
  await expect.poll(async () => {
    const topic = await heading.boundingBox();
    const topbar = await page.getByRole("banner").boundingBox();
    return topic !== null && topbar !== null && topic.y >= topbar.y + topbar.height;
  }).toBe(true);
  await dungeon.getByRole("link", { name: "Ver Covil das Presas no mapa" }).click();
  await expect(page).toHaveURL(/\/expedicoes$/);
});

test("busca no conteúdo e em palavras-chave, preservando a leitura em telas estreitas", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/guia");
  const search = page.getByRole("searchbox", { name: "Buscar no guia" });
  const status = page.getByRole("search").getByRole("status");
  await search.fill("  bÔnus ");
  await expect(status).toHaveText("1 seção encontrada.");
  await expect(page.getByRole("region", { name: "Inventário e equipamentos" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Dungeons" })).toHaveCount(0);

  await search.fill("POCOES");
  await expect(page.getByRole("navigation", { name: "Resultados" }).getByRole("link", { name: "Expedições" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Relatórios e replays" })).toBeVisible();

  await search.fill("presa ANCESTRAL");
  await expect(status).toHaveText("1 seção encontrada.");
  await expect(page.getByRole("navigation", { name: "Resultados" }).getByRole("link")).toHaveText("Dungeons");
  await expectNoHorizontalOverflow(page);
  await capture(page, "guia-busca");

  await search.fill("masmorra");
  await expect(status).toHaveText("1 seção encontrada.");
  await expect(page.getByRole("region", { name: "Dungeons" })).toBeVisible();

  await search.fill("assunto inexistente sem correspondência");
  await expect(status).toHaveText("Nenhuma seção encontrada.");
  await expectNoHorizontalOverflow(page);
  await page.getByRole("button", { name: "Limpar" }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(page.getByRole("navigation", { name: "Neste guia" })).toBeVisible();
});
