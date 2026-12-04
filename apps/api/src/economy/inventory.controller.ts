import { Controller, Get, Header, Inject, UseGuards } from "@nestjs/common";
import { and, eq, gt } from "drizzle-orm";
import type { SessionPrincipal } from "../auth/auth.service.js";
import { CurrentSession, SessionGuard } from "../auth/session.guard.js";
import { DatabaseService } from "../db/database.service.js";
import { accountWallets, characterEquipment, equipmentInstances, inventoryStacks } from "../db/schema.js";
import { describeEquipment } from "./inventory-equipment.js";

@Controller("inventory")
@UseGuards(SessionGuard)
export class InventoryController {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@CurrentSession() { account }: SessionPrincipal) {
    return this.database.db.transaction(async (tx) => {
      const [wallet] = await tx.select({ gold: accountWallets.goldBalance }).from(accountWallets)
        .where(eq(accountWallets.accountId, account.id));
      const stacks = await tx.select({ itemId: inventoryStacks.itemId, quantity: inventoryStacks.quantity })
        .from(inventoryStacks).where(and(eq(inventoryStacks.accountId, account.id), gt(inventoryStacks.quantity, 0n)))
        .orderBy(inventoryStacks.itemId);
      const equipment = await tx.select({
        id: equipmentInstances.id,
        definitionId: equipmentInstances.definitionId,
        definitionVersion: equipmentInstances.definitionVersion,
        rarity: equipmentInstances.rarity,
        enhancementLevel: equipmentInstances.enhancementLevel,
        enhancementRulesVersion: equipmentInstances.enhancementRulesVersion,
        equipped: { characterId: characterEquipment.characterId, slot: characterEquipment.slot },
      }).from(equipmentInstances).leftJoin(characterEquipment, eq(equipmentInstances.id, characterEquipment.equipmentId))
        .where(eq(equipmentInstances.accountId, account.id)).orderBy(equipmentInstances.id);

      return {
        gold: (wallet?.gold ?? 0n).toString(),
        stacks: stacks.map(({ itemId, quantity }) => ({ itemId, quantity: quantity.toString() })),
        ...describeEquipment(equipment),
      };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
  }
}
