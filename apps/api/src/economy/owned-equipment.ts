import { and, eq } from "drizzle-orm";
import type { DatabaseTransaction } from "../db/database.service.js";
import { characterEquipment } from "../db/schema.js";

type Executor = Pick<DatabaseTransaction, "select">;

/** Personagem e slot que usam a instância, ou `undefined` quando ela está livre no inventário. */
export async function readEquipmentAssignment(executor: Executor, accountId: string, equipmentId: string) {
  const [assignment] = await executor.select({ characterId: characterEquipment.characterId, slot: characterEquipment.slot })
    .from(characterEquipment).where(and(eq(characterEquipment.accountId, accountId), eq(characterEquipment.equipmentId, equipmentId)));
  return assignment;
}

/**
 * Todas as instâncias equipadas por algum personagem da conta. A conta tem poucos personagens e slots, então o conjunto é
 * pequeno e independe de quantas instâncias ela possui: nenhuma consulta leva uma lista de IDs de tamanho ilimitado.
 */
export async function readEquippedIds(executor: Executor, accountId: string): Promise<Set<string>> {
  const rows = await executor.select({ equipmentId: characterEquipment.equipmentId }).from(characterEquipment)
    .where(eq(characterEquipment.accountId, accountId));
  return new Set(rows.map(({ equipmentId }) => equipmentId));
}
