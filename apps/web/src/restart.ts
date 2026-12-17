import { z } from "zod";

/**
 * Última configuração de expedição solo de cada herói, guardada neste navegador (só IDs, quantidades e um limiar).
 * O servidor continua validando local, nível, estoque e limiar; isto apenas preenche os padrões do formulário e do
 * reinício rápido. Dados lidos do armazenamento são tratados como entrada externa e validados em runtime.
 */
export interface ReservedStack {
  readonly itemId: string;
  readonly quantity: string;
}

export interface RememberedConfig {
  readonly locationId: string;
  readonly reserved: readonly ReservedStack[];
  /** Limiar de poção do formulário (1 a 100); nulo quando nunca foi informado. */
  readonly potionThresholdPercent: number | null;
}

const quantity = z.string().regex(/^[1-9][0-9]{0,18}$/);
const rememberedSchema = z.strictObject({
  locationId: z.string().min(1).max(64),
  reserved: z.array(z.strictObject({ itemId: z.string().min(1).max(64), quantity })).max(16),
  potionThresholdPercent: z.int().min(1).max(100).nullable(),
});

export function rememberedKey(accountId: string, characterId: string): string {
  return `medieval-rpg.last-expedition.${accountId}.${characterId}`;
}

/** Lê e valida o texto guardado; qualquer entrada inválida, duplicada ou desconhecida é ignorada. */
export function parseRemembered(raw: string | null): RememberedConfig | null {
  if (raw === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = rememberedSchema.safeParse(value);
  if (!parsed.success) return null;
  const ids = parsed.data.reserved.map(({ itemId }) => itemId);
  if (new Set(ids).size !== ids.length) return null;
  return parsed.data;
}

export function readRemembered(accountId: string | undefined, characterId: string): RememberedConfig | null {
  if (accountId === undefined) return null;
  try {
    return parseRemembered(localStorage.getItem(rememberedKey(accountId, characterId)));
  } catch {
    return null;
  }
}

export function writeRemembered(accountId: string | undefined, characterId: string, config: RememberedConfig): void {
  if (accountId === undefined) return;
  const parsed = rememberedSchema.safeParse(config);
  if (!parsed.success) return;
  try {
    localStorage.setItem(rememberedKey(accountId, characterId), JSON.stringify(parsed.data));
  } catch {
    // Sem armazenamento, o próximo início volta aos padrões da localidade.
  }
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
  config: RememberedConfig | null, location: LocationLimits, stock: (itemId: string) => bigint,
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
