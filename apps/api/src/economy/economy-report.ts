import {
  type EconomyAsset, type EconomyFlow, type EconomyFlowClass, economyFlowOf, economyFlows, isKnownEconomyOperation,
  neutralEconomyOperations, settlementEconomyOperations,
} from "@medieval-rpg/game-content";
import { sql } from "drizzle-orm";
import type { drizzle } from "drizzle-orm/node-postgres";
import { z } from "zod";

/**
 * Relatório econômico sobre o histórico auditável (M4.07.b). Classifica ouro, pilhas e equipamentos por fluxo
 * (`economyFlows`) e confere a decomposição contra os saldos, o estoque e as instâncias das contas. Sem endpoint
 * nem painel (D-111): é lido por script e testes. Uma leitura só, em transação `repeatable read`, para os números
 * virem do mesmo instante.
 */

type Database = ReturnType<typeof drizzle>;
type Reader = Pick<Database, "execute">;
type ActivityCategory = "combat" | "gathering" | "crafting";

export interface EconomyReportOptions {
  /** Contas medidas; ausente, todas. Transferências com contas de fora aparecem no fluxo do mercado. */
  readonly accountIds?: readonly string[];
}

export interface EconomyFlowTotal {
  readonly flowId: string;
  readonly class: EconomyFlowClass;
  /** Positivo quando entra nas contas medidas; negativo quando sai delas. */
  readonly amount: bigint;
}

export interface UnclassifiedOperation {
  readonly kind: string;
  readonly reason: string;
  readonly gold: bigint;
  readonly stacks: ReadonlyMap<string, bigint>;
  readonly equipment: bigint;
}

export interface EconomyCheck {
  readonly id: string;
  readonly description: string;
  readonly expected: bigint;
  readonly actual: bigint;
  readonly ok: boolean;
}

export interface EconomyReport {
  readonly scope: "all" | readonly string[];
  readonly gold: {
    readonly flows: readonly EconomyFlowTotal[];
    /** Ouro ainda reservado por atividades abertas (fabricação). */
    readonly reserved: bigint;
    readonly balance: bigint;
  };
  readonly stacks: readonly {
    readonly itemId: string;
    readonly flows: readonly EconomyFlowTotal[];
    readonly reserved: bigint;
    /** À venda em anúncios ativos de contas medidas (informativo: já descontado pelo fluxo do mercado). */
    readonly inCustody: bigint;
    readonly balance: bigint;
  }[];
  readonly equipment: {
    readonly flows: readonly EconomyFlowTotal[];
    readonly inCustody: bigint;
    readonly held: bigint;
  };
  readonly unclassified: readonly UnclassifiedOperation[];
  readonly checks: readonly EconomyCheck[];
}

const decimal = z.union([z.string(), z.number(), z.bigint()]).transform((value) => BigInt(value));
const stackList = z.array(z.object({ itemId: z.string(), quantity: decimal })).default([]);
const settlementSummary = z.object({
  gold: decimal.default(0n),
  loot: stackList,
  equipmentGrants: z.array(z.string()).default([]),
  consumed: stackList,
  returned: stackList,
  profession: z.object({ goldConsumed: decimal.default(0n), goldReturned: decimal.default(0n) }).optional(),
});

function categoryOf(runnerId: string): ActivityCategory {
  if (runnerId.startsWith("gathering:")) return "gathering";
  if (runnerId.startsWith("crafting:")) return "crafting";
  return "combat";
}

/** Acumulador de valores por chave, com zero implícito. */
class Totals<K> {
  readonly values = new Map<K, bigint>();
  add(key: K, amount: bigint): void {
    if (amount !== 0n) this.values.set(key, (this.values.get(key) ?? 0n) + amount);
  }
  get(key: K): bigint {
    return this.values.get(key) ?? 0n;
  }
  sum(): bigint {
    let total = 0n;
    for (const value of this.values.values()) total += value;
    return total;
  }
}

const operationKey = (kind: string, reason: string) => `${kind}\u0000${reason}`;
const settlementOperations = new Set(settlementEconomyOperations.map(({ kind, reason }) => operationKey(kind, reason)));
const neutralOperations = new Set(neutralEconomyOperations.map(({ kind, reason }) => operationKey(kind, reason)));

function settlementFlow(category: ActivityCategory, part: "rewards" | "consumed"): EconomyFlow | undefined {
  return economyFlows.find(({ origin }) => origin.kind === "settlement" && origin.activity === category && origin.part === part);
}

function flowClass(flow: EconomyFlow, asset: EconomyAsset): EconomyFlowClass {
  const value = flow.classes[asset];
  if (value === undefined) throw new Error(`Fluxo ${flow.id} movimentou ${asset} sem classe.`);
  return value;
}

function listFlows(totals: Totals<string>, asset: EconomyAsset): EconomyFlowTotal[] {
  return economyFlows.flatMap((flow) => (totals.values.has(flow.id)
    ? [{ flowId: flow.id, class: flowClass(flow, asset), amount: totals.get(flow.id) }] : []));
}

function check(id: string, description: string, expected: bigint, actual: bigint): EconomyCheck {
  return { id, description, expected, actual, ok: expected === actual };
}

const rowsOf = async <T extends z.ZodType>(reader: Reader, schema: T, query: ReturnType<typeof sql>) =>
  z.array(schema).parse((await reader.execute(query)).rows);

export async function readEconomyReport(db: Database, options: EconomyReportOptions = {}): Promise<EconomyReport> {
  return db.transaction((tx) => buildReport(tx, options), { isolationLevel: "repeatable read", accessMode: "read only" });
}

async function buildReport(tx: Reader, { accountIds }: EconomyReportOptions): Promise<EconomyReport> {
  const scoped = accountIds === undefined ? null : [...accountIds];
  const inScope = (column: ReturnType<typeof sql>) => (scoped === null ? sql`true` : sql`${column} = any(${sql.param(scoped)}::uuid[])`);

  const wallet = await rowsOf(tx, z.object({ kind: z.string(), reason: z.string(), amount: decimal }), sql`
    select o.kind::text as kind, o.reason, sum(t.amount)::text as amount
    from game.wallet_transactions t join game.economy_operations o on o.id = t.operation_id
    where ${inScope(sql`o.account_id`)} group by o.kind, o.reason`);
  const stackMoves = await rowsOf(tx, z.object({ kind: z.string(), reason: z.string(), itemId: z.string(), quantity: decimal }), sql`
    select o.kind::text as kind, o.reason, m.item_id as "itemId", sum(m.quantity)::text as quantity
    from game.inventory_movements m join game.economy_operations o on o.id = m.operation_id
    where m.kind = 'stack' and ${inScope(sql`o.account_id`)} group by o.kind, o.reason, m.item_id`);
  // Grant e transfer trazem a instância para a conta da operação; destroy e escrow a tiram; release a devolve.
  const equipmentMoves = await rowsOf(tx, z.object({ kind: z.string(), reason: z.string(), amount: decimal }), sql`
    select o.kind::text as kind, o.reason, sum(case m.kind when 'grant' then 1 when 'transfer' then 1 when 'release' then 1
      when 'destroy' then -1 when 'escrow' then -1 end)::text as amount
    from game.inventory_movements m join game.economy_operations o on o.id = m.operation_id
    where m.kind in ('grant', 'transfer', 'release', 'destroy', 'escrow') and ${inScope(sql`o.account_id`)}
    group by o.kind, o.reason`);
  const settlements = await rowsOf(tx, z.object({ runnerId: z.string(), summary: z.unknown() }), sql`
    select a.runner_id as "runnerId", s.summary from game.activity_settlements s join game.activities a on a.id = s.activity_id
    where ${inScope(sql`a.account_id`)}`);
  const fees = await rowsOf(tx, z.object({ amount: decimal }), sql`
    select coalesce(sum(fee_gold), 0)::text as amount from game.market_trades where ${inScope(sql`seller_account_id`)}`);
  const tradeGold = await rowsOf(tx, z.object({ buyer: decimal, seller: decimal, fee: decimal }), sql`
    select coalesce(sum(b.amount), 0)::text as buyer, coalesce(sum(s.amount), 0)::text as seller, coalesce(sum(t.fee_gold), 0)::text as fee
    from game.market_trades t
    left join game.wallet_transactions b on b.operation_id = t.buyer_operation_id
    left join game.wallet_transactions s on s.operation_id = t.seller_operation_id
    where ${inScope(sql`t.buyer_account_id`)} or ${inScope(sql`t.seller_account_id`)}`);
  const tradeTotals = await rowsOf(tx, z.object({ amount: decimal }), sql`
    select coalesce(sum(total_gold), 0)::text as amount from game.market_trades
    where ${inScope(sql`buyer_account_id`)} or ${inScope(sql`seller_account_id`)}`);
  const balance = await rowsOf(tx, z.object({ amount: decimal }), sql`
    select coalesce(sum(gold_balance), 0)::text as amount from game.account_wallets where ${inScope(sql`account_id`)}`);
  const stock = await rowsOf(tx, z.object({ itemId: z.string(), quantity: decimal }), sql`
    select item_id as "itemId", sum(quantity)::text as quantity from game.inventory_stacks where ${inScope(sql`account_id`)} group by item_id`);
  const goldReserved = await rowsOf(tx, z.object({ amount: decimal }), sql`
    select coalesce(sum(r.remaining), 0)::text as amount from game.activity_gold_reservations r join game.activities a on a.id = r.activity_id
    where ${inScope(sql`a.account_id`)}`);
  const stackReserved = await rowsOf(tx, z.object({ itemId: z.string(), quantity: decimal }), sql`
    select r.item_id as "itemId", sum(r.remaining)::text as quantity from game.inventory_reservations r join game.activities a on a.id = r.activity_id
    where ${inScope(sql`a.account_id`)} group by r.item_id`);
  const custody = await rowsOf(tx, z.object({ itemId: z.string().nullable(), kind: z.string(), quantity: decimal }), sql`
    select item_id as "itemId", kind::text as kind, sum(quantity_remaining)::text as quantity from game.market_listings
    where status = 'active' and ${inScope(sql`seller_account_id`)} group by item_id, kind`);
  const held = await rowsOf(tx, z.object({ amount: decimal }), sql`
    select count(*)::text as amount from game.equipment_instances where account_id is not null and ${inScope(sql`account_id`)}`);

  const goldFlows = new Totals<string>();
  const stackFlows = new Map<string, Totals<string>>();
  const equipmentFlows = new Totals<string>();
  const unclassified = new Map<string, { kind: string; reason: string; gold: bigint; stacks: Totals<string>; equipment: bigint }>();
  const stackTotals = (itemId: string) => {
    const totals = stackFlows.get(itemId) ?? new Totals<string>();
    stackFlows.set(itemId, totals);
    return totals;
  };
  const unknown = (kind: string, reason: string) => {
    const key = operationKey(kind, reason);
    const entry = unclassified.get(key) ?? { kind, reason, gold: 0n, stacks: new Totals<string>(), equipment: 0n };
    unclassified.set(key, entry);
    return entry;
  };
  const ledgerTarget = (kind: string, reason: string) => {
    const key = operationKey(kind, reason);
    if (settlementOperations.has(key)) return "settlement" as const;
    const flow = economyFlowOf(kind, reason);
    if (flow !== undefined) return flow;
    if (neutralOperations.has(key)) return "neutral" as const;
    return isKnownEconomyOperation(kind, reason) ? "neutral" as const : null;
  };

  // Ledger: o que tem fluxo próprio entra no fluxo; liquidações e reservas são lidas pelos resumos abaixo.
  const settlementWallet = new Totals<string>();
  for (const { kind, reason, amount } of wallet) {
    const target = ledgerTarget(kind, reason);
    if (target === "settlement") settlementWallet.add(reason, amount);
    else if (target === null || target === "neutral") unknown(kind, reason).gold += amount;
    else goldFlows.add(target.id, amount);
  }
  const settlementStacks = new Map<string, Totals<string>>();
  for (const { kind, reason, itemId, quantity } of stackMoves) {
    const target = ledgerTarget(kind, reason);
    if (target === "settlement") {
      const totals = settlementStacks.get(reason) ?? new Totals<string>();
      settlementStacks.set(reason, totals);
      totals.add(itemId, quantity);
    } else if (target === null || target === "neutral") unknown(kind, reason).stacks.add(itemId, quantity);
    else stackTotals(itemId).add(target.id, quantity);
  }
  let settlementEquipment = 0n;
  for (const { kind, reason, amount } of equipmentMoves) {
    const target = ledgerTarget(kind, reason);
    if (target === "settlement") settlementEquipment += amount;
    else if (target === null || target === "neutral") unknown(kind, reason).equipment += amount;
    else equipmentFlows.add(target.id, amount);
  }

  // Liquidações: recompensas e consumo por categoria de atividade; devoluções voltam da reserva.
  const goldConsumed = new Totals<ActivityCategory>();
  let goldReturned = 0n;
  let summaryGold = 0n;
  let summaryGrants = 0n;
  const stackReturned = new Totals<string>();
  const stackConsumed = new Totals<string>();
  const stackRewards = new Totals<string>();
  for (const { runnerId, summary } of settlements) {
    const category = categoryOf(runnerId);
    const parsed = settlementSummary.parse(summary);
    const rewards = settlementFlow(category, "rewards");
    if (rewards === undefined) throw new Error(`Categoria de atividade sem fluxo de recompensas: ${category}`);
    const consumedGold = parsed.profession?.goldConsumed ?? 0n;
    // A coleta não consome nada: o fluxo de consumo só é exigido quando a liquidação consumiu algo.
    const consumption = consumedGold === 0n && parsed.consumed.length === 0 ? undefined : settlementFlow(category, "consumed");
    if (consumption === undefined && (consumedGold !== 0n || parsed.consumed.length > 0)) {
      throw new Error(`Categoria de atividade sem fluxo de consumo: ${category}`);
    }
    summaryGold += parsed.gold;
    goldFlows.add(rewards.id, parsed.gold);
    goldConsumed.add(category, consumedGold);
    if (consumption !== undefined) goldFlows.add(consumption.id, -consumedGold);
    goldReturned += parsed.profession?.goldReturned ?? 0n;
    summaryGrants += BigInt(parsed.equipmentGrants.length);
    equipmentFlows.add(rewards.id, BigInt(parsed.equipmentGrants.length));
    for (const { itemId, quantity } of parsed.loot) {
      stackTotals(itemId).add(rewards.id, quantity);
      stackRewards.add(itemId, quantity);
    }
    for (const { itemId, quantity } of parsed.consumed) {
      if (consumption === undefined) throw new Error(`Categoria de atividade sem fluxo de consumo: ${category}`);
      stackTotals(itemId).add(consumption.id, -quantity);
      stackConsumed.add(itemId, quantity);
    }
    for (const { itemId, quantity } of parsed.returned) stackReturned.add(itemId, quantity);
  }
  const marketFee = fees[0]?.amount ?? 0n;
  goldFlows.add("market-fee", -marketFee);
  // A carteira do vendedor recebe o líquido; somar a taxa ao fluxo do mercado deixa nele só a transferência.
  goldFlows.add("market-trade", marketFee);

  const reservedGold = goldReserved[0]?.amount ?? 0n;
  const goldBalance = balance[0]?.amount ?? 0n;
  const reserveWallet = settlementWallet.get("activity-reserve");
  const unclassifiedGold = [...unclassified.values()].reduce((sum, { gold }) => sum + gold, 0n);
  const reservedByItem = new Map(stackReserved.map(({ itemId, quantity }) => [itemId, quantity]));
  const custodyByItem = new Map(custody.flatMap(({ itemId, kind, quantity }) => (kind === "stack" && itemId !== null ? [[itemId, quantity] as const] : [])));
  const equipmentInCustody = custody.filter(({ kind }) => kind === "equipment").reduce((sum, { quantity }) => sum + quantity, 0n);
  const stockByItem = new Map(stock.map(({ itemId, quantity }) => [itemId, quantity]));
  const trade = tradeGold[0] ?? { buyer: 0n, seller: 0n, fee: 0n };

  const checks: EconomyCheck[] = [
    check("gold-ledger", "Soma dos movimentos de ouro = saldo das contas",
      goldBalance, [...wallet].reduce((sum, { amount }) => sum + amount, 0n)),
    check("gold-settlement", "Ouro creditado nas liquidações = ouro das recompensas + devolução de reservas",
      summaryGold + goldReturned, settlementWallet.get("activity-settlement")),
    check("gold-reservation", "Ouro reservado = consumido + devolvido + ainda reservado",
      -reserveWallet, goldConsumed.sum() + goldReturned + reservedGold),
    check("gold-market", "Comprador paga o total; vendedor recebe o total menos a taxa",
      (tradeTotals[0]?.amount ?? 0n), -trade.buyer),
    check("gold-market-fee", "Pago pelos compradores = recebido pelos vendedores + taxa", -trade.buyer, trade.seller + trade.fee),
    check("gold-flows", "Fluxos classificados − ouro reservado + não classificados = saldo",
      goldBalance, goldFlows.sum() - reservedGold + unclassifiedGold),
    check("equipment-settlement", "Equipamentos concedidos nas liquidações = equipamentos dos resumos", summaryGrants, settlementEquipment),
    check("equipment-flows", "Fluxos de equipamento + não classificados = instâncias das contas",
      held[0]?.amount ?? 0n,
      equipmentFlows.sum() + [...unclassified.values()].reduce((sum, { equipment }) => sum + equipment, 0n)),
  ];

  const itemIds = new Set([...stackFlows.keys(), ...stockByItem.keys(), ...reservedByItem.keys(),
    ...[...unclassified.values()].flatMap(({ stacks }) => [...stacks.values.keys()]),
    ...[...settlementStacks.values()].flatMap((totals) => [...totals.values.keys()])]);
  const stacks = [...itemIds].toSorted().map((itemId) => {
    const flows = stackFlows.get(itemId) ?? new Totals<string>();
    const reserved = reservedByItem.get(itemId) ?? 0n;
    const itemBalance = stockByItem.get(itemId) ?? 0n;
    const other = [...unclassified.values()].reduce((sum, { stacks: totals }) => sum + totals.get(itemId), 0n);
    const reserve = settlementStacks.get("activity-reserve")?.get(itemId) ?? 0n;
    checks.push(
      check(`stacks-settlement:${itemId}`, "Pilhas creditadas nas liquidações = recompensas + devolução de reservas",
        stackRewards.get(itemId) + stackReturned.get(itemId), settlementStacks.get("activity-settlement")?.get(itemId) ?? 0n),
      check(`stacks-reservation:${itemId}`, "Pilhas reservadas = consumidas + devolvidas + ainda reservadas",
        -reserve, stackConsumed.get(itemId) + stackReturned.get(itemId) + reserved),
      check(`stacks-flows:${itemId}`, "Fluxos classificados − reservado + não classificados = estoque", itemBalance, flows.sum() - reserved + other),
    );
    return { itemId, flows: listFlows(flows, "stacks"), reserved, inCustody: custodyByItem.get(itemId) ?? 0n, balance: itemBalance };
  });

  return {
    scope: scoped ?? "all",
    gold: { flows: listFlows(goldFlows, "gold"), reserved: reservedGold, balance: goldBalance },
    stacks,
    equipment: { flows: listFlows(equipmentFlows, "equipment"), inCustody: equipmentInCustody, held: held[0]?.amount ?? 0n },
    unclassified: [...unclassified.values()].toSorted((a, b) => a.kind.localeCompare(b.kind) || a.reason.localeCompare(b.reason))
      .map(({ kind, reason, gold, stacks: totals, equipment }) => ({ kind, reason, gold, stacks: new Map(totals.values), equipment })),
    checks,
  };
}

/** Totais por classe (emissão, remoção, transferência) de uma lista de fluxos. */
export function totalsByClass(flows: readonly EconomyFlowTotal[]): Record<EconomyFlowClass, bigint> {
  const result: Record<EconomyFlowClass, bigint> = { emission: 0n, removal: 0n, transfer: 0n, reservation: 0n };
  for (const { class: kind, amount } of flows) result[kind] += amount;
  return result;
}

/** Forma JSON do relatório: inteiros como texto decimal, mapas como objetos. */
export function serializeEconomyReport(report: EconomyReport): unknown {
  return JSON.parse(JSON.stringify(report, (_, value: unknown) => {
    if (typeof value === "bigint") return value.toString();
    if (value instanceof Map) return Object.fromEntries(value);
    return value;
  }));
}
