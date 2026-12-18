import { activity as activityDto, enhancementQuote } from "@medieval-rpg/contracts";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { productionRunners } from "../src/activities/production-runners.js";
import { createApp } from "../src/app.js";
import { type EconomyReport, readEconomyReport, serializeEconomyReport, totalsByClass } from "../src/economy/economy-report.js";
import { capitalFixture } from "./capital-fixture.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
const epoch = Date.UTC(2026, 11, 17);
const minute = 60_000;
let now = epoch;
let app: Awaited<ReturnType<typeof createApp>> | undefined;
const f = capitalFixture(() => app, pool);
type Owner = Awaited<ReturnType<typeof f.newAccount>>;

const potion = "minor-health-potion";

beforeAll(async () => {
  await migrateTestDatabase(url);
  app = await createApp(url, { runners: productionRunners, now: () => now });
  await app.init();
}, 15_000);

afterAll(async () => {
  try {
    await f.closeMarketListings();
    await app?.close();
  } finally {
    await pool.end();
  }
});

async function started(owner: Owner, path: string, payload: object) {
  const response = await f.post(owner, path, payload);
  expect(response.statusCode, response.body).toBe(201);
  return activityDto.parse(response.json());
}

async function stop(owner: Owner, id: string) {
  const response = await f.post(owner, `/activities/${id}/stop`, {}, null);
  expect(response.statusCode, response.body).toBe(200);
  return activityDto.parse(response.json());
}

function report(accountIds: readonly string[]) {
  return readEconomyReport(drizzle(pool), { accountIds });
}

const flowAmount = (flows: EconomyReport["gold"]["flows"], id: string) => flows.find(({ flowId }) => flowId === id)?.amount ?? 0n;
const stackFlows = (value: EconomyReport, itemId: string) => value.stacks.find((entry) => entry.itemId === itemId)?.flows ?? [];

function expectChecksPass(value: EconomyReport) {
  expect(value.checks.filter(({ ok }) => !ok)).toEqual([]);
  expect(value.checks.length).toBeGreaterThanOrEqual(8);
}

test("o relatório classifica cada fluxo da conta e fecha com saldo, estoque e instâncias", { timeout: 60_000 }, async () => {
  const player = await f.newAccount();
  const seller = await f.newAccount();
  const characterId = await f.newCharacter(player, "cleric");
  await f.grant(player.id, {
    gold: 500n, stacks: [{ itemId: "copper-ingot", quantity: 4n }, { itemId: "silverleaf", quantity: 6n }, { itemId: potion, quantity: 10n }],
    equipmentGrants: ["training-boots", "training-boots"],
  });
  await f.grant(seller.id, { stacks: [{ itemId: "copper-ore", quantity: 10n }] });

  // Missão: emissão de ouro e poções.
  const quest = await f.post(player, "/quests/recruit-first-hero/claim", {});
  expect(quest.statusCode, quest.body).toBeLessThan(300);

  // Expedição com poções reservadas: loot, consumo e devolução.
  const expedition = await started(player, "/activities", {
    characterId, locationId: "green-fields", reserved: [{ itemId: potion, quantity: "10" }], potionThresholdPercent: 60,
  });
  now += 20 * minute;
  const finished = await stop(player, expedition.id);
  expect(BigInt(finished.result.gold)).toBeGreaterThan(0n);

  // Fabricação interrompida: um anel e uma poção prontos, a segunda poção devolvida.
  const crafting = await started(player, "/professions/crafting", {
    characterId, queue: [{ recipeId: "cast-copper-ring", quantity: 1 }, { recipeId: "brew-minor-health-potion", quantity: 2 }],
  });
  now += 70_000;
  await stop(player, crafting.id);
  const [ring] = await f.freeIds(player, "copper-ring");
  expect(ring).toBeDefined();

  // Capital: venda ao Mercador, receita, reciclagem e aprimoramento.
  expect((await f.sellToNpc(player, ring ?? "")).statusCode).toBeLessThan(300);
  const recipe = await f.post(player, "/capital/recipe-vendor/purchases", { recipeId: "sew-linen-hood", expectedPriceGold: "60" });
  expect(recipe.statusCode, recipe.body).toBeLessThan(300);
  const [recycled, enhanced] = await f.freeIds(player, "training-boots");
  expect((await f.recycle(player, recycled ?? "")).statusCode).toBeLessThan(300);
  const quote = enhancementQuote.parse((await f.get(player, `/blacksmith/enhancement/${enhanced}`)).json());
  if (quote.next === null) throw new Error("Botas sem próxima tentativa.");
  const enhancement = await f.post(player, "/blacksmith/enhancement", {
    equipmentId: enhanced, expectedTargetLevel: quote.next.targetLevel, expectedGoldCost: quote.next.goldCost, expectedDustCost: quote.next.dustCost,
  });
  expect(enhancement.statusCode, enhancement.body).toBeLessThan(300);

  // Mercado: compra parcial; o restante fica em custódia.
  const listing = await f.post(seller, "/market/listings", { kind: "stack", itemId: "copper-ore", quantity: "10", unitPriceGold: "7", durationMs: 86_400_000 });
  expect(listing.statusCode, listing.body).toBe(201);
  const { id: listingId } = z.object({ id: z.string() }).parse(listing.json());
  const purchase = await f.post(player, `/market/listings/${listingId}/purchase`, { quantity: "4", expectedUnitPriceGold: "7" });
  expect(purchase.statusCode, purchase.body).toBe(200);

  const both = await report([player.id, seller.id]);
  expectChecksPass(both);
  expect(both.unclassified.map(({ kind, reason }) => `${kind}/${reason}`)).toEqual(["assets/test-capital"]);

  const ledger = await pool.query<{ kind: string; amount: string }>(`select o.kind::text as kind, sum(t.amount)::text as amount
    from game.wallet_transactions t join game.economy_operations o on o.id = t.operation_id
    where o.account_id = $1 group by o.kind`, [player.id]);
  const walletOf = (kind: string) => BigInt(ledger.rows.find((row) => row.kind === kind)?.amount ?? "0");
  const settled = await pool.query<{ consumed: string; returned: string; gold: string }>(`select
    coalesce(sum((s.summary->'profession'->>'goldConsumed')::bigint), 0)::text as consumed,
    coalesce(sum((s.summary->'profession'->>'goldReturned')::bigint), 0)::text as returned,
    coalesce(sum((s.summary->>'gold')::bigint), 0)::text as gold
    from game.activity_settlements s join game.activities a on a.id = s.activity_id where a.account_id = $1`, [player.id]);
  const summary = settled.rows[0];
  expect(summary).toBeDefined();

  const gold = both.gold.flows;
  expect(flowAmount(gold, "quest-reward")).toBe(50n);
  expect(flowAmount(gold, "combat-rewards")).toBe(BigInt(finished.result.gold));
  expect(flowAmount(gold, "combat-rewards")).toBe(BigInt(summary?.gold ?? "0"));
  expect(flowAmount(gold, "crafting-consumption")).toBe(-BigInt(summary?.consumed ?? "0"));
  expect(BigInt(summary?.consumed ?? "0")).toBe(10n + 2n);
  expect(BigInt(summary?.returned ?? "0")).toBe(2n);
  expect(flowAmount(gold, "merchant-sale")).toBe(walletOf("npc-sell"));
  expect(flowAmount(gold, "recipe-purchase")).toBe(-60n);
  expect(flowAmount(gold, "enhancement")).toBe(walletOf("enhance"));
  expect(flowAmount(gold, "market-fee")).toBe(-2n);
  expect(flowAmount(gold, "market-trade")).toBe(0n);
  expect(both.gold.reserved).toBe(0n);
  const classes = totalsByClass(gold);
  expect(classes.emission).toBeGreaterThan(0n);
  expect(classes.removal).toBeLessThan(0n);
  expect(classes.transfer).toBe(0n);

  const potions = stackFlows(both, potion);
  const potionsConsumed = finished.result.consumed.find(({ itemId }) => itemId === potion)?.quantity ?? "0";
  expect(flowAmount(potions, "potion-consumption")).toBe(-BigInt(potionsConsumed));
  expect(flowAmount(potions, "crafting-products")).toBe(2n);
  expect(flowAmount(potions, "quest-reward")).toBe(5n);
  // D-306: o insumo sai na conclusão da unidade; a segunda poção estava em andamento e voltou.
  expect(flowAmount(stackFlows(both, "silverleaf"), "crafting-consumption")).toBe(-3n);
  expect(flowAmount(stackFlows(both, "copper-ingot"), "crafting-consumption")).toBe(-2n);
  expect(flowAmount(stackFlows(both, "enhancement-dust"), "recycling")).toBeGreaterThan(0n);
  expect(both.stacks.find(({ itemId }) => itemId === "copper-ore")?.inCustody).toBe(6n);
  expect(flowAmount(stackFlows(both, "copper-ore"), "market-trade")).toBe(-6n);

  const equipment = both.equipment.flows;
  expect(flowAmount(equipment, "starter-weapon")).toBe(1n);
  expect(flowAmount(equipment, "crafting-products")).toBe(1n);
  expect(flowAmount(equipment, "merchant-sale")).toBe(-1n);
  expect(flowAmount(equipment, "recycling")).toBe(-1n);

  // Só a conta compradora: o pagamento ao vendedor sai do escopo como transferência, e a taxa fica com o vendedor.
  const alone = await report([player.id]);
  expectChecksPass(alone);
  expect(flowAmount(alone.gold.flows, "market-trade")).toBe(-28n);
  expect(flowAmount(alone.gold.flows, "market-fee")).toBe(0n);
  expect(flowAmount(stackFlows(alone, "copper-ore"), "market-trade")).toBe(4n);

  // A forma JSON usa texto decimal e objetos.
  const json = z.object({ gold: z.object({ balance: z.string() }) }).parse(serializeEconomyReport(both));
  expect(BigInt(json.gold.balance)).toBe(both.gold.balance);
  await f.expectLedgerMatchesBalances(player.id);
});

// O banco de testes é compartilhado e alguns testes semeiam saldos direto na carteira (por exemplo, o teto de ouro em
// `quests.integration.ts`); por isso, aqui só valem as conferências por troca do mercado.
test("o relatório de todas as contas lê o banco compartilhado e confere as trocas do mercado", { timeout: 30_000 }, async () => {
  const all = await readEconomyReport(drizzle(pool));
  expect(all.scope).toBe("all");
  for (const id of ["gold-market", "gold-market-fee"]) {
    expect(all.checks.find((entry) => entry.id === id)?.ok, id).toBe(true);
  }
});
