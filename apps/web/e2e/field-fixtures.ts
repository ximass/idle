/**
 * Cenas e replays montados a partir da saída real do motor (executores de produção): `eldoria-trechos.json` tem um
 * trecho de cada localidade de Eldoria e o combate do chefe; `dungeon-run.json`, uma run completa do Covil em salas
 * (Guerreiro na frente, Mago no meio e Clérigo na retaguarda, nível 6).
 */
import { activity, combatPosition, encounterReplay, liveActivityScene, type ClassId, type EncounterReplay, type LiveActivityScene } from "@medieval-rpg/contracts";
import dungeonRun from "./fixtures/dungeon-run.json" with { type: "json" };
import eldoria from "./fixtures/eldoria-trechos.json" with { type: "json" };
import { emptyResult, ids, type MockState, populatedState, runningActivity } from "./mock-api";

interface Recorded {
  readonly encounterIndex: number;
  readonly monsterId: string;
  readonly durationMs: number;
  readonly combatants: readonly { id: string; side: string }[];
  readonly events: readonly { atMs: number }[];
  readonly casts?: readonly { atMs: number }[];
  readonly waves?: { total: number; presence: readonly { combatantId: string; spawnAtMs: number; engageAtMs?: number }[] };
  readonly dungeonCleared?: boolean;
}

export const soloTrechos = {
  "eldoria-outskirts": eldoria.outskirts,
  "whispering-thicket": eldoria.thicket,
  "mist-hollow": eldoria.mist,
  "hollow-oak-clearing": eldoria.clearing,
} as const;
export type SoloTrecho = keyof typeof soloTrechos;

export const dungeonRooms = dungeonRun.rooms;
export const thirdHeroId = "019ac9f0-0000-7000-8000-000000000021";

/** O combate até `atMs`, como o servidor o projeta: só quem já surgiu e o que já aconteceu. */
function upTo(recorded: Recorded, atMs: number) {
  const now = Math.min(atMs, recorded.durationMs);
  const presence = recorded.waves?.presence.filter(({ spawnAtMs }) => spawnAtMs <= now);
  const spawned = presence && new Set(presence.map(({ combatantId }) => combatantId));
  return {
    encounterIndex: recorded.encounterIndex, monsterId: recorded.monsterId, startedAtMs: 0, durationMs: now,
    combatants: recorded.combatants.filter(({ id, side }) => side === "player" || !spawned || spawned.has(id)),
    events: recorded.events.filter(event => event.atMs <= now),
    casts: (recorded.casts ?? []).filter(cast => cast.atMs <= now),
    ...(recorded.waves ? { waves: { total: recorded.waves.total,
      presence: (presence ?? []).map(({ engageAtMs, ...entry }) =>
        ({ ...entry, ...(engageAtMs !== undefined && engageAtMs <= now ? { engageAtMs } : {}) })) } } : {}),
    ...(atMs >= recorded.durationMs ? { completed: true, ...(recorded.dungeonCleared ? { dungeonCleared: true } : {}) } : {}),
  };
}

export function soloScene(location: SoloTrecho, atMs: number): LiveActivityScene {
  return liveActivityScene.parse({ phase: "combat", encounter: upTo(soloTrechos[location] as Recorded, atMs) });
}

export function soloReplay(location: SoloTrecho, activityId: string): EncounterReplay {
  const recorded = soloTrechos[location] as Recorded;
  return encounterReplay.parse({ ...upTo(recorded, recorded.durationMs), activityId, outcome: "victory" });
}

export function roomScene(room: number, atMs: number): LiveActivityScene {
  const recorded = dungeonRooms[room] as unknown as Recorded;
  return liveActivityScene.parse({ phase: "combat", stage: { index: room, total: 4 }, encounter: upTo(recorded, atMs) });
}

export function roomReplay(room: number, activityId: string): EncounterReplay {
  const recorded = dungeonRooms[room] as unknown as Recorded;
  return encounterReplay.parse({ ...upTo(recorded, recorded.durationMs), activityId, outcome: "victory" });
}

/** Expedição solo do herói da gravação, com a classe dele. */
export function soloState(location: SoloTrecho): MockState {
  const state = populatedState();
  const classId = soloTrechos[location].classId as ClassId;
  state.characters = state.characters.map(character => character.id === ids.warrior ? { ...character, classId } : character);
  state.activities = [{ ...runningActivity(ids.warrior, 30_000), locationId: location }];
  return state;
}

/** Trio do Covil, na formação da gravação. */
export function dungeonState(): MockState {
  const state = populatedState();
  const [warrior, mage] = state.characters;
  if (!warrior || !mage) throw new Error("Faltam os heróis da fixture.");
  const cleric = { ...warrior, id: thirdHeroId, classId: "cleric" as const, slot: 3 };
  state.characters = [warrior, mage, cleric];
  state.trioLocation = true;
  const run = activity.parse({ ...runningActivity(warrior.id, 30_000), locationId: "fang-den",
    party: state.characters.map(({ id }, index) => ({ position: combatPosition.options[index], characterId: id, result: emptyResult })) });
  state.activities = state.characters.map(({ id }) => ({ ...run, characterId: id }));
  return state;
}
