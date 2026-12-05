import type { IconName } from "../components/icons";

/**
 * Apresentação do mapa (D-222). Coordenadas e terreno são ilustrativos, sem significado mecânico:
 * viagens são instantâneas e gratuitas, e requisitos, encontros e recompensas vêm da API.
 */
export const mapSize = { width: 160, height: 120 } as const;

export interface MapPlace {
  /** Posição do marcador em percentual da largura e da altura do mapa. */
  readonly x: number;
  readonly y: number;
  readonly icon: IconName;
}

/**
 * A estrada sobe em zigue-zague, de Campos Verdes ao Covil das Presas e daí ao Bosque de Eldoria, a leste e ao norte.
 * Os marcadores se alternam entre duas colunas para que os rótulos não se cubram em 320 px.
 */
export const mapPlaces: Readonly<Record<string, MapPlace>> = {
  "green-fields": { x: 24, y: 82, icon: "pelt" },
  "fang-den": { x: 76, y: 70, icon: "tusk" },
  "eldoria-outskirts": { x: 27, y: 58, icon: "hide" },
  "whispering-thicket": { x: 76, y: 46, icon: "dagger" },
  "mist-hollow": { x: 27, y: 34, icon: "smoke" },
  "hollow-oak-clearing": { x: 76, y: 22, icon: "leaf" },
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
  forest: "#15271b",
  forestLight: "#1b3223",
  bush: "#1f3b24",
  bushLight: "#2a4a2d",
  mist: "#3b4f52",
  mistLight: "#4d6366",
  stone: "#59605f",
  clearing: "#2f4a2c",
  clearingLight: "#3b5a34",
  root: "#4a3623",
  oakCanopy: "#1d4128",
  oakLight: "#2d5a36",
  ember: "#c7692e",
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

/** Centro de cada marcador em unidades do desenho; a estrada passa por todos. */
const at = (id: string): readonly [number, number] => {
  const place = mapPlaces[id];
  if (place === undefined) throw new Error(`Marcador sem posição: ${id}`);
  return [Math.round((place.x * mapSize.width) / 100), Math.round((place.y * mapSize.height) / 100)];
};
const [fieldsX, fieldsY] = at("green-fields");
const [denX, denY] = at("fang-den");
const [outskirtsX, outskirtsY] = at("eldoria-outskirts");
const [thicketX, thicketY] = at("whispering-thicket");
const [hollowX, hollowY] = at("mist-hollow");
const [clearingX, clearingY] = at("hollow-oak-clearing");

const roadPoints = [
  [fieldsX, fieldsY], [60, 92], [84, 90], [104, 88], [denX, denY], [100, 76], [70, 72], [outskirtsX, outskirtsY],
  [60, 62], [90, 58], [thicketX, thicketY], [95, 46], [65, 44], [hollowX, hollowY], [65, 35], [95, 31], [clearingX, clearingY],
] as const;

function riverX(y: number): number {
  return 82 + Math.round(2 * Math.sin(y / 6) + 2 * Math.sin(y / 3));
}

function tree(x: number, y: number): PixelRect[] {
  return [
    { x: x + 1, y, w: 3, h: 1, fill: tone.canopy },
    { x, y: y + 1, w: 5, h: 3, fill: tone.canopy },
    { x: x + 1, y: y + 1, w: 2, h: 1, fill: tone.canopyLight },
    { x: x + 2, y: y + 4, w: 1, h: 2, fill: tone.trunk },
  ];
}

/** Carvalho grande, do tamanho da copa do guardião da clareira. */
function greatOak(x: number, y: number): PixelRect[] {
  return [
    { x: x - 14, y: y + 4, w: 28, h: 8, fill: tone.oakCanopy },
    { x: x - 10, y, w: 20, h: 6, fill: tone.oakCanopy },
    { x: x - 6, y: y - 3, w: 12, h: 4, fill: tone.oakCanopy },
    { x: x - 8, y: y + 2, w: 6, h: 2, fill: tone.oakLight },
    { x: x + 3, y: y + 6, w: 6, h: 2, fill: tone.oakLight },
    { x: x - 3, y: y + 12, w: 6, h: 12, fill: tone.trunk },
    { x: x - 1, y: y + 14, w: 2, h: 5, fill: tone.cave },
    { x: x - 8, y: y + 22, w: 5, h: 2, fill: tone.root },
    { x: x + 3, y: y + 22, w: 5, h: 2, fill: tone.root },
  ];
}

function nearRoad(x: number, y: number, margin: number): boolean {
  return roadCells.some(([cx, cy]) => Math.abs(cx - x) < margin && Math.abs(cy - y) < margin);
}

function nearMarker(x: number, y: number, radius: number): boolean {
  return Object.keys(mapPlaces).some((id) => {
    const [mx, my] = at(id);
    return Math.abs(mx - x) < radius + 4 && Math.abs(my - y) < radius;
  });
}

const roadCells: readonly (readonly [number, number])[] = line(roadPoints, 1, "").map(({ x, y }) => [x, y] as const);

function buildTerrain(): PixelRect[] {
  const { width, height } = mapSize;
  const rects: PixelRect[] = [{ x: 0, y: 0, w: width, h: height, fill: tone.grass }];
  for (const { x, y } of scatter(7, 300, { x: 0, y: 0, w: width, h: height })) {
    rects.push({ x, y, w: 1, h: 1, fill: x % 3 === 0 ? tone.grassDark : tone.grassLight });
  }

  // Chão do bosque: mais escuro quanto mais ao norte, com a borda irregular.
  rects.push({ x: 0, y: 0, w: width, h: 66, fill: tone.forest });
  for (let x = 0; x < width; x += 4) {
    const edge = 66 + Math.round(3 * Math.sin(x / 7) + 2 * Math.sin(x / 2.5));
    rects.push({ x, y: Math.min(edge, 66), w: 4, h: Math.abs(edge - 66) + 1, fill: edge > 66 ? tone.forest : tone.grass });
  }
  for (const { x, y } of scatter(11, 160, { x: 0, y: 0, w: width, h: 66 })) {
    rects.push({ x, y, w: 2, h: 1, fill: tone.forestLight });
  }

  // Campos cultivados a sudoeste, com espigas esparsas.
  rects.push(
    { x: 14, y: 84, w: 46, h: 28, fill: tone.field },
    { x: 20, y: 80, w: 30, h: 4, fill: tone.field },
    { x: 8, y: 90, w: 6, h: 16, fill: tone.field },
  );
  for (let row = 86; row < 112; row += 4) rects.push({ x: 16, y: row, w: 42, h: 1, fill: tone.fieldLight });
  for (const { x, y } of scatter(31, 40, { x: 15, y: 85, w: 44, h: 26 })) rects.push({ x, y, w: 1, h: 1, fill: tone.wheat });

  // Serra rochosa a leste, com a boca do covil.
  rects.push(
    { x: 100, y: 62, w: 60, h: 22, fill: tone.rock },
    { x: 108, y: 84, w: 52, h: 14, fill: tone.rock },
    { x: 124, y: 98, w: 36, h: 12, fill: tone.rock },
    { x: 138, y: 110, w: 22, h: 10, fill: tone.rock },
    { x: 96, y: 64, w: 4, h: 16, fill: tone.rockDark },
    { x: 104, y: 84, w: 4, h: 8, fill: tone.rockDark },
  );
  for (const [x, y, w] of [[106, 66, 10], [124, 70, 12], [144, 66, 9], [118, 78, 8], [132, 90, 12], [148, 100, 7], [130, 104, 10]] as const) {
    rects.push({ x, y, w, h: 1, fill: tone.rockLight }, { x: x + 1, y: y + 1, w: w - 2, h: 1, fill: tone.rockDark });
  }
  rects.push(
    { x: denX + 7, y: denY - 4, w: 9, h: 1, fill: tone.rockDark },
    { x: denX + 6, y: denY - 3, w: 11, h: 6, fill: tone.rockDark },
    { x: denX + 8, y: denY - 3, w: 7, h: 1, fill: tone.cave },
    { x: denX + 7, y: denY - 2, w: 9, h: 5, fill: tone.cave },
  );

  // Rio que desce da serra até o sul, cruzado pela estrada numa ponte.
  for (let y = 79; y < height; y++) {
    const x = riverX(y);
    rects.push({ x, y, w: 5, h: 1, fill: tone.water });
    if (y % 5 === 0) rects.push({ x: x + 1, y, w: 2, h: 1, fill: tone.waterLight });
  }

  rects.push(...line(roadPoints, 3, tone.roadEdge), ...line(roadPoints, 2, tone.road));
  const bridgeX = riverX(90) - 3;
  rects.push({ x: bridgeX, y: 88, w: 11, h: 5, fill: tone.plankDark });
  for (let x = bridgeX; x < bridgeX + 11; x += 2) rects.push({ x, y: 89, w: 1, h: 3, fill: tone.plank });

  // Orla: clareiras e árvores jovens; Matagal: moitas densas; Vale: névoa e lápides; Clareira: círculo de raízes.
  for (const { x, y } of scatter(41, 14, { x: outskirtsX - 14, y: outskirtsY - 10, w: 28, h: 20 })) {
    rects.push({ x, y, w: 2, h: 1, fill: tone.clearingLight });
  }
  for (const { x, y } of scatter(53, 22, { x: thicketX - 22, y: thicketY - 12, w: 44, h: 24 })) {
    if (!nearRoad(x, y, 3)) rects.push({ x, y, w: 4, h: 2, fill: tone.bush }, { x: x + 1, y, w: 2, h: 1, fill: tone.bushLight });
  }
  for (const { x, y } of scatter(67, 12, { x: hollowX - 24, y: hollowY - 12, w: 48, h: 24 })) {
    rects.push({ x, y, w: 8, h: 1, fill: tone.mist }, { x: x + 2, y: y + 1, w: 5, h: 1, fill: tone.mistLight });
  }
  for (const { x, y } of scatter(71, 8, { x: hollowX - 20, y: hollowY - 10, w: 40, h: 22 })) {
    if (!nearRoad(x, y, 4)) rects.push({ x, y, w: 2, h: 3, fill: tone.stone }, { x, y, w: 2, h: 1, fill: tone.rockLight });
  }
  rects.push(
    { x: clearingX - 16, y: clearingY - 8, w: 32, h: 18, fill: tone.clearing },
    { x: clearingX - 12, y: clearingY - 11, w: 24, h: 3, fill: tone.clearing },
    { x: clearingX - 12, y: clearingY + 10, w: 24, h: 3, fill: tone.clearing },
  );
  for (const { x, y } of scatter(83, 20, { x: clearingX - 14, y: clearingY - 8, w: 28, h: 18 })) {
    rects.push({ x, y, w: 2, h: 1, fill: tone.clearingLight });
  }
  for (const [dx, dy] of [[-15, 0], [15, 1], [-10, 9], [10, 9], [-9, -7], [9, -7]] as const) {
    rects.push({ x: clearingX + dx, y: clearingY + dy, w: 4, h: 1, fill: tone.root }, { x: clearingX + dx + 1, y: clearingY + dy + 1, w: 2, h: 1, fill: tone.root });
  }
  rects.push(...greatOak(clearingX, 2));

  // Árvores: esparsas nos campos e densas no bosque, sempre longe da estrada e dos marcadores.
  const edgeTrees = [
    [4, 72], [12, 76], [66, 100], [74, 106], [66, 112], [96, 112], [106, 114], [4, 116], [20, 116], [44, 116], [150, 112],
  ] as const;
  for (const [x, y] of edgeTrees) rects.push(...tree(x, y));
  for (const { x, y } of scatter(97, 170, { x: 1, y: 4, w: width - 8, h: 62 })) {
    if (nearRoad(x, y, 7) || nearMarker(x, y, 11) || y < 14 && Math.abs(x - clearingX) < 18) continue;
    rects.push(...tree(x, y));
  }
  // Recorta o que passa da borda (cantos de árvores e da estrada).
  return rects.flatMap((rect) => {
    const x = Math.max(rect.x, 0);
    const y = Math.max(rect.y, 0);
    const w = Math.min(rect.x + rect.w, width) - x;
    const h = Math.min(rect.y + rect.h, height) - y;
    return w > 0 && h > 0 ? [{ ...rect, x, y, w, h }] : [];
  });
}

/** Retângulos do terreno, calculados uma vez por carregamento. */
export const terrain: readonly PixelRect[] = buildTerrain();
