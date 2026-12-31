import {
  currentContent, economyFlows, type EconomyAsset, type EconomyFlowClass, pacedLocationIds, starterPotions, starterWeapons,
} from "@medieval-rpg/game-content";
import {
  advanceCraftingActivity, advanceGatheringActivity, advancePveActivity, advancePveParty, createRandomState,
  earnedFreeAttributePoints, equipmentTierIndex, evaluateQuests, nextRandomInt, npcEquipmentPurchasePrice,
  type PveActivityDefinition, professionLevelForExperience, quoteEnhancement, quoteRecycling, resolveEnhancementAttempt,
  startCraftingActivity, startGatheringActivity, startPveActivity, startPveParty, starterRecipeIds, unlockedRecipeIds,
} from "@medieval-rpg/game-engine";
import {
  type ClassId, type CombatPosition, ENHANCEMENT_MAX_LEVEL, type EquipmentDrop, type EquipmentRarity, equipmentRarities,
  type ProfessionId, professionIds, type PveActivityStack, type PveParty, type QuestFacts,
} from "@medieval-rpg/game-types";
import { deriveActivitySeed, stackQuantity } from "./activity.js";
import { type BuildOptions, simulatedBuild } from "./builds.js";
import { pacedRoomDungeon, pacedWaveExpedition } from "./targets.js";

/**
 * Modelo econômico da M4.07.c. Uma conta sintética de três personagens percorre dias de jogo compondo o mesmo motor da
 * API: expedições solo, dungeon, coleta, fabricação, missões, venda ao Mercador, reciclagem e aprimoramento. Cada
 * movimento de ouro, pilha ou equipamento vira uma linha de um ledger sintético classificado por `economyFlows`.
 *
 * Hipóteses experimentais (E-02 e E-03, D-342), não regras de jogo:
 * - o comportamento da conta vem de perfis declarativos; nenhum jogador real foi observado (D-341);
 * - a build de combate segue o perfil `equipped` (melhor equipamento do catálogo no nível), não o inventário da conta;
 *   os equipamentos obtidos são medidos só como ativos;
 * - em jogo ativo, a expedição solo recomeça no mesmo instante a cada fim; numa ausência, não recomeça (D-338, D-342);
 * - toda atividade começa e termina dentro da fase, de modo que as reservas abrem e fecham na mesma fase e o ledger
 *   registra só o consumo líquido;
 * - o mercado entre jogadores não é simulado (E-03); a conta lista e cancela um item uma vez, para a missão, sem efeito
 *   no saldo, e faz uma partida de treino na arena, sem custo;
 * - o Mercador compra pelos preços do catálogo vigente; a conta não compra receitas nem redefine pontos.
 */

const hourMs = 3_600_000;
const dayMs = 24 * hourMs;
const positions = ["front", "middle", "rear"] as const satisfies readonly CombatPosition[];
const potionItemId = "minor-health-potion";
const content = currentContent;
const professionContent = content.professions;
const build: BuildOptions = { profile: "equipped", variant: 1, inventory: content.inventory };
/** Localidades de caça no ritmo `normal`, escolhidas por nível. A clareira do chefe fica fora: ela não é caça de rotina. */
const soloLocations: readonly PveActivityDefinition[] = pacedLocationIds.map((id) => pacedWaveExpedition(id, "normal"))
  .toSorted((first, second) => first.location.minimumLevel - second.location.minimumLevel);
const dungeon = pacedRoomDungeon;
const equipmentById = new Map(content.inventory.equipment.map((item) => [item.id, item]));
const merchantStackPrices = new Map(content.npc.merchant.stackPurchases.map(({ itemId, priceGold }) => [itemId, priceGold]));

export const economyPhaseKinds = ["solo", "solo-once", "dungeon", "professions"] as const;
/**
 * `solo`: expedições solo com reinício imediato (jogo ativo). `solo-once`: uma expedição por personagem, sem
 * reinício (ausência). `dungeon`: o trio no Covil. `professions`: cada personagem cumpre a tarefa de profissão do perfil.
 */
export type EconomyPhaseKind = (typeof economyPhaseKinds)[number];

/**
 * Coleta num nó liberado da profissão (primeiro o de produto guardado com menor estoque, senão o de maior nível), ou
 * fabricação das receitas na ordem de prioridade.
 */
export type ProfessionTask =
  | { readonly kind: "gather"; readonly professionId: ProfessionId }
  | { readonly kind: "craft"; readonly recipeIds: readonly string[] };

export interface EconomySession {
  /** Jogo ativo; a primeira fase elegível da lista é executada. */
  readonly activeMs: number;
  readonly active: readonly EconomyPhaseKind[];
  /** Ausência de até 12 h (D-288). */
  readonly absenceMs: number;
  readonly absence: readonly EconomyPhaseKind[];
}

export interface EconomyProfile {
  readonly id: string;
  readonly description: string;
  /** Três classes distintas, na ordem das posições do trio (frente, meio, retaguarda). */
  readonly classes: readonly [ClassId, ClassId, ClassId];
  /** Sessões de um dia, em ordem; o restante das 24 h é ocioso. */
  readonly sessions: readonly EconomySession[];
  /** Tarefa de cada personagem nas fases de profissões. */
  readonly professionTasks: readonly [ProfessionTask, ProfessionTask, ProfessionTask];
  /** Poções reservadas por personagem e expedição, limitadas ao estoque; a dungeon reserva três vezes. */
  readonly potionReserve: bigint;
  /** Pilhas que a conta nunca vende ao Mercador; as demais com preço são vendidas ao fim de cada fase. */
  readonly keepStacks: readonly string[];
  /**
   * `sell`: vende ao Mercador todo equipamento obtido. `recycle`: recicla tudo. `enhance`: guarda os `keepEquipment`
   * melhores (nível mínimo e raridade), recicla o resto e aprimora os guardados enquanto houver ouro e pó.
   */
  readonly equipment: "sell" | "recycle" | "enhance";
  readonly keepEquipment: number;
}

const potionInputs = ["silverleaf", "moonbloom", "moonbloom-essence"] as const;
const potionRecipes = ["brew-potion-reserve", "brew-concentrated-potion", "distill-moonbloom-essence", "brew-minor-health-potion"];
const twoSessions = (active: readonly EconomyPhaseKind[], absence: readonly EconomyPhaseKind[]): readonly EconomySession[] => [
  { activeMs: hourMs, active, absenceMs: 11 * hourMs, absence },
  { activeMs: hourMs, active, absenceMs: 11 * hourMs, absence },
];
const referenceTrio = ["warrior", "cleric", "mage"] as const satisfies readonly [ClassId, ClassId, ClassId];

/** Perfis da recomendação de E-02. Experimentais: sem jogadores, o comportamento é hipótese. */
export const economyProfiles: readonly EconomyProfile[] = [
  {
    id: "hunter", description: "Caça solo no jogo ativo e dungeon (ou uma expedição) nas ausências; vende tudo ao Mercador",
    classes: referenceTrio, sessions: twoSessions(["solo"], ["dungeon", "solo-once"]),
    professionTasks: [{ kind: "gather", professionId: "herbalism" }, { kind: "gather", professionId: "mining" }, { kind: "gather", professionId: "woodcutting" }],
    potionReserve: 10n, keepStacks: [potionItemId], equipment: "sell", keepEquipment: 0,
  },
  {
    id: "crafter", description: "Só profissões: ervas e minério coletados, poções e lingotes fabricados; vende lingotes e sobras",
    classes: referenceTrio, sessions: twoSessions(["professions"], ["professions"]),
    professionTasks: [
      { kind: "gather", professionId: "herbalism" }, { kind: "gather", professionId: "mining" },
      { kind: "craft", recipeIds: [...potionRecipes, "smelt-silver-ingot", "smelt-iron-ingot", "smelt-copper-ingot"] },
    ],
    potionReserve: 10n, keepStacks: [potionItemId, ...potionInputs, "copper-ore", "iron-ore", "silver-ore"], equipment: "sell", keepEquipment: 0,
  },
  {
    id: "mixed", description: "Caça solo no jogo ativo e profissões nas ausências, com Alquimia para as próprias poções",
    classes: referenceTrio, sessions: twoSessions(["solo"], ["professions"]),
    professionTasks: [
      { kind: "gather", professionId: "herbalism" }, { kind: "craft", recipeIds: potionRecipes }, { kind: "gather", professionId: "mining" },
    ],
    potionReserve: 10n, keepStacks: [potionItemId, ...potionInputs], equipment: "sell", keepEquipment: 0,
  },
  {
    id: "enhancer", description: "Como o caçador, mas recicla o equipamento e aprimora os seis melhores com todo o ouro e o pó",
    classes: referenceTrio, sessions: twoSessions(["solo"], ["dungeon", "solo-once"]),
    professionTasks: [{ kind: "gather", professionId: "herbalism" }, { kind: "gather", professionId: "mining" }, { kind: "gather", professionId: "woodcutting" }],
    potionReserve: 10n, keepStacks: [potionItemId], equipment: "enhance", keepEquipment: 6,
  },
];
export const economyProfileIds: readonly string[] = economyProfiles.map(({ id }) => id);

export function findEconomyProfile(id: string): EconomyProfile {
  const profile = economyProfiles.find((candidate) => candidate.id === id);
  if (profile === undefined) throw new RangeError(`Perfil econômico desconhecido: ${id}. Disponíveis: ${economyProfileIds.join(", ")}`);
  return profile;
}

export function validateEconomyProfile(profile: EconomyProfile): void {
  if (new Set(profile.classes).size !== 3) throw new RangeError(`${profile.id}: o trio exige três classes distintas`);
  let total = 0;
  for (const [index, session] of profile.sessions.entries()) {
    for (const [field, value] of [["activeMs", session.activeMs], ["absenceMs", session.absenceMs]] as const) {
      if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`${profile.id}: sessions[${index}].${field} inválido`);
    }
    if (session.absenceMs > 12 * hourMs) throw new RangeError(`${profile.id}: a ausência passa de 12 h (D-288)`);
    if (session.active.length === 0 || session.absence.length === 0) throw new RangeError(`${profile.id}: fase sem atividade`);
    total += session.activeMs + session.absenceMs;
  }
  if (total > dayMs) throw new RangeError(`${profile.id}: as sessões passam de 24 h`);
  if (profile.potionReserve < 0n) throw new RangeError(`${profile.id}: reserva de poções negativa`);
  for (const task of profile.professionTasks) {
    if (task.kind === "craft") {
      for (const recipeId of task.recipeIds) {
        if (!professionContent.recipes.some(({ id }) => id === recipeId)) throw new RangeError(`${profile.id}: receita desconhecida ${recipeId}`);
      }
    }
  }
}

// --- Estado ------------------------------------------------------------------------------------------------------

export interface EconomyCharacter {
  readonly id: string;
  readonly classId: ClassId;
  experience: bigint;
  level: number;
  resources: { readonly hp: number; readonly mp: number } | null;
  professions: Partial<Record<ProfessionId, bigint>>;
}

export interface EconomyEquipment {
  readonly id: string;
  readonly definitionId: string;
  readonly rarity: EquipmentRarity;
  /** Arma inicial: fica equipada e nunca é vendida, reciclada ou aprimorada pelo modelo. */
  readonly starter: boolean;
  enhancementLevel: number;
  investedDust: bigint;
}

/** Estado da conta entre dias: só dados, serializável por `encodeEconomyState`. */
export interface EconomyState {
  readonly profileId: string;
  /** Último dia concluído; zero na conta vazia. */
  day: number;
  gold: bigint;
  stacks: Record<string, bigint>;
  equipment: EconomyEquipment[];
  characters: EconomyCharacter[];
  knownRecipeIds: string[];
  claimedQuestIds: string[];
  facts: {
    locationVictories: Record<string, number>;
    dungeonClears: number;
    craftedUnits: Record<string, number>;
    merchantSales: number;
  };
  /** Contadores de IDs de equipamento e de tentativas de aprimoramento, para sementes estáveis. */
  nextEquipment: number;
  enhancementAttempts: number;
}

export function initialEconomyState(profile: EconomyProfile): EconomyState {
  validateEconomyProfile(profile);
  return {
    profileId: profile.id, day: 0, gold: 0n, stacks: {}, equipment: [], characters: [], knownRecipeIds: [],
    claimedQuestIds: [], facts: { locationVictories: {}, dungeonClears: 0, craftedUnits: {}, merchantSales: 0 },
    nextEquipment: 0, enhancementAttempts: 0,
  };
}

/** JSON com inteiros grandes em texto, para gravar e retomar a simulação em cortes. */
export function encodeEconomyState(state: EconomyState): string {
  return JSON.stringify(state, (_key, value: unknown) => (typeof value === "bigint" ? { $bigint: value.toString() } : value));
}

export function decodeEconomyState(text: string): EconomyState {
  return JSON.parse(text, (_key, value: unknown) => {
    if (typeof value === "object" && value !== null && Object.keys(value).length === 1 && "$bigint" in value) {
      const digits = (value as { $bigint: unknown }).$bigint;
      if (typeof digits !== "string" || !/^-?(0|[1-9][0-9]*)$/.test(digits)) throw new RangeError("Inteiro inválido no estado");
      return BigInt(digits);
    }
    return value;
  }) as EconomyState;
}

// --- Ledger ------------------------------------------------------------------------------------------------------

export interface EconomyLedgerRow {
  readonly day: number;
  readonly flowId: string;
  readonly flowClass: EconomyFlowClass;
  readonly asset: EconomyAsset;
  /** Pilha ou definição de equipamento; `null` para ouro. */
  readonly itemId: string | null;
  /** Patamar do equipamento (índice nas regras de aprimoramento); `null` fora de equipamento. */
  readonly tier: number | null;
  readonly rarity: EquipmentRarity | null;
  /** Variação com sinal: ouro, unidades da pilha ou instâncias. */
  readonly quantity: bigint;
}

export type EconomyActivityKind = "solo" | "dungeon" | "gathering" | "crafting" | "idle";

export interface EconomyDay {
  readonly day: number;
  readonly ledger: readonly EconomyLedgerRow[];
  /** Milissegundos por personagem em cada tipo de atividade; `idle` é tempo de fase sem atividade. */
  readonly characterMs: Readonly<Record<EconomyActivityKind, number>>;
  readonly expeditions: number;
  readonly deaths: number;
  readonly suppliesEnds: number;
  readonly dungeonClears: number;
  readonly enhancementAttempts: number;
  readonly enhancementSuccesses: number;
  /** Saldos ao fim do dia. */
  readonly gold: bigint;
  readonly potions: bigint;
  readonly dust: bigint;
  readonly equipmentHeld: number;
  readonly levels: readonly number[];
}

const flowClass = (flowId: string, asset: EconomyAsset): EconomyFlowClass => {
  const flow = economyFlows.find(({ id }) => id === flowId);
  const value = flow?.classes[asset];
  if (value === undefined) throw new Error(`Fluxo ${flowId} não move ${asset}`);
  return value;
};

class DayRecorder {
  private readonly rows = new Map<string, EconomyLedgerRow>();
  readonly characterMs: Record<EconomyActivityKind, number> = { solo: 0, dungeon: 0, gathering: 0, crafting: 0, idle: 0 };
  expeditions = 0;
  deaths = 0;
  suppliesEnds = 0;
  dungeonClears = 0;
  enhancementAttempts = 0;
  enhancementSuccesses = 0;

  constructor(readonly state: EconomyState) {}

  private record(flowId: string, asset: EconomyAsset, itemId: string | null, quantity: bigint, tier: number | null, rarity: EquipmentRarity | null) {
    if (quantity === 0n) return;
    const key = `${flowId}|${asset}|${itemId ?? ""}|${tier ?? ""}|${rarity ?? ""}`;
    const previous = this.rows.get(key);
    this.rows.set(key, {
      day: this.state.day + 1, flowId, flowClass: flowClass(flowId, asset), asset, itemId, tier, rarity,
      quantity: (previous?.quantity ?? 0n) + quantity,
    });
  }

  gold(flowId: string, amount: bigint): void {
    const next = this.state.gold + amount;
    if (next < 0n) throw new Error(`Saldo negativo em ${flowId}`);
    this.state.gold = next;
    this.record(flowId, "gold", null, amount, null, null);
  }

  stack(flowId: string, itemId: string, quantity: bigint): void {
    const next = (this.state.stacks[itemId] ?? 0n) + quantity;
    if (next < 0n) throw new Error(`Estoque negativo de ${itemId} em ${flowId}`);
    if (next === 0n) delete this.state.stacks[itemId];
    else this.state.stacks[itemId] = next;
    this.record(flowId, "stacks", itemId, quantity, null, null);
  }

  grant(flowId: string, drop: EquipmentDrop, starter = false): EconomyEquipment {
    const item: EconomyEquipment = {
      id: `${this.state.profileId}:${this.state.nextEquipment}`, definitionId: drop.definitionId, rarity: drop.rarity, starter,
      enhancementLevel: 0, investedDust: 0n,
    };
    this.state.nextEquipment += 1;
    this.state.equipment.push(item);
    this.record(flowId, "equipment", item.definitionId, 1n, tierOf(item.definitionId), item.rarity);
    return item;
  }

  remove(flowId: string, item: EconomyEquipment): void {
    const index = this.state.equipment.findIndex(({ id }) => id === item.id);
    if (index === -1 || item.starter) throw new Error(`Equipamento indisponível em ${flowId}: ${item.id}`);
    this.state.equipment.splice(index, 1);
    this.record(flowId, "equipment", item.definitionId, -1n, tierOf(item.definitionId), item.rarity);
  }

  finish(): EconomyDay {
    const order = (row: EconomyLedgerRow) => `${row.flowId}|${row.asset}|${row.itemId ?? ""}|${row.tier ?? ""}|${row.rarity ?? ""}`;
    return {
      day: this.state.day + 1,
      ledger: [...this.rows.values()].toSorted((first, second) => (order(first) < order(second) ? -1 : 1)),
      characterMs: { ...this.characterMs }, expeditions: this.expeditions, deaths: this.deaths, suppliesEnds: this.suppliesEnds,
      dungeonClears: this.dungeonClears, enhancementAttempts: this.enhancementAttempts, enhancementSuccesses: this.enhancementSuccesses,
      gold: this.state.gold, potions: this.state.stacks[potionItemId] ?? 0n, dust: this.state.stacks[content.enhancement.dustItemId] ?? 0n,
      equipmentHeld: this.state.equipment.length, levels: this.state.characters.map(({ level }) => level),
    };
  }
}

function definitionOf(definitionId: string) {
  const definition = equipmentById.get(definitionId);
  if (definition === undefined) throw new Error(`Equipamento fora do catálogo vigente: ${definitionId}`);
  return definition;
}

function tierOf(definitionId: string): number {
  return equipmentTierIndex(content.enhancement.tiers, definitionOf(definitionId).minimumLevel);
}

// --- Fases -------------------------------------------------------------------------------------------------------

interface PhaseContext {
  readonly profile: EconomyProfile;
  readonly baseSeed: string;
  readonly recorder: DayRecorder;
  readonly state: EconomyState;
  readonly key: string;
  readonly durationMs: number;
}

function seedFor({ baseSeed, profile, key }: PhaseContext, suffix: string): string {
  return deriveActivitySeed(baseSeed, `economy:${profile.id}`, `${key}:${suffix}`);
}

function soloDefinitionFor(level: number): PveActivityDefinition {
  const definition = soloLocations.findLast(({ location }) => location.minimumLevel <= level);
  if (definition === undefined) throw new Error(`Nenhuma localidade solo para o nível ${level}`);
  return definition;
}

function combatCharacter(character: EconomyCharacter, definition: PveActivityDefinition) {
  const { weaponId, allocated, modifiers, skillLoadout } = simulatedBuild(character.classId, character.level, build, definition.content);
  return {
    id: character.id, classId: character.classId, level: character.level, experience: character.experience,
    weaponId, allocated, modifiers, skillLoadout, resources: character.resources,
  };
}

/** Reserva até `wanted` poções do estoque; a reserva sai do estoque só pelo consumo líquido no fim. */
function potionReservation(state: EconomyState, wanted: bigint): readonly PveActivityStack[] {
  const quantity = wanted < (state.stacks[potionItemId] ?? 0n) ? wanted : (state.stacks[potionItemId] ?? 0n);
  return quantity === 0n ? [] : [{ itemId: potionItemId, quantity }];
}

function settleCombat(
  recorder: DayRecorder,
  batch: { readonly gold: bigint; readonly loot: readonly PveActivityStack[]; readonly equipmentDrops: readonly EquipmentDrop[]; readonly consumed: readonly PveActivityStack[] },
): void {
  recorder.gold("combat-rewards", batch.gold);
  for (const { itemId, quantity } of batch.loot) recorder.stack("combat-rewards", itemId, quantity);
  for (const drop of batch.equipmentDrops) recorder.grant("combat-rewards", drop);
  for (const { itemId, quantity } of batch.consumed) recorder.stack("potion-consumption", itemId, -quantity);
}

/** Uma expedição de um personagem, limitada a `capMs`; devolve a duração. */
function runExpedition(context: PhaseContext, character: EconomyCharacter, capMs: number, suffix: string): number {
  const { recorder, state } = context;
  const definition = soloDefinitionFor(character.level);
  const reserved = potionReservation(state, context.profile.potionReserve);
  const checkpoint = startPveActivity({ character: combatCharacter(character, definition), seed: seedFor(context, suffix), reserved }, definition);
  const batch = advancePveActivity(checkpoint, definition, { untilMs: capMs, closing: true, reserved });
  if (stackQuantity(batch.consumed, potionItemId) > stackQuantity(reserved, potionItemId)) throw new Error("Consumo acima da reserva");
  settleCombat(recorder, batch);
  character.experience += batch.experience;
  character.level = batch.level;
  character.resources = batch.resources;
  const victories = state.facts.locationVictories;
  victories[definition.location.id] = (victories[definition.location.id] ?? 0) + batch.totals.victories;
  recorder.expeditions += 1;
  if (batch.endReason === "death") recorder.deaths += 1;
  if (batch.endReason === "supplies") recorder.suppliesEnds += 1;
  return batch.endedAtMs ?? capMs;
}

/**
 * Jogo ativo: cada personagem recomeça a expedição no instante em que a anterior termina. Os personagens avançam
 * intercalados pelo tempo decorrido, para dividir o estoque comum de poções na ordem em que as expedições começam.
 */
function runSolo(context: PhaseContext, restart: boolean): void {
  const elapsed = context.state.characters.map(() => 0);
  const done = context.state.characters.map(() => false);
  let count = 0;
  for (;;) {
    let index = -1;
    for (const [candidate, value] of elapsed.entries()) {
      if (!done[candidate] && value < context.durationMs && (index === -1 || value < (elapsed[index] ?? 0))) index = candidate;
    }
    if (index === -1) break;
    const character = context.state.characters[index];
    if (character === undefined) throw new Error("Personagem ausente");
    const start = elapsed[index] ?? 0;
    const duration = runExpedition(context, character, context.durationMs - start, `solo:${index}:${count}`);
    if (duration <= 0) throw new Error("Expedição sem duração");
    count += 1;
    elapsed[index] = start + duration;
    context.recorder.characterMs.solo += duration;
    if (!restart) done[index] = true;
  }
  for (const value of elapsed) context.recorder.characterMs.idle += context.durationMs - Math.min(value, context.durationMs);
}

function runDungeon(context: PhaseContext): void {
  const { recorder, state, profile } = context;
  const party = state.characters.map((character, index) => ({
    ...combatCharacter(character, dungeon), resources: null, position: positions[index] ?? "rear",
  })) as unknown as PveParty;
  const reserved = potionReservation(state, profile.potionReserve * 3n);
  const checkpoint = startPveParty({ party, seed: seedFor(context, "dungeon"), reserved }, dungeon);
  const batch = advancePveParty(checkpoint, dungeon, { untilMs: context.durationMs, closing: true, reserved });
  settleCombat(recorder, batch);
  const endedMs = batch.endedAtMs ?? context.durationMs;
  recorder.characterMs.dungeon += 3 * endedMs;
  recorder.characterMs.idle += 3 * (context.durationMs - endedMs);
  recorder.dungeonClears += batch.clears ?? 0;
  state.facts.dungeonClears += batch.clears ?? 0;
  for (const member of batch.members) {
    const character = state.characters.find(({ id }) => id === member.characterId);
    if (character !== undefined) character.resources = member.resources;
  }
}

function professionLevel(character: EconomyCharacter, professionId: ProfessionId): number {
  return professionLevelForExperience(character.professions[professionId] ?? 0n, professionContent.experienceCurve);
}

/** A conta aprende as receitas liberadas quando qualquer personagem atinge o nível (D-307). */
function learnRecipes(state: EconomyState, character: EconomyCharacter, professionId: ProfessionId): void {
  for (const recipeId of unlockedRecipeIds(professionContent, professionId, 0, professionLevel(character, professionId))) {
    if (!state.knownRecipeIds.includes(recipeId)) state.knownRecipeIds.push(recipeId);
  }
}

function runGathering(context: PhaseContext, character: EconomyCharacter, index: number, professionId: ProfessionId): void {
  const level = professionLevel(character, professionId);
  // Hipótese: entre os nós liberados, primeiro os de produto que o perfil guarda, com o menor estoque; depois o de
  // maior nível, que rende mais na venda.
  const kept = (itemId: string) => context.profile.keepStacks.includes(itemId);
  const stock = (itemId: string) => (kept(itemId) ? (context.state.stacks[itemId] ?? 0n) : 1n << 62n);
  const node = professionContent.gatheringNodes.filter((candidate) => candidate.professionId === professionId && candidate.minimumLevel <= level)
    .toSorted((first, second) => {
      const difference = stock(first.yield.itemId) - stock(second.yield.itemId);
      if (difference !== 0n) return difference < 0n ? -1 : 1;
      return second.minimumLevel - first.minimumLevel || (first.id < second.id ? -1 : 1);
    })[0];
  const limitMs = Math.min(context.durationMs, professionContent.rules.activityLimitMs);
  const stopMs = node === undefined ? 0 : limitMs - (limitMs % node.cycleMs);
  if (node === undefined || stopMs === 0) {
    context.recorder.characterMs.idle += context.durationMs;
    return;
  }
  const checkpoint = startGatheringActivity(professionContent, {
    character: { id: character.id, experience: character.professions[professionId] ?? 0n }, nodeId: node.id, seed: seedFor(context, `gather:${index}`),
  });
  const batch = advanceGatheringActivity(checkpoint, professionContent, { untilMs: stopMs, closing: true });
  for (const { itemId, quantity } of batch.produced) context.recorder.stack("gathering-yield", itemId, quantity);
  character.professions[professionId] = (character.professions[professionId] ?? 0n) + batch.experience;
  learnRecipes(context.state, character, professionId);
  context.recorder.characterMs.gathering += stopMs;
  context.recorder.characterMs.idle += context.durationMs - stopMs;
}

/** Fila gulosa: cada receita, na ordem, leva as unidades que o estoque, o ouro e o tempo restante permitem. */
function planQueue(state: EconomyState, character: EconomyCharacter, recipeIds: readonly string[], durationMs: number) {
  const stock = new Map(Object.entries(state.stacks));
  let gold = state.gold;
  let timeLeft = Math.min(durationMs, professionContent.rules.activityLimitMs);
  const queue: { recipeId: string; quantity: number }[] = [];
  for (const recipeId of recipeIds) {
    if (queue.length >= professionContent.rules.maxQueueEntries) break;
    const recipe = professionContent.recipes.find(({ id }) => id === recipeId);
    if (recipe === undefined || !state.knownRecipeIds.includes(recipeId) || professionLevel(character, recipe.professionId) < recipe.minimumLevel) continue;
    let units = BigInt(Math.floor(timeLeft / recipe.durationMs));
    for (const { itemId, quantity } of recipe.ingredients) {
      const possible = (stock.get(itemId) ?? 0n) / BigInt(quantity);
      if (possible < units) units = possible;
    }
    if (recipe.goldCost > 0n && gold / recipe.goldCost < units) units = gold / recipe.goldCost;
    if (units <= 0n) continue;
    for (const { itemId, quantity } of recipe.ingredients) stock.set(itemId, (stock.get(itemId) ?? 0n) - BigInt(quantity) * units);
    gold -= recipe.goldCost * units;
    timeLeft -= Number(units) * recipe.durationMs;
    queue.push({ recipeId, quantity: Number(units) });
  }
  return queue;
}

function runCrafting(context: PhaseContext, character: EconomyCharacter, recipeIds: readonly string[]): void {
  const { recorder, state } = context;
  const queue = planQueue(state, character, recipeIds, context.durationMs);
  if (queue.length === 0) {
    recorder.characterMs.idle += context.durationMs;
    return;
  }
  const { checkpoint } = startCraftingActivity(professionContent, {
    character: { id: character.id }, queue, knownRecipeIds: state.knownRecipeIds, experience: character.professions,
  });
  const batch = advanceCraftingActivity(checkpoint, professionContent, { untilMs: context.durationMs, closing: true });
  recorder.gold("crafting-consumption", -batch.consumed.gold);
  for (const { itemId, quantity } of batch.consumed.stacks) recorder.stack("crafting-consumption", itemId, -quantity);
  for (const { itemId, quantity } of batch.produced) recorder.stack("crafting-products", itemId, quantity);
  for (const drop of batch.producedEquipment) recorder.grant("crafting-products", drop);
  for (const { recipeId, units } of batch.completed) state.facts.craftedUnits[recipeId] = (state.facts.craftedUnits[recipeId] ?? 0) + units;
  for (const { professionId, experience } of batch.progress) {
    character.professions[professionId] = (character.professions[professionId] ?? 0n) + experience;
    learnRecipes(state, character, professionId);
  }
  const busyMs = batch.endedAtMs ?? context.durationMs;
  recorder.characterMs.crafting += busyMs;
  recorder.characterMs.idle += context.durationMs - busyMs;
}

/**
 * As filas de fabricação são planejadas antes da coleta da mesma fase: só usam o estoque do início da fase, porque o
 * que a coleta produz só chega à conta na liquidação.
 */
function runProfessions(context: PhaseContext): void {
  const tasks = context.state.characters.map((character, index) => {
    const task = context.profile.professionTasks[index];
    if (task === undefined) throw new Error("Tarefa de profissão ausente");
    return { character, index, task };
  });
  for (const { character, task } of tasks) if (task.kind === "craft") runCrafting(context, character, task.recipeIds);
  for (const { character, index, task } of tasks) if (task.kind === "gather") runGathering(context, character, index, task.professionId);
}

function eligible(state: EconomyState, phase: EconomyPhaseKind): boolean {
  return phase !== "dungeon" || state.characters.every(({ level }) => level >= dungeon.location.minimumLevel);
}

function runPhase(context: PhaseContext, phases: readonly EconomyPhaseKind[]): void {
  if (context.durationMs === 0) return;
  const phase = phases.find((candidate) => eligible(context.state, candidate));
  if (phase === undefined) {
    context.recorder.characterMs.idle += 3 * context.durationMs;
  } else if (phase === "solo" || phase === "solo-once") {
    runSolo(context, phase === "solo");
  } else if (phase === "dungeon") {
    runDungeon(context);
  } else {
    runProfessions(context);
  }
  settleAccount(context);
}

// --- Conta: missões, Mercador, Ferreiro ----------------------------------------------------------------------------

function questFacts(state: EconomyState): QuestFacts {
  const professionLevels: Partial<Record<ProfessionId, number>> = {};
  for (const professionId of professionIds) {
    professionLevels[professionId] = Math.max(0, ...state.characters.map((character) => professionLevel(character, professionId)));
  }
  const builds = state.characters.map((character) => simulatedBuild(character.classId, character.level, build, soloDefinitionFor(character.level).content));
  return {
    characterCount: state.characters.length,
    highestCharacterLevel: Math.max(0, ...state.characters.map(({ level }) => level)),
    highestAllocatedAttributePoints: Math.max(0, ...state.characters.map(({ level }) => Number(earnedFreeAttributePoints(level)))),
    highestLearnedSkillCount: Math.max(0, ...builds.map(({ learned }) => learned.length)),
    locationVictories: { ...state.facts.locationVictories },
    dungeonClears: state.facts.dungeonClears,
    // Hipótese: uma partida de treino e um anúncio cancelado no primeiro dia, sem efeito econômico.
    arenaTrainingMatches: 1,
    professionLevels,
    craftedUnits: { ...state.facts.craftedUnits },
    merchantPurchases: 0,
    merchantSales: state.facts.merchantSales,
    marketListings: 1,
  };
}

function claimQuests(recorder: DayRecorder, state: EconomyState): void {
  for (;;) {
    const claimable = evaluateQuests(content.quests, questFacts(state), state.claimedQuestIds).find(({ state: questState }) => questState === "claimable");
    if (claimable === undefined) return;
    const quest = content.quests.quests.find(({ id }) => id === claimable.questId);
    if (quest === undefined) throw new Error(`Missão ausente: ${claimable.questId}`);
    recorder.gold("quest-reward", quest.reward.gold ?? 0n);
    for (const { itemId, quantity } of quest.reward.stacks ?? []) recorder.stack("quest-reward", itemId, quantity);
    state.claimedQuestIds.push(quest.id);
  }
}

function sellToMerchant(recorder: DayRecorder, state: EconomyState, profile: EconomyProfile): void {
  let sold = false;
  for (const [itemId, quantity] of Object.entries(state.stacks).toSorted(([first], [second]) => (first < second ? -1 : 1))) {
    const price = merchantStackPrices.get(itemId);
    if (price === undefined || profile.keepStacks.includes(itemId) || quantity === 0n) continue;
    recorder.stack("merchant-sale", itemId, -quantity);
    recorder.gold("merchant-sale", price * quantity);
    sold = true;
  }
  if (profile.equipment === "sell") {
    for (const item of state.equipment.filter(({ starter }) => !starter)) {
      recorder.remove("merchant-sale", item);
      recorder.gold("merchant-sale", npcEquipmentPurchasePrice(content.npc, definitionOf(item.definitionId).minimumLevel, item.rarity));
      sold = true;
    }
  }
  if (sold) state.facts.merchantSales += 1;
}

function recycle(recorder: DayRecorder, items: readonly EconomyEquipment[]): void {
  if (items.length === 0) return;
  const quote = quoteRecycling(content.recycling, items.map((item) => ({
    id: item.id, slot: definitionOf(item.definitionId).slot, rarity: item.rarity,
    minimumLevel: definitionOf(item.definitionId).minimumLevel, enhancementLevel: item.enhancementLevel,
    investedDust: item.investedDust, equipped: false,
  })));
  for (const item of items) recorder.remove("recycling", item);
  recorder.stack("recycling", content.recycling.dustItemId, quote.totalDust);
}

const rarityRank = (rarity: EquipmentRarity) => equipmentRarities.indexOf(rarity);

function enhance(recorder: DayRecorder, state: EconomyState, profile: EconomyProfile, baseSeed: string): void {
  const candidates = state.equipment.filter(({ starter }) => !starter).toSorted((first, second) =>
    definitionOf(second.definitionId).minimumLevel - definitionOf(first.definitionId).minimumLevel
    || rarityRank(second.rarity) - rarityRank(first.rarity) || second.enhancementLevel - first.enhancementLevel
    || (first.id < second.id ? -1 : 1));
  const kept = candidates.slice(0, profile.keepEquipment);
  recycle(recorder, candidates.slice(profile.keepEquipment));
  const rules = content.enhancement;
  const dustId = rules.dustItemId;
  for (;;) {
    const quotes = kept.filter(({ enhancementLevel }) => enhancementLevel < ENHANCEMENT_MAX_LEVEL)
      .map((item) => ({ item, quote: quoteEnhancement(rules, definitionOf(item.definitionId).minimumLevel, item.enhancementLevel) }))
      .filter(({ quote }) => quote.goldCost <= state.gold && quote.dustCost <= (state.stacks[dustId] ?? 0n))
      .toSorted((first, second) => first.item.enhancementLevel - second.item.enhancementLevel || (first.item.id < second.item.id ? -1 : 1));
    const next = quotes[0];
    if (next === undefined) return;
    const random = createRandomState(baseSeed, "economy-enhancement", profile.id, String(state.enhancementAttempts));
    state.enhancementAttempts += 1;
    const attempt = resolveEnhancementAttempt(rules, definitionOf(next.item.definitionId).minimumLevel,
      { level: next.item.enhancementLevel, investedDust: next.item.investedDust }, nextRandomInt(random, 10_000).value);
    recorder.gold("enhancement", -attempt.quote.goldCost);
    recorder.stack("enhancement", dustId, -attempt.quote.dustCost);
    next.item.enhancementLevel = attempt.state.level;
    next.item.investedDust = attempt.state.investedDust;
    recorder.enhancementAttempts += 1;
    if (attempt.success) recorder.enhancementSuccesses += 1;
  }
}

function settleAccount(context: PhaseContext): void {
  const { recorder, state, profile, baseSeed } = context;
  claimQuests(recorder, state);
  sellToMerchant(recorder, state, profile);
  if (profile.equipment === "recycle") recycle(recorder, state.equipment.filter(({ starter }) => !starter));
  if (profile.equipment === "enhance") enhance(recorder, state, profile, baseSeed);
  claimQuests(recorder, state);
}

function recruit(recorder: DayRecorder, state: EconomyState, profile: EconomyProfile): void {
  const curve = soloLocations[0]?.rules.experienceCurve;
  if (curve === undefined) throw new Error("Curva de XP ausente");
  for (const [index, classId] of profile.classes.entries()) {
    state.characters.push({ id: `${profile.id}:${index}:${classId}`, classId, experience: 0n, level: 1, resources: null, professions: {} });
    recorder.grant("starter-weapon", { definitionId: starterWeapons[classId], rarity: "common" }, true);
    // D-348: as poções iniciais acompanham a primeira arma da classe.
    recorder.stack("starter-potions", starterPotions.itemId, starterPotions.quantity);
  }
  for (const recipeId of starterRecipeIds(professionContent)) if (!state.knownRecipeIds.includes(recipeId)) state.knownRecipeIds.push(recipeId);
  claimQuests(recorder, state);
}

/**
 * Avança a conta do dia seguinte ao último concluído até `untilDay`, inclusive. Não altera o estado recebido. As
 * sementes dependem só da semente base, do perfil, do dia e da fase, de modo que avançar em cortes dá o mesmo
 * resultado que avançar de uma vez.
 */
export function advanceEconomy(
  input: EconomyState, profile: EconomyProfile, { baseSeed, untilDay }: { readonly baseSeed: string; readonly untilDay: number },
): { readonly state: EconomyState; readonly days: readonly EconomyDay[] } {
  validateEconomyProfile(profile);
  if (input.profileId !== profile.id) throw new RangeError("O estado pertence a outro perfil");
  if (!Number.isSafeInteger(untilDay) || untilDay < input.day) throw new RangeError("untilDay deve ser um dia igual ou posterior ao estado");
  const state = decodeEconomyState(encodeEconomyState(input));
  const days: EconomyDay[] = [];
  while (state.day < untilDay) {
    const recorder = new DayRecorder(state);
    if (state.characters.length === 0) recruit(recorder, state, profile);
    for (const [index, session] of profile.sessions.entries()) {
      const key = `${state.day + 1}:${index}`;
      runPhase({ profile, baseSeed, recorder, state, key: `${key}:active`, durationMs: session.activeMs }, session.active);
      runPhase({ profile, baseSeed, recorder, state, key: `${key}:absence`, durationMs: session.absenceMs }, session.absence);
    }
    days.push(recorder.finish());
    state.day += 1;
  }
  return { state, days };
}

// --- Relatório ---------------------------------------------------------------------------------------------------

export interface EconomyReportOptions {
  readonly baseSeed: string;
  readonly days: number;
  readonly profiles?: readonly string[];
}

const ratio = (value: bigint, hours: number) => (hours > 0 ? Math.round((Number(value) / hours) * 100) / 100 : 0);

/** Totais do ledger por fluxo e ativo, com o que entrou e o que saiu. */
export function summarizeLedger(rows: readonly EconomyLedgerRow[]) {
  const totals = new Map<string, { flowId: string; flowClass: EconomyFlowClass; asset: EconomyAsset; added: bigint; removed: bigint }>();
  for (const row of rows) {
    const key = `${row.flowId}|${row.asset}`;
    const entry = totals.get(key) ?? { flowId: row.flowId, flowClass: row.flowClass, asset: row.asset, added: 0n, removed: 0n };
    if (row.quantity > 0n) entry.added += row.quantity;
    else entry.removed -= row.quantity;
    totals.set(key, entry);
  }
  return [...totals.values()];
}

/** Confere que o estado final é o estado inicial mais o ledger, por ouro, pilha e definição de equipamento. */
export function checkConservation(initial: EconomyState, final: EconomyState, rows: readonly EconomyLedgerRow[]) {
  const expectedGold = rows.filter(({ asset }) => asset === "gold").reduce((sum, { quantity }) => sum + quantity, initial.gold);
  const stacks = new Map<string, bigint>(Object.entries(initial.stacks));
  const equipment = new Map<string, bigint>();
  for (const { definitionId } of initial.equipment) equipment.set(definitionId, (equipment.get(definitionId) ?? 0n) + 1n);
  for (const { asset, itemId, quantity } of rows) {
    if (itemId === null) continue;
    const target = asset === "stacks" ? stacks : equipment;
    target.set(itemId, (target.get(itemId) ?? 0n) + quantity);
  }
  const heldEquipment = new Map<string, bigint>();
  for (const { definitionId } of final.equipment) heldEquipment.set(definitionId, (heldEquipment.get(definitionId) ?? 0n) + 1n);
  const differences: string[] = [];
  if (expectedGold !== final.gold) differences.push(`ouro ${expectedGold} ≠ ${final.gold}`);
  for (const id of new Set([...stacks.keys(), ...Object.keys(final.stacks)])) {
    if ((stacks.get(id) ?? 0n) !== (final.stacks[id] ?? 0n)) differences.push(`pilha ${id}`);
  }
  for (const id of new Set([...equipment.keys(), ...heldEquipment.keys()])) {
    if ((equipment.get(id) ?? 0n) !== (heldEquipment.get(id) ?? 0n)) differences.push(`equipamento ${id}`);
  }
  return { ok: differences.length === 0, differences };
}

/** Faixas de nível da medição: o nível mais alto da conta ao fim do dia. */
export const economyLevelBands = [
  { id: "1-9", min: 1, max: 9 }, { id: "10-19", min: 10, max: 19 }, { id: "20-29", min: 20, max: 29 },
  { id: "30-39", min: 30, max: 39 }, { id: "40+", min: 40, max: Number.POSITIVE_INFINITY },
] as const;

function bandOf(levels: readonly number[]): string {
  const level = Math.max(1, ...levels);
  return economyLevelBands.find(({ min, max }) => level >= min && level <= max)?.id ?? "40+";
}

const potionsIn = (rows: readonly EconomyLedgerRow[], flowId: string) => rows
  .filter((row) => row.flowId === flowId && row.itemId === potionItemId).reduce((sum, { quantity }) => sum + quantity, 0n);
const netGold = (rows: readonly EconomyLedgerRow[], flowClassId: EconomyFlowClass) => rows
  .filter(({ asset, flowClass: rowClass }) => asset === "gold" && rowClass === flowClassId).reduce((sum, { quantity }) => sum + quantity, 0n);

/**
 * Medição da M4.07.d por faixa de nível: dias, horas-personagem, ouro por fluxo e classe, poções produzidas contra
 * consumidas e equipamentos emitidos por patamar e raridade.
 */
export function measureByLevelBand(days: readonly EconomyDay[]) {
  return economyLevelBands.flatMap(({ id }) => {
    const selected = days.filter(({ levels }) => bandOf(levels) === id);
    if (selected.length === 0) return [];
    const rows = selected.flatMap(({ ledger }) => ledger);
    const productiveMs = selected.reduce((sum, { characterMs }) => sum + characterMs.solo + characterMs.dungeon + characterMs.gathering + characterMs.crafting, 0);
    const emission = netGold(rows, "emission");
    const removal = -netGold(rows, "removal");
    const produced = potionsIn(rows, "starter-potions") + potionsIn(rows, "combat-rewards") + potionsIn(rows, "quest-reward")
      + potionsIn(rows, "crafting-products");
    const consumed = -potionsIn(rows, "potion-consumption");
    return [{
      band: id, days: selected.map(({ day }) => day), productiveHours: round2(productiveMs / hourMs),
      gold: {
        emission: emission.toString(), removal: removal.toString(), transfer: netGold(rows, "transfer").toString(),
        removalShare: emission > 0n ? round2(Number(removal) / Number(emission), 4) : null,
        emissionPerProductiveHour: ratio(emission, productiveMs / hourMs),
        byFlow: Object.fromEntries(summarizeLedger(rows).filter(({ asset }) => asset === "gold")
          .map(({ flowId, added, removed }) => [flowId, (added - removed).toString()])),
      },
      potions: { produced: produced.toString(), consumed: consumed.toString(), ratio: consumed > 0n ? round2(Number(produced) / Number(consumed)) : null },
      equipment: equipmentByTierAndRarity(rows),
    }];
  });
}

/** Instâncias emitidas (combate, fabricação, arma inicial) e retiradas (venda, reciclagem) por patamar e raridade. */
export function equipmentByTierAndRarity(rows: readonly EconomyLedgerRow[]) {
  const table = new Map<string, { tier: number; rarity: EquipmentRarity; emitted: number; removed: number }>();
  for (const row of rows) {
    if (row.asset !== "equipment" || row.tier === null || row.rarity === null) continue;
    const key = `${row.tier}|${row.rarity}`;
    const entry = table.get(key) ?? { tier: row.tier, rarity: row.rarity, emitted: 0, removed: 0 };
    if (row.quantity > 0n) entry.emitted += Number(row.quantity);
    else entry.removed -= Number(row.quantity);
    table.set(key, entry);
  }
  return [...table.values()].toSorted((first, second) => first.tier - second.tier || rarityRank(first.rarity) - rarityRank(second.rarity));
}

const round2 = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

/** Parte do ouro emitido que veio das missões, até o dia dado. */
function questShare(days: readonly EconomyDay[], untilDay: number): number | null {
  const rows = days.filter(({ day }) => day <= untilDay).flatMap(({ ledger }) => ledger);
  const emission = netGold(rows, "emission");
  const quests = rows.filter(({ flowId, asset }) => flowId === "quest-reward" && asset === "gold").reduce((sum, { quantity }) => sum + quantity, 0n);
  return emission > 0n ? round2(Number(quests) / Number(emission), 6) : null;
}

function profileReport(profile: EconomyProfile, baseSeed: string, days: number) {
  const initial = initialEconomyState(profile);
  const { state, days: dayRows } = advanceEconomy(initial, profile, { baseSeed, untilDay: days });
  const ledger = dayRows.flatMap(({ ledger: rows }) => rows);
  const characterMs = { solo: 0, dungeon: 0, gathering: 0, crafting: 0, idle: 0 };
  for (const day of dayRows) for (const kind of Object.keys(characterMs) as EconomyActivityKind[]) characterMs[kind] += day.characterMs[kind];
  const activeHours = (characterMs.solo + characterMs.dungeon + characterMs.gathering + characterMs.crafting) / hourMs;
  const flows = summarizeLedger(ledger);
  const byClass = (asset: EconomyAsset, flowClassId: EconomyFlowClass) => flows
    .filter((flow) => flow.asset === asset && flow.flowClass === flowClassId)
    .reduce((sum, flow) => sum + flow.added - flow.removed, 0n);
  const potions = (flowId: string) => ledger.filter((row) => row.flowId === flowId && row.itemId === potionItemId)
    .reduce((sum, { quantity }) => sum + quantity, 0n);
  return {
    profileId: profile.id, description: profile.description, classes: profile.classes,
    conservation: checkConservation(initial, state, ledger),
    final: {
      gold: state.gold.toString(), levels: state.characters.map(({ classId, level }) => ({ classId, level })),
      professionLevels: state.characters.map((character) => Object.fromEntries(professionIds
        .filter((id) => character.professions[id] !== undefined).map((id) => [id, professionLevel(character, id)]))),
      stacks: Object.fromEntries(Object.entries(state.stacks).map(([id, quantity]) => [id, quantity.toString()])),
      equipmentHeld: state.equipment.length,
      enhancedLevels: state.equipment.filter(({ enhancementLevel }) => enhancementLevel > 0).map(({ enhancementLevel }) => enhancementLevel),
      quests: state.claimedQuestIds.length,
    },
    characterHours: Object.fromEntries(Object.entries(characterMs).map(([kind, ms]) => [kind, Math.round((ms / hourMs) * 100) / 100])),
    gold: {
      emission: byClass("gold", "emission").toString(), removal: (-byClass("gold", "removal")).toString(),
      emissionPerProductiveHour: ratio(byClass("gold", "emission"), activeHours),
      removalPerProductiveHour: ratio(-byClass("gold", "removal"), activeHours),
    },
    potions: {
      starter: potions("starter-potions").toString(), combat: potions("combat-rewards").toString(),
      quests: potions("quest-reward").toString(), crafting: potions("crafting-products").toString(),
      consumed: (-potions("potion-consumption")).toString(), sold: (-potions("merchant-sale")).toString(),
    },
    flows: flows.map((flow) => ({ ...flow, added: flow.added.toString(), removed: flow.removed.toString() })),
    bands: measureByLevelBand(dayRows),
    equipmentStock: {
      flows: equipmentByTierAndRarity(ledger),
      held: equipmentByTierAndRarity(state.equipment.map((item) => ({
        day: state.day, flowId: "held", flowClass: "emission", asset: "equipment", itemId: item.definitionId,
        tier: tierOf(item.definitionId), rarity: item.rarity, quantity: 1n,
      }))).map(({ tier, rarity, emitted }) => ({ tier, rarity, held: emitted })),
    },
    questGoldShare: { day7: questShare(dayRows, 7), final: questShare(dayRows, days) },
    days: dayRows.map((day) => ({
      day: day.day, gold: day.gold.toString(), potions: day.potions.toString(), dust: day.dust.toString(),
      equipmentHeld: day.equipmentHeld, levels: day.levels, expeditions: day.expeditions, deaths: day.deaths,
      suppliesEnds: day.suppliesEnds, dungeonClears: day.dungeonClears, enhancementAttempts: day.enhancementAttempts,
      enhancementSuccesses: day.enhancementSuccesses,
      characterHours: Object.fromEntries(Object.entries(day.characterMs).map(([kind, ms]) => [kind, Math.round((ms / hourMs) * 100) / 100])),
      goldByFlow: Object.fromEntries(summarizeLedger(day.ledger).filter(({ asset }) => asset === "gold")
        .map(({ flowId, added, removed }) => [flowId, (added - removed).toString()])),
    })),
    ledger: ledger.map((row) => ({ profileId: profile.id, ...row, quantity: row.quantity.toString() })),
  };
}

/** Relatório econômico dos perfis pedidos, com ledger, totais por fluxo e conservação. */
export function simulateEconomy({ baseSeed, days, profiles = economyProfileIds }: EconomyReportOptions) {
  if (!Number.isSafeInteger(days) || days < 1) throw new RangeError("days deve ser um inteiro positivo");
  const selected = profiles.map(findEconomyProfile);
  return {
    configuration: {
      kind: "economy", baseSeed, days, seedDerivation: "simulator-activity-seed-v1",
      build: "perfil equipped, variante 1, catálogo de inventário vigente",
      versions: {
        solo: soloLocations.map(({ location, rules }) => ({ location: location.id, activityVersion: rules.version })),
        dungeon: { location: dungeon.location.id, activityVersion: dungeon.rules.version },
        professions: professionContent.version, npc: content.npc.version, enhancement: content.enhancement.version,
        recycling: content.recycling.version, quests: content.quests.version, inventory: content.inventory.version,
      },
      hypotheses: [
        "E-02: perfis declarativos; sem jogadores, o comportamento é hipótese (D-341)",
        "D-342: jogo ativo reinicia a expedição solo a cada fim; ausência não reinicia",
        "build de combate do perfil equipped, independente do inventário da conta",
        "E-03: sem mercado entre jogadores; um anúncio cancelado e um treino de arena só para as missões",
        "reservas abrem e fecham dentro da fase; o ledger registra o consumo líquido",
      ],
      profiles: selected.map((profile) => ({
        id: profile.id, classes: profile.classes, potionReserve: profile.potionReserve.toString(), equipment: profile.equipment,
        keepEquipment: profile.keepEquipment, keepStacks: profile.keepStacks, professionTasks: profile.professionTasks,
        sessions: profile.sessions.map((session) => ({
          activeHours: session.activeMs / hourMs, active: session.active, absenceHours: session.absenceMs / hourMs, absence: session.absence,
        })),
      })),
    },
    profiles: selected.map((profile) => profileReport(profile, baseSeed, days)),
  };
}
