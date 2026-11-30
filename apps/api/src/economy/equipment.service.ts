import { currentInventoryContent, starterWeapons } from "@medieval-rpg/game-content";
import type { ClassId, EquipmentSlot } from "@medieval-rpg/game-types";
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

/**
 * Concede a arma inicial da classe e a equipa na mão principal. O chamador mantém o lock econômico
 * da conta e acabou de inserir o personagem; a chave da operação é o ID do personagem.
 */
export async function grantStarterWeapon(tx: DatabaseTransaction, accountId: string, characterId: string, classId: ClassId) {
  const definitionId = starterWeapons[classId];
  const operation = await claimEconomyOperation(tx, {
    accountId, kind: "assets", operationKey: characterId, reason: "starter-weapon", payload: { characterId, definitionId },
  });
  if (operation.repeated) throw new Error("Arma inicial já concedida a um personagem novo.");
  const definitionVersion = currentInventoryContent.version;
  const [instance] = await tx.insert(equipmentInstances).values({ accountId, definitionId, definitionVersion, rarity: "common" })
    .returning({ id: equipmentInstances.id });
  if (instance === undefined) throw new Error("Falha ao conceder a arma inicial.");
  const assignment = { accountId, characterId, slot: "main-hand" as const, equipmentId: instance.id };
  await tx.insert(characterEquipment).values(assignment);
  await tx.insert(inventoryMovements).values([
    { operationId: operation.id, kind: "grant", equipmentId: instance.id },
    placementMovement(operation.id, "equip", assignment),
  ]);
  return { slot: assignment.slot, definitionId, definitionVersion };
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
