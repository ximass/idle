import { randomBytes } from "node:crypto";
import type { RankedArenaOverview, RankedMatch } from "@medieval-rpg/contracts";
import { mvpRankedArena, pacedRankedArena, unifiedRankedArena, rebalancedRankedArena, rankedArenaPolicy as policy } from "@medieval-rpg/game-content";
import {
  createPvpTrioInput, powersWithinRankedRange, rankedEloDelta, rankedTeamPower, regenerateRankedAttempts, simulatePvpMatch,
  spendRankedAttempt, validateCombatBuild,
} from "@medieval-rpg/game-engine";
import type { PvpMatchDefinition, PvpTrioInput, SimulationResult } from "@medieval-rpg/game-types";
import {
  type BeforeApplicationShutdown, ConflictException, Logger, NotFoundException, type OnApplicationBootstrap,
  ServiceUnavailableException,
} from "@nestjs/common";
import { and, asc, count, desc, eq, gt, isNull, lte, ne, or, sql } from "drizzle-orm";
import { publicTrace } from "../activities/pve-runner.js";
import type { DatabaseService, DatabaseTransaction } from "../db/database.service.js";
import { arenaConfigurations, arenaRankedAccounts, arenaRankedMatches, arenaRankedReservations } from "../db/schema.js";
import { lockEconomyAccount } from "../economy/economy-operation.js";
import { advanceArenaRanking } from "./arena-ranking-progress.js";
import { readArenaRanking } from "./arena-ranking.js";
import { challengerOutcome, readArenaTeam, replayCombatants, storedArenaAppearance, storedArenaInput } from "./arena-snapshot.js";

type MatchRow = typeof arenaRankedMatches.$inferSelect;
type AccountRow = typeof arenaRankedAccounts.$inferSelect;
type Completed = Extract<SimulationResult, { status: "completed" }>;
type CompletedMatch = Extract<RankedMatch, { status: "completed" }>;
type Outcome = CompletedMatch["outcome"];

/** Regras ranqueadas por versão; `currentRanked` inicia as novas partidas e as demais só reproduzem. */
const definitions: ReadonlyMap<string, PvpMatchDefinition> = new Map([
  [mvpRankedArena.rules.version, mvpRankedArena],
  [pacedRankedArena.rules.version, pacedRankedArena],
  [unifiedRankedArena.rules.version, unifiedRankedArena],
  [rebalancedRankedArena.rules.version, rebalancedRankedArena],
]);
const currentRanked = rebalancedRankedArena;
const historyLimit = 20;
const recoveryDelayMs = 30_000;
const recoveryIntervalMs = 10_000;

const initialState = {
  rating: policy.initialRating, peakRating: policy.initialRating, wins: 0, losses: 0, draws: 0,
  completedChallenges: 0, highestDivision: null,
  remainingAttempts: policy.maxAttempts, nextAttemptAt: null,
};

function attemptState(state: Pick<AccountRow, "remainingAttempts" | "nextAttemptAt">) {
  return { remaining: state.remainingAttempts, nextAtMs: state.nextAttemptAt?.getTime() ?? null };
}

function participation(accountId: string) {
  return or(eq(arenaRankedMatches.challengerId, accountId), eq(arenaRankedMatches.defenderId, accountId));
}

function inverse(outcome: Outcome): Outcome {
  return outcome === "victory" ? "defeat" : outcome === "defeat" ? "victory" : "draw";
}

function readInput(row: MatchRow) {
  const parsed = storedArenaInput.safeParse(row.input);
  if (!parsed.success) throw new Error("Snapshot ranqueado inválido.");
  const { engineVersion, contentVersion, schemaVersion } = parsed.data.versions;
  if (engineVersion !== row.engineVersion || contentVersion !== row.contentVersion || schemaVersion !== row.schemaVersion) {
    throw new Error("Versões incompatíveis no snapshot ranqueado.");
  }
  return parsed.data;
}

function projectMatch(row: MatchRow, accountId: string): RankedMatch {
  const offense = row.challengerId === accountId;
  const base = { id: row.id, side: offense ? "offense" as const : "defense" as const, createdAt: row.createdAt.toISOString() };
  if (row.status !== "completed") return { ...base, status: row.status };
  if (row.outcome === null || row.durationMs === null || row.ratingDelta === null) throw new Error("Partida ranqueada sem resultado.");
  const input = readInput(row);
  const [front, middle, rear] = offense ? input.defenders : input.attackers;
  const ratingBefore = offense ? row.challengerRating : row.defenderRating;
  return {
    ...base, status: "completed", rulesVersion: row.rulesVersion, durationMs: row.durationMs,
    outcome: offense ? row.outcome : inverse(row.outcome), ratingBefore,
    ratingAfter: ratingBefore + (offense ? row.ratingDelta : -row.ratingDelta),
    opponent: { front: front.classId, middle: middle.classId, rear: rear.classId },
  };
}

async function stateOf(db: DatabaseTransaction | DatabaseService["db"], accountId: string) {
  const [row] = await db.select().from(arenaRankedAccounts).where(eq(arenaRankedAccounts.accountId, accountId));
  return row ?? { accountId, ...initialState };
}

async function activeMatch(db: DatabaseTransaction | DatabaseService["db"], accountId: string) {
  const [row] = await db.select({ matchId: arenaRankedReservations.matchId }).from(arenaRankedReservations)
    .where(eq(arenaRankedReservations.accountId, accountId));
  return row?.matchId ?? null;
}

async function findOperation(db: DatabaseTransaction, accountId: string, key: string) {
  const [row] = await db.select().from(arenaRankedMatches).where(and(
    eq(arenaRankedMatches.challengerId, accountId), eq(arenaRankedMatches.operationKey, key),
  ));
  return row;
}

async function captureTeam(tx: DatabaseTransaction, accountId: string) {
  const [configuration] = await tx.select().from(arenaConfigurations).where(eq(arenaConfigurations.accountId, accountId));
  if (configuration === undefined) return null;
  const snapshot = await readArenaTeam(tx, accountId, configuration);
  if (snapshot === null) return null;
  try {
    for (const { weaponId, skillLoadout, level, classId } of snapshot.team) {
      validateCombatBuild({ weaponId, ...skillLoadout }, currentRanked.content, level, classId);
    }
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
  return snapshot;
}

function requireAttempts(state: AccountRow, now: number) {
  if (regenerateRankedAttempts(attemptState(state), now, policy).remaining === 0) {
    throw new ConflictException("Você está sem tentativas ranqueadas. Aguarde a próxima recarga.");
  }
}

async function requireFreeAccount(tx: DatabaseTransaction, accountId: string) {
  if (await activeMatch(tx, accountId) !== null) throw new ConflictException("Sua conta já está em uma partida ranqueada.");
}

async function updateRecord(
  tx: DatabaseTransaction, state: AccountRow, rating: number, outcome: Outcome, side: "offense" | "defense",
) {
  const values = {
    rating, peakRating: Math.max(state.peakRating, rating), wins: state.wins + Number(outcome === "victory"),
    losses: state.losses + Number(outcome === "defeat"), draws: state.draws + Number(outcome === "draw"),
    remainingAttempts: state.remainingAttempts, nextAttemptAt: state.nextAttemptAt,
    ...advanceArenaRanking(state, rating, side),
  };
  await tx.insert(arenaRankedAccounts).values({ accountId: state.accountId, ...values })
    .onConflictDoUpdate({ target: arenaRankedAccounts.accountId, set: values });
}

export class RankedArenaService implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(RankedArenaService.name);
  private readonly settling = new Map<string, Promise<MatchRow>>();
  private recoveryTimer: ReturnType<typeof setInterval> | undefined;
  private recovering: Promise<void> | undefined;

  constructor(
    private readonly database: DatabaseService,
    private readonly now: () => number,
    readonly enabled: boolean,
  ) {}

  onApplicationBootstrap() {
    this.recoveryTimer = setInterval(() => {
      this.recovering ??= this.recoverPending()
        .catch(() => this.logger.warn("Falha ao recuperar partidas ranqueadas. A recuperação será repetida."))
        .finally(() => { this.recovering = undefined; });
    }, recoveryIntervalMs);
    this.recoveryTimer.unref();
  }

  async beforeApplicationShutdown() {
    clearInterval(this.recoveryTimer);
    await this.recovering;
  }

  private requireEnabled() {
    if (!this.enabled) throw new NotFoundException("Arena ranqueada indisponível.");
  }

  ranking(accountId: string, page: number) {
    this.requireEnabled();
    return readArenaRanking(this.database, accountId, page);
  }

  async overview(accountId: string): Promise<RankedArenaOverview> {
    this.requireEnabled();
    // Uma única leitura MVCC mantém rating, saldo e reserva no mesmo instante lógico.
    const [row] = await this.database.db.select({ state: arenaRankedAccounts, pending: arenaRankedReservations.matchId })
      .from(sql`(select ${accountId}::uuid as id) as principal`)
      .leftJoin(arenaRankedAccounts, sql`${arenaRankedAccounts.accountId} = principal.id`)
      .leftJoin(arenaRankedReservations, sql`${arenaRankedReservations.accountId} = principal.id`);
    const state = row?.state ?? initialState;
    const { rating, peakRating, wins, losses, draws } = state;
    const now = this.now();
    const attempts = regenerateRankedAttempts(attemptState(state), now, policy);
    return {
      rating, peakRating, wins, losses, draws, remainingAttempts: attempts.remaining, maxAttempts: policy.maxAttempts,
      nextAttemptInMs: attempts.nextAtMs === null ? null : attempts.nextAtMs - now, pendingMatchId: row?.pending ?? null,
    };
  }

  private candidates(accountId: string, rating: number, now: number) {
    const distance = sql<number>`abs(coalesce(${arenaRankedAccounts.rating}, ${policy.initialRating}) - ${rating})`;
    const exposure = sql<number>`(select count(*) from ${arenaRankedMatches}
      where ${arenaRankedMatches.defenderId} = ${arenaConfigurations.accountId}
        and ${arenaRankedMatches.status} <> 'failed'
        and ${arenaRankedMatches.createdAt} > ${new Date(now - policy.defenseWindowMs).toISOString()}::timestamptz)`;
    return this.database.db.select({ accountId: arenaConfigurations.accountId }).from(arenaConfigurations)
      .leftJoin(arenaRankedAccounts, eq(arenaRankedAccounts.accountId, arenaConfigurations.accountId))
      .leftJoin(arenaRankedReservations, eq(arenaRankedReservations.accountId, arenaConfigurations.accountId))
      .where(and(ne(arenaConfigurations.accountId, accountId), isNull(arenaRankedReservations.matchId),
        lte(distance, policy.maxRatingGap)))
      .orderBy(asc(distance), asc(exposure), asc(arenaConfigurations.accountId));
  }

  private async availableDefense(tx: DatabaseTransaction, challengerId: string, defenderId: string, now: number) {
    if (await activeMatch(tx, defenderId) !== null) return false;
    const m = arenaRankedMatches;
    const orientation = (a: string, d: string) => and(eq(m.challengerId, a), eq(m.defenderId, d));
    const [rematch] = await tx.select({ id: m.id }).from(m)
      .where(and(ne(m.status, "failed"), gt(m.createdAt, new Date(now - policy.rematchIntervalMs)),
        or(orientation(challengerId, defenderId), orientation(defenderId, challengerId)))).limit(1);
    if (rematch !== undefined) return false;
    const [exposure] = await tx.select({ count: count() }).from(m).where(and(
      eq(m.defenderId, defenderId), ne(m.status, "failed"), gt(m.createdAt, new Date(now - policy.defenseWindowMs)),
    ));
    return exposure !== undefined && exposure.count < policy.defenseLimit;
  }

  /** Reserva os dois lados e congela os snapshots em uma transação curta, antes da simulação. */
  async reserve(accountId: string, operationKey: string): Promise<MatchRow> {
    this.requireEnabled();
    const db = this.database.db;
    const preflight = () => db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const existing = await findOperation(tx, accountId, operationKey);
      if (existing !== undefined) return { existing };
      await requireFreeAccount(tx, accountId);
      const state = await stateOf(tx, accountId);
      requireAttempts(state, this.now());
      if (await captureTeam(tx, accountId) === null) throw new ConflictException("Salve uma formação com três builds PvP válidas.");
      return { state };
    });
    const prepared = await preflight();
    if (prepared.existing !== undefined) return prepared.existing;
    for (const { accountId: defenderId } of await this.candidates(accountId, prepared.state.rating, this.now())) {
      const reserved = await db.transaction(async (tx) => {
        for (const id of [accountId, defenderId].sort()) await lockEconomyAccount(tx, id);
        const existing = await findOperation(tx, accountId, operationKey);
        if (existing !== undefined) return existing;
        await requireFreeAccount(tx, accountId);
        const challenger = await stateOf(tx, accountId);
        const defender = await stateOf(tx, defenderId);
        const now = this.now();
        requireAttempts(challenger, now);
        if (Math.abs(challenger.rating - defender.rating) > policy.maxRatingGap ||
          !await this.availableDefense(tx, accountId, defenderId, now)) return undefined;
        const attack = await captureTeam(tx, accountId);
        if (attack === null) throw new ConflictException("Salve uma formação com três builds PvP válidas.");
        const defense = await captureTeam(tx, defenderId);
        if (defense === null) return undefined;
        const input = createPvpTrioInput({
          attackers: attack.team, defenders: defense.team, seed: randomBytes(16).toString("hex"),
        }, currentRanked);
        const { content, combatRules, rules } = currentRanked;
        const attackerPower = rankedTeamPower(input.attackers, combatRules, content);
        const defenderPower = rankedTeamPower(input.defenders, combatRules, content);
        if (!powersWithinRankedRange(attackerPower, defenderPower, policy.maxPowerRatioBps)) return undefined;

        const [row] = await tx.insert(arenaRankedMatches).values({
          challengerId: accountId, defenderId, operationKey, createdAt: new Date(now),
          rulesVersion: rules.version, ...input.versions, input, equipmentAppearance: { ...attack.appearance, ...defense.appearance },
          challengerRating: challenger.rating, defenderRating: defender.rating,
        }).returning();
        if (row === undefined) throw new Error("Falha ao registrar partida ranqueada.");
        // A exclusividade da conta também reserva sua tentativa e a exposição da defesa.
        await tx.insert(arenaRankedReservations).values(
          [accountId, defenderId].map((id) => ({ accountId: id, matchId: row.id })),
        );
        return row;
      });
      if (reserved !== undefined) return reserved;
    }
    const current = await preflight();
    if (current.existing !== undefined) return current.existing;
    throw new ConflictException("Nenhum adversário elegível agora. Sua tentativa continua disponível.");
  }

  private simulate(row: MatchRow, trace = false): Completed {
    const definition = definitions.get(row.rulesVersion);
    if (definition === undefined) throw new Error("Versão ranqueada indisponível.");
    const result = simulatePvpMatch(readInput(row), definition, { trace });
    if (result.status !== "completed") throw new Error("A simulação ranqueada não foi concluída.");
    return result;
  }

  private settle(row: MatchRow): Promise<MatchRow> {
    if (row.status !== "pending") return Promise.resolve(row);
    const inFlight = this.settling.get(row.id);
    if (inFlight !== undefined) return inFlight;
    const settlement = this.simulateAndCommit(row).finally(() => this.settling.delete(row.id));
    this.settling.set(row.id, settlement);
    return settlement;
  }

  private async simulateAndCommit(row: MatchRow): Promise<MatchRow> {
    let result: Completed | undefined;
    try {
      result = this.simulate(row);
    } catch {
      this.logger.warn("Simulação ranqueada interrompida por falha técnica.");
    }
    // A simulação roda fora da transação. Requisições e recuperações concorrentes liquidam uma vez.
    return this.database.db.transaction(async (tx) => {
      for (const id of [row.challengerId, row.defenderId].sort()) await lockEconomyAccount(tx, id);
      const [current] = await tx.select().from(arenaRankedMatches).where(eq(arenaRankedMatches.id, row.id));
      if (current === undefined) throw new Error("Partida ranqueada indisponível na liquidação.");
      if (current.status !== "pending") return current;
      const settledAt = new Date(Math.max(this.now(), current.createdAt.getTime()));
      let values: Partial<typeof arenaRankedMatches.$inferInsert> = { status: "failed", settledAt };
      if (result !== undefined) {
        const [challenger, defender] = await Promise.all([
          stateOf(tx, current.challengerId), stateOf(tx, current.defenderId),
        ]);
        if (challenger.rating !== current.challengerRating || defender.rating !== current.defenderRating) {
          throw new Error("Elo alterado durante reserva ranqueada.");
        }
        const outcome = challengerOutcome(result);
        const ratingDelta = rankedEloDelta(challenger.rating, defender.rating, outcome, policy);
        const spent = spendRankedAttempt(attemptState(challenger), current.createdAt.getTime(), policy);
        const attempts = regenerateRankedAttempts(spent, settledAt.getTime(), policy);
        await updateRecord(tx, {
          ...challenger, remainingAttempts: attempts.remaining,
          nextAttemptAt: attempts.nextAtMs === null ? null : new Date(attempts.nextAtMs),
        }, challenger.rating + ratingDelta, outcome, "offense");
        await updateRecord(tx, defender, defender.rating - ratingDelta, inverse(outcome), "defense");
        values = { status: "completed", settledAt, outcome, ratingDelta, durationMs: result.durationMs };
      }
      const [updated] = await tx.update(arenaRankedMatches).set(values).where(eq(arenaRankedMatches.id, row.id)).returning();
      if (updated === undefined) throw new Error("Falha ao liquidar partida ranqueada.");
      await tx.delete(arenaRankedReservations).where(eq(arenaRankedReservations.matchId, row.id));
      return updated;
    });
  }

  async recoverPending(): Promise<void> {
    const rows = await this.database.db.select().from(arenaRankedMatches).where(and(
      eq(arenaRankedMatches.status, "pending"), lte(arenaRankedMatches.createdAt, new Date(this.now() - recoveryDelayMs)),
    )).orderBy(asc(arenaRankedMatches.createdAt)).limit(8);
    for (const row of rows) {
      try {
        await this.settle(row);
      } catch {
        this.logger.warn("Liquidação ranqueada pendente. A recuperação será repetida.");
      }
    }
  }

  async start(accountId: string, operationKey: string) {
    return projectMatch(await this.settle(await this.reserve(accountId, operationKey)), accountId);
  }

  private async ownMatch(accountId: string, matchId: string) {
    const [row] = await this.database.db.select().from(arenaRankedMatches).where(and(
      participation(accountId), eq(arenaRankedMatches.id, matchId),
    ));
    if (row === undefined) throw new NotFoundException("Partida ranqueada indisponível.");
    return row;
  }

  async match(accountId: string, matchId: string) {
    return projectMatch(await this.ownMatch(accountId, matchId), accountId);
  }

  async history(accountId: string) {
    const rows = await this.database.db.select().from(arenaRankedMatches).where(participation(accountId))
      .orderBy(desc(arenaRankedMatches.createdAt), desc(arenaRankedMatches.id)).limit(historyLimit);
    return rows.map((row) => projectMatch(row, accountId));
  }

  async replay(accountId: string, matchId: string) {
    const row = await this.ownMatch(accountId, matchId);
    const summary = projectMatch(row, accountId);
    if (summary.status !== "completed") throw new NotFoundException("Replay ranqueado indisponível.");
    try {
      const input: PvpTrioInput = readInput(row);
      const appearance = storedArenaAppearance.parse(row.equipmentAppearance);
      const result = this.simulate(row, true);
      if (result.durationMs !== row.durationMs || challengerOutcome(result) !== row.outcome) {
        throw new Error("Resultado ranqueado diverge do replay.");
      }
      const offense = summary.side === "offense";
      return {
        ...summary,
        combatants: replayCombatants(offense ? input.attackers : input.defenders, offense ? input.defenders : input.attackers, appearance),
        ...publicTrace(result.trace),
      };
    } catch {
      throw new ServiceUnavailableException("Não foi possível reproduzir a partida ranqueada.");
    }
  }
}
