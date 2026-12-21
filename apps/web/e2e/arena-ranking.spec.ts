import type { ArenaRanking } from "@medieval-rpg/contracts";
import { expect, type Page, test } from "@playwright/test";
import { capture, expectNoHorizontalOverflow } from "./helpers";
import { arenaRules, mockApi, populatedState } from "./mock-api";

const divisions: ArenaRanking["divisions"] = [
  { id: "bronze", name: "Bronze", minimumRating: 0, title: "Bronze da Arena" },
  { id: "silver", name: "Prata", minimumRating: 1550, title: "Prata da Arena" },
  { id: "gold", name: "Ouro", minimumRating: 1650, title: "Ouro da Arena" },
  { id: "platinum", name: "Platina", minimumRating: 1750, title: "Platina da Arena" },
  { id: "diamond", name: "Diamante", minimumRating: 1850, title: "Diamante da Arena" },
  { id: "master", name: "Mestre", minimumRating: 1950, title: "Mestre da Arena" },
  { id: "legendary", name: "Lendário", minimumRating: 2050, title: "Lendário da Arena" },
];
const rankingUrl = (url: URL) => url.pathname === "/api/arena/ranked/ranking";
const rankedViewer: ArenaRanking["viewer"] = {
  completedChallenges: 12, position: 1, rating: 1610, divisionId: "silver", highestDivisionId: "gold",
};
const entries: ArenaRanking["entries"] = [
  { position: 1, rating: 1610, divisionId: "silver", isViewer: true,
    trio: [{ classId: "warrior", level: 24 }, { classId: "mage", level: 23 }, { classId: "cleric", level: 22 }] },
  { position: 1, rating: 1610, divisionId: "silver", isViewer: false,
    trio: [{ classId: "archer", level: 21 }, { classId: "rogue", level: 20 }, { classId: "paladin", level: 19 }] },
];

async function enableRankedArena(page: Page) {
  await mockApi(page, populatedState());
  await page.route((url) => url.pathname === "/api/arena", (route) => route.fulfill({
    json: { configuration: null, rules: arenaRules, trainingAvailableInMs: 0, rankedEnabled: true },
  }));
}

test("abre a classificação pela arena, preserva empates e destaca o título permanente", async ({ page }) => {
  await enableRankedArena(page);
  await page.route(rankingUrl, (route) => {
    const current = Number(new URL(route.request().url()).searchParams.get("page"));
    const data: ArenaRanking = {
      page: current, hasNextPage: current === 1, qualificationChallenges: 5, viewer: rankedViewer, divisions,
      entries: current === 1 ? entries : [
        { position: 21, divisionId: "bronze", rating: 1549, trio: [], isViewer: false },
      ],
    };
    return route.fulfill({ json: data });
  });
  await page.goto("/arena");
  await page.getByRole("link", { name: "Ver ranking da arena" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ranking da arena" })).toBeVisible();
  const chapter = page.getByRole("navigation", { name: "Seção do ranking" });
  await chapter.getByRole("button", { name: "Você", exact: true }).click();
  const viewer = page.getByRole("region", { name: "Sua classificação" });
  await expect(viewer.getByText("Prata", { exact: true })).toBeVisible();
  await expect(viewer.getByText("Ouro da Arena")).toBeVisible();
  await chapter.getByRole("button", { name: "Emblemas", exact: true }).click();
  await expect(page.getByRole("region", { name: "Títulos e emblemas" }).getByRole("listitem")).toHaveCount(3);
  const medals = page.getByRole("navigation", {name:"Páginas de emblemas"});
  await medals.getByRole("button", {name:"Próxima"}).click();
  await medals.getByRole("button", {name:"Próxima"}).click();
  await expect(page.getByText("Lendário da Arena", {exact:true})).toBeVisible();
  await chapter.getByRole("button", { name: "Geral", exact: true }).click();
  const table = page.getByRole("table", { name: "Classificação da arena por Elo" });
  await expect(table.getByRole("cell", { name: "1º", exact: true })).toHaveCount(2);
  const ownRow = table.getByRole("row").filter({ hasText: "Você" });
  await expect(ownRow.getByText("Guerreiro, nível 24")).toBeVisible();
  await expect(ownRow.getByText("Mago, nível 23")).toBeVisible();
  await expect(ownRow.getByText("Clérigo, nível 22")).toBeVisible();
  await expect(ownRow.locator("svg")).toHaveCount(3);
  await expectNoHorizontalOverflow(page);
  await capture(page, "34-arena-ranking");
  expect(await page.locator("[data-panel-scroll]").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(2);

  await page.getByRole("button", { name: "Próxima" }).click();
  await expect(page.getByText("Página 2")).toBeVisible();
  await expect(table.getByRole("cell", { name: "21º" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Próxima" })).toBeDisabled();
  await page.getByRole("button", { name: "Anterior" }).click();
  await expect(page.getByText("Página 1")).toBeVisible();
  await page.getByRole("link", { name: "Voltar à arena" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Arena" })).toBeVisible();
});

test("mostra qualificação e recuperação após falha de carregamento", async ({ page }) => {
  await enableRankedArena(page);
  let attempt = 0;
  await page.route(rankingUrl, (route) => {
    attempt += 1;
    if (attempt === 1) return route.fulfill({ status: 503, json: {} });
    const data: ArenaRanking = {
      page: 1, hasNextPage: false, qualificationChallenges: 5, entries: [], divisions,
      viewer: { completedChallenges: 3, position: null, rating: 1490, divisionId: null, highestDivisionId: null },
    };
    return route.fulfill({ json: data });
  });
  await page.goto("/arena/ranking");
  await expect(page.getByRole("alert")).toContainText("O servidor está indisponível.");
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  const chapter = page.getByRole("navigation", { name: "Seção do ranking" });
  await chapter.getByRole("button", { name: "Você", exact: true }).click();
  await expect(page.getByText("3 de 5 desafios concluídos.", { exact: false })).toBeVisible();
  await chapter.getByRole("button", { name: "Geral", exact: true }).click();
  await expect(page.getByText("Nenhum trio se classificou ainda.")).toBeVisible();
  await expect(page.getByText("Maior conquista")).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
});
