import { arcaneActiveArt } from "../replay/active-arcane-art";
import { martialActiveArt } from "../replay/active-martial-art";
import { sacredActiveArt } from "../replay/active-sacred-art";
import { ultimateMotifs } from "../replay/ultimate-motifs";

type Emblem = readonly [color: number, rows: readonly string[]];

// Gravuras das passivas: uma silhueta por habilidade, não uma cor por classe.
const passives = {
  // Malha de anéis, punho fechado, estandarte pendente.
  "iron-skin": [0xa5b9bd, [".##.##.", "#######", "#.#.#.#", ".#.#.#.", ".#####.", ".#.#.#.", ".#####."]],
  fury: [0xe78861, ["..#.#..", "..####.", ".#####.", "##.#.##", "######.", ".####..", "..###.."]],
  commander: [0xe8ba75, ["..#....", "..####.", "..#####", "..####.", "..##.#.", "..#....", ".###..."]],
  // Alvo anelado com centro, bota alada, folha com nervura.
  "expert-marksman": [0xd4bc83, ["..###..", ".#...#.", "#.###.#", "#.#.#.#", "#.###.#", ".#...#.", "..###.."]],
  cadence: [0xa8c990, ["###....", ".####..", "..####.", ".###.#.", "...###.", "..#####", ".#####."]],
  survivor: [0x9bc982, [".....##", "...####", "..##.##", ".##.##.", ".#.###.", "..###..", ".#....."]],
  // Brasas no braseiro, torso de gelo com ombreiras, gota de mana com duas ondas.
  combustion: [0xf29b60, ["..#..#.", "..#.##.", ".###.#.", "..###..", "#######", ".#####.", ".#...#."]],
  "ice-armor": [0x99d0e2, [".#...#.", "###.###", "#.###.#", "..#.#..", "..###..", ".#####.", "..#.#.."]],
  "arcane-flow": [0xbea5df, ["...#...", "..###..", ".##.##.", ".#####.", "..###..", "#..#..#", ".##.##."]],
  // Gume recurvado na direção oposta à estocada, retorta com balão lateral, olho sob capuz.
  "deadly-blade": [0xc4a8c5, [".##....", "##.....", "##.....", "###....", ".####..", "...###.", "....#.#"]],
  toxicology: [0xa9bd76, [".###...", "..#....", ".##.##.", ".##..#.", "#####.#", "#...###", ".###..."]],
  "survival-instinct": [0xbaacc4, ["...#...", "..###..", ".##.##.", "##...##", "#.###.#", "##...##", ".##.##."]],
  // Duas mãos postas, raio de luz sobre livro, harpa de três cordas.
  "steadfast-faith": [0xc6d9b5, ["..#.#..", "..#.#..", ".##.##.", ".##.##.", "#.###.#", "##.#.##", "###.###"]],
  conviction: [0xf1cd83, ["...#...", ".#.#.#.", "..###..", "...#...", "##...##", "###.###", ".#####."]],
  harmony: [0x90cecc, [".####.#", "..#.#.#", "#.#.#.#", "#.#.#.#", ".##.#.#", "..####.", "...##.."]],
  // Domo sobre os aliados, elmo cruzado, flor-de-lis.
  "protective-aura": [0x97bcd4, ["..###..", ".#...#.", "#.....#", ".......", ".#...#.", "###.###", ".#...#."]],
  crusader: [0xdbaa71, ["..###..", ".#####.", "##.#.##", "#######", ".#.#.#.", ".#.#.#.", "..###.."]],
  purity: [0xb8d6b0, ["...#...", "..###..", "#..#..#", "##.#.##", ".#####.", "..###..", ".#.#.#."]],
} as const satisfies Record<string, Emblem>;

export interface SkillEngraving {
  readonly color: string;
  readonly outline: string;
  readonly face: string;
  readonly gleam: string;
}

const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h-${w}z`;

/** Trechos de pixels inteiros em uma grade de 24 × 24; a luz incide de cima à esquerda. */
function engrave([color, rows]: Emblem): SkillEngraving {
  const width = Math.max(...rows.map(row => row.length));
  const unit = Math.floor(21 / Math.max(width, rows.length));
  const left = Math.floor((24 - width * unit) / 2);
  const top = Math.floor((24 - rows.length * unit) / 2);
  let outline = "", face = "", gleam = "";
  rows.forEach((row, y) => {
    for (const match of row.matchAll(/#+/g)) {
      const x = left + match.index * unit;
      const py = top + y * unit;
      const w = match[0].length * unit;
      outline += rect(x - 1, py - 1, w + 2, unit + 2);
      face += rect(x, py, w, unit);
      for (let dx = 0; dx < match[0].length; dx++) {
        const col = match.index + dx;
        if (rows[y - 1]?.[col] !== "#") gleam += rect(x + dx * unit, py, unit, 1);
      }
    }
  });
  return { color: `#${color.toString(16).padStart(6, "0")}`, outline, face, gleam };
}

const gallery = new Map<string, SkillEngraving>();
for (const [id, art] of Object.entries({ ...martialActiveArt, ...arcaneActiveArt, ...sacredActiveArt })) {
  gallery.set(id, engrave([art.color, art.glyph]));
}
for (const [id, [color, , , glyph]] of Object.entries(ultimateMotifs)) gallery.set(id, engrave([color, glyph]));
for (const [id, art] of Object.entries(passives)) gallery.set(id, engrave(art));

const unknown = engrave([0xbcb4a4, [".###.", "#...#", "...#.", "..#..", ".....", "..#.."]]);
export const skillArtIds: readonly string[] = [...gallery.keys()];
export const skillArtFor = (id: string): SkillEngraving => gallery.get(id) ?? unknown;
