import { createHash } from "node:crypto";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import type { DatabaseTransaction } from "../db/database.service.js";
import { accounts, economyOperations } from "../db/schema.js";

// Mutações econômicas adquirem este lock antes de acessar personagens ou bens.
export async function lockEconomyAccount(tx: DatabaseTransaction, accountId: string) {
  const [account] = await tx.select({ id: accounts.id }).from(accounts)
    .where(eq(accounts.id, accountId)).for("no key update");
  if (account === undefined) throw new NotFoundException("Conta indisponível.");
}

interface Operation {
  accountId: string;
  kind: typeof economyOperations.$inferInsert.kind;
  operationKey: string;
  reason: string;
  payload: object;
}

// O chamador mantém o lock da conta na mesma transação até concluir a operação.
export async function claimEconomyOperation(tx: DatabaseTransaction, operation: Operation) {
  const { accountId, kind, operationKey, reason, payload } = operation;
  const fingerprint = createHash("sha256").update(JSON.stringify({ reason, payload })).digest("hex");
  const [existing] = await tx.select().from(economyOperations).where(and(
    eq(economyOperations.accountId, accountId), eq(economyOperations.kind, kind),
    eq(economyOperations.operationKey, operationKey),
  ));
  if (existing !== undefined) {
    if (existing.fingerprint !== fingerprint) throw new ConflictException("Chave de operação já utilizada.");
    return { id: existing.id, repeated: true };
  }

  const [created] = await tx.insert(economyOperations).values({ accountId, kind, operationKey, reason, fingerprint })
    .returning({ id: economyOperations.id });
  if (created === undefined) throw new Error("Falha ao registrar operação econômica.");
  return { id: created.id, repeated: false };
}
