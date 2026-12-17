import type { IconName } from "./components/icons";

export interface NavItem {
  readonly name: "home" | "expeditions" | "professions" | "capital" | "market" | "arena" | "team" | "inventory" | "guide";
  readonly label: string;
  readonly icon: IconName;
  /** Abaixo de 48rem, itens fora da barra inferior ficam no menu Mais. */
  readonly tab: boolean;
}

export const navItems: readonly NavItem[] = [
  { name: "home", label: "Acampamento", icon: "keep", tab: true },
  { name: "expeditions", label: "Mundo", icon: "sword", tab: true },
  { name: "team", label: "Heróis", icon: "party", tab: true },
  { name: "inventory", label: "Bolsa", icon: "bag", tab: true },
  { name: "arena", label: "Arena", icon: "target", tab: true },
  { name: "professions", label: "Profissões", icon: "pickaxe", tab: false },
  { name: "capital", label: "Capital", icon: "coin", tab: false },
  { name: "market", label: "Mercado", icon: "scales", tab: false },
  { name: "guide", label: "Guia", icon: "book", tab: false },
];
export const moreItems = navItems.filter(({ tab }) => !tab);
