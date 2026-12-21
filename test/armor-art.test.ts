import { readdirSync, readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { expect, test } from "vitest";
import { currentInventoryContent, eligibleEquipmentClasses } from "../packages/game-content/src/index.js";
import { characterLayers } from "../apps/web/src/content/character-sprite.js";
import gameLayout from "../apps/web/src/content/hero-art-layout.json" with { type: "json" };

const characters = new URL("../apps/web/src/assets/characters/", import.meta.url);
const combat = new URL("../apps/web/src/assets/combat/", import.meta.url);

const oldCharacters = new URL('../docs/arte/fontes/characters/', import.meta.url);
const oldCombat = new URL('../docs/arte/fontes/combat/', import.meta.url);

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
  for (const file of expected) {
    const classId = file.slice(file.indexOf("--") + 2, -".png".length);
    expect(size(new URL(`armor/${file}`, oldCharacters)), file).toEqual(size(new URL(`${classId}.png`, oldCharacters)));
  }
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

test("a fonte original da armadura do Paladino conserva os 16 quadros de movimento", () => {
  const legs = armor.filter(({ slot, classes }) => slot === "legs" && eligibleEquipmentClasses(classes).includes("paladin"));
  expect(legs.map(({ id }) => id)).toEqual(["chainmail-leggings"]);
  for (const { id } of legs) {
    expect(size(new URL(`armor-motion/${id}--paladin.png`, oldCombat)), id).toEqual(size(new URL("paladin-motion.png", oldCombat)));
  }
});

test("o rig do Mago tem anexo para cada peça visível que o Mago pode usar", () => {
  const rig: unknown = JSON.parse(readFileSync(new URL("mage-rig.json", combat), "utf8"));
  const skins = typeof rig === "object" && rig !== null && "skins" in rig && Array.isArray(rig.skins) ? rig.skins : [];
  const attachments: unknown = skins[0]?.attachments;
  const names = (slot: string) => {
    const entry = typeof attachments === "object" && attachments !== null && slot in attachments
      ? (attachments as Record<string, unknown>)[slot] : {};
    return Object.keys(typeof entry === "object" && entry !== null ? entry : {});
  };
  const mage = currentInventoryContent.equipment.filter(({ classes }) => eligibleEquipmentClasses(classes).includes("mage"));
  for (const slot of ["head", "chest", "legs"] as const) {
    expect(names(slot).toSorted(), slot).toEqual(mage.filter((item) => item.slot === slot).map(({ id }) => id).toSorted());
  }
  const mageFeet = mage.filter(({ slot, id }) => slot === "feet" && id !== "training-boots").map(({ id }) => id);
  expect(names("near-foot").toSorted()).toEqual(["near-boot", ...mageFeet].toSorted());
  expect(names("far-foot").toSorted()).toEqual(["far-boot", ...mageFeet.map((id) => `${id}-far`)].toSorted());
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

test("a camada das pernas do Paladino acompanha a passada sem uma folha de animação separada", () => {
  const equipment = [{ slot: "legs", definitionId: "chainmail-leggings", definitionVersion: "1" }] as const;
  const texture = "armor/chainmail-leggings--paladin";
  const resting = characterLayers("paladin", equipment).find((layer) => layer.texture === texture);
  const walking = characterLayers("paladin", equipment, { walking: true }).filter(({ steps }) => steps);
  expect(resting?.steps).toBe(false);
  expect(walking.map((layer) => layer.texture)).toEqual(["gait/paladin-lower", texture]);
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

test("o atlas experimental do Mago conserva as regiões e fontes da bancada Spine", () => {
  const atlas = readFileSync(new URL("mage-rig.atlas", combat), "utf8").split("\n").map((line) => line.trim());
  const page = readGeneratedRgba(new URL("mage-rig-play.png", combat));
  const heads = ["linen-hood", "arcane-hat", "devout-mitre", "ancient-tusk-helm"];
  const armor = ["linen-robe", "arcane-robe", "devout-vestments", "linen-trousers"];
  for (const [name, file] of [
    ["body", "mage-spine-body"],
    ...heads.map((name) => [name, `head-play/${name}--mage`] as const),
    ...armor.map((name) => [name, `armor-v2/${name}--mage`] as const),
    ["near-boot", "armor-v2/training-boots"], ["far-boot", "armor-v2/training-boots-far"],
    ["linen-sandals", "armor-v2/linen-sandals"], ["linen-sandals-far", "armor-v2/linen-sandals-far"],
  ] as const) {
    const [x = -1, y = -1, width = 0, height = 0] = atlas[atlas.indexOf(name) + 1]?.slice(7).split(",").map(Number) ?? [];
    const asset = readGeneratedRgba(new URL(`${file}.png`, file.startsWith("armor-v2/") ? characters : oldCharacters));
    expect([width, height], name).toEqual([asset.width, asset.height]);
    expect(x >= 0 && y >= 0 && x + width <= page.width && y + height <= page.height, name).toBe(true);
    for (let row = 0; row < height; row++) {
      const source = row * asset.stride + 1;
      const target = (y + row) * page.stride + x * 4 + 1;
      expect(page.rows.subarray(target, target + width * 4).equals(asset.rows.subarray(source, source + width * 4)), name).toBe(true);
    }
  }
});
