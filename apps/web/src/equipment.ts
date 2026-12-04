import type { Character, EquipmentInstance, EquipmentSlot, Inventory } from "@medieval-rpg/contracts";
import { ApiRequestError } from "./api/client";
import { classPresentation } from "./content/labels";

export function equippedBy(inventory: Inventory | null, characterId: string): Map<EquipmentSlot, EquipmentInstance> {
  const items = new Map<EquipmentSlot, EquipmentInstance>();
  for (const item of inventory?.equipment ?? []) {
    if (item.equipped?.characterId === characterId) items.set(item.equipped.slot, item);
  }
  return items;
}

export type Eligibility = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/**
 * Prévia dos requisitos públicos para orientar a escolha. O servidor continua validando
 * classe, nível, slot e propriedade ao equipar.
 */
export function eligibility(item: EquipmentInstance, character: Character): Eligibility {
  if (!item.classes.includes(character.classId)) {
    return { ok: false, reason: `Não serve para ${classPresentation[character.classId].name}.` };
  }
  if (character.level < item.minimumLevel) {
    return { ok: false, reason: `Requer nível ${item.minimumLevel}.` };
  }
  return { ok: true };
}

// `crypto.randomUUID` exige contexto seguro; `getRandomValues` também funciona em HTTP na rede local.
function randomUuid(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Uma nova chave por intenção; repetir a mesma intenção após uma falha reutiliza a chave. */
export function createIntentKeys() {
  const keys = new Map<string, string>();
  return {
    get(intent: string): string {
      let key = keys.get(intent);
      if (key === undefined) {
        key = randomUuid();
        keys.set(intent, key);
      }
      return key;
    },
    settle(intent: string): void {
      keys.delete(intent);
    },
  };
}

/**
 * Falha sem resposta conclusiva (rede ou servidor): a operação pode ter sido gravada, então a repetição precisa reutilizar
 * a chave idempotente e receber o mesmo resultado. Qualquer outra resposta encerra a tentativa e a próxima usa chave nova.
 */
export function outcomeUnknown(error: unknown): boolean {
  return error instanceof ApiRequestError && (error.status === 0 || error.status >= 500);
}
