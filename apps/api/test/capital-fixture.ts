import { randomBytes, randomUUID } from "node:crypto";
import { inventory as inventoryDto } from "@medieval-rpg/contracts";
import { enhancementRules } from "@medieval-rpg/game-content";
import type { Pool } from "pg";
import { expect } from "vitest";
import { z } from "zod";
import { loginCredentials, uniqueUsername } from "./username.js";
import type { createApp } from "../src/app.js";
import { DatabaseService } from "../src/db/database.service.js";
import { applyAssetChanges } from "../src/economy/asset-changes.js";
import { MarketService } from "../src/market/market.service.js";

type App = Awaited<ReturnType<typeof createApp>>;
const idSchema = z.object({ id: z.uuidv7() });

/** Auxiliares compartilhados pelos testes de integração do Ferreiro e dos NPCs (M4.02). */
export function capitalFixture(getApp: () => App | undefined, pool: Pool) {
  let address = 1;
  /** Instâncias com nível gravado direto no banco: o pó investido delas não nasceu das tentativas registradas. */
  const seeded = new Set<string>();
  /** Contas criadas por este arquivo, para encerrar os anúncios que elas deixarem abertos. */
  const accounts: string[] = [];

  function api(): App {
    const app = getApp();
    if (app === undefined) throw new Error("API de teste indisponível.");
    return app;
  }

  async function newAccount() {
    const remoteAddress = `127.0.2.${address++}`;
    const payload = { email: `${randomUUID()}@example.test`, username: uniqueUsername(), password: randomBytes(18).toString("base64url") };
    const register = await api().inject({ method: "POST", url: "/auth/register", payload, remoteAddress });
    expect(register.statusCode).toBe(201);
    const login = await api().inject({ method: "POST", url: "/auth/login", payload: loginCredentials(payload), remoteAddress });
    const { accessToken } = z.object({ accessToken: z.string() }).parse(login.json());
    const id = idSchema.parse(register.json()).id;
    accounts.push(id);
    return { id, headers: { authorization: `Bearer ${accessToken}` } };
  }

  /**
   * Cancela ou recolhe, pelo serviço e no relógio do arquivo, os anúncios que as contas deste arquivo deixaram abertos. O banco de
   * testes é compartilhado entre execuções e com os fluxos E2E, que usam o relógio real: sem isso, anúncios de relógios virtuais
   * futuros continuariam compráveis e ocupariam a busca deles. A custódia volta ao vendedor como em qualquer cancelamento.
   */
  async function closeMarketListings() {
    if (accounts.length === 0) return;
    const { rows } = await pool.query<{ id: string; seller: string }>(
      "select id, seller_account_id as seller from game.market_listings where status = 'active' and seller_account_id = any($1::uuid[])",
      [accounts],
    );
    const market = api().get(MarketService);
    for (const { id, seller } of rows) await market.cancel(seller, id, randomUUID());
  }

  type Owner = Awaited<ReturnType<typeof newAccount>>;

  async function newCharacter(owner: Owner, classId = "warrior", slot = 1) {
    const result = await api().inject({ method: "POST", url: "/characters", headers: owner.headers,
      payload: { classId, slot, name: `Capital${slot}` } });
    expect(result.statusCode).toBe(201);
    return idSchema.parse(result.json()).id;
  }

  async function newId() {
    return idSchema.parse((await pool.query("select uuidv7() as id")).rows[0]).id;
  }

  async function grant(accountId: string, input: Omit<Parameters<typeof applyAssetChanges>[2], "operationKey" | "reason">) {
    const operationKey = await newId();
    await api().get(DatabaseService).db.transaction((tx) => applyAssetChanges(tx, accountId, {
      ...input, operationKey, reason: "test-capital",
    }));
  }

  async function inventoryOf(owner: Owner) {
    const result = await api().inject({ method: "GET", url: "/inventory", headers: owner.headers });
    expect(result.statusCode).toBe(200);
    return inventoryDto.parse(result.json());
  }

  async function goldOf(owner: Owner) {
    return BigInt((await inventoryOf(owner)).gold);
  }

  async function stackOf(owner: Owner, itemId: string) {
    return BigInt((await inventoryOf(owner)).stacks.find((stack) => stack.itemId === itemId)?.quantity ?? "0");
  }

  /** IDs das instâncias livres da definição, na ordem de criação. */
  async function freeIds(owner: Owner, definitionId: string) {
    return (await inventoryOf(owner)).equipment
      .filter((item) => item.definitionId === definitionId && item.equipped === null).map(({ id }) => id);
  }

  /** `key` nulo omite o cabeçalho de idempotência; ausente gera uma chave nova. */
  function post(owner: Owner, path: string, payload: object, key: string | null = randomUUID()) {
    return api().inject({ method: "POST", url: path, payload, headers: { ...owner.headers, ...(key === null ? {} : { "idempotency-key": key }) } });
  }

  function get(owner: Owner, path: string) {
    return api().inject({ method: "GET", url: path, headers: owner.headers });
  }

  /** Recicla a instância pela API (prévia e confirmação); devolve a resposta da confirmação, com o status que o jogador veria. */
  async function recycle(owner: Owner, equipmentId: string) {
    const preview = await post(owner, "/blacksmith/recycling/preview", { selection: { kind: "items", equipmentIds: [equipmentId] } }, null);
    expect(preview.statusCode, preview.body).toBe(200);
    const { totalDust } = z.object({ totalDust: z.string() }).parse(preview.json());
    return post(owner, "/blacksmith/recycling/confirm", { equipmentIds: [equipmentId], expectedTotalDust: totalDust });
  }

  /** Vende a instância ao Mercador pela API, com o preço que o catálogo da conta mostra; devolve a resposta da venda. */
  async function sellToNpc(owner: Owner, equipmentId: string) {
    const catalog = await get(owner, "/capital");
    expect(catalog.statusCode, catalog.body).toBe(200);
    const { merchant } = z.object({ merchant: z.object({ equipmentPurchases: z.array(z.object({ equipmentId: z.string(), priceGold: z.string() })) }) })
      .parse(catalog.json());
    const offer = merchant.equipmentPurchases.find((entry) => entry.equipmentId === equipmentId);
    if (offer === undefined) throw new Error("O Mercador não compraria a instância.");
    return post(owner, "/capital/merchant/sales", { stacks: [], equipmentIds: [equipmentId], expectedTotalGold: offer.priceGold });
  }

  function equip(owner: Owner, characterId: string, slot: string, equipmentId: string) {
    return api().inject({
      method: "PUT", url: `/characters/${characterId}/equipment/${slot}`, payload: { equipmentId },
      headers: { ...owner.headers, "idempotency-key": randomUUID() },
    });
  }

  function unequip(owner: Owner, characterId: string, slot: string) {
    return api().inject({
      method: "DELETE", url: `/characters/${characterId}/equipment/${slot}`, headers: { ...owner.headers, "idempotency-key": randomUUID() },
    });
  }

  /**
   * Grava o aprimoramento direto na instância, sem tentativas: atalho de teste que respeita as restrições do banco (nível 0
   * sem versão das regras, níveis acima de 0 com a versão atual). A instância sai da reconciliação do pó investido.
   */
  async function seedEnhancement(equipmentId: string, level: number, investedDust: bigint, rulesVersion: string | null = level === 0 ? null : enhancementRules.version) {
    seeded.add(equipmentId);
    await pool.query(
      "update game.equipment_instances set enhancement_level = $2, enhancement_invested_dust = $3, enhancement_rules_version = $4 where id = $1",
      [equipmentId, level, investedDust.toString(), rulesVersion],
    );
  }

  async function setLevel(characterId: string, level: number) {
    await pool.query("update game.characters set level = $2 where id = $1", [characterId, level]);
  }

  /** Estatística secundária do personagem, como a API a publica (já com o equipamento). */
  async function statOf(owner: Owner, characterId: string, stat: string) {
    const result = await get(owner, `/characters/${characterId}`);
    expect(result.statusCode).toBe(200);
    const parsed = z.object({ attributes: z.object({ secondaryStats: z.record(z.string(), z.int()) }) }).parse(result.json());
    return parsed.attributes.secondaryStats[stat];
  }

  /**
   * O ouro, cada pilha e as instâncias da conta reconstruídos a partir do histórico auditável precisam coincidir com o
   * saldo e o estoque correntes (D-315 e AGENTS.md).
   */
  async function expectLedgerMatchesBalances(accountId: string) {
    const wallet = await pool.query<{ ledger: string | null; balance: string | null }>(`select
      (select sum(t.amount)::text from game.wallet_transactions t join game.economy_operations o on o.id = t.operation_id where o.account_id = $1) as ledger,
      (select gold_balance::text from game.account_wallets where account_id = $1) as balance`, [accountId]);
    expect(wallet.rows[0]?.ledger ?? "0").toBe(wallet.rows[0]?.balance ?? "0");

    const stacks = await pool.query<{ item_id: string; ledger: string; stock: string | null }>(`select m.item_id, sum(m.quantity)::text as ledger,
      (select s.quantity::text from game.inventory_stacks s where s.account_id = $1 and s.item_id = m.item_id) as stock
      from game.inventory_movements m join game.economy_operations o on o.id = m.operation_id
      where o.account_id = $1 and m.kind = 'stack' group by m.item_id`, [accountId]);
    for (const { item_id, ledger, stock } of stacks.rows) expect([item_id, ledger]).toEqual([item_id, stock ?? "0"]);

    // Instâncias da conta = concessões − destruições − o que foi para a custódia + o que voltou ou chegou por compra (M4.03).
    const equipment = await pool.query<{ granted: number; destroyed: number; escrowed: number; received: number; live: number; tombstones: number }>(`select
      (select count(*) from game.inventory_movements m join game.economy_operations o on o.id = m.operation_id where o.account_id = $1 and m.kind = 'grant')::int as granted,
      (select count(*) from game.inventory_movements m join game.economy_operations o on o.id = m.operation_id where o.account_id = $1 and m.kind = 'destroy')::int as destroyed,
      (select count(*) from game.inventory_movements m join game.economy_operations o on o.id = m.operation_id where o.account_id = $1 and m.kind = 'escrow')::int as escrowed,
      (select count(*) from game.inventory_movements m join game.economy_operations o on o.id = m.operation_id where o.account_id = $1 and m.kind in ('release', 'transfer'))::int as received,
      (select count(*) from game.equipment_instances where account_id = $1)::int as live,
      (select count(*) from game.equipment_destructions where account_id = $1)::int as tombstones`, [accountId]);
    const row = equipment.rows[0];
    expect((row?.granted ?? 0) - (row?.destroyed ?? 0) - (row?.escrowed ?? 0) + (row?.received ?? 0)).toBe(row?.live);
    expect(row?.tombstones).toBe(row?.destroyed);

    await expectEquipmentHistoryConsistent(accountId);
    await expectCustodyConsistent(accountId);
    await expectMarketTradesConsistent(accountId);

    const negative = await pool.query(`select 1 from game.account_wallets where account_id = $1 and gold_balance < 0
      union all select 1 from game.inventory_stacks where account_id = $1 and quantity < 0`, [accountId]);
    expect(negative.rows).toEqual([]);
  }

  /**
   * Custódia do mercado (M4.03): cada anúncio da conta se explica pelo ledger. A pilha anunciada saiu do estoque no `stack`
   * da operação de abertura e o que sobrou voltou no da operação de encerramento; `quantity_remaining` é o que ainda está
   * em custódia (anunciado − vendido − devolvido). A instância anunciada tem `escrow` na abertura, e fica com a conta
   * (`release`) ou com o comprador (`transfer`) ao encerrar. Nenhuma instância em custódia aponta para anúncio encerrado.
   */
  async function expectCustodyConsistent(accountId: string) {
    const listings = await pool.query<{
      id: string; kind: string; status: string; item_id: string | null; equipment_id: string | null; listed: string; remaining: string; returned: string;
      sold: string; open_op: string; close_op: string | null;
    }>(`select l.id, l.kind, l.status, l.item_id, l.equipment_id, l.quantity_listed::text as listed, l.quantity_remaining::text as remaining,
      l.quantity_returned::text as returned, coalesce((select sum(t.quantity) from game.market_trades t where t.listing_id = l.id), 0)::text as sold,
      l.open_operation_id as open_op, l.close_operation_id as close_op
      from game.market_listings l where l.seller_account_id = $1`, [accountId]);
    for (const listing of listings.rows) {
      expect(BigInt(listing.listed) - BigInt(listing.sold) - BigInt(listing.returned), `restante de ${listing.id}`).toBe(BigInt(listing.remaining));
      if (listing.kind === "stack") {
        const opened = await pool.query<{ quantity: string; item_id: string }>(
          "select quantity::text, item_id from game.inventory_movements where operation_id = $1 and kind = 'stack'", [listing.open_op]);
        expect(opened.rows).toEqual([{ quantity: `-${listing.listed}`, item_id: listing.item_id }]);
        if (listing.close_op !== null) {
          const closed = await pool.query<{ quantity: string; item_id: string }>(
            "select quantity::text, item_id from game.inventory_movements where operation_id = $1 and kind = 'stack'", [listing.close_op]);
          expect(closed.rows).toEqual([{ quantity: listing.returned, item_id: listing.item_id }]);
        }
        continue;
      }
      const instance = await pool.query<{ account_id: string | null; custody_listing_id: string | null }>(
        "select account_id, custody_listing_id from game.equipment_instances where id = $1", [listing.equipment_id]);
      const escrow = await pool.query("select 1 from game.inventory_movements where operation_id = $1 and kind = 'escrow' and equipment_id = $2", [listing.open_op, listing.equipment_id]);
      expect(escrow.rows).toHaveLength(1);
      // O anúncio não tem FK para a instância: ela pode ter sido reciclada ou vendida ao NPC depois de encerrado, e então o
      // registro de destruição a explica. Enquanto está em custódia, o retrato do anúncio é exatamente a instância.
      if (instance.rows.length === 0) {
        expect(listing.status, `instância de ${listing.id} destruída com o anúncio ativo`).not.toBe("active");
        const destroyed = await pool.query("select 1 from game.equipment_destructions where equipment_id = $1", [listing.equipment_id]);
        expect(destroyed.rows, `destruição de ${listing.equipment_id}`).toHaveLength(1);
        continue;
      }
      if (listing.status === "active") {
        const frozen = await pool.query(`select 1 from game.market_listings l join game.equipment_instances i on i.id = l.equipment_id
          where l.id = $1 and l.equipment_definition_id = i.definition_id and l.equipment_definition_version = i.definition_version
          and l.equipment_rarity = i.rarity and l.equipment_enhancement_level = i.enhancement_level
          and l.equipment_enhancement_rules_version is not distinct from i.enhancement_rules_version`, [listing.id]);
        expect(frozen.rows, `retrato de ${listing.id}`).toHaveLength(1);
      }
      if (listing.status === "active") {
        expect(instance.rows).toEqual([{ account_id: null, custody_listing_id: listing.id }]);
      } else if (listing.status === "cancelled" || listing.status === "reclaimed") {
        // Devolvida à conta; se já foi anunciada de novo, está na custódia do anúncio novo ou foi vendida por ele.
        const [row] = instance.rows;
        if (row?.account_id !== accountId || row.custody_listing_id !== null) {
          const later = await pool.query("select 1 from game.market_listings where equipment_id = $1 and id <> $2 and created_at >= (select created_at from game.market_listings where id = $2)", [listing.equipment_id, listing.id]);
          expect(later.rows.length, `instância de ${listing.id} sem anúncio posterior`).toBeGreaterThan(0);
        }
        const release = await pool.query("select 1 from game.inventory_movements where operation_id = $1 and kind = 'release' and equipment_id = $2", [listing.close_op, listing.equipment_id]);
        expect(release.rows).toHaveLength(1);
      }
    }
    const orphans = await pool.query(`select i.id from game.equipment_instances i where i.custody_listing_id is not null
      and not exists (select 1 from game.market_listings l where l.id = i.custody_listing_id and l.status = 'active' and l.equipment_id = i.id)`);
    expect(orphans.rows).toEqual([]);
  }

  /**
   * Compras do mercado em que a conta é parte (M4.03): o comprador foi debitado do total na operação `market-buy` e o
   * vendedor creditado do líquido na `market-sale`, que não tem movimento de ouro quando o líquido é zero; a taxa é a
   * diferença e não vai a conta alguma. Anúncio vendido por inteiro tem restante zero, e a instância vendida está com o
   * comprador (ou, se revendida, em outra posse), com o `transfer` na operação dele.
   */
  async function expectMarketTradesConsistent(accountId: string) {
    const trades = await pool.query<{
      id: string; listing_id: string; total: string; fee: string; net: string; quantity: string; buyer_amount: string | null;
      seller_amount: string | null; buyer_op_ok: boolean; seller_op_ok: boolean; buyer_account_id: string; buyer_operation_id: string;
    }>(`select t.id, t.listing_id, t.total_gold::text as total, t.fee_gold::text as fee, t.net_gold::text as net, t.quantity::text as quantity,
      t.buyer_account_id, t.buyer_operation_id,
      (select w.amount::text from game.wallet_transactions w where w.operation_id = t.buyer_operation_id) as buyer_amount,
      (select w.amount::text from game.wallet_transactions w where w.operation_id = t.seller_operation_id) as seller_amount,
      exists (select 1 from game.economy_operations o where o.id = t.buyer_operation_id and o.account_id = t.buyer_account_id and o.kind = 'market-buy') as buyer_op_ok,
      exists (select 1 from game.economy_operations o where o.id = t.seller_operation_id and o.account_id = t.seller_account_id and o.kind = 'market-sale') as seller_op_ok
      from game.market_trades t where t.buyer_account_id = $1 or t.seller_account_id = $1`, [accountId]);
    for (const trade of trades.rows) {
      expect([trade.buyer_op_ok, trade.seller_op_ok], `operações de ${trade.id}`).toEqual([true, true]);
      expect(trade.buyer_amount, `débito de ${trade.id}`).toBe(`-${trade.total}`);
      expect(trade.seller_amount ?? "0", `crédito de ${trade.id}`).toBe(trade.net);
      expect(BigInt(trade.total)).toBe(BigInt(trade.fee) + BigInt(trade.net));
    }
    const sold = await pool.query<{ id: string; kind: string; equipment_id: string | null; remaining: string; listed: string; sold: string }>(
      `select l.id, l.kind, l.equipment_id, l.quantity_remaining::text as remaining, l.quantity_listed::text as listed,
        coalesce((select sum(t.quantity) from game.market_trades t where t.listing_id = l.id), 0)::text as sold
      from game.market_listings l where l.status = 'sold' and (l.seller_account_id = $1
        or exists (select 1 from game.market_trades t where t.listing_id = l.id and t.buyer_account_id = $1))`, [accountId]);
    for (const listing of sold.rows) {
      expect([listing.remaining, listing.sold], `anúncio vendido ${listing.id}`).toEqual(["0", listing.listed]);
      if (listing.kind !== "equipment") continue;
      const trade = trades.rows.find(({ listing_id }) => listing_id === listing.id);
      if (trade === undefined) continue; // a conta é só a vendedora: o comprador confere do lado dele
      const transferred = await pool.query(
        "select 1 from game.inventory_movements where operation_id = $1 and kind = 'transfer' and equipment_id = $2", [trade.buyer_operation_id, listing.equipment_id]);
      expect(transferred.rows).toHaveLength(1);
    }
  }

  /** Conservação do ouro do mercado em todo o banco: o que os compradores pagaram é o que os vendedores receberam mais a taxa. */
  async function expectMarketGoldConserved() {
    const { rows } = await pool.query<{ paid: string; received: string; fees: string }>(`select
      coalesce((select -sum(w.amount) from game.wallet_transactions w join game.economy_operations o on o.id = w.operation_id where o.kind = 'market-buy'), 0)::text as paid,
      coalesce((select sum(w.amount) from game.wallet_transactions w join game.economy_operations o on o.id = w.operation_id where o.kind = 'market-sale'), 0)::text as received,
      coalesce((select sum(fee_gold) from game.market_trades), 0)::text as fees`);
    const row = rows[0];
    expect(BigInt(row?.paid ?? "0")).toBe(BigInt(row?.received ?? "0") + BigInt(row?.fees ?? "0"));
  }

  /**
   * Reconciliação do histórico de equipamentos (B7): todo movimento `destroy` tem a linha da instância destruída; todo outro
   * movimento de equipamento (concessão, equipar, desequipar) aponta para uma instância que existe ou foi destruída; e o
   * pó investido de cada instância, viva ou destruída, é a soma do pó das tentativas bem-sucedidas dela (exceto as com
   * aprimoramento semeado direto no banco, que só precisam não ficar abaixo dessa soma).
   */
  async function expectEquipmentHistoryConsistent(accountId: string) {
    const orphanDestroys = await pool.query(`select m.equipment_id from game.inventory_movements m
      join game.economy_operations o on o.id = m.operation_id where o.account_id = $1 and m.kind = 'destroy'
      and not exists (select 1 from game.equipment_destructions d where d.equipment_id = m.equipment_id and d.operation_id = m.operation_id and d.account_id = $1)`, [accountId]);
    expect(orphanDestroys.rows).toEqual([]);
    const unmatchedTombstones = await pool.query(`select d.equipment_id from game.equipment_destructions d where d.account_id = $1
      and not exists (select 1 from game.inventory_movements m where m.kind = 'destroy' and m.equipment_id = d.equipment_id and m.operation_id = d.operation_id)`, [accountId]);
    expect(unmatchedTombstones.rows).toEqual([]);
    const dangling = await pool.query(`select m.kind, m.equipment_id from game.inventory_movements m join game.economy_operations o on o.id = m.operation_id
      where o.account_id = $1 and m.kind <> 'stack' and m.kind <> 'destroy'
      and not exists (select 1 from game.equipment_instances i where i.id = m.equipment_id)
      and not exists (select 1 from game.equipment_destructions d where d.equipment_id = m.equipment_id)`, [accountId]);
    expect(dangling.rows).toEqual([]);
    const both = await pool.query(`select i.id from game.equipment_instances i join game.equipment_destructions d on d.equipment_id = i.id where i.account_id = $1`, [accountId]);
    expect(both.rows).toEqual([]);

    const invested = await pool.query<{ equipment_id: string; stored: string; attempted: string }>(`select i.id as equipment_id, i.enhancement_invested_dust::text as stored,
      coalesce((select sum(a.dust_spent) from game.enhancement_attempts a where a.equipment_id = i.id and a.success), 0)::text as attempted
      from game.equipment_instances i where i.account_id = $1
      union all select d.equipment_id, d.enhancement_invested_dust::text, coalesce((select sum(a.dust_spent) from game.enhancement_attempts a where a.equipment_id = d.equipment_id and a.success), 0)::text
      from game.equipment_destructions d where d.account_id = $1`, [accountId]);
    for (const { equipment_id, stored, attempted } of invested.rows) {
      if (seeded.has(equipment_id)) expect(BigInt(stored) >= BigInt(attempted), `pó semeado de ${equipment_id}`).toBe(true);
      else expect([equipment_id, stored]).toEqual([equipment_id, attempted]);
    }
  }

  return {
    api, newAccount, closeMarketListings, newCharacter, newId, grant, inventoryOf, goldOf, stackOf, freeIds, post, get, recycle, sellToNpc, equip, unequip, setLevel, seedEnhancement, statOf,
    expectLedgerMatchesBalances, expectEquipmentHistoryConsistent, expectCustodyConsistent, expectMarketTradesConsistent, expectMarketGoldConserved,
  };
}

export type CapitalFixture = ReturnType<typeof capitalFixture>;
