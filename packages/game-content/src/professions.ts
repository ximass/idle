import {
  type CraftingRecipeDefinition,
  type GatheringNodeDefinition,
  type ProfessionContent,
  professionIds,
  professionKinds,
} from "@medieval-rpg/game-types";
import { freezeFixture } from "./experimental.js";
import {
  classGearInventoryContent, enhancementInventoryContent, professionsInventoryContent, regionTwoInventoryContent,
} from "./experimental-inventory.js";

const greenFields = "green-fields";

/**
 * Nós de coleta experimentais de Campos Verdes (D-115: sem requisito de combate). Ciclos de 30 a 45 s, sem bônus
 * de velocidade por nível; os drops secundários usam o PRNG da atividade.
 */
const gatheringNodes: readonly GatheringNodeDefinition[] = [
  {
    id: `${greenFields}:copper-vein`, locationId: greenFields, professionId: "mining", minimumLevel: 1,
    cycleMs: 30_000, yield: { itemId: "copper-ore", quantity: 1 }, experiencePerCycle: 4,
  },
  {
    id: `${greenFields}:iron-outcrop`, locationId: greenFields, professionId: "mining", minimumLevel: 5,
    cycleMs: 45_000, yield: { itemId: "iron-ore", quantity: 1 }, experiencePerCycle: 8,
    bonusDrop: { itemId: "iron-ore", quantity: 1, chanceBps: 1_500 },
  },
  {
    id: `${greenFields}:pine-grove`, locationId: greenFields, professionId: "woodcutting", minimumLevel: 1,
    cycleMs: 30_000, yield: { itemId: "pine-log", quantity: 1 }, experiencePerCycle: 4,
  },
  {
    id: `${greenFields}:oak-stand`, locationId: greenFields, professionId: "woodcutting", minimumLevel: 5,
    cycleMs: 45_000, yield: { itemId: "oak-log", quantity: 1 }, experiencePerCycle: 8,
    bonusDrop: { itemId: "oak-log", quantity: 1, chanceBps: 1_500 },
  },
  {
    id: `${greenFields}:silverleaf-meadow`, locationId: greenFields, professionId: "herbalism", minimumLevel: 1,
    cycleMs: 30_000, yield: { itemId: "silverleaf", quantity: 1 }, experiencePerCycle: 4,
    bonusDrop: { itemId: "silverleaf", quantity: 1, chanceBps: 1_000 },
  },
  {
    id: `${greenFields}:flax-field`, locationId: greenFields, professionId: "herbalism", minimumLevel: 3,
    cycleMs: 40_000, yield: { itemId: "flax-fiber", quantity: 2 }, experiencePerCycle: 6,
  },
];

/**
 * Receitas experimentais: cadeias curtas de matéria-prima, refino e produto. Os equipamentos já existem no
 * catálogo de inventário, com raridade fixa e sem modificadores por instância (M4.06/M4.07). Receitas
 * `starter` são conhecidas pela conta; as demais são aprendidas quando qualquer personagem atinge `unlockLevel`.
 * Equipamentos como ingredientes (D-110) ficam fora desta versão.
 */
const recipes: readonly CraftingRecipeDefinition[] = [
  // Ferraria
  {
    id: "smelt-copper-ingot", professionId: "blacksmithing", minimumLevel: 1, starter: true, durationMs: 20_000,
    ingredients: [{ itemId: "copper-ore", quantity: 3 }], goldCost: 0n, experience: 5,
    product: { kind: "stack", itemId: "copper-ingot", quantity: 1 },
  },
  {
    id: "smelt-iron-ingot", professionId: "blacksmithing", minimumLevel: 3, unlockLevel: 3, durationMs: 30_000,
    ingredients: [{ itemId: "iron-ore", quantity: 3 }], goldCost: 5n, experience: 10,
    product: { kind: "stack", itemId: "iron-ingot", quantity: 1 },
  },
  {
    id: "forge-iron-greaves", professionId: "blacksmithing", minimumLevel: 5, unlockLevel: 5, durationMs: 90_000,
    ingredients: [{ itemId: "iron-ingot", quantity: 4 }], goldCost: 25n, experience: 30,
    product: { kind: "equipment", definitionId: "iron-greaves", rarity: "uncommon" },
  },
  // Marcenaria
  {
    id: "saw-pine-plank", professionId: "carpentry", minimumLevel: 1, starter: true, durationMs: 20_000,
    ingredients: [{ itemId: "pine-log", quantity: 2 }], goldCost: 0n, experience: 5,
    product: { kind: "stack", itemId: "pine-plank", quantity: 1 },
  },
  {
    id: "saw-oak-plank", professionId: "carpentry", minimumLevel: 3, unlockLevel: 3, durationMs: 30_000,
    ingredients: [{ itemId: "oak-log", quantity: 2 }], goldCost: 0n, experience: 10,
    product: { kind: "stack", itemId: "oak-plank", quantity: 1 },
  },
  {
    id: "craft-wooden-shield", professionId: "carpentry", minimumLevel: 4, unlockLevel: 4, durationMs: 80_000,
    ingredients: [{ itemId: "pine-plank", quantity: 4 }, { itemId: "copper-ingot", quantity: 2 }],
    goldCost: 20n, experience: 25,
    product: { kind: "equipment", definitionId: "wooden-shield", rarity: "common" },
  },
  {
    id: "craft-hunter-bow", professionId: "carpentry", minimumLevel: 6, unlockLevel: 6, durationMs: 120_000,
    ingredients: [{ itemId: "oak-plank", quantity: 3 }, { itemId: "flax-fiber", quantity: 2 }],
    goldCost: 40n, experience: 45,
    product: { kind: "equipment", definitionId: "hunter-bow", rarity: "uncommon" },
  },
  // Costura
  {
    id: "weave-linen-cloth", professionId: "tailoring", minimumLevel: 1, starter: true, durationMs: 25_000,
    ingredients: [{ itemId: "flax-fiber", quantity: 3 }], goldCost: 0n, experience: 5,
    product: { kind: "stack", itemId: "linen-cloth", quantity: 1 },
  },
  {
    id: "tan-wolf-leather", professionId: "tailoring", minimumLevel: 2, unlockLevel: 2, durationMs: 30_000,
    ingredients: [{ itemId: "wolf-pelt", quantity: 2 }], goldCost: 0n, experience: 8,
    product: { kind: "stack", itemId: "tanned-leather", quantity: 1 },
  },
  {
    id: "sew-linen-sandals", professionId: "tailoring", minimumLevel: 3, unlockLevel: 3, durationMs: 60_000,
    ingredients: [{ itemId: "linen-cloth", quantity: 3 }], goldCost: 10n, experience: 18,
    product: { kind: "equipment", definitionId: "linen-sandals", rarity: "common" },
  },
  {
    id: "sew-leather-boots", professionId: "tailoring", minimumLevel: 4, unlockLevel: 4, durationMs: 70_000,
    ingredients: [{ itemId: "tanned-leather", quantity: 3 }, { itemId: "linen-cloth", quantity: 1 }],
    goldCost: 15n, experience: 22,
    product: { kind: "equipment", definitionId: "leather-boots", rarity: "common" },
  },
  // Joalheria
  {
    id: "cast-copper-ring", professionId: "jewelcrafting", minimumLevel: 1, starter: true, durationMs: 45_000,
    ingredients: [{ itemId: "copper-ingot", quantity: 2 }], goldCost: 10n, experience: 12,
    product: { kind: "equipment", definitionId: "copper-ring", rarity: "common" },
  },
  {
    id: "carve-boar-tusk-pendant", professionId: "jewelcrafting", minimumLevel: 4, unlockLevel: 4, durationMs: 90_000,
    ingredients: [{ itemId: "boar-tusk", quantity: 3 }, { itemId: "linen-cloth", quantity: 1 }],
    goldCost: 25n, experience: 28,
    product: { kind: "equipment", definitionId: "boar-tusk-pendant", rarity: "uncommon" },
  },
  // Alquimia
  {
    id: "brew-minor-health-potion", professionId: "alchemy", minimumLevel: 1, starter: true, durationMs: 20_000,
    ingredients: [{ itemId: "silverleaf", quantity: 3 }], goldCost: 2n, experience: 6,
    product: { kind: "stack", itemId: "minor-health-potion", quantity: 2 },
  },
];

/**
 * Profissões, coleta e fabricação da M4.01. Todos os valores são experimentais e serão calibrados na M4.07.
 * A curva de XP é polinomial: XP do nível L ao seguinte = 50 + 25·L + 10·L² (nível 5 com cerca de 750 XP, nível 10
 * com cerca de 4.400 XP), sem nível máximo. Crafting com sucesso garantido e raridade fixa na receita.
 */
export const professionsContent = freezeFixture<ProfessionContent>({
  version: "professions-0.1.0-experimental.1",
  inventoryVersion: professionsInventoryContent.version,
  rules: { activityLimitMs: 43_200_000, maxQueueEntries: 16 },
  experienceCurve: { kind: "polynomial", coefficients: [50, 25, 10] },
  professions: professionIds.map((id) => ({ id, kind: professionKinds[id] })),
  gatheringNodes,
  recipes,
});

/** Arma de classe de patamar 3 fabricada com fragmentos do chefe do Covil (proteção contra azar, seção 11.5). */
function fragmentWeapon(
  id: string, professionId: "blacksmithing" | "carpentry", definitionId: string,
  material: CraftingRecipeDefinition["ingredients"][number], extra?: CraftingRecipeDefinition["ingredients"][number],
): CraftingRecipeDefinition {
  return {
    id, professionId, minimumLevel: 8, unlockLevel: 8, durationMs: 180_000,
    ingredients: [{ itemId: "ancient-tusk-fragment", quantity: 60 }, material, ...(extra === undefined ? [] : [extra])],
    goldCost: 60n, experience: 60,
    product: { kind: "equipment", definitionId, rarity: "uncommon" },
  };
}

/**
 * Equipamentos de classe (M4.06): as armas de patamar 3 entram como receitas de Ferraria e Marcenaria no nível 8,
 * com 60 fragmentos (cerca de duas horas de trio no Covil) e raridade fixa Incomum. Os demais valores não mudam.
 */
export const classGearProfessionsContent = freezeFixture<ProfessionContent>({
  ...professionsContent,
  version: "professions-0.1.0-experimental.2",
  inventoryVersion: classGearInventoryContent.version,
  recipes: [
    ...professionsContent.recipes,
    fragmentWeapon("forge-tuskbreaker-axe", "blacksmithing", "tuskbreaker-axe", { itemId: "iron-ingot", quantity: 3 }),
    fragmentWeapon("forge-oathkeeper-mace", "blacksmithing", "oathkeeper-mace", { itemId: "iron-ingot", quantity: 3 }),
    fragmentWeapon("forge-fang-stiletto", "blacksmithing", "fang-stiletto", { itemId: "iron-ingot", quantity: 2 }),
    fragmentWeapon(
      "craft-oakheart-longbow", "carpentry", "oakheart-longbow", { itemId: "oak-plank", quantity: 3 }, { itemId: "flax-fiber", quantity: 2 },
    ),
    fragmentWeapon(
      "craft-emberheart-staff", "carpentry", "emberheart-staff", { itemId: "oak-plank", quantity: 3 }, { itemId: "silverleaf", quantity: 2 },
    ),
    fragmentWeapon(
      "craft-pilgrim-staff", "carpentry", "pilgrim-staff", { itemId: "oak-plank", quantity: 3 }, { itemId: "linen-cloth", quantity: 1 },
    ),
  ],
});

/**
 * Receitas exclusivas do vendedor de receitas da Capital (M4.02, D-317): a conta só as conhece após comprá-las, e o
 * nível da profissão continua sendo exigido de quem fabrica. Os produtos já existem no catálogo, com raridade fixa e
 * sem arte nova. Níveis, insumos, tempos, XP e raridades são experimentais.
 */
const npcRecipes: readonly CraftingRecipeDefinition[] = [
  {
    id: "forge-iron-cap", professionId: "blacksmithing", minimumLevel: 4, origin: "npc", durationMs: 60_000,
    ingredients: [{ itemId: "iron-ingot", quantity: 3 }], goldCost: 15n, experience: 20,
    product: { kind: "equipment", definitionId: "iron-cap", rarity: "uncommon" },
  },
  {
    id: "forge-chainmail-leggings", professionId: "blacksmithing", minimumLevel: 6, origin: "npc", durationMs: 90_000,
    ingredients: [{ itemId: "iron-ingot", quantity: 5 }], goldCost: 30n, experience: 35,
    product: { kind: "equipment", definitionId: "chainmail-leggings", rarity: "uncommon" },
  },
  {
    id: "sew-linen-hood", professionId: "tailoring", minimumLevel: 3, origin: "npc", durationMs: 60_000,
    ingredients: [{ itemId: "linen-cloth", quantity: 3 }], goldCost: 8n, experience: 16,
    product: { kind: "equipment", definitionId: "linen-hood", rarity: "common" },
  },
  {
    id: "sew-leather-trousers", professionId: "tailoring", minimumLevel: 5, origin: "npc", durationMs: 70_000,
    ingredients: [{ itemId: "tanned-leather", quantity: 3 }, { itemId: "linen-cloth", quantity: 2 }],
    goldCost: 15n, experience: 24,
    product: { kind: "equipment", definitionId: "leather-trousers", rarity: "common" },
  },
];

/**
 * Receitas de NPC da M4.02: acrescenta quatro receitas exclusivas do vendedor de receitas (origem `npc`, sem `starter`
 * nem `unlockLevel`) às anteriores e passa a usar o catálogo `.7`. Os demais valores não mudam.
 */
export const npcProfessionsContent = freezeFixture<ProfessionContent>({
  ...classGearProfessionsContent,
  version: "professions-0.1.0-experimental.3",
  inventoryVersion: enhancementInventoryContent.version,
  recipes: [...classGearProfessionsContent.recipes, ...npcRecipes],
});

const eldoriaOutskirts = "eldoria-outskirts";
const whisperingThicket = "whispering-thicket";

/**
 * Nós de coleta da região 2 (M4.06.d): um por profissão de coleta, com material de terceiro patamar. A coleta é atividade
 * de profissão, independente do combate (D-115); a localidade é só um rótulo.
 */
const regionTwoNodes: readonly GatheringNodeDefinition[] = [
  {
    id: `${eldoriaOutskirts}:moonbloom-glade`, locationId: eldoriaOutskirts, professionId: "herbalism", minimumLevel: 6,
    cycleMs: 45_000, yield: { itemId: "moonbloom", quantity: 1 }, experiencePerCycle: 10,
    bonusDrop: { itemId: "moonbloom", quantity: 1, chanceBps: 1_000 },
  },
  {
    id: `${whisperingThicket}:silver-seam`, locationId: whisperingThicket, professionId: "mining", minimumLevel: 8,
    cycleMs: 60_000, yield: { itemId: "silver-ore", quantity: 1 }, experiencePerCycle: 14,
    bonusDrop: { itemId: "silver-ore", quantity: 1, chanceBps: 1_500 },
  },
  {
    id: `${whisperingThicket}:ironwood-copse`, locationId: whisperingThicket, professionId: "woodcutting", minimumLevel: 8,
    cycleMs: 60_000, yield: { itemId: "ironwood-log", quantity: 1 }, experiencePerCycle: 14,
    bonusDrop: { itemId: "ironwood-log", quantity: 1, chanceBps: 1_500 },
  },
];

/** Receita aprendida por nível (D-101, D-307): `unlockLevel` igual ao `minimumLevel`. */
function levelRecipe(
  recipe: Omit<CraftingRecipeDefinition, "unlockLevel" | "origin" | "starter">,
): CraftingRecipeDefinition {
  return { ...recipe, unlockLevel: recipe.minimumLevel };
}

const regionTwoRecipes: readonly CraftingRecipeDefinition[] = [
  // Alquimia
  levelRecipe({
    id: "distill-moonbloom-essence", professionId: "alchemy", minimumLevel: 5, durationMs: 40_000,
    ingredients: [{ itemId: "moonbloom", quantity: 3 }], goldCost: 0n, experience: 12,
    product: { kind: "stack", itemId: "moonbloom-essence", quantity: 1 },
  }),
  levelRecipe({
    id: "brew-concentrated-potion", professionId: "alchemy", minimumLevel: 7, durationMs: 60_000,
    ingredients: [{ itemId: "silverleaf", quantity: 4 }, { itemId: "moonbloom-essence", quantity: 1 }], goldCost: 6n, experience: 30,
    product: { kind: "stack", itemId: "minor-health-potion", quantity: 6 },
  }),
  levelRecipe({
    id: "brew-potion-reserve", professionId: "alchemy", minimumLevel: 9, durationMs: 120_000,
    ingredients: [{ itemId: "silverleaf", quantity: 6 }, { itemId: "moonbloom-essence", quantity: 2 }], goldCost: 12n, experience: 45,
    product: { kind: "stack", itemId: "minor-health-potion", quantity: 10 },
  }),
  // Joalheria
  levelRecipe({
    id: "cast-thornwood-ring", professionId: "jewelcrafting", minimumLevel: 7, durationMs: 75_000,
    ingredients: [{ itemId: "silver-ingot", quantity: 2 }, { itemId: "ironwood-plank", quantity: 1 }], goldCost: 40n, experience: 40,
    product: { kind: "equipment", definitionId: "thornwood-ring", rarity: "uncommon" },
  }),
  levelRecipe({
    id: "carve-bramble-necklace", professionId: "jewelcrafting", minimumLevel: 8, durationMs: 100_000,
    ingredients: [
      { itemId: "ironwood-plank", quantity: 2 }, { itemId: "silk-cloth", quantity: 1 }, { itemId: "silver-ingot", quantity: 1 },
    ],
    goldCost: 60n, experience: 55,
    product: { kind: "equipment", definitionId: "bramble-necklace", rarity: "uncommon" },
  }),
  levelRecipe({
    id: "cast-outlaw-signet", professionId: "jewelcrafting", minimumLevel: 9, durationMs: 120_000,
    ingredients: [
      { itemId: "silver-ingot", quantity: 4 }, { itemId: "silk-cloth", quantity: 1 }, { itemId: "iron-ingot", quantity: 2 },
    ],
    goldCost: 150n, experience: 80,
    product: { kind: "equipment", definitionId: "outlaw-signet", rarity: "rare" },
  }),
  levelRecipe({
    id: "cut-moonlit-pendant", professionId: "jewelcrafting", minimumLevel: 10, durationMs: 120_000,
    ingredients: [
      { itemId: "silver-ingot", quantity: 2 }, { itemId: "moonbloom-essence", quantity: 3 }, { itemId: "linen-cloth", quantity: 1 },
    ],
    goldCost: 150n, experience: 100,
    product: { kind: "equipment", definitionId: "moonlit-pendant", rarity: "rare" },
  }),
  levelRecipe({
    id: "forge-heartwood-amulet", professionId: "jewelcrafting", minimumLevel: 10, durationMs: 180_000,
    ingredients: [
      { itemId: "hollow-oak-fragment", quantity: 80 }, { itemId: "silver-ingot", quantity: 3 }, { itemId: "ironwood-plank", quantity: 2 },
    ],
    goldCost: 150n, experience: 100,
    product: { kind: "equipment", definitionId: "heartwood-amulet", rarity: "rare" },
  }),
  levelRecipe({
    id: "forge-heartwood-ring", professionId: "jewelcrafting", minimumLevel: 10, durationMs: 180_000,
    ingredients: [
      { itemId: "hollow-oak-fragment", quantity: 80 }, { itemId: "silver-ingot", quantity: 3 }, { itemId: "ironwood-plank", quantity: 2 },
    ],
    goldCost: 150n, experience: 100,
    product: { kind: "equipment", definitionId: "heartwood-ring", rarity: "rare" },
  }),
  // Ferraria
  levelRecipe({
    id: "smelt-silver-ingot", professionId: "blacksmithing", minimumLevel: 8, durationMs: 40_000,
    ingredients: [{ itemId: "silver-ore", quantity: 3 }], goldCost: 10n, experience: 18,
    product: { kind: "stack", itemId: "silver-ingot", quantity: 1 },
  }),
  levelRecipe({
    id: "forge-iron-longsword", professionId: "blacksmithing", minimumLevel: 9, durationMs: 150_000,
    ingredients: [{ itemId: "iron-ingot", quantity: 4 }, { itemId: "silver-ingot", quantity: 2 }], goldCost: 90n, experience: 70,
    product: { kind: "equipment", definitionId: "iron-longsword", rarity: "rare" },
  }),
  // Marcenaria
  levelRecipe({
    id: "saw-ironwood-plank", professionId: "carpentry", minimumLevel: 8, durationMs: 40_000,
    ingredients: [{ itemId: "ironwood-log", quantity: 2 }], goldCost: 0n, experience: 18,
    product: { kind: "stack", itemId: "ironwood-plank", quantity: 1 },
  }),
  levelRecipe({
    id: "craft-enchanted-grimoire", professionId: "carpentry", minimumLevel: 9, durationMs: 140_000,
    ingredients: [
      { itemId: "ironwood-plank", quantity: 3 }, { itemId: "moonbloom-essence", quantity: 2 }, { itemId: "linen-cloth", quantity: 2 },
    ],
    goldCost: 90n, experience: 65,
    product: { kind: "equipment", definitionId: "enchanted-grimoire", rarity: "rare" },
  }),
  // Costura
  levelRecipe({
    id: "weave-silk-cloth", professionId: "tailoring", minimumLevel: 7, durationMs: 40_000,
    ingredients: [{ itemId: "spider-silk", quantity: 3 }], goldCost: 0n, experience: 16,
    product: { kind: "stack", itemId: "silk-cloth", quantity: 1 },
  }),
  levelRecipe({
    id: "sew-leather-jerkin", professionId: "tailoring", minimumLevel: 9, durationMs: 120_000,
    ingredients: [
      { itemId: "bear-hide", quantity: 4 }, { itemId: "silk-cloth", quantity: 2 }, { itemId: "tanned-leather", quantity: 1 },
    ],
    goldCost: 30n, experience: 60,
    product: { kind: "equipment", definitionId: "leather-jerkin", rarity: "rare" },
  }),
];

/**
 * Região 2 (M4.06.d): três nós de coleta e quinze receitas aprendidas por nível (total de 39 receitas), no catálogo de
 * inventário `.8`. As receitas e os nós anteriores não mudam. Valores experimentais, calibrados na M4.07.
 */
export const regionTwoProfessionsContent = freezeFixture<ProfessionContent>({
  ...npcProfessionsContent,
  version: "professions-0.1.0-experimental.4",
  inventoryVersion: regionTwoInventoryContent.version,
  gatheringNodes: [...npcProfessionsContent.gatheringNodes, ...regionTwoNodes],
  recipes: [...npcProfessionsContent.recipes, ...regionTwoRecipes],
});
