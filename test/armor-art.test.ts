import { readdirSync, readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { expect, test } from "vitest";
import { currentInventoryContent, eligibleEquipmentClasses } from "../packages/game-content/src/index.js";
import gameLayout from "../apps/web/src/content/hero-art-layout.json" with { type: "json" };

const characters = new URL("../apps/web/src/assets/characters/", import.meta.url);

const oldCharacters = new URL('../docs/arte/fontes/characters/', import.meta.url);

/** Largura e altura do cabeçalho IHDR do PNG. */
function size(url: URL): [number, number] {
  const png = readFileSync(url);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

const bodySlots = new Set(["head", "chest", "legs"]);
const armor = currentInventoryContent.equipment.filter(({ slot }) => bodySlots.has(slot));
const feet = currentInventoryContent.equipment.filter(({ slot, id }) => slot === "feet" && id !== "training-boots");

test("cada peça de cabeça, peito e pernas tem camada própria em cada corpo que pode usá-la", () => {
  expect(armor.length).toBeGreaterThan(0);
  const expected = armor.flatMap(({ id, classes }) => eligibleEquipmentClasses(classes).map((classId) => `${id}--${classId}.png`));
  // Nenhuma camada sobra sem item ou classe correspondente no catálogo atual.
  const feetFiles = feet.flatMap(({ id }) => [`${id}.png`, `${id}-far.png`]);
  expect(readdirSync(new URL("armor/", oldCharacters)).toSorted()).toEqual([...expected, ...feetFiles].toSorted());
});

test("os pés usam o par genérico das botas de treino em todos os corpos", () => {
  expect(feet.map(({ id }) => id).toSorted()).toEqual(["iron-greaves", "leather-boots", "linen-sandals"]);
  for (const { id } of feet) {
    expect(size(new URL(`armor/${id}.png`, oldCharacters)), id).toEqual(size(new URL("training-boots.png", oldCharacters)));
    expect(size(new URL(`armor/${id}-far.png`, oldCharacters)), id).toEqual(size(new URL("training-boots-far.png", oldCharacters)));
  }
});

test("armaduras v2 cobrem o catálogo e conservam o alinhamento das camadas-base", () => {
  const layers = readdirSync(new URL("armor/", oldCharacters));
  const trainingBoots = ["training-boots.png", "training-boots-far.png"];
  expect(readdirSync(new URL("armor-v2/", characters)).toSorted()).toEqual([...layers, ...trainingBoots].toSorted());
  for (const file of [...layers, ...trainingBoots]) {
    const original = new URL(trainingBoots.includes(file) ? file : `armor/${file}`, oldCharacters);
    const updated = new URL(`armor-v2/${file}`, characters);
    expect(size(updated), file).toEqual(size(original));
    expect(readFileSync(updated).equals(readFileSync(original)), file).toBe(false);
  }
  const ids = [...armor, ...feet].map(({ id }) => `${id}.png`).concat("training-boots.png").toSorted();
  expect(readdirSync(new URL("armor-icons-v2/", characters)).toSorted()).toEqual(ids);
});

test("o cliente só carrega peças que a classe pode vestir", () => {
  const worn = currentInventoryContent.equipment.filter(({ slot }) => slot === "feet" || bodySlots.has(slot))
    .flatMap(({ id, slot, classes }) => eligibleEquipmentClasses(classes).map((classId) => ({ id, slot, classId })));
  const layers = worn.flatMap(({ id, slot, classId }) => slot === "feet"
    ? [`${id}--${classId}.png`, `${id}-far--${classId}.png`] : [`${id}--${classId}.png`]);
  const split = worn.filter(({ slot }) => slot === "chest")
    .flatMap(({ id, classId }) => ["lower", "upper"].map((part) => `${id}--${classId}-${part}.png`));
  const chest = new Set(worn.filter(({ slot }) => slot === "chest").map(({ id, classId }) => `${id}--${classId}.png`));
  const pngs = (folder: string) => readdirSync(new URL(folder, characters)).filter((file) => file.endsWith(".png")).toSorted();
  expect(pngs("gear-game/")).toEqual(layers.toSorted());
  expect(pngs("gear-game/gait/")).toEqual(split.toSorted());
  // De costas, o peitoral existe só nos dois recortes da passada.
  expect(pngs("gear-back/")).toEqual([...layers.filter((file) => !chest.has(file)), ...split].toSorted());
});

test("as pernas equipadas do Paladino usam o quadro da passada", () => {
  expect(size(new URL("gear-game/chainmail-leggings--paladin.png", characters)))
    .toEqual(size(new URL("hero-game/gait/paladin-lower.png", characters)));
});

function readGeneratedRgba(path: URL) {
  const png = readFileSync(path);
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  expect([png[24], png[25]], path.pathname).toEqual([8, 6]);
  const parts: Buffer[] = [];
  for (let offset = 8; offset + 12 <= png.length;) {
    const length = png.readUInt32BE(offset);
    if (png.toString("ascii", offset + 4, offset + 8) === "IDAT") parts.push(png.subarray(offset + 8, offset + 8 + length));
    offset += length + 12;
  }
  const rows = inflateSync(Buffer.concat(parts));
  const stride = width * 4 + 1;
  for (let y = 0; y < height; y++) {
    const start = y * stride;
    const filter = rows.readUInt8(start);
    expect(filter, path.pathname).toBeLessThanOrEqual(4);
    for (let x = 1; x < stride; x++) {
      const pos = start + x;
      const a = x > 4 ? rows.readUInt8(pos - 4) : 0;
      const b = y > 0 ? rows.readUInt8(pos - stride) : 0;
      const c = x > 4 && y > 0 ? rows.readUInt8(pos - stride - 4) : 0;
      const p = a + b - c;
      const da = Math.abs(p - a), db = Math.abs(p - b), dc = Math.abs(p - c);
      const predictor = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3
        ? (a + b) >> 1 : da <= db && da <= dc ? a : db <= dc ? b : c;
      rows.writeUInt8((rows.readUInt8(pos) + predictor) & 255, pos);
    }
  }
  return { width, height, rows, stride };
}

test("em cada classe, toda peça pintada encaixa na silhueta sem cobrir os dedos", () => {
  for (const [classId, anchors] of Object.entries(gameLayout)) {
    const body = readGeneratedRgba(new URL(`hero-game/${classId}.png`, characters));
    const relative = (x: number, y: number) => y * body.stride + 1 + x * 4;
    const hands = [anchors.hand, anchors.offHand];
    const costume = currentInventoryContent.equipment.filter(({ slot, classes }) =>
      (slot === "feet" || bodySlots.has(slot)) && eligibleEquipmentClasses(classes).some((entry) => entry === classId));
    for (const { id, slot } of costume) {
      for (const piece of slot === "feet" ? [id, `${id}-far`] : [id]) {
        const label = `${piece}--${classId}`;
        const art = readGeneratedRgba(new URL(`gear-game/${label}.png`, characters));
        expect([art.width, art.height], label).toEqual([64,64]);
        let opaque = 0;
        let outside = 0;
        for (let y=0;y<body.height;y++) for (let x=0;x<body.width;x++) {
          const k = relative(x,y)+3;
          if (art.rows[k] !== 255) continue;
          opaque++;
          if (body.rows[k] !== 255 || hands.some(([hx=0,hy=0]) => Math.abs(x-hx)<=4 && Math.abs(y-hy)<=3)) outside++;
        }
        expect(opaque, label).toBeGreaterThan(8);
        expect(outside, label).toBe(0);
      }
    }
    const upper = readGeneratedRgba(new URL(`hero-game/gait/${classId}-upper.png`, characters));
    const lower = readGeneratedRgba(new URL(`hero-game/gait/${classId}-lower.png`, characters));
    for (const [x=0,y=0] of hands) {
      const k = relative(x,y)+3;
      expect(upper.rows[k], classId).toBe(255);
      expect(lower.rows[k], classId).toBe(0);
    }
  }
});

test("ícones de armadura v2 são recortes multicoloridos, sem o espaço transparente do corpo", () => {
  const icons = new URL("armor-icons-v2/", characters);
  for (const file of readdirSync(icons)) {
    const { width, height, rows, stride } = readGeneratedRgba(new URL(file, icons));
    expect(width, file).toBeLessThan(43);
    expect(height, file).toBeLessThan(56);
    const opaque = new Set<number>();
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const start = y * stride + 1 + x * 4;
        if (x === 0 || x === width - 1 || y === 0 || y === height - 1) expect(rows[start + 3], file).toBe(0);
        if (rows[start + 3] === 255) opaque.add(rows.readUInt32BE(start));
      }
    }
    expect(opaque.size, file).toBeGreaterThanOrEqual(3);
  }
});
