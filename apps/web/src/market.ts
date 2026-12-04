import type { EquipmentInstance, MarketEquipment, MarketListing } from "@medieval-rpg/contracts";
import { formatDecimal, formatDuration } from "./format";

/**
 * Referências do mercado entre jogadores (M4.03, D-320 a D-327) usadas só para orientar o preenchimento do anúncio. O servidor
 * é a autoridade: taxa, preço mínimo e limites são os do anúncio criado, e a interface mostra os valores que ele devolve.
 * Experimentais, como as regras `market-0.1.0-experimental.1`.
 */
export const estimatedFeeBps = 500;

/** Maior quantidade ou preço aceito (bigint do PostgreSQL), como no contrato. */
export const maxMarketAmount = 9_223_372_036_854_775_807n;

export const listingDurations = [
  { id: "1", ms: 86_400_000, label: "1 dia" },
  { id: "3", ms: 259_200_000, label: "3 dias" },
  { id: "7", ms: 604_800_000, label: "7 dias" },
] as const;
export type ListingDurationId = (typeof listingDurations)[number]["id"];

/** Taxa de um anúncio novo vendido por inteiro: `ceil(total × bps / 10.000)` (D-321). */
export function feeFor(totalGold: bigint, feeBps: number = estimatedFeeBps): bigint {
  const bps = BigInt(feeBps);
  return (totalGold * bps + 9_999n) / 10_000n;
}

/** Texto em string decimal canônica positiva dentro do limite de armazenamento; `null` quando inválido. */
export function parseAmount(text: string): bigint | null {
  if (!/^[1-9][0-9]*$/.test(text)) return null;
  const value = BigInt(text);
  return value <= maxMarketAmount ? value : null;
}

/** Mantém só dígitos, para campos numéricos em texto (sem sinal, expoente ou separadores). */
export function digitsOnly(value: string, limit = 19): string {
  return value.replace(/\D/g, "").slice(0, limit);
}

export interface Preview {
  readonly total: bigint;
  readonly fee: bigint;
  readonly net: bigint;
}

/** Estimativa para o anúncio inteiro; `null` enquanto preço ou quantidade são inválidos ou o total estoura o limite. */
export function previewListing(quantity: bigint | null, unitPrice: bigint | null): Preview | null {
  if (quantity === null || unitPrice === null) return null;
  const total = quantity * unitPrice;
  if (total > maxMarketAmount) return null;
  const fee = feeFor(total);
  return { total, fee, net: total - fee };
}

export type ListingStatusId = "active" | "expired" | "sold" | "cancelled" | "reclaimed";

const statusLabels: Readonly<Record<ListingStatusId, string>> = {
  active: "Ativo",
  expired: "Expirado, aguardando recolhimento",
  sold: "Vendido",
  cancelled: "Cancelado",
  reclaimed: "Recolhido",
};

export function listingStatus(listing: Pick<MarketListing, "status" | "expired">): { readonly id: ListingStatusId; readonly label: string } {
  const id: ListingStatusId = listing.status === "active" && listing.expired ? "expired" : listing.status;
  return { id, label: statusLabels[id] };
}

/** "Expira em 5 h 10 min", ou "Expirado" quando o prazo já venceu. */
export function formatRemaining(expiresAt: string, now: number): string {
  const left = Date.parse(expiresAt) - now;
  return left <= 0 ? "Expirado" : `Expira em ${formatDuration(left)}`;
}

/** Preço total de uma compra, `unit × quantity`, ou `null` se a quantidade é inválida ou o total estoura o limite. */
export function purchaseTotal(unitPriceGold: string, quantity: bigint | null): bigint | null {
  if (quantity === null) return null;
  const total = BigInt(unitPriceGold) * quantity;
  return total > maxMarketAmount ? null : total;
}

export function gold(value: bigint | string): string {
  return formatDecimal(value.toString());
}

/** Instância do inventário na forma exibida pelos anúncios, para reutilizar o mesmo componente de item. */
export function asMarketEquipment(item: EquipmentInstance): MarketEquipment {
  const { equipped: _equipped, ...rest } = item;
  return { ...rest, available: true, enhancementRulesVersion: null };
}
