import type { ProfessionId, ProfessionKind } from "@medieval-rpg/contracts";
import type { IconName } from "../components/icons";

/**
 * Textos de apresentação das profissões em pt-BR, indexados pelos IDs estáveis do conteúdo.
 * Requisitos, tempos e quantidades vêm sempre da API.
 */
export interface ProfessionPresentation {
  readonly name: string;
  readonly summary: string;
  readonly icon: IconName;
  readonly kind: ProfessionKind;
}

export const professionPresentation: Readonly<Record<ProfessionId, ProfessionPresentation>> = {
  mining: { name: "Mineração", summary: "Minérios e pedras.", icon: "pickaxe", kind: "gathering" },
  woodcutting: { name: "Lenhador", summary: "Madeiras e recursos florestais.", icon: "axe", kind: "gathering" },
  herbalism: { name: "Herbologia", summary: "Ervas, plantas e fibras.", icon: "leaf", kind: "gathering" },
  blacksmithing: { name: "Ferraria", summary: "Lingotes, armas metálicas e armaduras pesadas.", icon: "anvil", kind: "crafting" },
  carpentry: { name: "Marcenaria", summary: "Tábuas, arcos e escudos de madeira.", icon: "saw", kind: "crafting" },
  tailoring: { name: "Costura", summary: "Tecidos, couro e armaduras leves.", icon: "spool", kind: "crafting" },
  jewelcrafting: { name: "Joalheria", summary: "Anéis, colares e talismãs.", icon: "gem", kind: "crafting" },
  alchemy: { name: "Alquimia", summary: "Poções e consumíveis.", icon: "potion", kind: "crafting" },
};

/** Ordem canônica das oito profissões: três de coleta e cinco de produção. */
export const gatheringProfessions: readonly ProfessionId[] = ["mining", "woodcutting", "herbalism"];
export const craftingProfessions: readonly ProfessionId[] = ["blacksmithing", "carpentry", "tailoring", "jewelcrafting", "alchemy"];

export const professionKindNames: Readonly<Record<ProfessionKind, string>> = { gathering: "Coleta", crafting: "Fabricação" };

export function professionName(id: ProfessionId): string {
  return professionPresentation[id].name;
}

const nodeNames: Readonly<Record<string, string>> = {
  "green-fields:copper-vein": "Veio de cobre",
  "green-fields:iron-outcrop": "Afloramento de ferro",
  "green-fields:pine-grove": "Pinheiral",
  "green-fields:oak-stand": "Carvalhal",
  "green-fields:silverleaf-meadow": "Campo de folha-de-prata",
  "green-fields:flax-field": "Campo de linho",
};

const recipeNames: Readonly<Record<string, string>> = {
  "smelt-copper-ingot": "Fundir lingote de cobre",
  "smelt-iron-ingot": "Fundir lingote de ferro",
  "forge-iron-greaves": "Forjar grevas de ferro",
  "saw-pine-plank": "Serrar tábua de pinho",
  "saw-oak-plank": "Serrar tábua de carvalho",
  "craft-wooden-shield": "Fabricar escudo de madeira",
  "craft-hunter-bow": "Fabricar arco de caçador",
  "weave-linen-cloth": "Tecer tecido de linho",
  "tan-wolf-leather": "Curtir couro de lobo",
  "sew-linen-sandals": "Costurar sandálias de linho",
  "sew-leather-boots": "Costurar botas de couro",
  "cast-copper-ring": "Fundir anel de cobre",
  "carve-boar-tusk-pendant": "Entalhar pingente de presa de javali",
  "brew-minor-health-potion": "Preparar poção de vida menor",
  "forge-tuskbreaker-axe": "Forjar machado quebra-presas",
  "forge-oathkeeper-mace": "Forjar maça do juramento",
  "forge-fang-stiletto": "Forjar estilete de presa",
  "craft-oakheart-longbow": "Fabricar arco longo de cerne",
  "craft-emberheart-staff": "Fabricar cajado coração-de-brasa",
  "craft-pilgrim-staff": "Fabricar cajado do peregrino",
  // Receitas vendidas pelo Vendedor de receitas da Capital (M4.02).
  "sew-linen-hood": "Costurar capuz de linho",
  "sew-leather-trousers": "Costurar calças de couro",
  "forge-iron-cap": "Forjar capelo de ferro",
  "forge-chainmail-leggings": "Forjar perneiras de malha",
};

/** IDs ainda sem tradução continuam legíveis. */
function humanize(id: string): string {
  const words = (id.split(":").at(-1) ?? id).split("-").join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function nodeName(id: string): string {
  return nodeNames[id] ?? humanize(id);
}

export function recipeName(id: string): string {
  return recipeNames[id] ?? humanize(id);
}
