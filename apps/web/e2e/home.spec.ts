import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow } from "./helpers";
import { emptyState, ids, mockApi, populatedState, runningActivity } from "./mock-api";

test("tutorial: conta nova começa pelo recrutamento", async ({ page }) => {
  await mockApi(page, emptyState());
  await page.goto("/");
  const guide = page.getByRole("region", { name: "Primeiros passos" });
  await expect(page.getByRole("region", { name: "Sua equipe agora" }).getByRole("button", { name: "Recrutar personagem" })).toBeInViewport();
  await expect(guide.getByRole("progressbar", { name: "Progresso do guia" })).toHaveAttribute("aria-valuenow", "0");
  await expect(guide.getByText("0 de 7")).toBeVisible();
  const current = guide.locator('[aria-current="step"]');
  await expect(current).toContainText("Recrute seu primeiro personagem");
  await expect(guide.getByRole("listitem")).toHaveCount(7);
  await expectNoHorizontalOverflow(page);
  await capture(page, "50-tutorial-inicio");

  await current.getByRole("button", { name: "Recrutar personagem" }).click();
  await expectAdaptiveDialog(page, page.getByRole("dialog", { name: "Recrutar personagem" }));
});

test("tutorial: progresso derivado da conta, próximo passo e ocultação", async ({ page }) => {
  const state = populatedState();
  state.activities = [runningActivity(ids.mage, 60_000)];
  await mockApi(page, state);
  await page.goto("/");
  const guide = page.getByRole("region", { name: "Primeiros passos" });
  const tutorial = page.locator("summary").filter({ hasText: "Primeiros passos" });
  await expect(guide).toBeHidden();
  const battle = page.getByRole("link", { name: "Ver batalha" });
  await expect(battle).toBeInViewport();
  await expect(battle).toHaveAttribute("href", `/expedicoes/${ids.mage}#campo-de-batalha`);
  await tutorial.click();
  await expect(guide.getByText("2 de 7")).toBeVisible();
  await expect(guide.getByRole("listitem").filter({ hasText: "Envie-o a uma expedição (concluído)" })).toBeVisible();
  const current = guide.locator('[aria-current="step"]');
  await expect(current).toContainText("Distribua pontos de atributo");
  await expect(current).toContainText("Guerreiro tem pontos livres");
  const team = page.getByRole("region", { name: "Sua equipe agora" });
  await expect(team.getByRole("link", { name: /Mago, nível 3/ })).toContainText("Campos Verdes");
  await expectNoHorizontalOverflow(page);
  await capture(page, "51-tutorial-progresso");

  await guide.getByRole("button", { name: "Ocultar guia" }).click();
  await expect(guide).toBeHidden();
  await page.reload();
  await expect(team).toBeVisible();
  await expect(page.getByRole("region", { name: "Primeiros passos" })).toBeHidden();
  await capture(page, "52-inicio-sem-guia");
  await page.getByRole("button", { name: "Mostrar primeiros passos" }).click();
  await tutorial.click();
  await expect(guide).toBeVisible();

  await current.getByRole("link", { name: "Distribuir pontos" }).click();
  await expect(page).toHaveURL(new RegExp(`/equipe/${ids.warrior}\\?aba=atributos$`));
  await page.getByRole("button", { name: "Adicionar ponto em Força" }).click();
  await page.getByRole("button", { name: "Aplicar 1 ponto" }).click();
  await expect(page.getByRole("button", { name: /Aplicar/ })).toHaveCount(0);
  await page.getByRole("navigation", { name: "Principal" }).filter({ visible: true }).getByRole("link", { name: "Acampamento" }).click();
  // O palco do Acampamento continua montado atrás do painel: o guia segue aberto e já reflete o ponto aplicado.
  await expect(guide.getByText("3 de 7")).toBeVisible();
  await expect(guide.locator('[aria-current="step"]')).toContainText("Aprenda uma habilidade");
});

test("acampamento: limite offline e resultado aparecem acima do diário", async ({ page }) => {
  const state = populatedState();
  state.activities = [{
    ...runningActivity(ids.warrior, 43_200_000),
    finishedAt: "2026-12-03T10:00:00.000Z",
    endReason: "offline-limit",
  }];
  await mockApi(page, state);
  await page.goto("/");
  const camp = page.getByRole("region", { name: "Sua equipe agora" });
  await expect(camp.getByText("Limite de 12 horas offline atingido", { exact: true })).toBeInViewport();
  await expect(camp.getByRole("link", { name: "Ver resultado" })).toHaveAttribute("href", `/expedicoes/${ids.warrior}`);
  await expect(camp.getByRole("button", { name: "Iniciar atividades livres" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Missões" })).toBeHidden();
  await expectNoHorizontalOverflow(page);
  await capture(page, "53-acampamento-limite");
});
