import { freezeFixture } from "./experimental.js";

/**
 * Classificação dos fluxos econômicos (M4.07.b, seção 12.5 do projeto). Ela separa o que cria ouro ou itens
 * (`emission`), o que os destrói (`removal`) e o que só os move: entre contas ou para a custódia do mercado
 * (`transfer`), ou para a reserva de uma atividade (`reservation`). O relatório da API e o simulador econômico
 * (M4.07.c) usam a mesma tabela. Ela não define regra de jogo, só a leitura do histórico.
 */
export const economyFlowClasses = ["emission", "removal", "transfer", "reservation"] as const;
export type EconomyFlowClass = (typeof economyFlowClasses)[number];

/** Ativos medidos separadamente: ouro, pilhas (materiais, poções, pó, fragmentos) e instâncias de equipamento. */
export type EconomyAsset = "gold" | "stacks" | "equipment";

/**
 * De onde vem o valor de um fluxo:
 * - `ledger`: operações `economy_operations` com o `kind` e o `reason` dados;
 * - `settlement`: resumos de `activity_settlements` das atividades da categoria dada, porque a liquidação credita
 *   loot, produtos e devoluções de reserva numa só operação (`assets` / `activity-settlement`);
 * - `market-fee`: a taxa de `market_trades`, que não tem linha própria na carteira.
 */
export type EconomyFlowOrigin =
  | { readonly kind: "ledger"; readonly operations: readonly { readonly kind: string; readonly reason: string }[] }
  | { readonly kind: "settlement"; readonly activity: "combat" | "gathering" | "crafting"; readonly part: "rewards" | "consumed" }
  | { readonly kind: "market-fee" };

export interface EconomyFlow {
  readonly id: string;
  readonly name: string;
  readonly origin: EconomyFlowOrigin;
  /** Classe por ativo; um ativo ausente não é movido pelo fluxo. */
  readonly classes: Readonly<Partial<Record<EconomyAsset, EconomyFlowClass>>>;
}

const ledger = (...operations: readonly (readonly [kind: string, reason: string])[]): EconomyFlowOrigin =>
  ({ kind: "ledger", operations: operations.map(([kind, reason]) => ({ kind, reason })) });

/**
 * Operações do histórico sem efeito sobre saldo ou estoque: abrir atividade, trocar equipamento de slot e excluir
 * personagem (os itens equipados voltam à conta). Ficam aqui para o relatório distinguir delas o que não tem classe.
 */
export const neutralEconomyOperations = freezeFixture([
  { kind: "activity-start", reason: "activity-start" },
  { kind: "activity-start", reason: "gathering-start" },
  { kind: "activity-start", reason: "crafting-start" },
  { kind: "equip", reason: "equipment-slot" },
  { kind: "character-delete", reason: "character-delete" },
] as const);

/**
 * Operações lidas pelos resumos das liquidações (`settlement`) em vez do histórico: a reserva sai da conta em
 * `activity-reserve`; o consumo, o loot, os produtos e a devolução aparecem no resumo da liquidação.
 */
export const settlementEconomyOperations = freezeFixture([
  { kind: "assets", reason: "activity-settlement" },
  { kind: "assets", reason: "activity-reserve" },
] as const);

export const economyFlows = freezeFixture<readonly EconomyFlow[]>([
  {
    id: "combat-rewards", name: "Expedições e dungeons: ouro, loot e equipamentos",
    origin: { kind: "settlement", activity: "combat", part: "rewards" },
    classes: { gold: "emission", stacks: "emission", equipment: "emission" },
  },
  {
    id: "potion-consumption", name: "Poções reservadas consumidas no combate",
    origin: { kind: "settlement", activity: "combat", part: "consumed" }, classes: { stacks: "removal" },
  },
  {
    id: "gathering-yield", name: "Coleta", origin: { kind: "settlement", activity: "gathering", part: "rewards" },
    classes: { stacks: "emission" },
  },
  {
    id: "crafting-products", name: "Produtos da fabricação", origin: { kind: "settlement", activity: "crafting", part: "rewards" },
    classes: { stacks: "emission", equipment: "emission" },
  },
  {
    id: "crafting-consumption", name: "Ouro e insumos consumidos na fabricação",
    origin: { kind: "settlement", activity: "crafting", part: "consumed" }, classes: { gold: "removal", stacks: "removal" },
  },
  { id: "starter-weapon", name: "Arma inicial", origin: ledger(["assets", "starter-weapon"]), classes: { equipment: "emission" } },
  { id: "starter-potions", name: "Poções iniciais", origin: ledger(["assets", "starter-potions"]), classes: { stacks: "emission" } },
  { id: "quest-reward", name: "Recompensas de missão", origin: ledger(["quest-claim", "quest-claim"]), classes: { gold: "emission", stacks: "emission" } },
  {
    id: "merchant-sale", name: "Venda ao Mercador", origin: ledger(["npc-sell", "merchant-sale"]),
    classes: { gold: "emission", stacks: "removal", equipment: "removal" },
  },
  { id: "recipe-purchase", name: "Receitas do Vendedor", origin: ledger(["recipe-purchase", "recipe-purchase"]), classes: { gold: "removal" } },
  {
    id: "point-reset", name: "Redefinição de pontos",
    origin: ledger(["character-reset", "attribute-reset"], ["character-reset", "skill-reset"]), classes: { gold: "removal" },
  },
  { id: "enhancement", name: "Aprimoramento", origin: ledger(["enhance", "enhancement"]), classes: { gold: "removal", stacks: "removal" } },
  { id: "recycling", name: "Reciclagem", origin: ledger(["recycle", "recycling"]), classes: { stacks: "emission", equipment: "removal" } },
  {
    id: "market-trade", name: "Mercado: custódia, compra e venda",
    origin: ledger(["market-list", "market-list"], ["market-cancel", "market-cancel"], ["market-buy", "market-buy"], ["market-sale", "market-sale"]),
    classes: { gold: "transfer", stacks: "transfer", equipment: "transfer" },
  },
  { id: "market-fee", name: "Taxa do mercado", origin: { kind: "market-fee" }, classes: { gold: "removal" } },
]);

/** O fluxo de uma operação do histórico, se ela tiver classe; `undefined` para neutras, de liquidação ou desconhecidas. */
export function economyFlowOf(kind: string, reason: string): EconomyFlow | undefined {
  return economyFlows.find(({ origin }) => origin.kind === "ledger"
    && origin.operations.some((operation) => operation.kind === kind && operation.reason === reason));
}

/** Verdadeiro para operações conhecidas: com fluxo, neutras ou lidas pelas liquidações. */
export function isKnownEconomyOperation(kind: string, reason: string): boolean {
  const matches = (list: readonly { kind: string; reason: string }[]) =>
    list.some((operation) => operation.kind === kind && operation.reason === reason);
  return economyFlowOf(kind, reason) !== undefined || matches(neutralEconomyOperations) || matches(settlementEconomyOperations);
}
