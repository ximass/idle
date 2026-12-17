import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow, isSheetLayout, panelOf } from "./helpers";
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
    // O tópico fica dentro da área rolável do painel, nunca sob o cabeçalho dele.
    const scroller = await panelOf(page).boundingBox();
    return topic !== null && scroller !== null && topic.y >= scroller.y;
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
  await expect(status).toHaveText("2 seções encontradas.");
  await expect(page.getByRole("region", { name: "Inventário e equipamentos" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Relatórios e replays" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Dungeons" })).toHaveCount(0);

  await search.fill("POCOES");
  await expect(page.getByRole("navigation", { name: "Resultados" }).getByRole("link", { name: "Expedições" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Relatórios e replays" })).toBeVisible();

  await search.fill("presa ANCESTRAL");
  await expect(status).toHaveText("1 seção encontrada.");
  await expect(page.getByRole("navigation", { name: "Resultados" }).getByRole("link")).toHaveText("Dungeons");
  await expectNoHorizontalOverflow(page);
  await capture(page, "guia-busca");

  await search.fill("recolher ANUNCIO");
  await expect(status).toHaveText("1 seção encontrada.");
  const market = page.getByRole("region", { name: "Mercado" });
  await expect(market).toBeVisible();
  await expect(market.getByRole("link", { name: "Abrir Mercado" })).toHaveAttribute("href", "/mercado");
  await expectNoHorizontalOverflow(page);
  await capture(page, "guia-mercado");

  await search.fill("HERBOLOGIA");
  await expect(status).toHaveText("1 seção encontrada.");
  const professions = page.getByRole("region", { name: "Profissões", exact: true });
  await expect(professions).toBeVisible();
  await expect(professions.getByRole("link", { name: "Abrir Profissões" })).toHaveAttribute("href", "/profissoes");
  await expectNoHorizontalOverflow(page);
  await capture(page, "guia-profissoes");

  await search.fill("comprar receita");
  await expect(status).toHaveText("1 seção encontrada.");
  const capitalTopic = page.getByRole("region", { name: "Capital", exact: true });
  await expect(capitalTopic).toBeVisible();
  await expect(capitalTopic.getByText(/O Mercador não vende itens/)).toBeVisible();
  await expect(capitalTopic.getByRole("link", { name: "Abrir Capital" })).toHaveAttribute("href", "/capital");
  await expectNoHorizontalOverflow(page);
  await capture(page, "guia-capital");

  await search.fill("nova regra");
  await expect(status).toHaveText("1 seção encontrada.");
  const blacksmith = page.getByRole("region", { name: "Ferreiro: aprimoramento e reciclagem" });
  await expect(blacksmith).toBeVisible();
  await expect(blacksmith.getByRole("link", { name: "Abrir Ferreiro" })).toHaveAttribute("href", "/capital");
  await expectNoHorizontalOverflow(page);
  await capture(page, "guia-ferreiro");

  await search.fill("Eldoria");
  await expect(status).toHaveText("3 seções encontradas.");
  const results = page.getByRole("navigation", { name: "Resultados" });
  await expect(results.getByRole("link", { name: "Expedições" })).toBeVisible();
  const expeditions = page.getByRole("region", { name: "Expedições", exact: true });
  await expect(expeditions).toBeVisible();
  await expect(expeditions.getByText("Orla do Bosque, a partir do nível 10", { exact: false })).toBeVisible();
  await expect(expeditions.getByText("Guardião do Carvalho Oco", { exact: false }).first()).toBeVisible();
  await expect(expeditions.getByRole("link", { name: "Abrir Expedições" })).toHaveAttribute("href", "/expedicoes");
  await expectNoHorizontalOverflow(page);
  await capture(page, "guia-eldoria");

  await search.fill("cooldown");
  await expect(status).toHaveText("1 seção encontrada.");
  await expect(expeditions.getByText("Ele mantém a vida, a mana e as recargas restantes.", { exact: false })).toBeVisible();
  await expect(expeditions.getByText("Se o personagem morrer, ele sai da expedição", { exact: false })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "guia-expedicao-continua");

  await search.fill("pau-ferro");
  await expect(status).toHaveText("1 seção encontrada.");
  await expect(page.getByRole("region", { name: "Profissões", exact: true }).getByText("Bosquete de pau-ferro", { exact: false })).toBeVisible();

  await search.fill("masmorra");
  await expect(status).toHaveText("1 seção encontrada.");
  await expect(page.getByRole("region", { name: "Dungeons" })).toBeVisible();

  await search.fill("cadeia linear");
  await expect(status).toHaveText("1 seção encontrada.");
  await expect(page.getByRole("navigation", { name: "Resultados" }).getByRole("link")).toHaveText("Missões");
  const questsTopic = page.getByRole("region", { name: "Missões", exact: true });
  await expect(questsTopic).toBeVisible();
  await expect(questsTopic.getByText("Nenhuma missão dá equipamento.")).toBeVisible();
  await expect(questsTopic.getByRole("link", { name: "Abrir Acampamento" })).toHaveAttribute("href", "/");
  await expectNoHorizontalOverflow(page);
  await capture(page, "guia-missoes");

  await search.fill("assunto inexistente sem correspondência");
  await expect(status).toHaveText("Nenhuma seção encontrada.");
  await expectNoHorizontalOverflow(page);
  await page.getByRole("button", { name: "Limpar" }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(page.getByRole("navigation", { name: "Neste guia" })).toBeVisible();
});
