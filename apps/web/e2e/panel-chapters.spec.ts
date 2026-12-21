import { expect, test, type Page } from "@playwright/test";
import { ids, mockApi, populatedState } from "./mock-api";
import { craftingActivity, emptyProfessionsMock } from "./professions-fixture";
import { capture } from "./helpers";

async function fits(page: Page, label: string) {
  const viewport = page.locator("[data-panel-scroll]").last();
  await page.evaluate(() => document.fonts.ready);
  const delta = await viewport.evaluate(el => Math.max(el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth));
  expect.soft(delta, label).toBeLessThanOrEqual(2);
  await capture(page, label);
}

test("painéis com capítulos exibem a página inteira sem rolagem", async ({page}) => {
  test.setTimeout(60000);
  const state = populatedState();
  state.professions = emptyProfessionsMock();
  const hero = state.characters[0]; if (!hero) throw Error("Missing test hero");
  state.characters.push({ ...hero, id:"019ac9f0-0000-7000-8000-000000000014", classId:"cleric", slot:3 });
  await mockApi(page, state);
  for (const [path, title, ready] of [
    ["/equipe","equipe","Guerreiro"],
    [`/equipe/${ids.warrior}?aba=equipamento`,"ficha-equipamento","Guerreiro"],
    [`/equipe/${ids.warrior}?aba=atributos`,"ficha-atributos","Atributos primários"],
    [`/equipe/${ids.warrior}?aba=profissoes`,"ficha-profissoes","Guerreiro"],
    ["/arena","arena-formacao","Trio da arena"],
    ["/profissoes","oficio-coleta","Veio de cobre"],
    ["/profissoes?aba=fabricacao","oficio-fabricacao","Fundir lingote de cobre"],
  ] as const) {
    await page.goto(path);
    await expect(page.locator("[data-panel-scroll]").getByRole("heading", {name:ready, exact: !ready.includes("Guerreiro")}).first()).toBeVisible();
    await fits(page,title);
  }
  await page.goto("/arena");
  await page.getByLabel("Área da arena").getByRole("button", { name: "Treino", exact: true }).click();
  await expect(page.getByRole("button", { name:"Treinar", exact:true })).toBeVisible();
  await fits(page,"arena-treino");
});

test("ofício em andamento separa cena, fila, resultados e reserva no painel", async ({ page }) => {
  const state = populatedState();
  const work = craftingActivity(ids.mage, [{recipeId:"brew-minor-health-potion",quantity:5}], 50_000);
  state.activities = [work];
  state.professions = {...emptyProfessionsMock(), reservations:{[work.id]:{stacks:[{itemId:"silverleaf",quantity:15n}],gold:10n}}};
  await mockApi(page,state);
  await page.goto(`/profissoes?personagem=${ids.mage}`);
  const mode = page.getByLabel("Seção do ofício em andamento");
  for(const section of ["scene","details","queue","stock","results"]) {
    await mode.selectOption(section);
    await expect(page.getByRole("button",{name:"Parar fabricação"})).toBeVisible();
    await fits(page,`oficio-ativo-${section}`);
  }
});
