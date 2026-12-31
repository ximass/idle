import { currentInventoryContent, eligibleEquipmentClasses, starterPotions, starterWeapons } from "@medieval-rpg/game-content";
import { skillAcceptsWeapon } from "@medieval-rpg/game-engine";
import type { ClassId, EquipmentSlot } from "@medieval-rpg/game-types";
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq, sql } from "drizzle-orm";
import { ActivitiesService } from "../activities/activities.service.js";
import { activeCharacter } from "../characters/active-character.js";
import { readLoadout } from "../characters/character-skill-loadout.js";
import { currentCombatContent, initialWeapon } from "../characters/combat-profile.js";
import type { DatabaseTransaction } from "../db/database.service.js";
import { accountStarterWeaponGrants, characterBuilds, characterEquipment, characters, equipmentInstances, inventoryMovements } from "../db/schema.js";
import { applyAssetChanges } from "./asset-changes.js";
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
 * Concede a arma inicial da classe e a equipa na mão principal, uma única vez por conta e classe (D-328). Recriar o
 * personagem da mesma classe não concede outra arma nem equipa uma cópia existente: sem arma, o ataque básico segue o
 * perfil da arma inicial (D-294). O chamador mantém o lock econômico da conta (que serializa as concessões) e acabou de
 * inserir o personagem; a chave da operação é o ID do personagem. A chave primária da concessão é a segunda barreira.
 * Retorna `null` quando a conta já recebeu a arma desta classe.
 *
 * As poções iniciais (D-348) acompanham a primeira concessão, na mesma transação e em operação própria do histórico,
 * com chave igual ao ID da instância da arma. O registro da arma também vale para elas: quem já o tem não recebe nada
 * retroativo.
 */
export async function grantStarterWeapon(tx: DatabaseTransaction, accountId: string, characterId: string, classId: ClassId) {
  const [granted] = await tx.select({ classId: accountStarterWeaponGrants.classId }).from(accountStarterWeaponGrants)
    .where(and(eq(accountStarterWeaponGrants.accountId, accountId), eq(accountStarterWeaponGrants.classId, classId)));
  if (granted !== undefined) return null;

  const definitionId = starterWeapons[classId];
  const operation = await claimEconomyOperation(tx, {
    accountId, kind: "assets", operationKey: characterId, reason: "starter-weapon", payload: { characterId, definitionId },
  });
  if (operation.repeated) throw new Error("Arma inicial já concedida a um personagem novo.");
  const definitionVersion = currentInventoryContent.version;
  const [instance] = await tx.insert(equipmentInstances).values({ accountId, definitionId, definitionVersion, rarity: "common" })
    .returning({ id: equipmentInstances.id });
  if (instance === undefined) throw new Error("Falha ao conceder a arma inicial.");
  const recorded = await tx.insert(accountStarterWeaponGrants)
    .values({ accountId, classId, equipmentId: instance.id, operationId: operation.id })
    .onConflictDoNothing().returning({ classId: accountStarterWeaponGrants.classId });
  if (recorded.length === 0) throw new ConflictException("Arma inicial já concedida a esta classe.");
  const assignment = { accountId, characterId, slot: "main-hand" as const, equipmentId: instance.id };
  await tx.insert(characterEquipment).values(assignment);
  await tx.insert(inventoryMovements).values([
    { operationId: operation.id, kind: "grant", equipmentId: instance.id },
    placementMovement(operation.id, "equip", assignment),
  ]);
  await applyAssetChanges(tx, accountId, {
    operationKey: instance.id, reason: "starter-potions", stacks: [{ ...starterPotions }],
  });
  return { slot: assignment.slot, definitionId, definitionVersion };
}

const buildNames = { pve: "PvE", pvp: "PvP" } as const;

/**
 * Com D-311, o Mago pode empunhar uma maça; uma build salva com habilidade de outra família de arma impediria o
 * início das atividades. A troca da mão principal exige que as builds atendam à nova arma.
 */
async function requireCompatibleBuilds(tx: DatabaseTransaction, characterId: string, weaponId: string) {
  const weapon = currentCombatContent.weapons.find(({ id }) => id === weaponId);
  if (weapon === undefined) throw new ConflictException("Perfil da arma indisponível.");
  const builds = await tx.select().from(characterBuilds).where(eq(characterBuilds.characterId, characterId)).orderBy(characterBuilds.mode);
  for (const build of builds) {
    const loadout = readLoadout(build);
    for (const skillId of [...loadout.actions.map((action) => action.skillId), ...loadout.passives]) {
      const skill = currentCombatContent.skills.find(({ id }) => id === skillId);
      if (skill !== undefined && !skillAcceptsWeapon(skill, weapon)) {
        throw new BadRequestException(`A build ${buildNames[build.mode]} usa habilidades que exigem outra arma. Remova-as antes de trocar a arma.`);
      }
    }
  }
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
        if (definition.slot !== slot || !eligibleEquipmentClasses(definition.classes).includes(character.classId)
          || character.level < definition.minimumLevel) {
          throw new BadRequestException("Equipamento incompatível com o slot, a classe ou o nível.");
        }
        const [assigned] = await tx.select({ equipmentId: characterEquipment.equipmentId })
          .from(characterEquipment).where(eq(characterEquipment.equipmentId, equipmentId));
        if (assigned !== undefined) throw new ConflictException("Equipamento já está em uso.");
        if (definition.weaponId !== undefined) await requireCompatibleBuilds(tx, characterId, definition.weaponId);
      } else if (slot === "main-hand") {
        await requireCompatibleBuilds(tx, characterId, initialWeapon(character.classId));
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
