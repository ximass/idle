import type { ClassId, EquipmentSlot, StatName } from "@medieval-rpg/contracts";
import type { IconName } from "../components/icons";

/**
 * Textos de apresentação em pt-BR, indexados pelos IDs estáveis do conteúdo.
 * Não contêm regras: requisitos e valores vêm sempre da API.
 */
export interface ClassPresentation {
  readonly name: string;
  readonly summary: string;
  readonly icon: IconName;
}

export const classPresentation: Readonly<Record<ClassId, ClassPresentation>> = {
  warrior: { name: "Guerreiro", summary: "Resistência física e combate corpo a corpo.", icon: "sword" },
  archer: { name: "Arqueiro", summary: "Dano físico à distância e precisão.", icon: "bow" },
  mage: { name: "Mago", summary: "Dano mágico, área e controle.", icon: "staff" },
  rogue: { name: "Ladino", summary: "Dano explosivo e evasão.", icon: "dagger" },
  cleric: { name: "Clérigo", summary: "Cura, suporte e dano sagrado.", icon: "mace" },
  paladin: { name: "Paladino", summary: "Mitigação, proteção e suporte.", icon: "shield" },
};

export const playableClasses: readonly ClassId[] = ["warrior", "archer", "mage", "rogue", "cleric", "paladin"];

export const slotPresentation: Readonly<Record<EquipmentSlot, { readonly name: string; readonly icon: IconName }>> = {
  "main-hand": { name: "Mão principal", icon: "sword" },
  "off-hand": { name: "Mão secundária", icon: "shield" },
  head: { name: "Cabeça", icon: "helmet" },
  chest: { name: "Peito", icon: "chest" },
  legs: { name: "Pernas", icon: "legs" },
  feet: { name: "Pés", icon: "boots" },
  neck: { name: "Pescoço", icon: "amulet" },
  ring: { name: "Anel", icon: "ring" },
};

interface ItemPresentation {
  readonly name: string;
  readonly icon: IconName;
  readonly kind: "equipment" | "material" | "consumable";
}

const items: Readonly<Record<string, ItemPresentation>> = {
  "training-sword": { name: "Espada de treino", icon: "sword", kind: "equipment" },
  "training-bow": { name: "Arco de treino", icon: "bow", kind: "equipment" },
  "training-dagger": { name: "Adaga de treino", icon: "dagger", kind: "equipment" },
  "apprentice-staff": { name: "Cajado de aprendiz", icon: "staff", kind: "equipment" },
  "acolyte-mace": { name: "Maça de acólito", icon: "mace", kind: "equipment" },
  "initiate-mace": { name: "Maça de iniciado", icon: "mace", kind: "equipment" },
  "training-boots": { name: "Botas de treino", icon: "boots", kind: "equipment" },
  "boar-tusk": { name: "Presa de javali", icon: "tusk", kind: "material" },
  "wolf-pelt": { name: "Pele de lobo", icon: "pelt", kind: "material" },
  "training-material": { name: "Material de treino", icon: "ingot", kind: "material" },
  "minor-health-potion": { name: "Poção de vida menor", icon: "potion", kind: "consumable" },
};

/** IDs ainda sem tradução continuam legíveis, sem esconder o item. */
export function itemPresentation(id: string): ItemPresentation {
  const known = items[id];
  if (known !== undefined) return known;
  const words = id.split("-").join(" ");
  return { name: words.charAt(0).toUpperCase() + words.slice(1), icon: "ingot", kind: "material" };
}

export const primaryStatOrder = ["strength", "intelligence", "vitality", "agility", "spirit"] as const;

export const statNames: Readonly<Record<StatName, string>> = {
  strength: "Força",
  intelligence: "Inteligência",
  vitality: "Vitalidade",
  agility: "Agilidade",
  spirit: "Espírito",
  maxHp: "Vida máxima",
  maxMp: "Mana máxima",
  physicalAttack: "Ataque físico",
  magicAttack: "Ataque mágico",
  physicalDefense: "Defesa física",
  magicDefense: "Defesa mágica",
  attackSpeedBonusBps: "Velocidade de ataque",
  evasionChanceBps: "Chance de evasão",
  healingPower: "Poder de cura",
  manaRegenBpsPerSecond: "Regeneração de mana",
  criticalChanceBps: "Chance de crítico",
  blockChanceBps: "Chance de bloqueio",
};

/** Resumo das fórmulas experimentais atuais; os valores efetivos vêm da API. */
export const primaryStatHints: Readonly<Record<(typeof primaryStatOrder)[number], string>> = {
  strength: "Ataque físico",
  intelligence: "Ataque mágico e mana máxima",
  vitality: "Vida máxima e defesa física",
  agility: "Velocidade de ataque e evasão",
  spirit: "Cura, defesa mágica e regeneração de mana",
};

export const locationPresentation: Readonly<Record<string, { readonly name: string; readonly summary: string }>> = {
  "green-fields": { name: "Campos Verdes", summary: "Lobos selvagens e javalis, um de cada vez." },
  "green-fields-trio": { name: "Campos Verdes em trio", summary: "Grupos de lobos selvagens e javalis." },
};

export function locationName(id: string | null): string {
  if (id === null) return "Localidade desativada";
  return locationPresentation[id]?.name ?? id;
}

export const monsterNames: Readonly<Record<string, string>> = {
  "wild-wolf": "Lobo Selvagem",
  "wild-boar": "Javali",
};
