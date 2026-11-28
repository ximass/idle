/**
 * Sprites provisórios desenhados em código, sem assets de terceiros. Cada bitmap tem 16×16 células;
 * cada célula vira 3×3 px, gerando frames de 48×48 px (seção 14C.3). Tiles de chão têm 32×32 px.
 */
export const spriteScale = 3;
export const frameSize = 16 * spriteScale;
export const tileSize = 32;

type Palette = Readonly<Record<string, string>>;

interface SpriteDefinition {
  readonly rows: readonly string[];
  readonly palette: Palette;
}

const outline = "#15191d";

const hero = [
  "................",
  "......oooo......",
  ".....oHHHHo.....",
  ".....oFFFFo.....",
  ".....oFeFeo.....",
  "......oFFo......",
  ".....oPPPPo.....",
  "....oPPSSPPo....",
  "....oFPPPPFo....",
  "....oFPPPPFo....",
  ".....oPPPPo.....",
  ".....oPPPPo.....",
  ".....oP..Po.....",
  ".....oS..So.....",
  "....ooo..ooo....",
  "................",
];

/** Arma desenhada sobre o corpo, à direita do personagem. */
const weapons: Readonly<Record<"sword" | "staff" | "mace", readonly (readonly [number, number, string])[]>> = {
  sword: [[13, 3, "W"], [13, 4, "W"], [13, 5, "W"], [13, 6, "W"], [13, 7, "W"], [12, 8, "G"], [13, 8, "G"], [14, 8, "G"], [13, 9, "B"]],
  staff: [[13, 1, "O"], [12, 2, "O"], [13, 2, "O"], [14, 2, "O"], [13, 3, "O"], ...[4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map(
    (y) => [13, y, "B"] as const,
  )],
  mace: [[12, 4, "W"], [13, 4, "W"], [14, 4, "W"], [12, 5, "W"], [13, 5, "W"], [14, 5, "W"], [13, 6, "B"], [13, 7, "B"], [13, 8, "B"], [13, 9, "B"]],
};

const classPalettes: Readonly<Record<string, Palette & { weapon: "sword" | "staff" | "mace" }>> = {
  warrior: { weapon: "sword", H: "#8a939c", F: "#d9a982", e: outline, P: "#727b84", S: "#c2a46e", W: "#e4e0d8", G: "#c2a46e", B: "#6b4a2e" },
  mage: { weapon: "staff", H: "#3f5f9a", F: "#d9a982", e: outline, P: "#3f5f9a", S: "#6f9bd8", O: "#9fd0ff", B: "#6b4a2e" },
  cleric: { weapon: "mace", H: "#d8c5a0", F: "#d9a982", e: outline, P: "#e4e0d8", S: "#c2a46e", W: "#c2a46e", B: "#6b4a2e" },
};

const monsters: Readonly<Record<string, SpriteDefinition>> = {
  "wild-wolf": {
    palette: { G: "#7d7a74", e: "#e08a7a", D: "#55524d" },
    rows: [
      "................",
      "................",
      "................",
      "................",
      "..oo............",
      ".oGGo.......oo..",
      "oGeGGooooooGGo..",
      "oGGGGGGGGGGGGo..",
      ".oooGGGGGGGGGo..",
      "....oGGDDDGGo...",
      "....oGo..oGo....",
      "....oGo..oGo....",
      "....oo...oo.....",
      "................",
      "................",
      "................",
    ],
  },
  "wild-boar": {
    palette: { B: "#7a5338", e: "#e08a7a", T: "#e4e0d8", D: "#5a3c28" },
    rows: [
      "................",
      "................",
      "................",
      "................",
      "................",
      "....oooooooo....",
      "..ooBBBBBBBBo...",
      ".oBeBBBBBBBBBo..",
      "oTBBBBBBBBBBBo..",
      "oBBBBBBBBBBBBo..",
      ".ooBDDDDDDDBo...",
      "...oBo..oBo.....",
      "...oBo..oBo.....",
      "...oo...oo......",
      "................",
      "................",
    ],
  },
};

function paint(canvas: HTMLCanvasElement, rows: readonly string[], palette: Palette, extra: readonly (readonly [number, number, string])[] = []): void {
  const context = canvas.getContext("2d");
  if (context === null) return;
  const colors: Palette = { o: outline, ...palette };
  const cells: (readonly [number, number, string])[] = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      const key = row[x];
      if (key !== undefined && key !== ".") cells.push([x, y, key]);
    }
  });
  for (const cell of [...cells, ...extra]) {
    const color = colors[cell[2]];
    if (color === undefined) continue;
    context.fillStyle = color;
    context.fillRect(cell[0] * spriteScale, cell[1] * spriteScale, spriteScale, spriteScale);
  }
}

function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function heroCanvas(classId: string): HTMLCanvasElement {
  const canvas = canvasOf(frameSize, frameSize);
  const palette = classPalettes[classId] ?? classPalettes.warrior;
  if (palette !== undefined) paint(canvas, hero, palette, weapons[palette.weapon]);
  return canvas;
}

export function monsterCanvas(monsterId: string): HTMLCanvasElement {
  const canvas = canvasOf(frameSize, frameSize);
  const definition = monsters[monsterId] ?? monsters["wild-wolf"];
  if (definition !== undefined) paint(canvas, definition.rows, definition.palette);
  return canvas;
}

/** Grama com variação determinística por posição, para o tile não parecer liso. */
export function grassCanvas(): HTMLCanvasElement {
  const canvas = canvasOf(tileSize, tileSize);
  const context = canvas.getContext("2d");
  if (context === null) return canvas;
  context.fillStyle = "#2b3f2a";
  context.fillRect(0, 0, tileSize, tileSize);
  for (let y = 0; y < tileSize; y += 2) {
    for (let x = 0; x < tileSize; x += 2) {
      const hash = (x * 73 + y * 151 + x * y * 7) % 23;
      if (hash === 0) context.fillStyle = "#3c5838";
      else if (hash === 5) context.fillStyle = "#243522";
      else continue;
      context.fillRect(x, y, 2, 2);
    }
  }
  return canvas;
}
