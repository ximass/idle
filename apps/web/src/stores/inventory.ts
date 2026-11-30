import { inventory as inventorySchema, type Inventory } from "@medieval-rpg/contracts";
import { defineStore } from "pinia";
import { ref } from "vue";
import { request } from "../api/client";
import { useSessionStore } from "./session";

export const useInventoryStore = defineStore("inventory", () => {
  const session = useSessionStore();
  const inventory = ref<Inventory | null>(null);
  let requestSequence = 0;
  let appliedSequence = 0;

  async function load(): Promise<void> {
    const sequence = ++requestSequence;
    const updated = await request("/inventory", inventorySchema, { token: session.token });
    if (sequence <= appliedSequence) return;
    appliedSequence = sequence;
    inventory.value = updated;
  }

  function reset(): void {
    appliedSequence = requestSequence;
    inventory.value = null;
  }

  return { inventory, load, reset };
});
