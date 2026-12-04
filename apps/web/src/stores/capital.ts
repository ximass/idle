import {
  type CapitalCatalog, capitalCatalog, type EnhancementAttempt, type EnhanceRequest, enhancementAttempt, type EnhancementQuote, enhancementQuote,
  type MerchantPurchaseRequest, merchantPurchaseResult, type MerchantPurchaseResult, type MerchantSaleRequest, merchantSaleResult,
  type MerchantSaleResult, type RecipePurchaseRequest, recipePurchaseResult, type RecipePurchaseResult, type RecyclingConfirmRequest,
  type RecyclingPreview, recyclingPreview, type RecyclingResult, recyclingResult, type RecyclingRule, recyclingRule,
  type RecyclingRuleRequest, recyclingRuleList, type RecyclingSelection,
} from "@medieval-rpg/contracts";
import { defineStore } from "pinia";
import { ref } from "vue";
import { request } from "../api/client";
import { useActivitiesStore } from "./activities";
import { useInventoryStore } from "./inventory";
import { useProfessionsStore } from "./professions";
import { useRosterStore } from "./roster";
import { useSessionStore } from "./session";

/** Cotação mostrada ao jogador, enviada junto da tentativa (nível-alvo e custos). */
export interface EnhancementExpectation {
  readonly targetLevel: number;
  readonly goldCost: string;
  readonly dustCost: string;
}

/**
 * Ferreiro e NPCs da Capital (M4.02). O servidor é a autoridade sobre chances, custos, preços e saldos: a interface
 * mostra só a cotação que ele devolveu e confirma cada operação com a chave idempotente da tentativa.
 */
export const useCapitalStore = defineStore("capital", () => {
  const session = useSessionStore();
  const catalog = ref<CapitalCatalog | null>(null);
  const rules = ref<RecyclingRule[] | null>(null);
  let catalogSequence = 0;
  let catalogApplied = 0;
  let rulesSequence = 0;
  let rulesApplied = 0;

  async function loadCatalog(): Promise<void> {
    const sequence = ++catalogSequence;
    const loaded = await request("/capital", capitalCatalog, { token: session.token });
    if (sequence <= catalogApplied) return;
    catalogApplied = sequence;
    catalog.value = loaded;
  }

  async function loadRules(): Promise<void> {
    const sequence = ++rulesSequence;
    const loaded = await request("/blacksmith/recycling/rules", recyclingRuleList, { token: session.token });
    if (sequence <= rulesApplied) return;
    rulesApplied = sequence;
    rules.value = loaded.rules;
  }

  /**
   * Depois de uma operação já confirmada pelo servidor, relê o que ela pode ter mudado. Uma falha de leitura não desfaz
   * a operação: a tela se corrige na próxima sincronização.
   */
  async function refreshAccount(options: { readonly roster?: boolean; readonly professions?: boolean } = {}): Promise<void> {
    await Promise.allSettled([
      useInventoryStore().load(),
      loadCatalog(),
      ...(options.roster === true ? [useRosterStore().load()] : []),
      ...(options.professions === true ? [useProfessionsStore().loadCatalog()] : []),
    ]);
  }

  function quote(equipmentId: string, signal?: AbortSignal): Promise<EnhancementQuote> {
    return request(`/blacksmith/enhancement/${equipmentId}`, enhancementQuote, {
      token: session.token, ...(signal === undefined ? {} : { signal }),
    });
  }

  /**
   * Uma tentativa de aprimoramento. `expected` é a cotação que o jogador viu: se o servidor a achar diferente, recusa sem
   * efeito (409) e a interface relê a cotação antes de permitir nova tentativa. Equipado em personagem com expedição ou
   * dungeon, o servidor encerra a atividade (D-319), mesmo na falha: a interface busca o novo estado das atividades e dos
   * atributos.
   */
  async function enhance(equipmentId: string, expected: EnhancementExpectation, idempotencyKey: string): Promise<EnhancementAttempt> {
    const activities = useActivitiesStore();
    const holder = useInventoryStore().inventory?.equipment.find(({ id }) => id === equipmentId)?.equipped ?? null;
    const endsActivity = holder !== null && activities.isCombatActive(holder.characterId);
    const body: EnhanceRequest = {
      equipmentId, expectedTargetLevel: expected.targetLevel, expectedGoldCost: expected.goldCost, expectedDustCost: expected.dustCost,
    };
    const attempt = await request("/blacksmith/enhancement", enhancementAttempt, {
      method: "POST", body, token: session.token, idempotencyKey,
    });
    await refreshAccount({ roster: holder !== null });
    if (endsActivity) await activities.sync().catch(() => undefined);
    return attempt;
  }

  function previewRecycling(selection: RecyclingSelection, signal?: AbortSignal): Promise<RecyclingPreview> {
    return request("/blacksmith/recycling/preview", recyclingPreview, {
      method: "POST", body: { selection }, token: session.token, ...(signal === undefined ? {} : { signal }),
    });
  }

  async function confirmRecycling(body: RecyclingConfirmRequest, idempotencyKey: string): Promise<RecyclingResult> {
    const result = await request("/blacksmith/recycling/confirm", recyclingResult, {
      method: "POST", body, token: session.token, idempotencyKey,
    });
    await refreshAccount();
    return result;
  }

  async function createRule(body: RecyclingRuleRequest, idempotencyKey: string): Promise<RecyclingRule> {
    const created = await request("/blacksmith/recycling/rules", recyclingRule, {
      method: "POST", body, token: session.token, idempotencyKey,
    });
    await loadRules();
    return created;
  }

  async function updateRule(id: string, body: RecyclingRuleRequest): Promise<RecyclingRule> {
    const updated = await request(`/blacksmith/recycling/rules/${id}`, recyclingRule, { method: "PUT", body, token: session.token });
    await loadRules();
    return updated;
  }

  async function deleteRule(id: string): Promise<void> {
    await request(`/blacksmith/recycling/rules/${id}`, null, { method: "DELETE", token: session.token });
    await loadRules();
  }

  async function purchase(body: MerchantPurchaseRequest, idempotencyKey: string): Promise<MerchantPurchaseResult> {
    const result = await request("/capital/merchant/purchases", merchantPurchaseResult, {
      method: "POST", body, token: session.token, idempotencyKey,
    });
    await refreshAccount();
    return result;
  }

  async function sell(body: MerchantSaleRequest, idempotencyKey: string): Promise<MerchantSaleResult> {
    const result = await request("/capital/merchant/sales", merchantSaleResult, {
      method: "POST", body, token: session.token, idempotencyKey,
    });
    await refreshAccount();
    return result;
  }

  async function purchaseRecipe(body: RecipePurchaseRequest, idempotencyKey: string): Promise<RecipePurchaseResult> {
    const result = await request("/capital/recipe-vendor/purchases", recipePurchaseResult, {
      method: "POST", body, token: session.token, idempotencyKey,
    });
    await refreshAccount({ professions: true });
    return result;
  }

  function reset(): void {
    catalog.value = null;
    rules.value = null;
    catalogApplied = catalogSequence;
    rulesApplied = rulesSequence;
  }

  return {
    catalog, rules, loadCatalog, loadRules, quote, enhance, previewRecycling, confirmRecycling, createRule, updateRule,
    deleteRule, purchase, sell, purchaseRecipe, reset,
  };
});
