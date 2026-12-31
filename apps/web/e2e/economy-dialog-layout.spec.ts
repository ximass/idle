import { expect, type Locator, type Page, test } from "@playwright/test";
import { emptyCapitalMock } from "./capital-fixture";
import { emptyMarketMock, stackListing } from "./market-fixture";
import { ids, mockApi, populatedState, runningActivity } from "./mock-api";
import { emptyProfessionsMock } from "./professions-fixture";

function economyState() {
  const state = populatedState();
  state.capital = emptyCapitalMock();
  state.market = emptyMarketMock();
  state.professions = emptyProfessionsMock();
  state.inventory = { ...state.inventory, stacks: [...state.inventory.stacks, { itemId: "enhancement-dust", quantity: "40" }, { itemId: "copper-ore", quantity: "9" }] };
  return state;
}

/** Check actual geometry after the fonts and the native sheet have settled. Do not enlarge the viewport for captures. */
async function fits(page: Page, dialog: Locator, name: string) {
  await expect(dialog).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await dialog.screenshot({ path: test.info().outputPath(name + ".png"), animations: "disabled" });
  // Diálogos aninhados (fechados) vivem dentro do corpo: o primeiro é o do próprio diálogo.
  const body = dialog.locator("[data-dialog-body]").first();
  const overflow = await body.evaluate((el) => [el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth]);
  expect(overflow, name).toEqual([0, 0]);
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  if (box) { expect(box.y).toBeGreaterThanOrEqual(-1); expect(box.y + box.height).toBeLessThanOrEqual((page.viewportSize()?.height ?? 0) + 1); }
}
async function openBagItem(page: Page, name: RegExp) {
  await page.goto("/inventario");
  const list = page.getByRole("list", { name: "Itens na bolsa" });
  await expect(list).toBeVisible();
  const choice = list.getByRole("button", { name });
  const next = page.getByRole("navigation", { name: "Paginação da bolsa" }).getByRole("button", { name: /próxima/i });
  for (let i = 0; i < 20 && !await choice.count() && await next.isVisible() && await next.isEnabled(); i++) await next.click();
  await choice.first().click();
}

test("economia sem rolagem: equipamento da bolsa, risco, custo e comparação do Ferreiro", async ({ page }) => {
  const state = economyState();
  state.activities = [runningActivity(ids.warrior, 0)];
  await mockApi(page, state);
  await openBagItem(page, /Espada de treino/);
  const item = page.getByRole("dialog", { name: "Espada de treino" });
  await fits(page, item, "item");
  await item.getByRole("button", { name: "Aprimorar no Ferreiro" }).click();
  const forge = page.getByRole("dialog", { name: "Aprimorar: Espada de treino" });
  await expect(forge.getByTestId("enhancement-risk")).toBeVisible();
  await fits(page, forge, "ferreiro-tentativa");
  await forge.getByRole("radiogroup", { name: "Seção do aprimoramento" }).getByText("Item", { exact:true }).click();
  await fits(page, forge, "ferreiro-equipamento");
  await forge.getByRole("button", { name: "Ver tentativa" }).click();
  await forge.getByRole("button", { name: /Tentar aprimorar/ }).click();
  await expect(forge.getByRole("status").filter({hasText:"Sucesso"})).toBeVisible();
  await fits(page, forge, "ferreiro-resultado");
});

test("economia sem rolagem: anúncio e referências acessíveis a partir da Bolsa", async ({ page }) => {
  await mockApi(page, economyState());
  await openBagItem(page, /Presa de javali/);
  await page.getByRole("dialog", { name: "Presa de javali" }).getByRole("button", { name: "Anunciar no Mercado" }).click();
  const dialog = page.getByRole("dialog", { name: "Anunciar: Presa de javali" });
  await dialog.getByLabel("Preço por unidade").fill("1");
  await fits(page, dialog, "mercado-oferta");
  await dialog.getByRole("radiogroup", { name: "Seção do anúncio" }).getByText("Referências", { exact:true }).click();
  await fits(page, dialog, "mercado-referencias");
  await dialog.getByRole("button", { name: "Ver oferta" }).click();
  await expect(dialog.getByLabel("Preço por unidade")).toHaveValue("1");
});

test("economia sem rolagem: fila, reserva e regras sem alterar a quantidade", async ({ page }) => {
  await mockApi(page, economyState());
  await page.goto(`/profissoes?personagem=${ids.warrior}&aba=fabricacao`);
  const add = page.getByRole("button", { name: "Adicionar à fila: Fundir lingote de cobre" });
  await add.click();
  await page.getByRole("button", { name: "Abrir fila" }).click();
  const dialog = page.getByRole("dialog", { name: "Fila de fabricação" });
  await fits(page, dialog, "fila");
  await dialog.getByRole("button", { name: "Revisar reserva" }).click();
  await expect(dialog.getByRole("list", { name:"Insumos reservados" })).toBeVisible();
  await fits(page, dialog, "reserva");
  await dialog.getByRole("radiogroup", { name: "Seção da fila de fabricação" }).getByText("Regras").click();
  await fits(page, dialog, "regras-de-fabricacao");
});

test("economia sem rolagem: venda, receita e lote grande de reciclagem na Capital", async ({ page }) => {
  const state = economyState();
  const now = new Date().toISOString();
  const capital = state.capital ?? emptyCapitalMock();
  capital.rules = [{id:"019ac9f1-0000-7000-8000-000000000001",name:"Comuns",rule:{maxRarity:"common",maxMinimumLevel:10,includeEnhanced:false},createdAt:now,updatedAt:now}];
  state.capital = capital;
  const base = state.inventory.equipment.find(row => row.id === ids.bootsSpare);
  if (!base) throw new Error("Sem bota de teste.");
  state.inventory = {...state.inventory, equipment:[...state.inventory.equipment, ...Array.from({length:101}, (_,i)=>({...base,id:`019ac9fa-0000-7000-8000-${String(i+1).padStart(12,"0")}`}))]};
  await mockApi(page, state);
  await page.goto("/capital?npc=mercador");
  await page.getByRole("button", {name:/Vender tudo:/}).first().click();
  await page.getByRole("button", {name:/^Vender: /}).and(page.locator(":enabled")).first().click();
  await fits(page, page.getByRole("dialog", {name:"Confirmar venda"}), "venda");
  await page.keyboard.press("Escape");
  await page.goto("/capital?npc=receitas");
  await page.getByRole("button", {name:/Comprar receita:/}).and(page.locator(":enabled")).first().click();
  await fits(page, page.getByRole("dialog", {name:"Comprar receita"}), "receita");
  await page.keyboard.press("Escape");
  await page.goto("/capital?servico=reciclagem");
  await page.getByRole("button", {name:"Regras salvas"}).click();
  await page.getByRole("button", {name:"Nova regra"}).click();
  await fits(page, page.getByRole("dialog", {name:"Nova regra de reciclagem"}), "regra");
  await page.keyboard.press("Escape");
  await page.getByRole("button", {name:"Executar regra: Comuns"}).click();
  const recycle = page.getByRole("dialog", {name:"Reciclar: Comuns"});
  await expect(recycle.getByTestId("recycling-total")).toBeVisible();
  await fits(page, recycle, "reciclagem");
  await recycle.getByRole("navigation", {name:"Itens a reciclar"}).getByRole("button", {name:/próxima/i}).click();
  await expect(recycle.getByRole("button",{name:"Reciclar 100 itens"})).toBeEnabled();
});

test("economia sem rolagem: confirmação de compra", async ({ page }) => {
  const state = economyState();
  const market = state.market ?? emptyMarketMock();
  stackListing(market, {seller:"Teste", itemId:"boar-tusk",quantity:4,unit:5}); state.market=market;
  stackListing(market, {seller:state.account.username, itemId:"minor-health-potion", quantity:2, unit:7});
  await mockApi(page,state);
  await page.goto("/mercado");
  await page.getByRole("button",{name:"Comprar: Presa de javali"}).first().click();
  const purchase = page.getByRole("dialog",{name:"Comprar item"});
  await expect(purchase.getByTestId("purchase-total")).toBeVisible();
  await fits(page,purchase,"compra");
  await page.keyboard.press("Escape");
  await page.getByRole("tab", {name:"Meus anúncios"}).click();
  await page.getByRole("button", {name:"Cancelar",exact:true}).click();
  await fits(page,page.getByRole("dialog", {name:"Cancelar anúncio"}),"cancelamento");
});

test("economia sem rolagem: comparar equipamentos na ficha", async ({ page }) => {
  const state = economyState();
  const base = state.inventory.equipment.find(row => row.id === ids.bootsSpare);
  if (!base) throw new Error("Sem bota de teste.");
  state.inventory = { ...state.inventory, equipment: [...state.inventory.equipment, ...Array.from({ length: 9 }, (_, index) => ({ ...base, id: `019ac9fd-0000-7000-8000-${String(index + 1).padStart(12, "0")}` }))] };
  await mockApi(page, state);
  await page.goto(`/equipe/${ids.mage}?aba=equipamento`);
  await page.getByRole("button", { name: /Pés.*Vazio/ }).click();
  const dialog = page.getByRole("dialog", { name: "Pés" });
  await fits(page, dialog, "slot-livre");
  // A partir de 48rem a troca fica na prévia; abaixo disso, a linha abre o diálogo da peça.
  if ((page.viewportSize()?.width ?? 0) >= 768) await dialog.getByRole("button", { name: "Equipar", exact: true }).click();
  else {
    await dialog.getByRole("list", { name: "Equipamentos livres" }).getByRole("button").first().click();
    await page.getByRole("dialog", { name: "Botas de treino" }).getByRole("button", { name: "Equipar", exact: true }).click();
  }
  await page.getByRole("button", { name: /Pés.*Botas de treino/ }).click();
  await fits(page, dialog, "slot-equipado");
});
