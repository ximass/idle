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
  const jump = index.getByRole("combobox");
  for (const name of ["Expedições", "Dungeons", "Arena e treinamento", "Arena ranqueada e ranking"]) {
    await expect(page.getByRole("region", { name, exact: true })).toBeAttached();
  }
  await expectNoHorizontalOverflow(page);
  await capture(page, "guia-indice");
  if (await jump.isVisible()) await jump.selectOption("dungeons");
  else await index.getByRole("link", {name:"Dungeons", exact:true}).click();
  const dungeon = page.getByRole("region", { name: "Dungeons" });
  const heading = dungeon.getByRole("heading", { name: "Dungeons" });
  await expect(page).toHaveURL(/\/guia#dungeons$/);
  await expect(dungeon).toBeFocused();
  await expect(dungeon.locator("p").nth(1)).toBeAttached();
  await expect(page.getByRole("navigation",{name:"Páginas da seção"})).toHaveCount(0);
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
  for (const [query, count, title, url, phrase] of [
    ["  bÔnus ", 2, "Inventário e equipamentos", "/inventario", ""],
    ["POCOES", 2, "Relatórios e replays", "", ""],
    ["presa ANCESTRAL", 1, "Dungeons", "/expedicoes", ""],
    ["recolher ANUNCIO", 1, "Mercado", "/mercado", ""],
    ["HERBOLOGIA", 1, "Profissões", "/profissoes", ""],
    ["comprar receita", 1, "Capital", "/capital", "O Mercador não vende itens"],
    ["nova regra", 1, "Ferreiro: aprimoramento e reciclagem", "/capital", ""],
    ["Eldoria", 3, "Expedições", "/expedicoes", "Orla do Bosque, a partir do nível 10"],
    ["cooldown", 1, "Expedições", "/expedicoes", "O personagem mantém a vida, a mana e as recargas restantes."],
    ["pau-ferro", 1, "Profissões", "/profissoes", "Bosquete de pau-ferro"],
    ["masmorra", 1, "Dungeons", "/expedicoes", ""],
    ["cadeia linear", 1, "Missões", "/", "Nenhuma missão dá equipamento."],
    ["ir para destino", 3, "Missões", "/", "Ir para o Mundo"],
    ["máx +5", 2, "Atributos e progressão", "", "Máx. coloca todos os restantes."],
    ["fixar prévia", 1, "Inventário e equipamentos", "/inventario", "Trocar por este"],
    ["salvar e treinar", 1, "Arena e treinamento", "/arena", "Salvar e treinar"],
    ["filtros quantidade máximo", 1, "Profissões", "/profissoes", "Filtros limita a lista"],
    ["vender em lote", 1, "Capital", "/capital", "Limpar desfaz."],
    ["selecionar vários", 2, "Ferreiro: aprimoramento e reciclagem", "/capital", "Ir para a Reciclagem"],
  ] as const) {
    await search.fill(query);
    if (query !== "POCOES") await expect(status).toHaveText(count === 1 ? "1 seção encontrada." : `${count} seções encontradas.`);
    const region = page.getByRole("region",{name:title,exact:true});
    await expect(region).toBeVisible();
    if (url) await expect(region.getByRole("link")).toHaveAttribute("href",url);
    if (phrase) {
      await expect(region.getByText(phrase,{exact:false})).toBeVisible();
    }
    await expectNoHorizontalOverflow(page);
  }
  await search.fill("assunto inexistente sem correspondência");
  await expect(status).toHaveText("Nenhuma seção encontrada.");
  await expectNoHorizontalOverflow(page);
  await page.getByRole("button", { name: "Limpar" }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(page.getByRole("navigation", { name: "Neste guia" })).toBeVisible();
});

test("missões abre pelo link direto com leitura contínua e volta pelo histórico", async ({ page }, info) => {
  if (info.project.name === "desktop-1280") await page.setViewportSize({width:1280,height:620});
  if (info.project.name === "desktop-1440") await page.setViewportSize({width:1440,height:715});
  await mockApi(page,populatedState());
  await page.goto("/guia#missoes");
  const missions = page.getByRole("region",{name:"Missões",exact:true});
  await expect(missions.getByRole("heading")).toBeInViewport();
  const jump = page.getByRole("combobox",{name:"Neste guia"});
  if (await jump.isVisible()) {
    await expect(jump).toBeInViewport();
    const bounds = await jump.boundingBox();
    const heading = await missions.getByRole("heading").boundingBox();
    expect(heading!.y).toBeGreaterThanOrEqual(bounds!.y + bounds!.height);
  }
  expect(await missions.locator("p").count()).toBeGreaterThan(1);
  await expect(page.getByText(/Página \d+ de \d+/)).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await page.screenshot({path: `/tmp/idle-guide-${info.project.name}.png`});
  if (!(await jump.isVisible())) {
    const lastChapter = page.getByRole("navigation", {name:"Neste guia"}).getByRole("link").last();
    await lastChapter.scrollIntoViewIfNeeded();
    await expect(lastChapter).toBeInViewport();
    await lastChapter.click();
    await expect(page).toHaveURL(new RegExp((await lastChapter.getAttribute("href"))! + "$"));
    await page.goBack();
    await expect(missions.getByRole("heading")).toBeInViewport();
  }
  await missions.getByRole("link").click();
  await page.goBack();
  await expect(missions.getByRole("heading")).toBeInViewport();
});
