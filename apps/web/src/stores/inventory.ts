import { inventory as inventorySchema, type Inventory } from "@medieval-rpg/contracts";
import { defineStore } from "pinia";
import { ref } from "vue";
import { request } from "../api/client";
import { useSessionStore } from "./session";

export const useInventoryStore = defineStore("inventory", () => {
  const session = useSessionStore();
  const inventory = ref<Inventory | null>(null);

  async function load(): Promise<void> {
    inventory.value = await request("/inventory", inventorySchema, { token: session.token });
  }

  function reset(): void {
    inventory.value = null;
  }

  return { inventory, load, reset };
});
