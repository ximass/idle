import type { QuestCatalog } from "@medieval-rpg/game-types";
import { freezeFixture } from "./experimental.js";

/**
 * Missões introdutórias da M4.06 (D-332 e D-336): cadeia linear estrita de dez missões, com recompensa única por conta
 * em ouro, poção menor e materiais básicos do patamar 1. Nunca há equipamento nem Pó de aprimoramento (D-315).
 * Os números são experimentais e saem de `docs/conteudo/m406-catalogo.md` (seção 7); a M4.07 recalibra em versão nova.
 *
 * `inventoryVersion` é o catálogo de inventário que define os itens das recompensas. A API valida o catálogo contra o
 * `currentInventoryContent` no boot; quando o inventário ganha versão nova, o catálogo de missões é reconferido e ganha
 * a sua, nunca é editado em silêncio.
 */
export const questCatalog = freezeFixture<QuestCatalog>({
  version: "quests-0.1.0-experimental.1",
  inventoryVersion: "inventory-0.1.0-experimental.8",
  quests: [
    {
      id: "recruit-first-hero", order: 1,
      objective: { kind: "character-count", target: 1 },
      reward: { gold: 50n, stacks: [{ itemId: "minor-health-potion", quantity: 5n }] },
    },
    {
      id: "first-expedition", order: 2,
      objective: { kind: "location-victories", locationId: "green-fields", target: 1 },
      reward: { gold: 60n, stacks: [{ itemId: "copper-ore", quantity: 10n }] },
    },
    {
      id: "spend-attribute-points", order: 3,
      objective: { kind: "attribute-points-allocated", target: 1 },
      reward: { gold: 60n, stacks: [{ itemId: "pine-log", quantity: 10n }] },
    },
    {
      id: "learn-first-skill", order: 4,
      objective: { kind: "skill-learned", target: 1 },
      reward: { gold: 60n, stacks: [{ itemId: "minor-health-potion", quantity: 5n }] },
    },
    {
      id: "first-craft", order: 5,
      objective: { kind: "recipe-crafted", target: 1 },
      reward: { gold: 80n, stacks: [{ itemId: "flax-fiber", quantity: 10n }] },
    },
    {
      id: "merchant-visit", order: 6,
      objective: { kind: "merchant-trade", target: 1 },
      reward: { gold: 60n, stacks: [{ itemId: "silverleaf", quantity: 10n }] },
    },
    {
      id: "first-market-listing", order: 7,
      objective: { kind: "market-listing", target: 1 },
      reward: { gold: 80n, stacks: [{ itemId: "minor-health-potion", quantity: 5n }] },
    },
    {
      id: "clear-fang-den", order: 8,
      objective: { kind: "dungeon-clears", target: 1 },
      reward: { gold: 150n, stacks: [{ itemId: "minor-health-potion", quantity: 10n }] },
    },
    {
      id: "arena-training", order: 9,
      objective: { kind: "arena-training-matches", target: 1 },
      reward: { gold: 100n, stacks: [{ itemId: "flax-fiber", quantity: 10n }] },
    },
    {
      id: "enter-eldoria", order: 10,
      objective: { kind: "location-victories", locationId: "eldoria-outskirts", target: 10 },
      reward: {
        gold: 250n, stacks: [{ itemId: "minor-health-potion", quantity: 10n }, { itemId: "pine-log", quantity: 10n }],
      },
    },
  ],
});

/** Texto público de uma missão, em português do Brasil (os identificadores ficam em inglês). */
export interface QuestText {
  readonly title: string;
  readonly description: string;
}

/**
 * Título e descrição de cada missão de `questCatalog`, por ID. Ficam aqui, junto do catálogo, para a web não duplicar
 * rótulos: a API os publica em `GET /quests`. Um teste exige uma entrada por missão e nenhuma sobrando.
 */
export const questTexts: Readonly<Record<string, QuestText>> = freezeFixture({
  "recruit-first-hero": { title: "Primeiro herói", description: "Crie um personagem na tela Acampamento." },
  "first-expedition": { title: "A primeira expedição", description: "Vença um encontro em Campos Verdes." },
  "spend-attribute-points": { title: "Pontos bem gastos", description: "Distribua pontos livres de atributo em um personagem." },
  "learn-first-skill": { title: "Primeira habilidade", description: "Aprenda uma habilidade com um ponto de habilidade." },
  "first-craft": { title: "Mãos à obra", description: "Fabrique uma unidade em uma profissão de produção." },
  "merchant-visit": { title: "Negócio na Capital", description: "Venda um material ou equipamento ao Mercador." },
  "first-market-listing": { title: "Primeiro anúncio", description: "Anuncie um item no mercado entre jogadores." },
  "clear-fang-den": { title: "Covil das Presas", description: "Conclua uma run completa do Covil das Presas com o trio." },
  "arena-training": { title: "Treino de arena", description: "Faça uma partida de treinamento na arena." },
  "enter-eldoria": { title: "Rumo ao Bosque de Eldoria", description: "Vença 10 encontros na Orla do Bosque." },
});
