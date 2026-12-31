import type { ClassId, EquipmentRarity, EquipmentSlot, StatName, WeaponFamily } from "@medieval-rpg/contracts";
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

export function characterClassName(character: { readonly classId: ClassId } | null | undefined): string | undefined {
  return character == null ? undefined : classPresentation[character.classId].name;
}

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

/** Nome e classe de cor de cada raridade; a cor nunca aparece sem o nome. */
export const rarityPresentation: Readonly<Record<EquipmentRarity, { readonly name: string; readonly className: string }>> = {
  common: { name: "Comum", className: "text-rarity-common" },
  uncommon: { name: "Incomum", className: "text-rarity-uncommon" },
  rare: { name: "Raro", className: "text-rarity-rare" },
  epic: { name: "Épico", className: "text-rarity-epic" },
  legendary: { name: "Lendário", className: "text-rarity-legendary" },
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
  "iron-axe": { name: "Machado de ferro", icon: "axe", kind: "equipment" },
  "iron-longsword": { name: "Espada longa de ferro", icon: "sword", kind: "equipment" },
  "hunter-bow": { name: "Arco de caçador", icon: "bow", kind: "equipment" },
  "runed-staff": { name: "Cajado rúnico", icon: "staff", kind: "equipment" },
  "steel-dagger": { name: "Adaga de aço", icon: "dagger", kind: "equipment" },
  "iron-mace": { name: "Maça de ferro", icon: "mace", kind: "equipment" },
  "wooden-shield": { name: "Escudo de madeira", icon: "shield", kind: "equipment" },
  "leather-quiver": { name: "Aljava de couro", icon: "quiver", kind: "equipment" },
  "enchanted-grimoire": { name: "Livro de encantamentos", icon: "book", kind: "equipment" },
  "poison-pouch": { name: "Bolsa de venenos", icon: "bag", kind: "equipment" },
  "iron-cap": { name: "Capelo de ferro", icon: "helmet", kind: "equipment" },
  "chainmail-hauberk": { name: "Cota de malha", icon: "chest", kind: "equipment" },
  "chainmail-leggings": { name: "Perneiras de malha", icon: "legs", kind: "equipment" },
  "iron-greaves": { name: "Grevas de ferro", icon: "boots", kind: "equipment" },
  "leather-hood": { name: "Capuz de couro", icon: "helmet", kind: "equipment" },
  "leather-jerkin": { name: "Gibão de couro", icon: "chest", kind: "equipment" },
  "leather-trousers": { name: "Calças de couro", icon: "legs", kind: "equipment" },
  "leather-boots": { name: "Botas de couro", icon: "boots", kind: "equipment" },
  "linen-hood": { name: "Capuz de linho", icon: "helmet", kind: "equipment" },
  "linen-robe": { name: "Túnica de linho", icon: "chest", kind: "equipment" },
  "linen-trousers": { name: "Calças de linho", icon: "legs", kind: "equipment" },
  "linen-sandals": { name: "Sandálias de linho", icon: "boots", kind: "equipment" },
  "copper-ring": { name: "Anel de cobre", icon: "ring", kind: "equipment" },
  "silver-ring": { name: "Anel de prata", icon: "ring", kind: "equipment" },
  "boar-tusk-pendant": { name: "Pingente de presa de javali", icon: "amulet", kind: "equipment" },
  "training-boots": { name: "Botas de treino", icon: "boots", kind: "equipment" },
  "fang-amulet": { name: "Amuleto de presas", icon: "amulet", kind: "equipment" },
  "ancient-tusk-helm": { name: "Elmo da Presa Ancestral", icon: "helmet", kind: "equipment" },
  // Equipamentos de classe (M4.06).
  "battle-helm": { name: "Elmo de batalha", icon: "helmet", kind: "equipment" },
  "battle-cuirass": { name: "Couraça de batalha", icon: "chest", kind: "equipment" },
  "consecrated-helm": { name: "Elmo consagrado", icon: "helmet", kind: "equipment" },
  "consecrated-mail": { name: "Cota consagrada", icon: "chest", kind: "equipment" },
  "scout-hood": { name: "Capuz de batedor", icon: "helmet", kind: "equipment" },
  "scout-jerkin": { name: "Gibão de batedor", icon: "chest", kind: "equipment" },
  "shadow-mask": { name: "Máscara das sombras", icon: "helmet", kind: "equipment" },
  "shadow-vest": { name: "Colete das sombras", icon: "chest", kind: "equipment" },
  "arcane-hat": { name: "Chapéu arcano", icon: "helmet", kind: "equipment" },
  "arcane-robe": { name: "Manto arcano", icon: "chest", kind: "equipment" },
  "devout-mitre": { name: "Mitra devota", icon: "helmet", kind: "equipment" },
  "devout-vestments": { name: "Vestes devotas", icon: "chest", kind: "equipment" },
  "tuskbreaker-axe": { name: "Machado quebra-presas", icon: "axe", kind: "equipment" },
  "oathkeeper-mace": { name: "Maça do juramento", icon: "mace", kind: "equipment" },
  "oakheart-longbow": { name: "Arco longo de cerne", icon: "bow", kind: "equipment" },
  "fang-stiletto": { name: "Estilete de presa", icon: "dagger", kind: "equipment" },
  "emberheart-staff": { name: "Cajado coração-de-brasa", icon: "staff", kind: "equipment" },
  "pilgrim-staff": { name: "Cajado do peregrino", icon: "staff", kind: "equipment" },
  "ancient-tusk-fragment": { name: "Fragmento de presa ancestral", icon: "tusk", kind: "material" },
  "boar-tusk": { name: "Presa de javali", icon: "tusk", kind: "material" },
  "wolf-pelt": { name: "Pele de lobo", icon: "pelt", kind: "material" },
  "training-material": { name: "Material de treino", icon: "ingot", kind: "material" },
  "minor-health-potion": { name: "Poção de vida menor", icon: "potion", kind: "consumable" },
  // Matérias-primas e refinados das profissões (M4.01).
  "copper-ore": { name: "Minério de cobre", icon: "ore", kind: "material" },
  "copper-ingot": { name: "Lingote de cobre", icon: "ingot", kind: "material" },
  "iron-ore": { name: "Minério de ferro", icon: "ore", kind: "material" },
  "iron-ingot": { name: "Lingote de ferro", icon: "ingot", kind: "material" },
  "pine-log": { name: "Tora de pinho", icon: "log", kind: "material" },
  "pine-plank": { name: "Tábua de pinho", icon: "plank", kind: "material" },
  "oak-log": { name: "Tora de carvalho", icon: "log", kind: "material" },
  "oak-plank": { name: "Tábua de carvalho", icon: "plank", kind: "material" },
  silverleaf: { name: "Folha-de-prata", icon: "leaf", kind: "material" },
  "flax-fiber": { name: "Fibra de linho", icon: "fiber", kind: "material" },
  "linen-cloth": { name: "Tecido de linho", icon: "cloth", kind: "material" },
  "tanned-leather": { name: "Couro curtido", icon: "hide", kind: "material" },
  // Aprimoramento (M4.02): obtido só pela reciclagem.
  "enhancement-dust": { name: "Pó de aprimoramento", icon: "spark", kind: "material" },
  // Bosque de Eldoria (M4.06): acessórios para todas as classes.
  "thornwood-ring": { name: "Anel de Espinheira", icon: "ring", kind: "equipment" },
  "bramble-necklace": { name: "Colar de Espinheira", icon: "amulet", kind: "equipment" },
  "outlaw-signet": { name: "Sinete do Salteador", icon: "ring", kind: "equipment" },
  "moonlit-pendant": { name: "Pendente do Luar", icon: "amulet", kind: "equipment" },
  "heartwood-amulet": { name: "Amuleto de Cerne", icon: "amulet", kind: "equipment" },
  "heartwood-ring": { name: "Anel de Cerne", icon: "ring", kind: "equipment" },
  // Bosque de Eldoria (M4.06): coleta, refinos, drops de combate e o fragmento do chefe.
  "silver-ore": { name: "Minério de prata", icon: "ore", kind: "material" },
  "silver-ingot": { name: "Barra de prata", icon: "ingot", kind: "material" },
  "ironwood-log": { name: "Tora de pau-ferro", icon: "log", kind: "material" },
  "ironwood-plank": { name: "Tábua de pau-ferro", icon: "plank", kind: "material" },
  moonbloom: { name: "Flor-da-lua", icon: "leaf", kind: "material" },
  "moonbloom-essence": { name: "Essência de flor-da-lua", icon: "spark", kind: "material" },
  "spider-silk": { name: "Seda de aranha", icon: "fiber", kind: "material" },
  "silk-cloth": { name: "Tecido de seda", icon: "cloth", kind: "material" },
  "bear-hide": { name: "Pelego de urso", icon: "hide", kind: "material" },
  "hollow-oak-fragment": { name: "Fragmento do Carvalho Oco", icon: "tusk", kind: "material" },
};

const weaponFamilyNames: Readonly<Record<WeaponFamily, string>> = {
  sword: "espadas", axe: "machados", mace: "maças", dagger: "adagas", bow: "arcos", staff: "cajados",
};

/** Armas aceitas por uma habilidade, em texto: pela família quando houver, senão pelos itens. */
export function weaponRequirement(skill: {
  readonly allowedWeaponIds?: readonly string[] | undefined;
  readonly allowedWeaponFamilies?: readonly WeaponFamily[] | undefined;
}): string | undefined {
  const names = skill.allowedWeaponFamilies?.map((family) => weaponFamilyNames[family])
    ?? skill.allowedWeaponIds?.map((id) => itemPresentation(id).name.toLocaleLowerCase("pt-BR"));
  return names === undefined || names.length === 0 ? undefined : names.join(" ou ");
}

/** Verdadeiro quando o ID tem nome e ícone próprios; o teste de rótulos exige isso para todo item do conteúdo vigente. */
export function hasItemPresentation(id: string): boolean {
  return Object.hasOwn(items, id);
}

/** IDs ainda sem tradução continuam legíveis, sem esconder o item. */
export function itemPresentation(id: string): ItemPresentation {
  const known = items[id];
  if (known !== undefined) return known;
  const words = id.split("-").join(" ");
  return { name: words.charAt(0).toUpperCase() + words.slice(1), icon: "ingot", kind: "material" };
}

/** IDs de itens empilháveis (materiais e consumíveis) com apresentação conhecida, por nome. */
export function stackableItemIds(): string[] {
  return Object.entries(items).filter(([, { kind }]) => kind !== "equipment").map(([id]) => id)
    .toSorted((a, b) => itemPresentation(a).name.localeCompare(itemPresentation(b).name, "pt-BR"));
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

export const locationPresentation: Readonly<Record<string, { readonly name: string; readonly summary: string; readonly dungeon?: true }>> = {
  "green-fields": { name: "Campos Verdes", summary: "Lobos selvagens e javalis em ondas, nos campos abertos." },
  "green-fields-trio": { name: "Campos Verdes em trio", summary: "Grupos de lobos selvagens e javalis." },
  "fang-den": { name: "Covil das Presas", summary: "Matilhas e javalis do covil até a Presa Ancestral.", dungeon: true },
  // Bosque de Eldoria (região 2), todas solo.
  "eldoria-outskirts": { name: "Orla do Bosque", summary: "Ursos, aranhas-gigantes e a Tecelã Venenosa na entrada do Bosque de Eldoria." },
  "whispering-thicket": { name: "Matagal Sussurrante", summary: "Salteadores, fogos-fátuos e o Capitão Salteador no matagal." },
  "mist-hollow": { name: "Vale das Brumas", summary: "Fogos-fátuos, esqueletos guardiões e a Alma Penada entre as brumas." },
  "hollow-oak-clearing": { name: "Clareira do Carvalho Oco", summary: "Um único chefe, o Guardião do Carvalho Oco, que deixa fragmentos para a Joalheria." },
};

export type EncounterCategory = "common" | "elite" | "boss";

/** Categorias de encontro publicadas pela API (taxonomia de mundo): nome e ícone mostrados ao jogador. */
export const encounterCategories: Readonly<Record<EncounterCategory, { readonly name: string; readonly icon: IconName }>> = {
  common: { name: "Comum", icon: "sword" },
  elite: { name: "Elite", icon: "spark" },
  boss: { name: "Chefe", icon: "tusk" },
};

/** Aviso do limite próprio de um combate (hoje, os chefes): "até 3 minutos", "até 90 segundos". */
export function combatLimitText(maxDurationMs: number): string {
  const minutes = maxDurationMs / 60_000;
  if (Number.isInteger(minutes)) return `até ${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;
  return `até ${Math.round(maxDurationMs / 1000)} segundos`;
}

/** Dungeons em trio concedem ouro e itens, sem XP (D-290). */
export function isDungeon(id: string | null): boolean {
  return id !== null && locationPresentation[id]?.dungeon === true;
}

export function locationName(id: string | null): string {
  if (id === null) return "Localidade desativada";
  return locationPresentation[id]?.name ?? id;
}

export const monsterNames: Readonly<Record<string, string>> = {
  "wild-wolf": "Lobo Selvagem",
  "wild-boar": "Javali",
  "den-wolf": "Lobo do Covil",
  "bristleback-boar": "Javali Cerdas-de-Ferro",
  "ancient-tusk": "Presa Ancestral",
  "forest-bear": "Urso do Bosque",
  "giant-spider": "Aranha-gigante",
  "bandit-lurker": "Salteador do Bosque",
  "wandering-wisp": "Fogo-fátuo",
  "bone-warden": "Esqueleto Guardião",
  "veiled-weaver": "Tecelã Venenosa",
  "outlaw-captain": "Capitão Salteador",
  "grieving-banshee": "Alma Penada",
  "hollow-oak-guardian": "Guardião do Carvalho Oco",
};

/** Três caminhos combináveis por classe (seção 8.2), na ordem das colunas da aba Habilidades (D-220). */
export const specializationPresentation: Readonly<Record<ClassId, readonly { readonly id: string; readonly name: string }[]>> = {
  warrior: [{ id: "defense", name: "Defesa" }, { id: "offense", name: "Ofensiva" }, { id: "tactics", name: "Tática" }],
  archer: [{ id: "marksmanship", name: "Pontaria" }, { id: "speed", name: "Velocidade" }, { id: "traps", name: "Armadilhas" }],
  mage: [{ id: "fire", name: "Fogo" }, { id: "ice", name: "Gelo" }, { id: "arcane", name: "Arcano" }],
  rogue: [{ id: "assassination", name: "Assassinato" }, { id: "poisons", name: "Venenos" }, { id: "evasion", name: "Evasão" }],
  cleric: [{ id: "healing", name: "Cura" }, { id: "holy-damage", name: "Dano sagrado" }, { id: "blessings", name: "Bênçãos" }],
  paladin: [{ id: "protection", name: "Proteção" }, { id: "justice", name: "Justiça" }, { id: "purification", name: "Purificação" }],
};
