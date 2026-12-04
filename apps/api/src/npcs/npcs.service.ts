import {
  type CapitalCatalog, type MerchantPurchaseRequest, type MerchantPurchaseResult, type MerchantSaleResult,
  merchantPurchaseQuantityLimit, type RecipePurchaseResult,
} from "@medieval-rpg/contracts";
import { npcEquipmentPurchasePrice } from "@medieval-rpg/game-engine";
import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, eq, inArray } from "drizzle-orm";
import { ActivitiesService } from "../activities/activities.service.js";
import { DatabaseService, type DatabaseTransaction } from "../db/database.service.js";
import {
  accountRecipes, equipmentDestructions, equipmentInstances, inventoryMovements, walletTransactions,
} from "../db/schema.js";
import { applyStackDelta, applyWalletDelta, readGoldBalance, readStackQuantity } from "../economy/asset-changes.js";
import { capitalContent } from "../economy/capital-content.js";
import { claimEconomyOperation, lockEconomyAccount } from "../economy/economy-operation.js";
import { equipmentDefinition } from "../economy/equipment-definition.js";
import { readEquippedIds } from "../economy/owned-equipment.js";

const { npc, professions } = capitalContent;
const readOnly = { isolationLevel: "repeatable read", accessMode: "read only" } as const;

const sellPrices = new Map(npc.merchant.sells.map(({ itemId, priceGold }) => [itemId, priceGold]));
const purchasePrices = new Map(npc.merchant.stackPurchases.map(({ itemId, priceGold }) => [itemId, priceGold]));
const offers = new Map(npc.recipeVendor.offers.map((offer) => [offer.recipeId, offer.priceGold]));

/** Efeito de ouro de uma operação já aplicada, para devolver o mesmo resultado em repetições. */
async function readWalletEffect(tx: DatabaseTransaction, operationId: string) {
  const [effect] = await tx.select({ amount: walletTransactions.amount, balanceAfter: walletTransactions.balanceAfter })
    .from(walletTransactions).where(eq(walletTransactions.operationId, operationId));
  if (effect === undefined) throw new Error("Movimento de ouro ausente para a operação registrada.");
  return effect;
}

/** O preço que o jogador confirmou precisa ser o de agora; do contrário a operação recusa sem efeito. */
function requireQuotedPrice(actual: bigint, expected: string) {
  if (actual.toString() !== expected) throw new ConflictException("O preço mudou; confira a operação novamente.");
}

async function requireGold(tx: DatabaseTransaction, accountId: string, amount: bigint) {
  if (await readGoldBalance(tx, accountId) < amount) throw new ConflictException("Ouro insuficiente.");
}

/** Mercador e vendedor de receitas da Capital (D-317): preços fixos do catálogo versionado, tudo atômico por operação. */
@Injectable()
export class NpcsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(ActivitiesService) private readonly activities: ActivitiesService,
  ) {}

  /** Conteúdo de profissões das novas fabricações; as receitas de NPC só valem se ele as inclui. */
  private npcRecipeAvailable(recipeId: string): boolean {
    const content = this.activities.professionRunner("crafting")?.content;
    return content?.recipes.some(({ id, origin }) => id === recipeId && origin === "npc") ?? false;
  }

  catalog(accountId: string): Promise<CapitalCatalog> {
    return this.database.db.transaction(async (tx) => {
      const gold = await readGoldBalance(tx, accountId);
      const rows = await tx.select().from(equipmentInstances).where(eq(equipmentInstances.accountId, accountId))
        .orderBy(asc(equipmentInstances.id));
      const equipped = await readEquippedIds(tx, accountId);
      const equipmentPurchases = rows.flatMap((row) => {
        const definition = equipmentDefinition(row);
        if (definition === undefined || equipped.has(row.id)) return [];
        return [{
          equipmentId: row.id, definitionId: row.definitionId, rarity: row.rarity, enhancementLevel: row.enhancementLevel,
          priceGold: npcEquipmentPurchasePrice(npc, definition.minimumLevel, row.rarity).toString(),
        }];
      });
      const known = new Set((await tx.select({ recipeId: accountRecipes.recipeId }).from(accountRecipes)
        .where(eq(accountRecipes.accountId, accountId))).map(({ recipeId }) => recipeId));
      return {
        version: npc.version,
        gold: gold.toString(),
        merchant: {
          sells: npc.merchant.sells.map(({ itemId, priceGold }) => ({ itemId, priceGold: priceGold.toString() })),
          stackPurchases: npc.merchant.stackPurchases.map(({ itemId, priceGold }) => ({ itemId, priceGold: priceGold.toString() })),
          equipmentPurchases,
          maxPurchaseQuantity: merchantPurchaseQuantityLimit,
        },
        recipeVendor: {
          offers: npc.recipeVendor.offers.flatMap(({ recipeId, priceGold }) => {
            const recipe = professions.recipes.find(({ id }) => id === recipeId);
            if (recipe === undefined) return [];
            return [{
              recipeId, professionId: recipe.professionId, minimumLevel: recipe.minimumLevel, priceGold: priceGold.toString(),
              known: known.has(recipeId), available: this.npcRecipeAvailable(recipeId),
            }];
          }),
        },
      };
    }, readOnly);
  }

  buy(accountId: string, input: MerchantPurchaseRequest & { operationKey: string }): Promise<MerchantPurchaseResult> {
    const { itemId, quantity, expectedTotalGold, operationKey } = input;
    const price = sellPrices.get(itemId);
    if (price === undefined) throw new NotFoundException("O Mercador não vende este item.");
    const total = price * BigInt(quantity);
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const operation = await claimEconomyOperation(tx, {
        accountId, kind: "npc-buy", operationKey, reason: "merchant-purchase", payload: { itemId, quantity, expectedTotalGold },
      });
      if (operation.repeated) {
        const effect = await readWalletEffect(tx, operation.id);
        return { itemId, quantity, totalGold: (-effect.amount).toString(), gold: effect.balanceAfter.toString() };
      }
      requireQuotedPrice(total, expectedTotalGold);
      await requireGold(tx, accountId, total);
      const gold = await applyWalletDelta(tx, accountId, operation.id, -total);
      await applyStackDelta(tx, accountId, operation.id, itemId, BigInt(quantity));
      return { itemId, quantity, totalGold: total.toString(), gold: gold.toString() };
    });
  }

  /** Vende materiais por quantidade e equipamentos por ID; equipado, desconhecido ou não negociável recusa o lote inteiro. */
  sell(
    accountId: string,
    input: {
      stacks: readonly { itemId: string; quantity: string }[]; equipmentIds: readonly string[]; expectedTotalGold: string; operationKey: string;
    },
  ): Promise<MerchantSaleResult> {
    const stacks = input.stacks.map(({ itemId, quantity }) => ({ itemId, quantity: BigInt(quantity) }))
      .toSorted((a, b) => a.itemId.localeCompare(b.itemId, "en"));
    const ids = input.equipmentIds.map((id) => id.toLowerCase()).toSorted();
    for (const { itemId } of stacks) {
      if (!purchasePrices.has(itemId)) throw new NotFoundException("O Mercador não compra este item.");
    }
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const operation = await claimEconomyOperation(tx, {
        accountId, kind: "npc-sell", operationKey: input.operationKey, reason: "merchant-sale",
        payload: {
          stacks: stacks.map(({ itemId, quantity }) => [itemId, quantity.toString()]), equipmentIds: ids,
          expectedTotalGold: input.expectedTotalGold,
        },
      });
      const echoed = (totalGold: bigint, gold: bigint): MerchantSaleResult => ({
        stacks: stacks.map(({ itemId, quantity }) => ({ itemId, quantity: quantity.toString() })),
        equipmentIds: ids, totalGold: totalGold.toString(), gold: gold.toString(),
      });
      if (operation.repeated) {
        const effect = await readWalletEffect(tx, operation.id);
        return echoed(effect.amount, effect.balanceAfter);
      }

      const rows = ids.length === 0 ? [] : await tx.select().from(equipmentInstances)
        .where(and(eq(equipmentInstances.accountId, accountId), inArray(equipmentInstances.id, ids)))
        .orderBy(asc(equipmentInstances.id)).for("update");
      if (rows.length !== ids.length) throw new NotFoundException("Algum equipamento não está mais disponível.");
      const equipped = await readEquippedIds(tx, accountId);
      if (ids.some((id) => equipped.has(id))) {
        throw new ConflictException("Equipamentos em uso não podem ser vendidos. Desequipe-os antes.");
      }
      const priced = rows.map((row) => {
        const definition = equipmentDefinition(row);
        if (definition === undefined) throw new ConflictException("Definição do equipamento indisponível.");
        return { row, price: npcEquipmentPurchasePrice(npc, definition.minimumLevel, row.rarity) };
      });
      for (const { itemId, quantity } of stacks) {
        if (await readStackQuantity(tx, accountId, itemId) < quantity) throw new ConflictException(`Estoque insuficiente de ${itemId}.`);
      }

      let total = priced.reduce((sum, { price }) => sum + price, 0n);
      for (const { itemId, quantity } of stacks) total += (purchasePrices.get(itemId) ?? 0n) * quantity;
      requireQuotedPrice(total, input.expectedTotalGold);
      if (priced.length > 0) {
        await tx.insert(equipmentDestructions).values(priced.map(({ row, price }) => ({
          equipmentId: row.id, accountId, operationId: operation.id, reason: "npc-sale", definitionId: row.definitionId,
          definitionVersion: row.definitionVersion, rarity: row.rarity, enhancementLevel: row.enhancementLevel,
          enhancementInvestedDust: row.enhancementInvestedDust, goldReceived: price,
        })));
        await tx.insert(inventoryMovements).values(ids.map((equipmentId) => ({ operationId: operation.id, kind: "destroy" as const, equipmentId })));
        await tx.delete(equipmentInstances).where(and(eq(equipmentInstances.accountId, accountId), inArray(equipmentInstances.id, ids)));
      }
      for (const { itemId, quantity } of stacks) await applyStackDelta(tx, accountId, operation.id, itemId, -quantity);
      const gold = await applyWalletDelta(tx, accountId, operation.id, total);
      return echoed(total, gold);
    });
  }

  /** Compra uma receita exclusiva de NPC para a conta (D-317); a recompra é recusada e o nível do fabricante segue exigido. */
  purchaseRecipe(accountId: string, input: { recipeId: string; expectedPriceGold: string; operationKey: string }): Promise<RecipePurchaseResult> {
    const { recipeId, expectedPriceGold, operationKey } = input;
    const price = offers.get(recipeId);
    if (price === undefined) throw new NotFoundException("O vendedor de receitas não oferece esta receita.");
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const operation = await claimEconomyOperation(tx, {
        accountId, kind: "recipe-purchase", operationKey, reason: "recipe-purchase", payload: { recipeId, expectedPriceGold },
      });
      if (operation.repeated) {
        const effect = await readWalletEffect(tx, operation.id);
        return { recipeId, priceGold: (-effect.amount).toString(), gold: effect.balanceAfter.toString() };
      }
      requireQuotedPrice(price, expectedPriceGold);
      const content = this.activities.professionRunner("crafting")?.content;
      if (content === undefined || !this.npcRecipeAvailable(recipeId)) {
        throw new ConflictException("Esta receita ainda não está disponível no conteúdo de profissões em uso.");
      }
      const [known] = await tx.select({ recipeId: accountRecipes.recipeId }).from(accountRecipes)
        .where(and(eq(accountRecipes.accountId, accountId), eq(accountRecipes.recipeId, recipeId)));
      if (known !== undefined) throw new ConflictException("A conta já conhece esta receita.");
      await requireGold(tx, accountId, price);
      await tx.insert(accountRecipes).values({
        accountId, recipeId, source: "npc", characterId: null, contentVersion: content.version,
        learnedAt: new Date(this.activities.now()),
      });
      const gold = await applyWalletDelta(tx, accountId, operation.id, -price);
      return { recipeId, priceGold: price.toString(), gold: gold.toString() };
    });
  }
}
