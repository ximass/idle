import type {
  ActivityDrop, DungeonDefinition, DungeonStage, LocationDefinition, PveActivityRules, WaveActivityRules,
} from "@medieval-rpg/game-types";
import { autoPotionDungeonRules, fangDenClassGear } from "./class-gear.js";
import { freezeFixture } from "./experimental.js";
import { greenFieldsGear } from "./mvp-gear.js";
import { type WavePace, wavePaceParameters, wavePaces } from "./waves.js";
import { pacedDungeonRules, pacedWaveExpeditionRules } from "./weapon-pacing.js";
import { eldoriaOutskirts, hollowOakClearing, mistHollow, whisperingThicket } from "./world-regions.js";

// Calibração da etapa 3e (D-349, D-350; `docs/combate-em-ondas.md`). Todos os valores são experimentais. Os motores,
// o conteúdo de combate `0.1.0-experimental.14` e as regras publicadas não mudam: aqui estão as versões de atividade,
// os ritmos, a recompensa por abate de cada localidade e as salas do Covil que as novas atividades usam.

/**
 * Parâmetros de ondas das novas expedições. `cautious` e `normal` repetem os da etapa 1a. O `aggressive` passa a
 * surgir sempre em pares, com duas vagas de ataque: mais inimigos por trecho e mais dano recebido.
 */
export const calibratedWaveParameters: Readonly<Record<WavePace, WaveActivityRules>> = freezeFixture({
  cautious: wavePaceParameters.cautious,
  normal: wavePaceParameters.normal,
  aggressive: { waveCount: 4, minGroupSize: 2, maxGroupSize: 2, intervalMs: 8_000, approachMs: 2_500, maxAlive: 4, maxEngaged: 2 },
});

/** Uma versão de atividade por ritmo, para que um checkpoint nunca troque de parâmetros. */
export const calibratedWaveExpeditionRules: Readonly<Record<WavePace, PveActivityRules>> = freezeFixture(
  Object.fromEntries(wavePaces.map((pace) => [pace, {
    ...pacedWaveExpeditionRules[pace],
    version: `pve-activity-0.1.0-experimental.17-${pace}`,
    waves: calibratedWaveParameters[pace],
  }])) as Record<WavePace, PveActivityRules>,
);

/** Localidades em ondas; a Clareira do Carvalho Oco mantém o combate único do chefe. */
export const pacedLocationIds = ["green-fields", "eldoria-outskirts", "whispering-thicket", "mist-hollow"] as const;
export type PacedLocationId = (typeof pacedLocationIds)[number];

/** Recompensa por abate de cada localidade no ritmo `normal`, em BPS do valor do formato de um encontro. */
export const locationRewardBps: Readonly<Record<PacedLocationId, number>> = freezeFixture({
  "green-fields": 11_350,
  "eldoria-outskirts": 10_400,
  "whispering-thicket": 10_500,
  "mist-hollow": 10_600,
});

/** Multiplicador do ritmo sobre a recompensa da localidade no `normal`, em BPS. */
export const paceRewardBps: Readonly<Record<WavePace, number>> = freezeFixture({
  cautious: 9_200,
  normal: 10_000,
  aggressive: 11_300,
});

/** Nível mínimo do herói por ritmo. `cautious` e `normal` seguem o mínimo da localidade. */
export const paceMinimumLevels: Readonly<Record<PacedLocationId, Readonly<Record<WavePace, number>>>> = freezeFixture({
  "green-fields": { cautious: 1, normal: 1, aggressive: 7 },
  "eldoria-outskirts": { cautious: 10, normal: 10, aggressive: 15 },
  "whispering-thicket": { cautious: 14, normal: 14, aggressive: 20 },
  "mist-hollow": { cautious: 17, normal: 17, aggressive: 22 },
});

/** `value × bps / 10.000`, arredondado ao inteiro mais próximo (metades para cima), sem ponto flutuante. */
function scaled(value: number, bps: number): number {
  return Math.floor((value * bps * 2 + 10_000) / 20_000);
}

/** Chance de cada pilha no fator, limitada a 100%. Equipamentos não mudam: chances de poucos BPS arredondariam mal. */
function scaleStackDrops(drops: readonly ActivityDrop[], bps: number): ActivityDrop[] {
  return drops.map((drop) => drop.kind === "stack" ? { ...drop, chanceBps: Math.min(10_000, scaled(drop.chanceBps, bps)) } : drop);
}

/**
 * Aplica o fator à XP, ao ouro e à chance das pilhas de cada encontro. O máximo do ouro é calculado pela soma dos
 * extremos para que a média, e não cada extremo, acompanhe o fator mesmo em valores pequenos.
 */
export function scaleLocationRewards(location: LocationDefinition, bps: number): LocationDefinition {
  const [first, ...rest] = location.encounters.map((encounter) => {
    const min = scaled(encounter.gold.min, bps);
    const max = Math.max(min, scaled(encounter.gold.min + encounter.gold.max, bps) - min);
    return { ...encounter, experience: scaled(encounter.experience, bps), gold: { min, max }, drops: scaleStackDrops(encounter.drops, bps) };
  });
  if (first === undefined) throw new RangeError("Localidade sem encontros.");
  return { ...location, encounters: [first, ...rest] };
}

/**
 * Campos Verdes: com XP de 10 e 16 e ouro de 1 a 5, o arredondamento do fator distorceria a média em até 20%. Os
 * valores abaixo dão, na média ponderada, 1,136 na XP e 1,143 no ouro (o fator é 1,135); as pilhas usam o fator.
 */
const greenFieldsRewards: Readonly<Record<string, { readonly experience: number; readonly gold: { min: number; max: number } }>> = {
  "wild-wolf": { experience: 11, gold: { min: 1, max: 4 } },
  "wild-boar": { experience: 19, gold: { min: 2, max: 5 } },
};

function greenFieldsNormal(): LocationDefinition {
  const [first, ...rest] = greenFieldsGear.encounters.map((encounter) => {
    const rewards = greenFieldsRewards[encounter.monsterId];
    if (rewards === undefined) throw new RangeError(`Campos Verdes sem recompensa calibrada: ${encounter.monsterId}.`);
    return { ...encounter, ...rewards, drops: scaleStackDrops(encounter.drops, locationRewardBps["green-fields"]) };
  });
  if (first === undefined) throw new RangeError("Localidade sem encontros.");
  return { ...greenFieldsGear, encounters: [first, ...rest] };
}

const normalLocations: Readonly<Record<PacedLocationId, LocationDefinition>> = {
  "green-fields": greenFieldsNormal(),
  "eldoria-outskirts": scaleLocationRewards(eldoriaOutskirts, locationRewardBps["eldoria-outskirts"]),
  "whispering-thicket": scaleLocationRewards(whisperingThicket, locationRewardBps["whispering-thicket"]),
  "mist-hollow": scaleLocationRewards(mistHollow, locationRewardBps["mist-hollow"]),
};

/** Recompensa efetiva de cada localidade e ritmo. */
export const calibratedLocations: Readonly<Record<PacedLocationId, Readonly<Record<WavePace, LocationDefinition>>>> = freezeFixture(
  Object.fromEntries(pacedLocationIds.map((id) => [id, Object.fromEntries(wavePaces.map((pace) => [
    pace, {
      ...(pace === "normal" ? normalLocations[id] : scaleLocationRewards(normalLocations[id], paceRewardBps[pace])),
      // O motor e a API recusam o herói abaixo do nível do ritmo.
      minimumLevel: paceMinimumLevels[id][pace],
    },
  ]))])) as Record<PacedLocationId, Record<WavePace, LocationDefinition>>,
);

/** Localidades solo vigentes: o ritmo `normal` das expedições em ondas e a Clareira, que não muda. */
export const calibratedSoloLocations: readonly LocationDefinition[] = freezeFixture([
  ...pacedLocationIds.map((id) => calibratedLocations[id].normal),
  hollowOakClearing,
]);

// Covil das Presas em salas (D-349). Composições de partida da etapa 3b.
type Room = NonNullable<DungeonStage["room"]>;

const wolf = { monsterId: "den-wolf" } as const;
const boar = { monsterId: "bristleback-boar" } as const;
const tusk = { monsterId: "ancient-tusk" } as const;
const room = (...waves: Room["waves"]): Room => ({ waves, intervalMs: 8_000, approachMs: 4_500, maxAlive: 6, maxEngaged: 2 });

const rooms: readonly Room[] = [
  room([wolf, wolf, wolf], [wolf, wolf]),
  room([boar, wolf, wolf], [wolf, wolf, wolf]),
  room([boar, boar, wolf], [wolf, wolf, wolf]),
];
const bossRoom = room([tusk, wolf, wolf], [wolf, wolf]);
const stageMaxMs = 60_000;

/** Ouro e chance das pilhas das salas e do chefe, em BPS do Covil anterior; equipamentos não mudam. */
export const roomRewardBps = 12_500;
/** O trio em salas sofre pouco dano e acumulava poções: a chance delas cai pela metade. */
export const roomPotionDropBps = 5_000;

function roomRewards<Stage extends DungeonStage>(stage: Stage): Stage {
  const potionId = autoPotionDungeonRules.potion.itemId;
  return {
    ...stage,
    gold: { min: scaled(stage.gold.min, roomRewardBps), max: scaled(stage.gold.max, roomRewardBps) },
    drops: stage.drops.map((drop) => drop.kind !== "stack" ? drop : {
      ...drop,
      chanceBps: Math.min(10_000, scaled(drop.chanceBps, drop.itemId === potionId ? roomPotionDropBps : roomRewardBps)),
    }),
  };
}

const [firstStage, secondStage, thirdStage] = fangDenClassGear.stages;
const [firstRoom, secondRoom, thirdRoom] = rooms;
if (firstStage === undefined || secondStage === undefined || thirdStage === undefined
  || firstRoom === undefined || secondRoom === undefined || thirdRoom === undefined) {
  throw new Error("Covil das Presas sem as três etapas esperadas.");
}

export const fangDenRooms: DungeonDefinition = freezeFixture<DungeonDefinition>({
  ...fangDenClassGear,
  stages: [
    { ...roomRewards(firstStage), maxDurationMs: stageMaxMs, room: firstRoom },
    { ...roomRewards(secondStage), maxDurationMs: stageMaxMs, room: secondRoom },
    { ...roomRewards(thirdStage), maxDurationMs: stageMaxMs, room: thirdRoom },
  ],
  boss: { ...roomRewards(fangDenClassGear.boss), room: bossRoom },
});

/** As regras vigentes da dungeon, em versão nova para as salas. */
export const calibratedDungeonRules = freezeFixture<PveActivityRules>({
  ...pacedDungeonRules,
  version: "pve-dungeon-0.1.0-experimental.10",
});
