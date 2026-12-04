import { BPS_SCALE, type EquipmentRarity, equipmentRarities, type RarityRounding, type StatModifier } from "@medieval-rpg/game-types";
import { integer } from "./numeric.js";

/** Bônus em BPS sobre os atributos base do item, por raridade. */
export type RarityBonuses = Readonly<Record<EquipmentRarity, number>>;

function scaled(value: number, bonusBps: number, rounding: RarityRounding): number {
  const magnitude = Math.abs(value) * bonusBps;
  let bonus = Math.trunc(magnitude / BPS_SCALE);
  // `truncate` corta em direção a zero; `nearest` arredonda a metade para longe de zero. Nenhum inverte o sinal.
  if (rounding === "nearest" && (magnitude % BPS_SCALE) * 2 >= BPS_SCALE) bonus += 1;
  return value + Math.sign(value) * bonus;
}

/** Valida bônus inteiros, não negativos e crescentes com a raridade. */
export function validateRarityBonuses(bonuses: RarityBonuses): void {
  let previous = 0;
  for (const rarity of equipmentRarities) {
    integer(bonuses[rarity], `rarityBonusBps.${rarity}`, previous, 10 * BPS_SCALE);
    previous = bonuses[rarity];
  }
}

/**
 * Atributos da instância: os modificadores da definição ampliados pela raridade e, opcionalmente, pelo aprimoramento
 * (D-314). O bônus total em BPS é `bonuses[rarity] + enhancementBonusBps`, aplicado de uma só vez sobre o valor base
 * da definição, com o arredondamento do catálogo: não há dois arredondamentos em sequência. Sem bônus, devolve cópias.
 * `enhancementBonusBps` vem de `enhancementBonusBps(rules, nível)`; a omissão equivale a zero.
 */
export function equipmentModifiers(
  modifiers: readonly StatModifier[],
  rarity: EquipmentRarity,
  bonuses: RarityBonuses | undefined,
  rounding: RarityRounding = "truncate",
  enhancementBonusBps = 0,
): StatModifier[] {
  integer(enhancementBonusBps, "enhancementBonusBps", 0, 10 * BPS_SCALE);
  const bonus = (bonuses?.[rarity] ?? 0) + enhancementBonusBps;
  return modifiers.map((modifier) => modifier.kind === "flat"
    ? { ...modifier, amount: scaled(modifier.amount, bonus, rounding) }
    : { ...modifier, bonusBps: scaled(modifier.bonusBps, bonus, rounding) });
}
