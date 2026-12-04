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

/** Valor de um modificador sem o nome do atributo, por exemplo "+20" ou "+10%". */
export function formatModifierValue(modifier: StatModifier): string {
  if (modifier.kind === "relative") return signed(formatBps(modifier.bonusBps), modifier.bonusBps);
  const amount = isBpsStat(modifier.stat) ? formatBps(modifier.amount) : formatInteger(modifier.amount);
  return signed(amount, modifier.amount);
}

/** Texto de um modificador, por exemplo "+20 Vida máxima" ou "+10% Força". */
export function formatModifier(modifier: StatModifier): string {
  return `${formatModifierValue(modifier)} ${statNames[modifier.stat]}`;
}

export interface ModifierPair {
  readonly key: string;
  readonly name: string;
  readonly before: string;
  readonly after: string;
  readonly direction: "gain" | "loss" | "same";
}

function totalsOf(modifiers: readonly StatModifier[]): Map<string, StatModifier> {
  const totals = new Map<string, StatModifier>();
  for (const modifier of modifiers) {
    const key = `${modifier.kind}:${modifier.stat}`;
    const previous = totals.get(key);
    if (modifier.kind === "flat") {
      totals.set(key, { kind: "flat", stat: modifier.stat, amount: modifier.amount + (previous?.kind === "flat" ? previous.amount : 0) });
    } else {
      totals.set(key, { kind: "relative", stat: modifier.stat, bonusBps: modifier.bonusBps + (previous?.kind === "relative" ? previous.bonusBps : 0) });
    }
  }
  return totals;
}

function amountOf(modifier: StatModifier): number {
  return modifier.kind === "flat" ? modifier.amount : modifier.bonusBps;
}

/** Atributos de um item antes e depois de uma mudança, lado a lado; um atributo ausente de um dos lados vale zero. */
export function pairModifiers(before: readonly StatModifier[], after: readonly StatModifier[]): ModifierPair[] {
  const previous = totalsOf(before);
  const next = totalsOf(after);
  const keys = [...new Set([...previous.keys(), ...next.keys()])];
  return keys.flatMap((key) => {
    const was = previous.get(key);
    const will = next.get(key);
    const reference = will ?? was;
    if (reference === undefined) return [];
    const zero: StatModifier = reference.kind === "flat"
      ? { kind: "flat", stat: reference.stat, amount: 0 } : { kind: "relative", stat: reference.stat, bonusBps: 0 };
    const from = was ?? zero;
    const to = will ?? zero;
    const delta = amountOf(to) - amountOf(from);
    return [{
      key, name: statNames[reference.stat], before: formatModifierValue(from), after: formatModifierValue(to),
      direction: delta > 0 ? "gain" : delta < 0 ? "loss" : "same",
    } as const];
  });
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

/** "30 s", "1 min 30 s" ou "2 h 5 min"; a precisão em segundos vale até 1 hora. */
export function formatShortDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) {
    const rest = seconds % 60;
    return rest === 0 ? `${Math.floor(seconds / 60)} min` : `${Math.floor(seconds / 60)} min ${rest} s`;
  }
  return formatDuration(ms);
}

/** Data e hora curtas no fuso do navegador. */
export function formatClock(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
}

/** Hora com segundos no fuso do navegador, por exemplo "14:32:10". */
export function formatClockTime(ms: number): string {
  return new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}
