import type { SecondaryStats, StatModifier, StatName } from "@medieval-rpg/contracts";
import { statNames } from "./content/labels";

const integer = new Intl.NumberFormat("pt-BR");
const percent = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

/** Strings decimais da API podem exceder `Number.MAX_SAFE_INTEGER`; formatar via BigInt. */
export function formatDecimal(value: string): string {
  return BigInt(value).toLocaleString("pt-BR");
}

export function formatInteger(value: number): string {
  return integer.format(value);
}

/** 10.000 BPS equivalem a 100%. */
export function formatBps(bps: number, signed = false): string {
  const text = `${percent.format(bps / 100)}%`;
  return signed && bps > 0 ? `+${text}` : text;
}

export function formatSecondary(stat: keyof SecondaryStats, value: number): string {
  switch (stat) {
    case "attackSpeedBonusBps":
      return formatBps(value, true);
    case "manaRegenBpsPerSecond":
      return `${formatBps(value)}/s`;
    case "evasionChanceBps":
    case "criticalChanceBps":
    case "blockChanceBps":
      return formatBps(value);
    default:
      return formatInteger(value);
  }
}

function isBpsStat(stat: StatName): boolean {
  return stat.endsWith("Bps") || stat === "manaRegenBpsPerSecond";
}

function signed(text: string, value: number): string {
  return value > 0 ? `+${text}` : text;
}

/** Texto de um modificador, por exemplo "+20 Vida máxima" ou "+10% Força". */
export function formatModifier(modifier: StatModifier): string {
  const name = statNames[modifier.stat];
  if (modifier.kind === "relative") return `${signed(formatBps(modifier.bonusBps), modifier.bonusBps)} ${name}`;
  const amount = isBpsStat(modifier.stat) ? formatBps(modifier.amount) : formatInteger(modifier.amount);
  return `${signed(amount, modifier.amount)} ${name}`;
}

export interface ModifierChange {
  readonly key: string;
  readonly text: string;
  readonly direction: "gain" | "loss";
}

/** Diferença entre os modificadores de um item e os do item que ele substitui. */
export function compareModifiers(next: readonly StatModifier[], current: readonly StatModifier[]): ModifierChange[] {
  const totals = new Map<string, StatModifier>();
  const add = (modifier: StatModifier, sign: 1 | -1) => {
    const key = `${modifier.kind}:${modifier.stat}`;
    const previous = totals.get(key);
    if (modifier.kind === "flat") {
      const base = previous?.kind === "flat" ? previous.amount : 0;
      totals.set(key, { kind: "flat", stat: modifier.stat, amount: base + sign * modifier.amount });
    } else {
      const base = previous?.kind === "relative" ? previous.bonusBps : 0;
      totals.set(key, { kind: "relative", stat: modifier.stat, bonusBps: base + sign * modifier.bonusBps });
    }
  };
  for (const modifier of next) add(modifier, 1);
  for (const modifier of current) add(modifier, -1);

  return [...totals.entries()].flatMap(([key, modifier]) => {
    const delta = modifier.kind === "flat" ? modifier.amount : modifier.bonusBps;
    if (delta === 0) return [];
    return [{ key, text: formatModifier(modifier), direction: delta > 0 ? "gain" : "loss" } as const];
  });
}

/** "9 h 12 min", "45 min" ou "menos de 1 min". */
export function formatDuration(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return "menos de 1 min";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
