import type { EquipmentSlot } from "@medieval-rpg/game-types";
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq, sql } from "drizzle-orm";
import { ActivitiesService } from "../activities/activities.service.js";
import { activeCharacter } from "../characters/active-character.js";
import type { DatabaseTransaction } from "../db/database.service.js";
import { characterBuilds, characterEquipment, characters, equipmentInstances, inventoryMovements } from "../db/schema.js";
import { claimEconomyOperation } from "./economy-operation.js";
import { equipmentDefinition } from "./equipment-definition.js";

type Assignment = typeof characterEquipment.$inferSelect;

function placementMovement(operationId: string, kind: "equip" | "unequip", assignment: Assignment) {
  const { characterId, equipmentId, slot } = assignment;
  return { operationId, kind, characterId, equipmentId, slot };
}

// A exclusão já mantém os locks da conta e do personagem.
export async function releaseCharacterEquipment(tx: DatabaseTransaction, accountId: string, characterId: string) {
  const released = await tx.delete(characterEquipment).where(and(
    eq(characterEquipment.accountId, accountId), eq(characterEquipment.characterId, characterId),
  )).returning();
  if (released.length === 0) return;
  const operation = await claimEconomyOperation(tx, {
    accountId, kind: "character-delete", operationKey: characterId, reason: "character-delete", payload: { characterId },
  });
  await tx.insert(inventoryMovements).values(released.map((item) => placementMovement(operation.id, "unequip", item)));
}

@Injectable()
export class EquipmentService {
  constructor(@Inject(ActivitiesService) private readonly activities: ActivitiesService) {}

  async setSlot(accountId: string, characterId: string, slot: EquipmentSlot, equipmentId: string | null, operationKey: string) {
    await this.activities.mutateCharacter(accountId, characterId, async (tx, requireInactive) => {
      const operation = await claimEconomyOperation(tx, {
        accountId, kind: "equip", operationKey, reason: "equipment-slot", payload: { characterId, slot, equipmentId },
      });
      if (operation.repeated) return;

      const [character] = await tx.select().from(characters).where(activeCharacter(accountId, characterId))
        .for("no key update");
      if (character === undefined) throw new NotFoundException("Personagem indisponível.");

      const atSlot = and(eq(characterEquipment.characterId, characterId), eq(characterEquipment.slot, slot));
      const [current] = await tx.select().from(characterEquipment).where(atSlot);
      if ((current?.equipmentId ?? null) === equipmentId) return;

      if (equipmentId !== null) {
        const [equipment] = await tx.select().from(equipmentInstances).where(and(
          eq(equipmentInstances.accountId, accountId), eq(equipmentInstances.id, equipmentId),
        ));
        if (equipment === undefined) throw new NotFoundException("Equipamento indisponível.");
        const definition = equipmentDefinition(equipment);
        if (definition === undefined) throw new ConflictException("Definição do equipamento indisponível.");
        if (definition.slot !== slot || !definition.classes.includes(character.classId)
          || character.level < definition.minimumLevel) {
          throw new BadRequestException("Equipamento incompatível com o slot, a classe ou o nível.");
        }
        const [assigned] = await tx.select({ equipmentId: characterEquipment.equipmentId })
          .from(characterEquipment).where(eq(characterEquipment.equipmentId, equipmentId));
        if (assigned !== undefined) throw new ConflictException("Equipamento já está em uso.");
      }

      await requireInactive();
      if (current !== undefined) {
        await tx.delete(characterEquipment).where(atSlot);
        await tx.insert(inventoryMovements).values(placementMovement(operation.id, "unequip", current));
      }
      if (equipmentId !== null) {
        const assignment = { accountId, characterId, slot, equipmentId };
        await tx.insert(characterEquipment).values(assignment);
        await tx.insert(inventoryMovements).values(placementMovement(operation.id, "equip", assignment));
      }
      await tx.update(characterBuilds).set({ revision: sql`${characterBuilds.revision} + 1`, updatedAt: sql`now()` })
        .where(eq(characterBuilds.characterId, characterId));
    });
  }
}
