import { offlineActivityLimitMs } from "@medieval-rpg/contracts";
import { and, desc, eq, gt, isNull, lte, type SQL, sql } from "drizzle-orm";
import type { DatabaseService, DatabaseTransaction } from "../db/database.service.js";
import { accountPresence, accounts, accountSessions, activities } from "../db/schema.js";
import { lockEconomyAccount } from "../economy/economy-operation.js";
import type { SessionPrincipal } from "./auth.service.js";

export const presencePingMs = 30_000;
const presenceValidityMs = 90_000;

export async function readPresenceEnd(tx: DatabaseTransaction, accountId: string) {
  const [account] = await tx.select({ end: accounts.lastPresenceEndAt }).from(accounts).where(eq(accounts.id, accountId));
  const [connection] = await tx.select({ end: accountPresence.validUntil }).from(accountPresence)
    .where(eq(accountPresence.accountId, accountId)).orderBy(desc(accountPresence.validUntil)).limit(1);
  const end = Math.max(account?.end?.getTime() ?? -Infinity, connection?.end.getTime() ?? -Infinity);
  return end === -Infinity ? null : new Date(end);
}

export class PresenceService {
  constructor(private readonly database: DatabaseService, private readonly now: () => number) {}

  open({ id: sessionId, account }: SessionPrincipal) {
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, account.id);
      const now = new Date(this.now());
      const expiresAt = await this.sessionExpiry(tx, account.id, sessionId, now);
      if (expiresAt === null) return null;

      const lastEnd = await readPresenceEnd(tx, account.id);
      const cutoff = sql`greatest(${activities.startedAt}, ${lastEnd}::timestamptz)
        + ${offlineActivityLimitMs} * interval '1 millisecond'`;
      // Uma reconexão tardia fixa o corte antes que uma nova conexão possa estender o período elegível.
      await tx.update(activities).set({ expiresAt: sql`${cutoff}`, revision: sql`${activities.revision} + 1` })
        .where(and(eq(activities.accountId, account.id), eq(activities.continuous, true),
          isNull(activities.expiresAt), isNull(activities.finishedAt), isNull(activities.stopMs), sql`${cutoff} <= ${now}`));
      await this.endConnections(tx, account.id, now, lte(accountPresence.validUntil, now));
      const [connection] = await tx.insert(accountPresence).values({
        accountId: account.id, sessionId, validUntil: this.validUntil(now, expiresAt),
      }).returning({ id: accountPresence.id });
      return connection?.id ?? null;
    });
  }

  renew({ id: sessionId, account }: SessionPrincipal, connectionId: string) {
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, account.id);
      const now = new Date(this.now());
      const expiresAt = await this.sessionExpiry(tx, account.id, sessionId, now);
      if (expiresAt === null) return false;
      const [connection] = await tx.update(accountPresence).set({ validUntil: this.validUntil(now, expiresAt) })
        .where(and(eq(accountPresence.id, connectionId), eq(accountPresence.accountId, account.id),
          eq(accountPresence.sessionId, sessionId), gt(accountPresence.validUntil, now)))
        .returning({ id: accountPresence.id });
      return connection !== undefined;
    });
  }

  close(accountId: string, connectionId: string) {
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      await this.endConnections(tx, accountId, new Date(this.now()), eq(accountPresence.id, connectionId));
    });
  }

  logout({ id: sessionId, account }: SessionPrincipal) {
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, account.id);
      await tx.update(accountSessions).set({ revokedAt: sql`now()` })
        .where(and(eq(accountSessions.id, sessionId), isNull(accountSessions.revokedAt)));
      await this.endConnections(tx, account.id, new Date(this.now()), eq(accountPresence.sessionId, sessionId));
    });
  }

  private async sessionExpiry(tx: DatabaseTransaction, accountId: string, sessionId: string, now: Date) {
    const [session] = await tx.select({ expiresAt: accountSessions.expiresAt }).from(accountSessions)
      .where(and(eq(accountSessions.id, sessionId), eq(accountSessions.accountId, accountId),
        isNull(accountSessions.revokedAt), gt(accountSessions.expiresAt, now)));
    return session?.expiresAt ?? null;
  }

  private validUntil(now: Date, expiresAt: Date) {
    return new Date(Math.min(now.getTime() + presenceValidityMs, expiresAt.getTime()));
  }

  private async endConnections(tx: DatabaseTransaction, accountId: string, now: Date, condition: SQL) {
    const ended = await tx.delete(accountPresence).where(and(eq(accountPresence.accountId, accountId), condition))
      .returning({ validUntil: accountPresence.validUntil });
    if (ended.length === 0) return;
    const end = new Date(Math.min(now.getTime(), Math.max(...ended.map(({ validUntil }) => validUntil.getTime()))));
    await tx.update(accounts).set({ lastPresenceEndAt: sql`greatest(${accounts.lastPresenceEndAt}, ${end}::timestamptz)` })
      .where(eq(accounts.id, accountId));
  }
}
