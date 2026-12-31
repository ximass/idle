import { type ActivityPace, activityPace } from "@medieval-rpg/contracts";
import { z } from "zod";

/**
 * Última configuração de expedição solo de cada herói e última reserva de poções de cada dungeon, guardadas neste
 * navegador (só IDs, quantidades e um limiar).
 * O servidor continua validando local, nível, estoque e limiar; isto apenas preenche os padrões do formulário e do
 * reinício rápido. Dados lidos do armazenamento são tratados como entrada externa e validados em runtime.
 */
export interface ReservedStack {
  readonly itemId: string;
  readonly quantity: string;
}

export interface RememberedSupplies {
  readonly reserved: readonly ReservedStack[];
  /** Limiar de poção do formulário (1 a 100); nulo quando nunca foi informado. */
  readonly potionThresholdPercent: number | null;
}

export interface RememberedConfig extends RememberedSupplies {
  readonly locationId: string;
  /** O jogador nunca escolheu a reserva deste herói: a sugestão de poções continua valendo (D-348). */
  readonly suggestReserve?: true | undefined;
  /** Ritmo preferido do herói (D-350); vale em qualquer localidade que o permita. */
  readonly pace?: ActivityPace | undefined;
}

/** Poções sugeridas para quem ainda não escolheu a reserva (D-348). */
export const suggestedPotions = 5n;

const quantity = z.string().regex(/^[1-9][0-9]{0,18}$/);
const suppliesSchema = z.strictObject({
  reserved: z.array(z.strictObject({ itemId: z.string().min(1).max(64), quantity })).max(16),
  potionThresholdPercent: z.int().min(1).max(100).nullable(),
});
const rememberedSchema = suppliesSchema.extend({
  locationId: z.string().min(1).max(64), suggestReserve: z.literal(true).optional(), pace: activityPace.optional(),
});

export function rememberedKey(accountId: string, characterId: string): string {
  return `medieval-rpg.last-expedition.${accountId}.${characterId}`;
}

/** Valida o texto guardado contra o schema; texto inválido ou com item repetido é ignorado. */
function parseStored<T extends RememberedSupplies>(raw: string | null, schema: z.ZodType<T>): T | null {
  if (raw === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) return null;
  const ids = parsed.data.reserved.map(({ itemId }) => itemId);
  if (new Set(ids).size !== ids.length) return null;
  return parsed.data;
}

function readStored<T extends RememberedSupplies>(key: string, schema: z.ZodType<T>): T | null {
  try {
    return parseStored(localStorage.getItem(key), schema);
  } catch {
    return null;
  }
}

function writeStored<T extends RememberedSupplies>(key: string, schema: z.ZodType<T>, config: T): void {
  const parsed = schema.safeParse(config);
  if (!parsed.success) return;
  try {
    localStorage.setItem(key, JSON.stringify(parsed.data));
  } catch {
    // Sem armazenamento, o próximo início volta aos padrões da localidade.
  }
}

/** Lê e valida o texto guardado; qualquer entrada inválida, duplicada ou desconhecida é ignorada. */
export function parseRemembered(raw: string | null): RememberedConfig | null {
  return parseStored(raw, rememberedSchema);
}

export function readRemembered(accountId: string | undefined, characterId: string): RememberedConfig | null {
  if (accountId === undefined) return null;
  return readStored(rememberedKey(accountId, characterId), rememberedSchema);
}

export function writeRemembered(accountId: string | undefined, characterId: string, config: RememberedConfig): void {
  if (accountId === undefined) return;
  writeStored(rememberedKey(accountId, characterId), rememberedSchema, config);
}

export function dungeonSuppliesKey(accountId: string, locationId: string): string {
  return `medieval-rpg.last-dungeon.${accountId}.${locationId}`;
}

/** Última reserva de poções usada em uma dungeon neste navegador; vale para o trio, por conta e localidade. */
export function readDungeonSupplies(accountId: string | undefined, locationId: string): RememberedSupplies | null {
  if (accountId === undefined) return null;
  return readStored(dungeonSuppliesKey(accountId, locationId), suppliesSchema);
}

export function writeDungeonSupplies(accountId: string | undefined, locationId: string, supplies: RememberedSupplies): void {
  if (accountId === undefined) return;
  writeStored(dungeonSuppliesKey(accountId, locationId), suppliesSchema, supplies);
}

/** Parte da localidade usada para limitar a configuração lembrada. */
export interface LocationLimits {
  readonly id: string;
  readonly mode: "solo" | "trio";
  readonly minimumLevel: number;
  readonly reservableItems: readonly string[];
  readonly potionThresholdPercent?: number | undefined;
}

export interface LimitedConfig {
  readonly reserved: readonly ReservedStack[];
  /** Limiar a enviar: só vale com reserva e se a localidade aceita limiar. */
  readonly potionThresholdPercent: number | undefined;
  /** Itens cuja quantidade lembrada foi reduzida ou descartada por falta de estoque ou de reserva na localidade. */
  readonly shortfalls: readonly { readonly itemId: string; readonly wanted: bigint; readonly given: bigint }[];
}

/**
 * Limita a configuração lembrada ao que a localidade aceita e ao estoque atual: itens fora de `reservableItems` somem,
 * as quantidades nunca passam do estoque e nada é inventado. Sem estoque, inicia com o que houver.
 */
export function limitConfig(
  config: RememberedSupplies | null, location: LocationLimits, stock: (itemId: string) => bigint,
): LimitedConfig {
  const reserved: ReservedStack[] = [];
  const shortfalls: { itemId: string; wanted: bigint; given: bigint }[] = [];
  for (const entry of config?.reserved ?? []) {
    if (!location.reservableItems.includes(entry.itemId)) continue;
    const wanted = BigInt(entry.quantity);
    const available = stock(entry.itemId);
    const given = available < wanted ? (available > 0n ? available : 0n) : wanted;
    if (given < wanted) shortfalls.push({ itemId: entry.itemId, wanted, given });
    if (given > 0n) reserved.push({ itemId: entry.itemId, quantity: given.toString() });
  }
  const threshold = reserved.length > 0 && location.potionThresholdPercent !== undefined
    ? config?.potionThresholdPercent ?? location.potionThresholdPercent : undefined;
  return { reserved, potionThresholdPercent: threshold, shortfalls };
}

/** Há sugestão enquanto não houver escolha guardada para o herói; um zero escolhido continua zero. */
export function suggestsReserve(remembered: RememberedConfig | null): boolean {
  return remembered === null || remembered.suggestReserve === true;
}

/** As poções disponíveis que a localidade aceita, até `suggestedPotions` no total, na ordem em que ela as lista. */
export function suggestedReserve(location: LocationLimits, stock: (itemId: string) => bigint): readonly ReservedStack[] {
  let left = suggestedPotions;
  return location.reservableItems.flatMap((itemId) => {
    const available = stock(itemId);
    const quantity = available < left ? available : left;
    if (quantity <= 0n) return [];
    left -= quantity;
    return [{ itemId, quantity: quantity.toString() }];
  });
}

/**
 * Localidade solo do reinício: a primeira candidata (última configuração, depois a última atividade) que exista, seja
 * solo e esteja liberada para o nível; senão a primeira localidade solo liberada. Nulo quando nenhuma serve.
 */
export function chooseSoloLocation<L extends LocationLimits>(
  locations: readonly L[], level: number, candidates: readonly (string | null | undefined)[],
): L | null {
  const open = locations.filter(({ mode, minimumLevel }) => mode === "solo" && level >= minimumLevel);
  for (const id of candidates) {
    const found = open.find((location) => location.id === id);
    if (found !== undefined) return found;
  }
  return open[0] ?? null;
}
