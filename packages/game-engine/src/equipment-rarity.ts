import { BPS_SCALE, type EquipmentRarity, equipmentRarities, type StatModifier } from "@medieval-rpg/game-types";
import { integer } from "./numeric.js";

/** Bônus em BPS sobre os atributos base do item, por raridade. */
export type RarityBonuses = Readonly<Record<EquipmentRarity, number>>;

function scaled(value: number, bonusBps: number): number {
  // Trunca em direção a zero: o bônus nunca inverte o sinal nem arredonda para cima.
  return value + Math.trunc((value * bonusBps) / BPS_SCALE);
}

/** Valida bônus inteiros, não negativos e crescentes com a raridade. */
export function validateRarityBonuses(bonuses: RarityBonuses): void {
  let previous = 0;
  for (const rarity of equipmentRarities) {
    integer(bonuses[rarity], `rarityBonusBps.${rarity}`, previous, 10 * BPS_SCALE);
    previous = bonuses[rarity];
  }
}

/** Atributos da instância: os modificadores da definição ampliados pela raridade. Sem bônus, devolve cópias. */
export function equipmentModifiers(
  modifiers: readonly StatModifier[], rarity: EquipmentRarity, bonuses: RarityBonuses | undefined,
): StatModifier[] {
  const bonus = bonuses?.[rarity] ?? 0;
  return modifiers.map((modifier) => modifier.kind === "flat"
    ? { ...modifier, amount: scaled(modifier.amount, bonus) }
    : { ...modifier, bonusBps: scaled(modifier.bonusBps, bonus) });
}
