import type { IconName } from "../components/icons";

/**
 * Apresentação do mapa (D-222). Coordenadas e terreno são ilustrativos, sem significado mecânico:
 * viagens são instantâneas e gratuitas, e requisitos, encontros e recompensas vêm da API.
 */
export const mapSize = { width: 160, height: 90 } as const;

export interface MapPlace {
  /** Posição do marcador em percentual da largura e da altura do mapa. */
  readonly x: number;
  readonly y: number;
  readonly icon: IconName;
}

export const mapPlaces: Readonly<Record<string, MapPlace>> = {
  "green-fields": { x: 27, y: 60, icon: "pelt" },
  "fang-den": { x: 79, y: 42, icon: "tusk" },
};

export interface PixelRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly fill: string;
}

/** Paleta escura do terreno, derivada dos tokens do tema (seção 14C.3). */
const tone = {
  grass: "#26382a",
  grassLight: "#2f4630",
  grassDark: "#1f2f23",
  field: "#3a5232",
  fieldLight: "#46603a",
  wheat: "#8f7c4f",
  road: "#5b4c35",
  roadEdge: "#46392a",
  water: "#203a52",
  waterLight: "#2f5675",
  plank: "#7a6141",
  plankDark: "#5a462f",
  rock: "#3d3a36",
  rockLight: "#4e4a44",
  rockDark: "#2b2926",
  cave: "#0b0d0f",
  canopy: "#173021",
  canopyLight: "#22432c",
  trunk: "#3a2a1c",
} as const;

/** Gerador linear congruente com semente fixa: o desenho é estável entre renderizações e capturas. */
function scatter(seed: number, count: number, area: { x: number; y: number; w: number; h: number }) {
  let state = seed;
  const next = () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
  return Array.from({ length: count }, () => ({
    x: area.x + Math.floor(next() * area.w),
    y: area.y + Math.floor(next() * area.h),
  }));
}

function riverX(y: number): number {
  return 96 + Math.round(3 * Math.sin(y / 8) + 2 * Math.sin(y / 3.5));
}

function line(points: readonly (readonly [number, number])[], width: number, fill: string): PixelRect[] {
  const rects: PixelRect[] = [];
  for (let index = 1; index < points.length; index++) {
    const [x0, y0] = points[index - 1] ?? [0, 0];
    const [x1, y1] = points[index] ?? [0, 0];
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let step = 0; step <= steps; step++) {
      const x = Math.round(x0 + ((x1 - x0) * step) / Math.max(steps, 1));
      const y = Math.round(y0 + ((y1 - y0) * step) / Math.max(steps, 1));
      rects.push({ x, y, w: width, h: width, fill });
    }
  }
  return rects;
}

const roadPoints = [[30, 57], [44, 55], [58, 52], [72, 52], [86, 50], [104, 50], [114, 44], [124, 39], [128, 36]] as const;

const trees = [
  [4, 4], [11, 7], [18, 3], [26, 8], [34, 4], [8, 14], [16, 17], [42, 10], [50, 5], [58, 9], [3, 24], [66, 4],
  [74, 9], [82, 4], [62, 16], [70, 20], [78, 16], [86, 12], [4, 78], [12, 82], [20, 77], [64, 78], [72, 82],
  [80, 76], [88, 81], [56, 84], [108, 76], [116, 81], [124, 77], [132, 82], [140, 78], [148, 83],
] as const;

function tree(x: number, y: number): PixelRect[] {
  return [
    { x: x + 1, y, w: 3, h: 1, fill: tone.canopy },
    { x, y: y + 1, w: 5, h: 3, fill: tone.canopy },
    { x: x + 1, y: y + 1, w: 2, h: 1, fill: tone.canopyLight },
    { x: x + 2, y: y + 4, w: 1, h: 2, fill: tone.trunk },
  ];
}

function buildTerrain(): PixelRect[] {
  const { width, height } = mapSize;
  const rects: PixelRect[] = [{ x: 0, y: 0, w: width, h: height, fill: tone.grass }];
  for (const { x, y } of scatter(7, 220, { x: 0, y: 0, w: width, h: height })) {
    rects.push({ x, y, w: 1, h: 1, fill: x % 3 === 0 ? tone.grassDark : tone.grassLight });
  }

  // Campos cultivados a oeste, com espigas esparsas.
  rects.push(
    { x: 14, y: 44, w: 26, h: 26, fill: tone.field },
    { x: 18, y: 40, w: 18, h: 4, fill: tone.field },
    { x: 10, y: 50, w: 4, h: 14, fill: tone.field },
    { x: 40, y: 50, w: 6, h: 16, fill: tone.field },
  );
  for (let row = 46; row < 68; row += 4) rects.push({ x: 16, y: row, w: 22, h: 1, fill: tone.fieldLight });
  for (const { x, y } of scatter(31, 26, { x: 15, y: 45, w: 24, h: 24 })) rects.push({ x, y, w: 1, h: 1, fill: tone.wheat });

  // Serra rochosa a leste, com a boca do covil.
  rects.push(
    { x: 112, y: 0, w: 48, h: 30, fill: tone.rock },
    { x: 118, y: 30, w: 42, h: 14, fill: tone.rock },
    { x: 128, y: 44, w: 32, h: 12, fill: tone.rock },
    { x: 140, y: 56, w: 20, h: 8, fill: tone.rock },
    { x: 108, y: 6, w: 4, h: 18, fill: tone.rockDark },
    { x: 114, y: 30, w: 4, h: 8, fill: tone.rockDark },
    { x: 124, y: 44, w: 4, h: 6, fill: tone.rockDark },
  );
  for (const [x, y, w] of [[116, 6, 10], [130, 14, 12], [146, 8, 9], [122, 22, 8], [138, 30, 12], [150, 40, 7], [134, 50, 10]] as const) {
    rects.push({ x, y, w, h: 1, fill: tone.rockLight }, { x: x + 1, y: y + 1, w: w - 2, h: 1, fill: tone.rockDark });
  }
  rects.push(
    { x: 125, y: 31, w: 8, h: 1, fill: tone.rockDark },
    { x: 124, y: 32, w: 10, h: 6, fill: tone.rockDark },
    { x: 126, y: 32, w: 6, h: 1, fill: tone.cave },
    { x: 125, y: 33, w: 8, h: 5, fill: tone.cave },
  );

  // Rio de norte a sul, cruzado pela estrada numa ponte.
  for (let y = 0; y < height; y++) {
    const x = riverX(y);
    rects.push({ x, y, w: 5, h: 1, fill: tone.water });
    if (y % 5 === 0) rects.push({ x: x + 1, y, w: 2, h: 1, fill: tone.waterLight });
  }

  rects.push(...line(roadPoints, 3, tone.roadEdge), ...line(roadPoints, 2, tone.road));
  rects.push({ x: 92, y: 48, w: 12, h: 5, fill: tone.plankDark });
  for (let x = 92; x < 104; x += 2) rects.push({ x, y: 49, w: 1, h: 3, fill: tone.plank });

  for (const [x, y] of trees) rects.push(...tree(x, y));
  return rects;
}

/** Retângulos do terreno, calculados uma vez por carregamento. */
export const terrain: readonly PixelRect[] = buildTerrain();
