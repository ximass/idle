import type { ActivityDrop } from "@medieval-rpg/contracts";
import { and, desc, eq, gt, isNotNull, or, sql } from "drizzle-orm";
import type { DatabaseService } from "../db/database.service.js";
import {
  activities, activitySettlements, economyOperations, equipmentDestructions, equipmentInstances, inventoryMovements,
} from "../db/schema.js";
import type { ActivityRunner } from "./activity-runner.js";

const maxDrops = 30;

// Um movimento pode somar loot e a devolução de uma reserva. Só a parte do loot é uma queda.
const lootQuantity = sql<string | null>`(
  select sum((entry->>'quantity')::numeric)::text
  from jsonb_array_elements(${activitySettlements.summary}->'loot') as entry
  where entry->>'itemId' = ${inventoryMovements.itemId}
)`;
const equipmentDefinition = sql<string | null>`coalesce(${equipmentInstances.definitionId}, ${equipmentDestructions.definitionId})`;

export class ActivityDropsService {
  private readonly locations: ReadonlyMap<string, string | undefined>;

  constructor(private readonly database: DatabaseService, runners: readonly ActivityRunner[]) {
    this.locations = new Map(runners.map((runner) => [runner.id, runner.locationId]));
  }

  async list(accountId: string): Promise<ActivityDrop[]> {
    const rows = await this.database.db.select({
      id: inventoryMovements.id,
      activityId: activities.id,
      runnerId: activities.runnerId,
      recordedAt: activitySettlements.createdAt,
      kind: inventoryMovements.kind,
      itemId: inventoryMovements.itemId,
      quantity: lootQuantity,
      equipmentId: inventoryMovements.equipmentId,
      definitionId: equipmentDefinition,
      liveRarity: equipmentInstances.rarity,
      archivedRarity: equipmentDestructions.rarity,
    }).from(economyOperations)
      .innerJoin(activitySettlements, eq(activitySettlements.id, economyOperations.operationKey))
      .innerJoin(activities, and(eq(activities.id, activitySettlements.activityId), eq(activities.accountId, accountId)))
      .innerJoin(inventoryMovements, eq(inventoryMovements.operationId, economyOperations.id))
      // Estes metadados da instância são imutáveis, inclusive depois de vender no mercado; não retornar a conta atual.
      .leftJoin(equipmentInstances, eq(equipmentInstances.id, inventoryMovements.equipmentId))
      .leftJoin(equipmentDestructions, eq(equipmentDestructions.equipmentId, inventoryMovements.equipmentId))
      .where(and(
        eq(economyOperations.accountId, accountId),
        eq(economyOperations.kind, "assets"),
        eq(economyOperations.reason, "activity-settlement"),
        sql`not (${activitySettlements.summary} ? 'profession')`,
        or(
          and(eq(inventoryMovements.kind, "grant"), isNotNull(equipmentDefinition)),
          and(eq(inventoryMovements.kind, "stack"), gt(inventoryMovements.quantity, 0n),
            sql`(${lootQuantity})::numeric > 0 and (${lootQuantity})::numeric <= ${inventoryMovements.quantity}`),
        ),
      )).orderBy(desc(activitySettlements.createdAt), desc(inventoryMovements.id)).limit(maxDrops);

    const drops: ActivityDrop[] = [];
    for (const row of rows) {
      const { id, activityId } = row;
      const common = { id, activityId, locationId: this.locations.get(row.runnerId) ?? null, recordedAt: row.recordedAt.toISOString() };
      if (row.kind === "stack" && row.itemId !== null && row.quantity !== null) {
        drops.push({ ...common, kind: "stack", itemId: row.itemId, quantity: row.quantity });
      } else if (row.kind === "grant" && row.definitionId !== null && row.equipmentId !== null) {
        drops.push({ ...common, kind: "equipment", itemId: row.definitionId, quantity: "1",
          equipmentId: row.equipmentId, rarity: row.liveRarity ?? row.archivedRarity });
      }
    }
    return drops;
  }
}
