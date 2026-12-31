import {
  type AttributeAllocationRequest, type Character, type CreateCharacterRequest, character as characterSchema,
  characterDetail, characterList, type EquipmentSlot,
} from "@medieval-rpg/contracts";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { request } from "../api/client";
import { useActivitiesStore } from "./activities";
import { useInventoryStore } from "./inventory";
import { useSessionStore } from "./session";

export const useRosterStore = defineStore("roster", () => {
  const session = useSessionStore();
  const characters = ref<Character[] | null>(null);

  const bySlot = computed(() => {
    const slots = new Map<number, Character>();
    for (const entry of characters.value ?? []) slots.set(entry.slot, entry);
    return slots;
  });

  function find(id: string): Character | undefined {
    return characters.value?.find((entry) => entry.id === id);
  }

  /** Mudanças de build encerram expedições e dungeons no servidor (D-286), não coleta nem fabricação (D-309); a interface busca o novo estado. */
  async function refreshActivity(id: string): Promise<void> {
    const activities = useActivitiesStore();
    if (activities.isCombatActive(id)) await activities.sync();
  }

  async function load(): Promise<void> {
    characters.value = await request("/characters", characterList, { token: session.token });
  }

  async function create(input: CreateCharacterRequest): Promise<Character> {
    const created = await request("/characters", characterDetail, { method: "POST", body: input, token: session.token });
    // O primeiro recrutamento de cada classe traz poções (D-348); uma falha ao relê-las não desfaz o recrutamento.
    await Promise.all([load(), useInventoryStore().load().catch(() => undefined)]);
    return created;
  }

  async function allocate(id: string, totals: AttributeAllocationRequest): Promise<void> {
    const updated = await request(`/characters/${id}/attributes`, characterSchema, {
      method: "PUT", body: totals, token: session.token,
    });
    characters.value = (characters.value ?? []).map((entry) => (entry.id === id ? updated : entry));
    await refreshActivity(id);
  }

  /** O equipamento muda os atributos do personagem e o estado do inventário. */
  async function setEquipment(
    id: string, slot: EquipmentSlot, equipmentId: string | null, idempotencyKey: string,
  ): Promise<void> {
    const path = `/characters/${id}/equipment/${slot}`;
    if (equipmentId === null) {
      await request(path, null, { method: "DELETE", token: session.token, idempotencyKey });
    } else {
      await request(path, null, { method: "PUT", body: { equipmentId }, token: session.token, idempotencyKey });
    }
    await Promise.all([load(), useInventoryStore().load()]);
    await refreshActivity(id);
  }

  async function dismiss(id: string): Promise<void> {
    await request(`/characters/${id}`, null, { method: "DELETE", token: session.token });
    await Promise.all([useActivitiesStore().forgetDismissedCharacter(id), load(), useInventoryStore().load()]);
  }

  function reset(): void {
    characters.value = null;
  }

  return { characters, bySlot, find, load, create, allocate, setEquipment, dismiss, reset };
});
