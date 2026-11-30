import {
  type Account, account, type Activity, activity as activitySchema, type ActivityResult, attributeAllocationRequest,
  type Character, characterDetail, characterList, createCharacterRequest, type EncounterReplay, encounterReplay,
  type EquipmentInstance, equipRequest, type Inventory, inventory as inventorySchema, locationList, offlineReport,
  combatPosition, type LiveActivityScene, type OfflineReport, session, startActivityRequest, startTrioRequest,
} from "@medieval-rpg/contracts";
import type { Page, Route, WebSocketRoute } from "@playwright/test";

const token = "mock-token";

/** Personagem com atributos coerentes com o nível; os valores são fictícios. */
function makeCharacter(input: {
  id: string;
  name: string;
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
    name: input.name,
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
    id, definitionId, definitionVersion: "inventory-0.1.0-experimental.2", slot: "main-hand", classes: [classId],
    minimumLevel: 1, modifiers: [], equipped: wearer === null ? null : { characterId: wearer, slot: "main-hand" },
  };
}

function boots(id: string, wearer: string | null): EquipmentInstance {
  return {
    id, definitionId: "training-boots", definitionVersion: "inventory-0.1.0-experimental.2", slot: "feet",
    classes: ["warrior", "archer", "mage", "rogue", "cleric", "paladin"], minimumLevel: 2,
    modifiers: [{ kind: "flat", stat: "maxHp", amount: 20 }, { kind: "flat", stat: "physicalDefense", amount: 4 }],
    equipped: wearer === null ? null : { characterId: wearer, slot: "feet" },
  };
}

export interface MockState {
  account: Account;
  authenticated: boolean;
  characters: Character[];
  inventory: Inventory;
  activities: Activity[];
  report: OfflineReport["characters"];
  replay: EncounterReplay | null;
  liveScene?: LiveActivityScene;
  presenceAvailable?: boolean;
  presenceSocket?: WebSocketRoute;
  /** Itens aceitos como reserva na localidade de teste. */
  reservableItems?: string[];
  trioLocation?: boolean;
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

export function populatedState(): MockState {
  return {
    activities: [],
    report: [],
    replay: null,
    account: account.parse({ id: ids.account, email: "aventura@example.test", createdAt: "2026-11-28T12:00:00.000Z" }),
    authenticated: true,
    characters: characterList.parse([
      makeCharacter({
        id: ids.warrior, name: "Aldric Pedraferro", classId: "warrior", slot: 1, level: 4, experience: "1840",
        hp: 286, mp: 40, availablePoints: 3,
        stats: { strength: 22, intelligence: 6, vitality: 20, agility: 11, spirit: 7 },
        secondary: { maxHp: 320, maxMp: 60, physicalAttack: 44, physicalDefense: 26 },
      }),
      makeCharacter({
        id: ids.mage, name: "Lyra", classId: "mage", slot: 2, level: 3, experience: "960",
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
    if (method === "POST" && path === "/auth/register") return json(route, 201, state.account);
    if (!authorized) return json(route, 401, { statusCode: 401, message: "Sessão inválida." });

    if (method === "GET" && path === "/auth/me") return json(route, 200, state.account);
    if (method === "POST" && path === "/auth/logout") {
      state.authenticated = false;
      return route.fulfill({ status: 204 });
    }
    if (method === "GET" && path === "/characters") return json(route, 200, state.characters);

    if (method === "GET" && path === "/activities/locations") {
      return json(route, 200, locationList.parse([
        { id: "green-fields", mode: "solo", minimumLevel: 1, reservableItems: state.reservableItems ?? ["minor-health-potion"] },
        ...(state.trioLocation ? [{ id: "green-fields-trio", mode: "trio", minimumLevel: 1, reservableItems: ["minor-health-potion"] }] : []),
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
      const started = { ...runningActivity(body.characterId, 0), id: `019ad000-0000-7000-8000-${String(state.activities.length).padStart(12, "0")}` };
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
        characterId: body.formation[position], position, result: emptyResult,
      }));
      const started = activitySchema.parse({
        ...runningActivity(body.formation.front, 0),
        id: `019ad101-0000-7000-8000-${String(state.activities.length).padStart(12, "0")}`,
        runnerId: "pve-trio:green-fields-trio:pve-activity-0.1.0-experimental.7",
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
        return json(route, 200, state.liveScene ?? { phase: "searching", remainingMs: 800 });
      }
      if (method === "GET" && action === "/replay") {
        if (state.replay === null) return json(route, 404, { statusCode: 404, message: "Nenhum encontro concluído nesta atividade ainda." });
        return json(route, 200, { ...state.replay, activityId: current.id });
      }
      if (method === "POST" && action === "/stop") {
        const stopped: Activity = { ...current, stopMs: current.processedMs, finishedAt: new Date().toISOString(), endReason: "stopped" };
        state.activities = state.activities.map((entry) => entry.id === current.id
          ? { ...stopped, characterId: entry.characterId, result: entry.result } : entry);
        return json(route, 200, stopped);
      }
      if (method === "GET" && action === undefined) return json(route, 200, current);
    }
    if (method === "GET" && path === "/inventory") return json(route, 200, state.inventory);

    if (method === "POST" && path === "/characters") {
      const body = createCharacterRequest.parse(request.postDataJSON());
      const created = makeCharacter({
        id: `019ac9f0-0000-7000-8000-0000000001${String(state.characters.length).padStart(2, "0")}`,
        name: body.name, classId: body.classId, slot: body.slot, level: 1, experience: "0", hp: 200, mp: 90,
        availablePoints: 0, stats: { strength: 8, intelligence: 8, vitality: 8, agility: 8, spirit: 8 }, secondary: {},
      });
      state.characters = [...state.characters, created].sort((a, b) => a.slot - b.slot);
      return json(route, 201, characterDetail.parse({ ...created, builds: [] }));
    }

    const finishActivity = (characterId: string | undefined) => {
      state.activities = state.activities.map((entry) => entry.characterId === characterId && entry.finishedAt === null
        ? { ...entry, stopMs: entry.processedMs, finishedAt: new Date().toISOString() } : entry);
    };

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
