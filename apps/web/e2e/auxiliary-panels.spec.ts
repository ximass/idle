import type { ArenaRanking } from "@medieval-rpg/contracts";
import { expect, test } from "@playwright/test";
import { expectNoHorizontalOverflow, panelOf } from "./helpers";
import { emptyMarketMock, stackListing } from "./market-fixture";
import { ids, mockApi, populatedState } from "./mock-api";
import { emptyProfessionsMock } from "./professions-fixture";

test("menus auxiliares com dados representativos: navegação, área útil e atalhos", async ({ page }, info) => {
  if (info.project.name === "desktop-1280") await page.setViewportSize({ width: 1280, height: 620 });
  if (info.project.name === "desktop-1440") await page.setViewportSize({ width: 1440, height: 715 });
  const state = populatedState();
  const warrior = state.characters[0];
  if (!warrior) throw new Error("Fixture sem personagem inicial.");
  state.characters.push({ ...warrior, id: "019ac9f0-0000-7000-8000-000000000014", classId: "cleric", slot: 3 });
  state.trioLocation = true;
  state.professions = emptyProfessionsMock();
  state.market = emptyMarketMock();
  for (let index = 1; index <= 8; index++) {
    stackListing(state.market, { seller: "Mercadora_Bia", itemId: "boar-tusk", unit: index, quantity: 5 });
  }
  await mockApi(page, state);
  const ranking: ArenaRanking = {
    page: 1, hasNextPage: false, qualificationChallenges: 5,
    viewer: { completedChallenges: 8, position: 1, rating: 1610, divisionId: "silver", highestDivisionId: "silver" },
    divisions: [{ id: "silver", name: "Prata", minimumRating: 1550, title: "Prata da Arena" }],
    entries: [{ position: 1, rating: 1610, divisionId: "silver", isViewer: true,
      trio: [{ classId: "warrior", level: 4 }, { classId: "mage", level: 3 }, { classId: "cleric", level: 4 }] }],
  };
  await page.route((url) => url.pathname === "/api/arena/ranked/ranking", (route) => route.fulfill({ json: ranking }));
  for (const [route, title, ready] of [
    ["/expedicoes", "Mundo", /Campos Verdes/],
    ["/equipe", "Heróis", /Guerreiro/],
    [`/equipe/${ids.warrior}?aba=equipamento`, "Ficha", /Espada de treino/],
    ["/inventario", "Bolsa", /Espada de treino/],
    ["/arena", "Arena", /Formação/],
    ["/arena/ranking", "Ranking da arena", /Classificação/],
    ["/profissoes", "Profissões", /Veio de cobre/],
    ["/mercado", "Mercado", /Presa de javali/],
  ] as const) {
    await test.step(title, async () => {
      await page.goto(route);
      const panel = page.getByRole("region", { name: title, exact: true });
      await expect(panel).toBeVisible();
      await expect(panelOf(page).getByText(ready).filter({ visible: true }).first()).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await expect(panel.getByRole("button", { name: "Voltar ao jogo" })).toBeInViewport();
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: info.outputPath(`${title.toLowerCase().replaceAll(" ", "-")}.png`), animations: "disabled" });
    });
  }
});
