import { currentInventoryContent } from "@medieval-rpg/game-content";
import { equipmentRarities } from "@medieval-rpg/game-types";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { DatabaseTransaction } from "../db/database.service.js";
import { accountWallets, equipmentInstances, inventoryMovements, inventoryStacks, walletTransactions } from "../db/schema.js";
import { readInput } from "../read-input.js";
import { claimEconomyOperation, lockEconomyAccount } from "./economy-operation.js";

const maxQuantity = 9_223_372_036_854_775_807n;
const delta = z.bigint().min(-maxQuantity).max(maxQuantity);
const knownEquipment = z.string().refine((id) => currentInventoryContent.equipment.some((item) => item.id === id));
const rarityOrder: readonly string[] = equipmentRarities;
const assetChange = z.strictObject({
  operationKey: z.uuidv7().transform((value) => value.toLowerCase()),
  reason: z.string().max(64).regex(/^[a-z][a-z0-9-]*$/),
  gold: delta.default(0n),
  stacks: z.array(z.strictObject({
    itemId: z.string().refine((id) => currentInventoryContent.stackIds.includes(id)),
    quantity: delta.refine((value) => value !== 0n),
  })).default([]),
  // Um ID sozinho concede uma instância Comum; o objeto informa a raridade sorteada pelo servidor.
  equipmentGrants: z.array(z.union([knownEquipment, z.strictObject({ definitionId: knownEquipment, rarity: z.enum(equipmentRarities) })])
    .transform((grant) => (typeof grant === "string" ? { definitionId: grant, rarity: "common" as const } : grant)))
    .default([]),
}).refine(({ gold, stacks, equipmentGrants }) => gold !== 0n || stacks.length > 0 || equipmentGrants.length > 0)
  .refine(({ stacks }) => new Set(stacks.map(({ itemId }) => itemId)).size === stacks.length);

function updatedQuantity(current: bigint, change: bigint): bigint {
  const next = current + change;
  if (next < 0n) throw new ConflictException("Saldo ou estoque insuficiente.");
  if (next > maxQuantity) throw new BadRequestException("Saldo ou estoque excede o limite de armazenamento.");
  return next;
}

export async function readGoldBalance(tx: DatabaseTransaction, accountId: string): Promise<bigint> {
  const [wallet] = await tx.select({ balance: accountWallets.goldBalance })
    .from(accountWallets).where(eq(accountWallets.accountId, accountId));
  return wallet?.balance ?? 0n;
}

/** Registra o movimento na mesma transação que reservou a operação e bloqueou a conta; devolve o saldo resultante. */
export async function applyWalletDelta(
  tx: DatabaseTransaction, accountId: string, operationId: string, amount: bigint,
): Promise<bigint> {
  const balanceAfter = updatedQuantity(await readGoldBalance(tx, accountId), amount);
  await tx.insert(accountWallets).values({ accountId, goldBalance: balanceAfter })
    .onConflictDoUpdate({ target: accountWallets.accountId, set: { goldBalance: balanceAfter } });
  await tx.insert(walletTransactions).values({ operationId, amount, balanceAfter });
  return balanceAfter;
}

export async function readStackQuantity(tx: DatabaseTransaction, accountId: string, itemId: string): Promise<bigint> {
  const [stack] = await tx.select({ quantity: inventoryStacks.quantity }).from(inventoryStacks).where(and(
    eq(inventoryStacks.accountId, accountId), eq(inventoryStacks.itemId, itemId),
  ));
  return stack?.quantity ?? 0n;
}

/** Aplica a variação de uma pilha e registra o movimento; o chamador mantém o lock da conta e a operação reservada. */
export async function applyStackDelta(
  tx: DatabaseTransaction, accountId: string, operationId: string, itemId: string, quantity: bigint,
): Promise<bigint> {
  const quantityAfter = updatedQuantity(await readStackQuantity(tx, accountId, itemId), quantity);
  await tx.insert(inventoryStacks).values({ accountId, itemId, quantity: quantityAfter }).onConflictDoUpdate({
    target: [inventoryStacks.accountId, inventoryStacks.itemId], set: { quantity: quantityAfter },
  });
  await tx.insert(inventoryMovements).values({ operationId, kind: "stack", itemId, quantity, quantityAfter });
  return quantityAfter;
}

// O chamador pode gravar a liquidação na mesma transação, mantendo a chave estável entre tentativas.
export function applyAssetChanges(tx: DatabaseTransaction, accountId: string, input: z.input<typeof assetChange>) {
  const { operationKey, reason, gold, stacks, equipmentGrants } = readInput(assetChange, input);
  const orderedStacks = stacks.toSorted((a, b) => a.itemId.localeCompare(b.itemId, "en"));
  const orderedEquipment = equipmentGrants.toSorted((a, b) => a.definitionId.localeCompare(b.definitionId, "en")
    || rarityOrder.indexOf(a.rarity) - rarityOrder.indexOf(b.rarity));

  return tx.transaction(async (savepoint) => {
    await lockEconomyAccount(savepoint, accountId);
    const operation = await claimEconomyOperation(savepoint, {
      accountId, kind: "assets", operationKey, reason,
      payload: {
        gold: gold.toString(), stacks: orderedStacks.map(({ itemId, quantity }) => [itemId, quantity.toString()]),
        // Concessões Comuns mantêm a forma anterior da impressão digital, estável entre versões.
        equipmentGrants: orderedEquipment.map(({ definitionId, rarity }) => (rarity === "common" ? definitionId : [definitionId, rarity])),
      },
    });
    if (operation.repeated) return operation;

    if (gold !== 0n) {
      await applyWalletDelta(savepoint, accountId, operation.id, gold);
    }

    for (const { itemId, quantity } of orderedStacks) {
      await applyStackDelta(savepoint, accountId, operation.id, itemId, quantity);
    }

    if (orderedEquipment.length > 0) {
      const granted = await savepoint.insert(equipmentInstances).values(orderedEquipment.map(({ definitionId, rarity }) => ({
        accountId, definitionId, definitionVersion: currentInventoryContent.version, rarity,
      }))).returning({ id: equipmentInstances.id });
      await savepoint.insert(inventoryMovements).values(granted.map(({ id }) => ({
        operationId: operation.id, kind: "grant" as const, equipmentId: id,
      })));
    }

    return operation;
  });
}
