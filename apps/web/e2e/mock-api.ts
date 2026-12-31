import {
  type Account, account, type Activity, activity as activitySchema, type ActivityDrop, type ActivityResult, attributeAllocationRequest,
  type Character, characterDetail, characterList, createCharacterRequest, type EncounterReplay, encounterReplay,
  type EquipmentInstance, equipRequest, type Inventory, inventory as inventorySchema, locationList, offlineReport,
  combatPosition, type LiveActivityScene, liveActivityScene, type Location, type LocationEncounter, type OfflineReport, session, startActivityRequest, startTrioRequest,
  arenaConfigurationRequest, type ArenaOverview, registerRequest, startTrainingRequest, type TrainingMatch, trainingMatch, trainingReplay,
  craftingQuoteRequest, startCraftingRequest, startGatheringRequest,
} from "@medieval-rpg/contracts";
import type { Page, Route, WebSocketRoute } from "@playwright/test";
import { type CapitalMock, handleCapital } from "./capital-fixture";
import { handleMarket, type MarketMock } from "./market-fixture";
import { handleQuests, type QuestsMock } from "./quests-fixture";
import waveTrecho from "./fixtures/wave-trecho.json" with { type: "json" };
import {
  catalogFor, characterLevel, craftingActivity, emptyProfessionsMock, gatheringActivity, gatheringDismissalMessage, professionNodes, type ProfessionsMock,
  progressFor, quoteFor, reconcileProfession, reserveQueue, RuleError, stopProfession,
} from "./professions-fixture";

const token = "mock-token";

/** Personagem com atributos coerentes com o nível; os valores são fictícios. */
function makeCharacter(input: {
  id: string;
  classId: Character["classId"];
  slot: number;
  level: number;
  experience: string;
  hp: number;
  mp: number;
  availablePoints: number;
  stats: Character["attributes"]["primaryStats"];
  secondary: Partial<Character["attributes"]["secondaryStats"]>;
}): Character {
  return {
    id: input.id,
    classId: input.classId,
    slot: input.slot,
    level: input.level,
    experience: input.experience,
    resources: { hp: input.hp, mp: input.mp },
    attributes: {
      allocated: { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 },
      availablePoints: input.availablePoints,
      primaryStats: input.stats,
      secondaryStats: {
        maxHp: 240, maxMp: 80, physicalAttack: 30, magicAttack: 10, physicalDefense: 18, magicDefense: 9,
        attackSpeedBonusBps: 450, evasionChanceBps: 380, healingPower: 6, manaRegenBpsPerSecond: 50,
        criticalChanceBps: 500, blockChanceBps: 0,
        ...input.secondary,
      },
    },
  };
}

export const ids = {
  account: "019ac9f0-0000-7000-8000-000000000001",
  warrior: "019ac9f0-0000-7000-8000-000000000011",
  mage: "019ac9f0-0000-7000-8000-000000000012",
  sword: "019ac9f0-0000-7000-8000-000000000021",
  staff: "019ac9f0-0000-7000-8000-000000000022",
  boots: "019ac9f0-0000-7000-8000-000000000023",
  bootsSpare: "019ac9f0-0000-7000-8000-000000000024",
  mace: "019ac9f0-0000-7000-8000-000000000025",
} as const;

function weapon(id: string, definitionId: string, classId: Character["classId"], wearer: string | null): EquipmentInstance {
  return {
    id, definitionId, definitionVersion: "inventory-0.1.0-experimental.2", rarity: "common", enhancementLevel: 0, slot: "main-hand", classes: [classId],
    minimumLevel: 1, modifiers: [], equipped: wearer === null ? null : { characterId: wearer, slot: "main-hand" },
  };
}

// Arma concedida e equipada pela API na criação do personagem.
const starterWeapons: Readonly<Record<Character["classId"], string>> = {
  warrior: "training-sword", archer: "training-bow", mage: "apprentice-staff",
  rogue: "training-dagger", cleric: "acolyte-mace", paladin: "initiate-mace",
};

function boots(id: string, wearer: string | null): EquipmentInstance {
  return {
    id, definitionId: "training-boots", definitionVersion: "inventory-0.1.0-experimental.2", rarity: "common", enhancementLevel: 0, slot: "feet",
    classes: ["warrior", "archer", "mage", "rogue", "cleric", "paladin"], minimumLevel: 2,
    modifiers: [{ kind: "flat", stat: "maxHp", amount: 20 }, { kind: "flat", stat: "physicalDefense", amount: 4 }],
    equipped: wearer === null ? null : { characterId: wearer, slot: "feet" },
  };
}

export interface MockState {
  account: Account;
  authenticated: boolean;
  /** Corpos recebidos por `POST /auth/register`. */
  registrations?: unknown[];
  characters: Character[];
  inventory: Inventory;
  activities: Activity[];
  report: OfflineReport["characters"];
  replay: EncounterReplay | null;
  drops?: ActivityDrop[];
  liveScene?: LiveActivityScene;
  /** Cena recalculada a cada consulta, para o trecho que avança; tem precedência sobre `liveScene`. */
  liveSceneAt?: () => LiveActivityScene;
  presenceAvailable?: boolean;
  presenceSocket?: WebSocketRoute;
  /** Itens aceitos como reserva na localidade de teste. */
  reservableItems?: string[];
  trioLocation?: boolean;
  dungeonMinimumLevel?: number;
  arena?: { configuration: ArenaOverview["configuration"]; history: TrainingMatch[]; readyAt: number };
  /** Profissões da conta; criado sob demanda com todos os personagens no nível 1. */
  professions?: ProfessionsMock;
  /** Ferreiro e Capital (M4.02); criado sob demanda. */
  capital?: CapitalMock;
  /** Mercado entre jogadores (M4.03); criado sob demanda. */
  market?: MarketMock;
  /** Missões da conta (M4.06.e3); a cadeia começa na primeira missão ativa quando o teste não define outra. */
  quests?: QuestsMock;
}

const potionDrop = (chanceBps: number) => ({ kind: "stack", itemId: "minor-health-potion", chanceBps, quantity: 1 }) as const;

/** Ritmos publicados pela API (D-350): o Agressivo pede alguns níveis a mais. */
const paces = (minimum: number, aggressive: number) => [
  { id: "cautious" as const, minimumLevel: minimum }, { id: "normal" as const, minimumLevel: minimum },
  { id: "aggressive" as const, minimumLevel: aggressive },
];

/** Espelha os encontros publicados pela API para Campos Verdes. */
export const greenFieldsEncounters: LocationEncounter[] = [
  {
    chanceBps: 7_000, category: "common", monsters: [{ id: "wild-wolf", level: 1 }], experience: 10, gold: { min: 1, max: 3 },
    drops: [{ kind: "stack", itemId: "wolf-pelt", chanceBps: 2_500, quantity: 1 }, potionDrop(300)],
  },
  {
    chanceBps: 3_000, category: "common", monsters: [{ id: "wild-boar", level: 3 }], experience: 16, gold: { min: 2, max: 5 },
    drops: [
      { kind: "stack", itemId: "boar-tusk", chanceBps: 2_000, quantity: 1 }, potionDrop(600),
      { kind: "equipment", itemId: "training-boots", chanceBps: 50, quantity: 1 },
    ],
  },
];

const stackDrop = (itemId: string, chanceBps: number, quantity = 1) => ({ kind: "stack", itemId, chanceBps, quantity }) as const;
const gearDrops = (chanceBps: number, ...itemIds: string[]) => itemIds.map((itemId) => ({ kind: "equipment", itemId, chanceBps, quantity: 1 }) as const);

const classArmor = [
  "battle-helm", "battle-cuirass", "consecrated-helm", "consecrated-mail", "scout-hood", "scout-jerkin", "shadow-mask", "shadow-vest",
  "arcane-hat", "arcane-robe", "devout-mitre", "devout-vestments",
];
const classWeapons = ["tuskbreaker-axe", "oathkeeper-mace", "oakheart-longbow", "fang-stiletto", "emberheart-staff", "pilgrim-staff"];
const offhands = ["wooden-shield", "leather-quiver", "enchanted-grimoire", "poison-pouch"];
const tierTwoWeapons = ["iron-axe", "iron-longsword", "hunter-bow", "runed-staff", "steel-dagger", "iron-mace"];

/** Equipamentos de um encontro comum da região 2 (D-331), nas mesmas chances publicadas pelo conteúdo. */
const commonGear = (...accessories: ReturnType<typeof gearDrops>) => [
  ...gearDrops(2, ...classArmor, ...classWeapons, ...offhands), ...gearDrops(1, ...tierTwoWeapons), ...accessories,
];
const eliteGear = (...accessories: ReturnType<typeof gearDrops>) => [
  ...gearDrops(16, ...classArmor, ...classWeapons), ...gearDrops(10, ...offhands), ...accessories,
];

/** Espelha os encontros solo do Bosque de Eldoria (região 2), publicados pela API (`world-regions.ts`). */
export const eldoriaLocations = [
  {
    id: "eldoria-outskirts", mode: "solo", minimumLevel: 10, reservableItems: ["minor-health-potion"], potionThresholdPercent: 50,
    paces: paces(10, 15),
    encounters: [
      {
        chanceBps: 5_500, category: "common", monsters: [{ id: "forest-bear", level: 10 }], experience: 24, gold: { min: 5, max: 9 },
        drops: [stackDrop("bear-hide", 3_000), potionDrop(600), ...commonGear(...gearDrops(8, "thornwood-ring"))],
      },
      {
        chanceBps: 3_500, category: "common", monsters: [{ id: "giant-spider", level: 12 }], experience: 29, gold: { min: 6, max: 10 },
        drops: [stackDrop("spider-silk", 3_000), potionDrop(600), ...commonGear(...gearDrops(8, "thornwood-ring"))],
      },
      {
        chanceBps: 1_000, category: "elite", monsters: [{ id: "veiled-weaver", level: 13 }], experience: 62, gold: { min: 12, max: 20 },
        drops: [stackDrop("spider-silk", 8_000, 2), potionDrop(2_500), ...eliteGear(...gearDrops(150, "bramble-necklace", "thornwood-ring"))],
      },
    ],
  },
  {
    id: "whispering-thicket", mode: "solo", minimumLevel: 14, reservableItems: ["minor-health-potion"], potionThresholdPercent: 50,
    paces: paces(14, 20),
    encounters: [
      {
        chanceBps: 6_000, category: "common", monsters: [{ id: "bandit-lurker", level: 14 }], experience: 34, gold: { min: 7, max: 13 },
        drops: [stackDrop("iron-ore", 1_500, 2), potionDrop(1_200), ...commonGear(...gearDrops(6, "outlaw-signet"))],
      },
      {
        chanceBps: 3_000, category: "common", monsters: [{ id: "wandering-wisp", level: 16 }], experience: 38, gold: { min: 8, max: 14 },
        drops: [stackDrop("moonbloom", 1_500), potionDrop(800), ...commonGear(...gearDrops(6, "moonlit-pendant"))],
      },
      {
        chanceBps: 1_000, category: "elite", monsters: [{ id: "outlaw-captain", level: 16 }], experience: 77, gold: { min: 17, max: 27 },
        drops: [potionDrop(3_000), stackDrop("iron-ore", 5_000, 3), ...eliteGear(...gearDrops(150, "outlaw-signet"))],
      },
    ],
  },
  {
    id: "mist-hollow", mode: "solo", minimumLevel: 17, reservableItems: ["minor-health-potion"], potionThresholdPercent: 50,
    paces: paces(17, 22),
    encounters: [
      {
        chanceBps: 3_000, category: "common", monsters: [{ id: "wandering-wisp", level: 16 }], experience: 38, gold: { min: 8, max: 14 },
        drops: [stackDrop("moonbloom", 1_500), potionDrop(800), ...commonGear(...gearDrops(6, "moonlit-pendant"))],
      },
      {
        chanceBps: 6_000, category: "common", monsters: [{ id: "bone-warden", level: 18 }], experience: 43, gold: { min: 10, max: 16 },
        drops: [stackDrop("iron-ore", 2_500, 2), potionDrop(1_000), ...commonGear(...gearDrops(6, "moonlit-pendant"))],
      },
      {
        chanceBps: 1_000, category: "elite", monsters: [{ id: "grieving-banshee", level: 19 }], experience: 91, gold: { min: 21, max: 33 },
        drops: [potionDrop(3_000), stackDrop("moonbloom", 5_000, 3), ...eliteGear(...gearDrops(150, "moonlit-pendant"))],
      },
    ],
  },
  {
    id: "hollow-oak-clearing", mode: "solo", minimumLevel: 20, reservableItems: ["minor-health-potion"], potionThresholdPercent: 50,
    encounters: [
      {
        chanceBps: 10_000, category: "boss", maxDurationMs: 180_000, monsters: [{ id: "hollow-oak-guardian", level: 20 }], experience: 90, gold: { min: 20, max: 34 },
        drops: [
          stackDrop("hollow-oak-fragment", 10_000), potionDrop(3_000), ...gearDrops(7, ...classArmor), ...gearDrops(12, ...classWeapons),
          ...gearDrops(9, ...offhands), ...gearDrops(60, "heartwood-amulet", "heartwood-ring"),
        ],
      },
    ],
  },
] satisfies Location[];

const denWolf = { id: "den-wolf", level: 6 };
const boar = { id: "bristleback-boar", level: 7 };
const wolves = (count: number) => Array.from({ length: count }, () => denWolf);

/** Salas do Covil das Presas em ordem fixa, cada uma em duas ondas, sem XP (D-290, D-349). */
export const fangDenStages: LocationEncounter[] = [
  {
    stage: 1, category: "common", chanceBps: 10_000, monsters: wolves(5), waves: 2, maxDurationMs: 60_000, experience: 0,
    gold: { min: 20, max: 34 }, drops: [{ kind: "stack", itemId: "wolf-pelt", chanceBps: 10_000, quantity: 5 }, potionDrop(1_250)],
  },
  {
    stage: 2, category: "elite", chanceBps: 10_000, monsters: [boar, ...wolves(5)], waves: 2, maxDurationMs: 60_000, experience: 0,
    gold: { min: 26, max: 46 },
    drops: [
      { kind: "stack", itemId: "boar-tusk", chanceBps: 10_000, quantity: 4 },
      { kind: "stack", itemId: "wolf-pelt", chanceBps: 10_000, quantity: 2 }, potionDrop(1_250),
    ],
  },
  {
    stage: 3, category: "elite", chanceBps: 10_000, monsters: [boar, boar, ...wolves(4)], waves: 2, maxDurationMs: 60_000, experience: 0,
    gold: { min: 34, max: 54 },
    drops: [
      { kind: "stack", itemId: "boar-tusk", chanceBps: 10_000, quantity: 5 },
      { kind: "stack", itemId: "wolf-pelt", chanceBps: 7_500, quantity: 3 }, potionDrop(1_500),
    ],
  },
  {
    stage: 4, boss: true, category: "boss", maxDurationMs: 120_000, chanceBps: 10_000, waves: 2,
    monsters: [{ id: "ancient-tusk", level: 9 }, ...wolves(4)], experience: 0, gold: { min: 100, max: 168 },
    drops: [
      { kind: "stack", itemId: "ancient-tusk-fragment", chanceBps: 10_000, quantity: 2 },
      { kind: "stack", itemId: "boar-tusk", chanceBps: 10_000, quantity: 3 }, potionDrop(2_500),
      { kind: "equipment", itemId: "fang-amulet", chanceBps: 1_000, quantity: 1 },
      { kind: "equipment", itemId: "ancient-tusk-helm", chanceBps: 600, quantity: 1 },
    ],
  },
];

export const arenaRules: ArenaOverview["rules"] = {
  version: "pvp-training-0.1.0-experimental.1", maxDurationMs: 180_000, trainingIntervalMs: 10_000, historyLimit: 20,
  referenceLevels: { min: 1, max: 100 },
};

/** Treino curto e fictício: o trio do jogador derruba a frente adversária e vence. */
export function sampleTrainingReplay(match: TrainingMatch, characters: readonly Character[]) {
  const players = combatPosition.options.map((position) => {
    const character = characters.find(({ id }) => id === match.formation[position]);
    if (character === undefined) throw new Error("Integrante ausente.");
    const { id, classId, level, attributes: { secondaryStats: { maxHp, maxMp } } } = character;
    return { id, classId, level, position, side: "player", monsterId: null, hp: maxHp, mp: maxMp, maxHp, maxMp };
  });
  const enemies = combatPosition.options.map((position) => ({
    id: `reference-${position}`, position, side: "enemy", classId: match.opponent.composition[position], monsterId: null,
    level: match.opponent.level, hp: 150, mp: 60, maxHp: 150, maxMp: 60,
  }));
  const events: object[] = [];
  let at = 700;
  for (const enemy of enemies) {
    for (const [index, player] of players.entries()) {
      events.push({ kind: "attack", atMs: at, sourceId: player.id, targetId: enemy.id, hit: true, critical: index === 0, blocked: false, damage: 50 });
      at += 300;
      if (index === 1) events.push({ kind: "attack", atMs: at, sourceId: enemy.id, targetId: players[0]?.id, hit: true, critical: false, blocked: false, damage: 12 });
    }
    events.push({ kind: "knockout", atMs: at, combatantId: enemy.id });
    at += 400;
  }
  return trainingReplay.parse({ ...match, durationMs: at - 400, combatants: [...players, ...enemies], events });
}

export const emptyResult: ActivityResult = {
  experience: "0", gold: "0", loot: [], equipmentGrants: [], consumed: [], returned: [],
  victories: 0, defeats: 0, draws: 0, interrupted: 0, level: null,
};

const hourMs = 3_600_000;

/** Atividade iniciada `elapsedMs` antes do relógio real do navegador. */
export function runningActivity(characterId: string, elapsedMs: number, result: Partial<ActivityResult> = {}): Activity {
  const started = Date.now() - elapsedMs;
  return activitySchema.parse({
    id: `019ad000-0000-7000-8000-${characterId.slice(-12)}`,
    characterId, runnerId: "pve-solo:green-fields:pve-activity-0.1.0-experimental.2", locationId: "green-fields",
    startedAt: new Date(started).toISOString(), expiresAt: null,
    processedMs: elapsedMs, stopMs: null, finishedAt: null, result: { ...emptyResult, ...result },
  });
}

export const sampleResult: Partial<ActivityResult> = {
  experience: "1840", gold: "312", victories: 118, defeats: 1, level: 5,
  loot: [{ itemId: "boar-tusk", quantity: "9" }, { itemId: "wolf-pelt", quantity: "21" }],
  equipmentGrants: ["training-boots"], consumed: [{ itemId: "minor-health-potion", quantity: "2" }],
};

export function sampleReplay(activityId: string, characterId: string): EncounterReplay {
  const events: EncounterReplay["events"] = [];
  let wolf = 60;
  for (let at = 900; wolf > 0; at += 900) {
    const damage = at % 2700 === 0 ? 18 : 11;
    wolf = Math.max(0, wolf - damage);
    events.push({ kind: "attack", atMs: at, sourceId: characterId, targetId: "enemy", hit: true, critical: damage === 18, blocked: false, damage });
    if (wolf === 0) {
      events.push({ kind: "knockout", atMs: at, combatantId: "enemy" });
      break;
    }
    const hit = at % 1800 !== 0;
    events.push({ kind: "attack", atMs: at + 450, sourceId: "enemy", targetId: characterId, hit, critical: false, blocked: false, damage: hit ? 7 : 0 });
  }
  const last = events.at(-1);
  return encounterReplay.parse({
    activityId, encounterIndex: 41, monsterId: "wild-wolf", startedAtMs: 2 * hourMs + 120_000,
    durationMs: last?.atMs ?? 0, outcome: "victory",
    combatants: [
      { id: characterId, side: "player", classId: "warrior", monsterId: null, level: 4, maxHp: 320, maxMp: 60, hp: 286, mp: 40 },
      { id: "enemy", side: "enemy", classId: null, monsterId: "wild-wolf", level: 1, maxHp: 60, maxMp: 0, hp: 60, mp: 0 },
    ],
    events,
  });
}

/**
 * Trecho de ondas gravado do motor (Guerreiro, ritmo normal, 4 ondas de 2 inimigos, 38,6 s), recortado em `atMs`
 * como o servidor faz: só quem já surgiu, só eventos até o instante e engajamento quando já aconteceu.
 */
export const waveTrechoMs = waveTrecho.durationMs;

function waveEncounter(heroId: string, atMs: number) {
  const now = Math.min(atMs, waveTrecho.durationMs);
  const hero = (id: string) => id === "warrior" ? heroId : id;
  const presence = waveTrecho.presence.filter(({ spawnAtMs }) => spawnAtMs <= now);
  const spawned = new Set(presence.map(({ combatantId }) => combatantId));
  return {
    encounterIndex: 7, monsterId: "wild-wolf", startedAtMs: 2 * hourMs, durationMs: now,
    combatants: waveTrecho.combatants.filter(({ id, side }) => side === "player" || spawned.has(id))
      .map((fighter) => ({ ...fighter, id: hero(fighter.id) })),
    events: waveTrecho.events.filter((event) => event.atMs <= now).map((event) => ({
      ...event,
      ...("sourceId" in event && event.sourceId ? { sourceId: hero(event.sourceId), targetId: hero(event.targetId ?? "") } : {}),
      ...("combatantId" in event && event.combatantId ? { combatantId: hero(event.combatantId) } : {}),
    })),
    casts: waveTrecho.casts.filter((cast) => cast.atMs <= now)
      .map((cast) => ({ ...cast, sourceId: hero(cast.sourceId), targetId: hero(cast.targetId) })),
    waves: {
      total: waveTrecho.total,
      presence: presence.map(({ engageAtMs, ...entry }) => ({ ...entry, ...(engageAtMs <= now ? { engageAtMs } : {}) })),
    },
  };
}

export function waveScene(heroId: string, atMs: number): LiveActivityScene {
  return liveActivityScene.parse({
    phase: "combat",
    encounter: { ...waveEncounter(heroId, atMs), ...(atMs >= waveTrecho.durationMs ? { completed: true } : {}) },
  });
}

export function waveReplay(activityId: string, characterId: string): EncounterReplay {
  return encounterReplay.parse({ ...waveEncounter(characterId, waveTrecho.durationMs), activityId, outcome: "victory", completed: true });
}

export function populatedState(): MockState {
  return {
    activities: [],
    report: [],
    replay: null,
    account: account.parse({ id: ids.account, email: "aventura@example.test", username: "Aventureiro_01", createdAt: "2026-11-28T12:00:00.000Z" }),
    authenticated: true,
    characters: characterList.parse([
      makeCharacter({
        id: ids.warrior, classId: "warrior", slot: 1, level: 4, experience: "1840",
        hp: 286, mp: 40, availablePoints: 3,
        stats: { strength: 22, intelligence: 6, vitality: 20, agility: 11, spirit: 7 },
        secondary: { maxHp: 320, maxMp: 60, physicalAttack: 44, physicalDefense: 26 },
      }),
      makeCharacter({
        id: ids.mage, classId: "mage", slot: 2, level: 3, experience: "960",
        hp: 120, mp: 152, availablePoints: 0,
        stats: { strength: 5, intelligence: 24, vitality: 9, agility: 8, spirit: 14 },
        secondary: { maxHp: 170, maxMp: 210, physicalAttack: 12, magicAttack: 48, healingPower: 14 },
      }),
    ]),
    inventory: inventorySchema.parse({
      gold: "12480",
      stacks: [
        { itemId: "boar-tusk", quantity: "14" },
        { itemId: "minor-health-potion", quantity: "6" },
        { itemId: "wolf-pelt", quantity: "3" },
      ],
      unavailableEquipment: [],
      equipment: [
        weapon(ids.sword, "training-sword", "warrior", ids.warrior),
        weapon(ids.staff, "apprentice-staff", "mage", ids.mage),
        boots(ids.boots, ids.warrior),
        boots(ids.bootsSpare, null),
        weapon(ids.mace, "acolyte-mace", "cleric", null),
      ],
    }),
  };
}

export function emptyState(): MockState {
  const state = populatedState();
  return { ...state, characters: [], inventory: { gold: "0", stacks: [], equipment: [], unavailableEquipment: [] } };
}

function json(route: Route, status: number, body?: unknown) {
  return route.fulfill({
    status,
    contentType: "application/json",
    body: body === undefined ? "" : JSON.stringify(body),
  });
}

/**
 * API simulada com estado em memória. Cobre apenas as transições usadas pelas telas;
 * os atributos derivados não são recalculados.
 */
export async function mockApi(page: Page, state: MockState): Promise<MockState> {
  // D-328: a conta recebe a arma inicial de cada classe uma única vez; recriar a classe deixa a mão principal vazia.
  const starterGranted = new Set<Character["classId"]>(state.characters.map(({ classId }) => classId));
  if (state.authenticated) {
    await page.addInitScript((value) => localStorage.setItem("medieval-rpg.session", value), token);
  }

  await page.routeWebSocket("**/api/presence", (socket) => {
    socket.onMessage((message) => {
      if (state.authenticated && message === token) {
        if (state.presenceAvailable === false) {
          socket.close({ code: 1013 });
          return;
        }
        state.presenceSocket = socket;
        socket.send("ready");
      } else socket.close({ code: 1008 });
    });
  });
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api/, "");
    const method = request.method();
    const authorized = request.headers().authorization === `Bearer ${token}` && state.authenticated;

    if (method === "POST" && path === "/auth/login") {
      state.authenticated = true;
      return json(route, 200, session.parse({ accessToken: token, tokenType: "Bearer", expiresAt: "2026-11-29T12:00:00.000Z" }));
    }
    if (method === "POST" && path === "/auth/register") {
      const body: unknown = request.postDataJSON();
      state.registrations = [...(state.registrations ?? []), body];
      const username = registerRequest.safeParse(body).data?.username.toLowerCase();
      if (username === "admin") return json(route, 400, { statusCode: 400, message: "Este nome de usuário é reservado." });
      if (username === "ocupado") return json(route, 409, { statusCode: 409, message: "Nome de usuário já em uso." });
      return json(route, 201, state.account);
    }
    if (!authorized) return json(route, 401, { statusCode: 401, message: "Sessão inválida." });

    if (method === "GET" && path === "/auth/me") return json(route, 200, state.account);
    if (method === "GET" && path === "/activity-drops") return json(route, 200, state.drops ?? []);
    if (method === "POST" && /^\/activity-drops\/[^/]+\/settle$/.test(path)) return json(route, 200, state.drops ?? []);
    if (method === "POST" && path === "/auth/logout") {
      state.authenticated = false;
      return route.fulfill({ status: 204 });
    }
    if (method === "GET" && path === "/characters") return json(route, 200, state.characters);

    state.professions ??= emptyProfessionsMock();
    const { professions } = state;
    if (method === "GET" && path === "/professions") return json(route, 200, catalogFor(professions));
    const progress = path.match(/^\/characters\/([^/]+)\/professions$/);
    if (method === "GET" && progress) {
      if (!state.characters.some(({ id }) => id === progress[1])) return json(route, 404, { statusCode: 404, message: "Personagem indisponível." });
      return json(route, 200, progressFor(professions, progress[1] ?? ""));
    }
    const professionStart = method === "POST" ? path.match(/^\/professions\/(gathering|crafting)(\/quote)?$/) : null;
    if (professionStart) {
      const [, kind, quote] = professionStart;
      if (quote === undefined && request.headers()["idempotency-key"] === undefined) {
        return json(route, 400, { statusCode: 400, message: "Dados inválidos." });
      }
      const busy = (characterId: string) => state.activities.some((entry) => entry.characterId === characterId && entry.finishedAt === null);
      const missing = (characterId: string) => !state.characters.some(({ id }) => id === characterId);
      try {
        if (kind === "gathering") {
          const body = startGatheringRequest.parse(request.postDataJSON());
          if (missing(body.characterId)) return json(route, 404, { statusCode: 404, message: "Personagem indisponível." });
          const node = professionNodes.find(({ id }) => id === body.nodeId);
          if (node === undefined) return json(route, 404, { statusCode: 404, message: "Nó de coleta indisponível." });
          if (busy(body.characterId)) return json(route, 409, { statusCode: 409, message: "O personagem já tem uma atividade produtiva." });
          if (characterLevel(professions, body.characterId, node.professionId) < node.minimumLevel) {
            return json(route, 409, { statusCode: 409, message: "Nível profissional insuficiente para o nó de coleta." });
          }
          const started = gatheringActivity(body.characterId, node.id, 0, `019ad300-0000-7000-8000-${String(state.activities.length + 1).padStart(12, "0")}`);
          state.activities = [...state.activities.filter(({ characterId }) => characterId !== body.characterId), started];
          return json(route, 201, started);
        }
        const body = (quote === undefined ? startCraftingRequest : craftingQuoteRequest).parse(request.postDataJSON());
        if (missing(body.characterId)) return json(route, 404, { statusCode: 404, message: "Personagem indisponível." });
        const cotation = quoteFor(professions, state.inventory, body.characterId, body.queue);
        if (quote !== undefined) return json(route, 200, cotation);
        if (busy(body.characterId)) return json(route, 409, { statusCode: 409, message: "O personagem já tem uma atividade produtiva." });
        if (!cotation.sufficient) return json(route, 409, { statusCode: 409, message: "Insumos ou ouro insuficientes para a fila." });
        const started = craftingActivity(body.characterId, body.queue, 0, `019ad301-0000-7000-8000-${String(state.activities.length + 1).padStart(12, "0")}`);
        state.inventory = reserveQueue(professions, state.inventory, started.id, cotation);
        state.activities = [...state.activities.filter(({ characterId }) => characterId !== body.characterId), started];
        return json(route, 201, started);
      } catch (error) {
        if (error instanceof RuleError) return json(route, error.status, { statusCode: error.status, message: error.message });
        throw error;
      }
    }

    if (method === "GET" && path === "/activities/locations") {
      return json(route, 200, locationList.parse([
        {
          id: "green-fields", mode: "solo", minimumLevel: 1, reservableItems: state.reservableItems ?? ["minor-health-potion"], potionThresholdPercent: 50,
          paces: paces(1, 7), encounters: greenFieldsEncounters,
        },
        ...eldoriaLocations,
        ...(state.trioLocation
          ? [{
            id: "fang-den", mode: "trio", minimumLevel: state.dungeonMinimumLevel ?? 1, reservableItems: ["minor-health-potion"], potionThresholdPercent: 50,
            dungeon: { stages: 4 }, encounters: fangDenStages,
          }] : []),
      ]));
    }
    if (method === "GET" && path === "/activities/report") {
      const since = url.searchParams.get("since") ?? new Date().toISOString();
      const report = offlineReport.parse({ since, generatedAt: new Date().toISOString(), characters: state.report });
      state.report = [];
      return json(route, 200, report);
    }
    if (method === "GET" && path === "/activities/latest") {
      const latest = new Map(state.activities.map((entry) => [entry.characterId, entry]));
      return json(route, 200, [...latest.values()]);
    }
    if (method === "GET" && path === "/activities") {
      return json(route, 200, state.activities.filter(({ finishedAt }) => finishedAt === null));
    }
    if (method === "POST" && path === "/activities") {
      if (request.headers()["idempotency-key"] === undefined) return json(route, 400, { statusCode: 400, message: "Dados inválidos." });
      const body = startActivityRequest.parse(request.postDataJSON());
      if (state.activities.some(({ characterId, finishedAt }) => characterId === body.characterId && finishedAt === null)) {
        return json(route, 409, { statusCode: 409, message: "O personagem já tem uma atividade produtiva." });
      }
      const paced = body.locationId === "green-fields" || eldoriaLocations.some((entry) => entry.id === body.locationId && "paces" in entry);
      const started = {
        ...runningActivity(body.characterId, 0), id: `019ad000-0000-7000-8000-${String(state.activities.length).padStart(12, "0")}`,
        locationId: body.locationId, ...(paced ? { pace: body.pace ?? "normal" } : {}),
      };
      state.activities = [...state.activities.filter(({ characterId }) => characterId !== body.characterId), started];
      const reserved = BigInt(body.reserved[0]?.quantity ?? "0");
      state.inventory = {
        ...state.inventory,
        stacks: state.inventory.stacks.map((stack) => stack.itemId === "minor-health-potion"
          ? { ...stack, quantity: (BigInt(stack.quantity) - reserved).toString() } : stack),
      };
      return json(route, 201, started);
    }
    if (method === "POST" && path === "/activities/trio" && state.trioLocation) {
      const body = startTrioRequest.parse(request.postDataJSON());
      const party = combatPosition.options.map((position) => ({
        characterId: body.formation[position], position, result: { ...emptyResult, clears: 0 },
      }));
      const started = activitySchema.parse({
        ...runningActivity(body.formation.front, 0),
        id: `019ad101-0000-7000-8000-${String(state.activities.length).padStart(12, "0")}`,
        runnerId: "pve-trio:fang-den:pve-dungeon-0.1.0-experimental.1",
        locationId: body.locationId, expiresAt: new Date(Date.now() + 12 * hourMs).toISOString(), party,
      });
      state.activities.push(...party.map(({ characterId, result }) => ({ ...started, characterId, result })));
      return json(route, 201, started);
    }
    const activityPath = path.match(/^\/activities\/([^/]+)(\/stop|\/replay|\/scene)?$/);
    if (activityPath) {
      const [, activityId, action] = activityPath;
      const current = state.activities.find(({ id }) => id === activityId);
      if (current === undefined) return json(route, 404, { statusCode: 404, message: "Atividade indisponível." });
      if (method === "GET" && action === "/scene") {
        return json(route, 200, state.liveSceneAt?.() ?? state.liveScene ?? { phase: "searching", remainingMs: 800 });
      }
      if (method === "GET" && action === "/replay") {
        if (state.replay === null) return json(route, 404, { statusCode: 404, message: "Nenhum encontro concluído nesta atividade ainda." });
        return json(route, 200, { ...state.replay, activityId: current.id });
      }
      if (method === "POST" && action === "/stop" && current.profession !== undefined) {
        const settled = stopProfession(professions, state.inventory, current);
        state.inventory = settled.inventory;
        state.activities = state.activities.map((entry) => entry.id === current.id ? settled.activity : entry);
        return json(route, 200, settled.activity);
      }
      if (method === "POST" && action === "/stop") {
        const stopped: Activity = { ...current, stopMs: current.processedMs, finishedAt: new Date().toISOString(), endReason: "stopped" };
        state.activities = state.activities.map((entry) => entry.id === current.id
          ? { ...stopped, characterId: entry.characterId, result: entry.result } : entry);
        return json(route, 200, stopped);
      }
      if (method === "GET" && action === undefined && current.profession !== undefined) {
        const settled = reconcileProfession(professions, state.inventory, current);
        state.inventory = settled.inventory;
        state.activities = state.activities.map((entry) => entry.id === current.id ? settled.activity : entry);
        return json(route, 200, settled.activity);
      }
      if (method === "GET" && action === undefined) return json(route, 200, current);
    }
    if (method === "GET" && path === "/inventory") return json(route, 200, state.inventory);

    state.arena ??= { configuration: null, history: [], readyAt: 0 };
    const { arena } = state;
    if (method === "GET" && path === "/arena") {
      return json(route, 200, {
        configuration: arena.configuration, rules: arenaRules, trainingAvailableInMs: Math.max(0, arena.readyAt - Date.now()),
      });
    }
    if (method === "PUT" && path === "/arena/configuration") {
      const body = arenaConfigurationRequest.parse(request.postDataJSON());
      if (body.revision !== (arena.configuration?.revision ?? 0)) return json(route, 409, { statusCode: 409, message: "A formação da arena foi atualizada." });
      arena.configuration = { formation: body.formation, revision: body.revision + 1 };
      return json(route, 200, arena.configuration);
    }
    if (method === "GET" && path === "/arena/training") return json(route, 200, arena.history);
    if (method === "POST" && path === "/arena/training") {
      if (request.headers()["idempotency-key"] === undefined) return json(route, 400, { statusCode: 400, message: "Dados inválidos." });
      if (arena.configuration === null) return json(route, 409, { statusCode: 409, message: "Defina a formação da arena antes de treinar." });
      if (arena.readyAt > Date.now()) return json(route, 429, { statusCode: 429, message: "Aguarde alguns segundos antes do próximo treino." });
      const { opponent } = startTrainingRequest.parse(request.postDataJSON());
      const createdAt = new Date().toISOString();
      const draft = trainingMatch.parse({
        id: `019ad200-0000-7000-8000-${String(arena.history.length).padStart(12, "0")}`, createdAt, rulesVersion: arenaRules.version,
        opponent, formation: arena.configuration.formation, outcome: "victory", durationMs: 0,
      });
      const match = { ...draft, durationMs: sampleTrainingReplay(draft, state.characters).durationMs };
      arena.history = [match, ...arena.history];
      arena.readyAt = Date.now() + arenaRules.trainingIntervalMs;
      return json(route, 201, match);
    }
    const trainingPath = path.match(/^\/arena\/training\/([^/]+)\/replay$/);
    if (method === "GET" && trainingPath) {
      const match = arena.history.find(({ id }) => id === trainingPath[1]);
      if (match === undefined) return json(route, 404, { statusCode: 404, message: "Treino indisponível." });
      return json(route, 200, sampleTrainingReplay(match, state.characters));
    }

    if (method === "POST" && path === "/characters") {
      const body = createCharacterRequest.parse(request.postDataJSON());
      const created = makeCharacter({
        id: `019ac9f0-0000-7000-8000-0000000001${String(state.characters.length).padStart(2, "0")}`,
        classId: body.classId, slot: body.slot, level: 1, experience: "0", hp: 200, mp: 90,
        availablePoints: 0, stats: { strength: 8, intelligence: 8, vitality: 8, agility: 8, spirit: 8 }, secondary: {},
      });
      state.characters = [...state.characters, created].sort((a, b) => a.slot - b.slot);
      if (!starterGranted.has(body.classId)) {
        starterGranted.add(body.classId);
        const starter = weapon(created.id.replace(/01(\d\d)$/, "02$1"), starterWeapons[body.classId], body.classId, created.id);
        state.inventory = { ...state.inventory, equipment: [...state.inventory.equipment, { ...starter, definitionVersion: "inventory-0.1.0-experimental.5" }] };
      }
      return json(route, 201, characterDetail.parse({ ...created, builds: [] }));
    }

    // Como a API (D-309): equipamento e atributos encerram expedições e dungeons, não coleta nem fabricação.
    const finishActivity = (characterId: string | undefined) => {
      state.activities = state.activities.map((entry) => entry.characterId === characterId && entry.finishedAt === null
        && entry.profession === undefined && entry.kind !== "gathering" && entry.kind !== "crafting"
        ? { ...entry, stopMs: entry.processedMs, finishedAt: new Date().toISOString() } : entry);
    };

    const capitalReply = handleCapital({
      state, method, path, key: request.headers()["idempotency-key"], body: () => request.postDataJSON(), endCombat: finishActivity,
    });
    if (capitalReply !== null) {
      // Aprimorar um item equipado muda os atributos do personagem: o mock apenas encerra a atividade (D-319).
      return capitalReply.body === undefined ? route.fulfill({ status: capitalReply.status }) : json(route, capitalReply.status, capitalReply.body);
    }

    const marketReply = handleMarket({
      state, method, path, search: url.searchParams, key: request.headers()["idempotency-key"], body: () => request.postDataJSON(),
    });
    if (marketReply !== null) return marketReply.body === undefined ? route.fulfill({ status: marketReply.status }) : json(route, marketReply.status, marketReply.body);

    const questReply = handleQuests({ state, method, path, key: request.headers()["idempotency-key"] });
    if (questReply !== null) return questReply.body === undefined ? route.fulfill({ status: questReply.status }) : json(route, questReply.status, questReply.body);

    const attributes = path.match(/^\/characters\/([^/]+)\/attributes$/);
    if (method === "PUT" && attributes) {
      const totals = attributeAllocationRequest.parse(request.postDataJSON());
      finishActivity(attributes[1]);
      const index = state.characters.findIndex((entry) => entry.id === attributes[1]);
      const current = state.characters[index];
      if (current === undefined) return json(route, 404, { statusCode: 404, message: "Personagem indisponível." });
      const added = Object.values(totals).reduce((sum, value) => sum + value, 0)
        - Object.values(current.attributes.allocated).reduce((sum, value) => sum + value, 0);
      const primaryStats = { ...current.attributes.primaryStats };
      for (const key of ["strength", "intelligence", "vitality", "agility", "spirit"] as const) {
        primaryStats[key] += totals[key] - current.attributes.allocated[key];
      }
      const updated: Character = {
        ...current,
        attributes: { ...current.attributes, allocated: totals, availablePoints: current.attributes.availablePoints - added, primaryStats },
      };
      state.characters = state.characters.map((entry) => (entry.id === updated.id ? updated : entry));
      return json(route, 200, updated);
    }

    const equipment = path.match(/^\/characters\/([^/]+)\/equipment\/([^/]+)$/);
    if (equipment && (method === "PUT" || method === "DELETE")) {
      const [, characterId, slot] = equipment;
      finishActivity(characterId);
      const equipmentId = method === "PUT" ? equipRequest.parse(request.postDataJSON()).equipmentId : null;
      state.inventory = {
        ...state.inventory,
        equipment: state.inventory.equipment.map((item) => {
          if (item.equipped !== null && item.equipped.characterId === characterId && item.equipped.slot === slot) return { ...item, equipped: null };
          if (item.id === equipmentId && characterId !== undefined) {
            return { ...item, equipped: { characterId, slot: item.slot } };
          }
          return item;
        }),
      };
      return route.fulfill({ status: 204 });
    }

    const character = path.match(/^\/characters\/([^/]+)$/);
    if (method === "DELETE" && character) {
      // Excluir não corta um ciclo de coleta: com a coleta aberta a API recusa até o fechamento no instante agendado.
      const gathering = state.activities.find((entry) => entry.characterId === character[1] && entry.finishedAt === null
        && entry.profession?.kind === "gathering");
      if (gathering !== undefined) {
        const settled = reconcileProfession(professions, state.inventory, gathering);
        if (settled.activity.finishedAt === null) return json(route, 409, { statusCode: 409, message: gatheringDismissalMessage });
        state.inventory = settled.inventory;
        state.activities = state.activities.map((entry) => entry.id === gathering.id ? settled.activity : entry);
      }
      state.characters = state.characters.filter((entry) => entry.id !== character[1]);
      state.inventory = {
        ...state.inventory,
        equipment: state.inventory.equipment.map((item) =>
          item.equipped?.characterId === character[1] ? { ...item, equipped: null } : item),
      };
      return route.fulfill({ status: 204 });
    }

    return json(route, 404, { statusCode: 404, message: "Rota não simulada." });
  });

  return state;
}
