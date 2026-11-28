import type { ClassId, PrimaryStats } from "@medieval-rpg/game-types";

// Distribuição aprovada na seção 9.6 (D-157).
export const classGrowthPerLevel = Object.freeze({
  warrior: Object.freeze({ strength: 2, intelligence: 0, vitality: 2, agility: 1, spirit: 0 }),
  archer: Object.freeze({ strength: 2, intelligence: 0, vitality: 1, agility: 2, spirit: 0 }),
  mage: Object.freeze({ strength: 0, intelligence: 3, vitality: 1, agility: 0, spirit: 1 }),
  rogue: Object.freeze({ strength: 2, intelligence: 0, vitality: 0, agility: 3, spirit: 0 }),
  cleric: Object.freeze({ strength: 0, intelligence: 1, vitality: 1, agility: 0, spirit: 3 }),
  paladin: Object.freeze({ strength: 1, intelligence: 1, vitality: 2, agility: 0, spirit: 1 }),
} satisfies Readonly<Record<ClassId, PrimaryStats>>);
