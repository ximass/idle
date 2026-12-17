import { readFileSync, readdirSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { expect, test } from "vitest";
import { currentInventoryContent } from "../packages/game-content/src/index.js";

const assets = new URL("../apps/web/src/assets/characters/", import.meta.url);
const newAssets = new URL("equipment-v2/", assets);
const anchors = {
  "training-sword": [7, 26],
  "apprentice-staff": [12, 30],
  "acolyte-mace": [8, 26],
  "initiate-mace": [8, 26],
  "training-bow": [10, 16],
  "training-dagger": [7, 15],
  "iron-axe": [8, 26],
  "iron-longsword": [7, 26],
  "hunter-bow": [10, 16],
  "runed-staff": [12, 30],
  "steel-dagger": [7, 15],
  "iron-mace": [8, 26],
  "tuskbreaker-axe": [8, 26],
  "oathkeeper-mace": [8, 26],
  "oakheart-longbow": [10, 16],
  "fang-stiletto": [7, 15],
  "emberheart-staff": [12, 30],
  "pilgrim-staff": [12, 30],
  "wooden-shield": [6, 7],
  "leather-quiver": [4, 7],
  "enchanted-grimoire": [5, 6],
  "poison-pouch": [4, 5],
} as const;
const handDimensions: Readonly<Record<keyof typeof anchors, [number, number]>> = {
  'training-sword': [30, 34], 'iron-longsword': [30, 34],
  'acolyte-mace': [30, 35], 'initiate-mace': [30, 35], 'iron-mace': [30, 35], 'oathkeeper-mace': [30, 35], 'iron-axe': [30, 35], 'tuskbreaker-axe': [30, 35],
  'training-bow': [13, 32], 'hunter-bow': [13, 32], 'oakheart-longbow': [13, 32],
  'training-dagger': [21, 23], 'steel-dagger': [21, 23], 'fang-stiletto': [21, 23],
  'apprentice-staff': [25, 56], 'runed-staff': [25, 56], 'emberheart-staff': [25, 56], 'pilgrim-staff': [25, 56],
  'wooden-shield': [13, 14], 'leather-quiver': [8, 14], 'enchanted-grimoire': [11, 13], 'poison-pouch': [8, 10],
};
const accessories = currentInventoryContent.equipment
  .filter(({ slot }) => slot === "neck" || slot === "ring")
  .map(({ id }) => id);

function dimensions(bytes: Buffer): [number, number] {
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

function rgba(png: Buffer, id: string) {
  expect([png[24], png[25], png[28]], id).toEqual([8, 6, 0]); // RGBA 8-bit, não entrelaçado.
  const [width, height] = dimensions(png);
  const parts: Buffer[] = [];
  for (let offset = 8; offset + 12 <= png.length;) {
    const size = png.readUInt32BE(offset);
    if (png.toString("ascii", offset + 4, offset + 8) === "IDAT") parts.push(png.subarray(offset + 8, offset + 8 + size));
    offset += size + 12;
  }
  const rows = inflateSync(Buffer.concat(parts));
  const stride = width * 4;
  const bytes = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = rows.readUInt8(start);
    for (let x = 0; x < stride; x++) {
      const index = y * stride + x;
      const a = x < 4 ? 0 : bytes.readUInt8(index - 4);
      const b = y === 0 ? 0 : bytes.readUInt8(index - stride);
      const c = x < 4 || y === 0 ? 0 : bytes.readUInt8(index - stride - 4);
      const p = a + b - c;
      const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const predictor = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3
        ? Math.floor((a + b) / 2) : pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      bytes.writeUInt8((rows.readUInt8(start + x + 1) + predictor) & 255, index);
    }
  }
  return { width, height, bytes };
}

function checkArt(id: string, size: [number, number]) {
  const art = rgba(readFileSync(new URL(`${id}.png`, newAssets)), id);
  expect([art.width, art.height], id).toEqual(size);
  const colors = new Set<number>();
  let transparent = 0;
  for (let index = 0; index < art.bytes.length; index += 4) {
    if (art.bytes[index + 3] === 0) transparent++;
    else colors.add(art.bytes.readUInt32BE(index));
  }
  expect(transparent, id).toBeGreaterThan(0);
  expect(colors.size, id).toBeGreaterThanOrEqual(5);
  return art;
}

test("mãos v2: cada arma e mão secundária do catálogo preserva quadro e encaixe", () => {
  const layers = readFileSync(new URL("../apps/web/src/content/character-sprite.ts", import.meta.url), "utf8");
  const catalogIds = currentInventoryContent.equipment.filter(({ slot }) => slot === "main-hand" || slot === "off-hand").map(({ id }) => id);
  expect(Object.keys(anchors).sort()).toEqual(catalogIds.sort());
  for (const [id, [x, y]] of Object.entries(anchors)) {
    expect(layers, id).toContain(`/equipment-v2/${id}.png`);
    const art = checkArt(id, handDimensions[id as keyof typeof anchors]);
    expect(art.bytes[(y * art.width + x) * 4 + 3], `${id}: ponto de pega`).toBe(255);
  }
});

test("joias v2: catálogo completo com gravuras próprias e transparentes", () => {
  const registered = readFileSync(new URL("../apps/web/src/content/accessory-art.ts", import.meta.url), "utf8");
  expect(readdirSync(newAssets).sort()).toEqual([...Object.keys(anchors), ...accessories].map((id) => `${id}.png`).sort());
  const silhouettes = new Set();
  for (const id of accessories) {
    expect(registered).toContain(`/equipment-v2/${id}.png`);
    expect(registered).toContain(`["${id}", `);
    const art = checkArt(id, [20, 20]);
    silhouettes.add(art.bytes.toString("base64"));
  }
  expect(silhouettes.size).toBe(accessories.length);
});

test("Spine do Mago usa os mesmos pixels das sete peças de mão v2", () => {
  const combat = new URL("../apps/web/src/assets/combat/", import.meta.url);
  const layout = readFileSync(new URL("mage-rig.atlas", combat), "utf8");
  const atlas = rgba(readFileSync(new URL("mage-rig-play.png", combat)), "mage-rig");
  for (const id of ["apprentice-staff", "acolyte-mace", "enchanted-grimoire", "runed-staff", "emberheart-staff", "pilgrim-staff", "iron-mace"]) {
    const region = id === "apprentice-staff" ? "staff" : id;
    const match = new RegExp(`^${region}\\nbounds: (\\d+),(\\d+),(\\d+),(\\d+)$`, "m").exec(layout);
    if (match === null) throw new Error(`Região ausente: ${region}`);
    const x = Number(match[1]), y = Number(match[2]), width = Number(match[3]), height = Number(match[4]);
    const source = rgba(readFileSync(new URL(`${id}.png`, newAssets)), id);
    expect([source.width, source.height], region).toEqual([width, height]);
    for (let row = 0; row < height; row++) {
      const offset = ((y + row) * atlas.width + x) * 4;
      expect(atlas.bytes.subarray(offset, offset + width * 4), `${region}: linha ${row}`)
        .toEqual(source.bytes.subarray(row * width * 4, (row + 1) * width * 4));
    }
  }
});
