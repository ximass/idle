import { existsSync, readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { expect, test } from "vitest";
import { worldCatalog, worldContent } from "../packages/game-content/src/index.js";
import { battlefieldFor, battlefieldOf, battlefieldTextures, monsterTextureAliases, monsterTextures } from "../apps/web/src/replay/sprites.js";

const combat = new URL("../apps/web/src/assets/combat/", import.meta.url);
const spritesSource = readFileSync(new URL("../apps/web/src/replay/sprites.ts", import.meta.url), "utf8");

/** Largura e altura do cabeçalho IHDR do PNG. */
function size(file: string): [number, number] {
  const png = readFileSync(new URL(file, combat));
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

/** Tipo de cor do IHDR: 6 é RGBA (sprites com transparência); 2 e 3 são os cenários opacos. */
function colorType(file: string): number {
  return readFileSync(new URL(file, combat)).readUInt8(25);
}

/** Sprites estáticos de monstro (decisão P-11), um por ID do conteúdo, no tamanho em pixels da arte aprovada. */
const monsterSizes: Readonly<Record<string, readonly [number, number]>> = {
  "wild-boar": [64, 46],
  "bristleback-boar": [64, 46],
  "ancient-tusk": [64, 46],
  "forest-bear": [78, 56],
  "giant-spider": [68, 50],
  "bandit-lurker": [52, 57],
  "wandering-wisp": [42, 52],
  "bone-warden": [45, 62],
  "veiled-weaver": [74, 60],
  "outlaw-captain": [61, 64],
  "grieving-banshee": [58, 69],
  "hollow-oak-guardian": [126, 120],
};

/** Monstros cujo desenho é a folha de movimento do lobo. */
const wolfSheetMonsters = new Set(["wild-wolf"]);

const battlefieldFiles: Readonly<Record<keyof typeof battlefieldTextures, string>> = {
  fields: "green-fields.png",
  "fang-den": "battlefield-fang-den.png",
  "eldoria-outskirts": "battlefield-eldoria-outskirts.png",
  "whispering-thicket": "battlefield-whispering-thicket.png",
  "mist-hollow": "battlefield-mist-hollow.png",
  "hollow-oak-clearing": "battlefield-hollow-oak-clearing.png",
};

const monsterIds = worldContent.monsters.map(({ id }) => id);
const locationIds = worldCatalog.regions.flatMap(({ locationIds: ids }) => ids);

test("todo monstro do conteúdo de combate vigente tem textura própria ou alias declarado", () => {
  expect(monsterIds).toHaveLength(14);
  for (const id of monsterIds) {
    const alias = monsterTextureAliases[id];
    if (wolfSheetMonsters.has(id)) {
      expect(existsSync(new URL("creatures-v2/wolf-motion.png", combat)), id).toBe(true);
    } else if (alias !== undefined) {
      expect(monsterIds, `${id} -> ${alias}`).toContain(alias);
      expect(alias === "wild-wolf" || id in monsterSizes || alias in monsterSizes, id).toBe(true);
    } else {
      expect(id in monsterTextures, `${id} sem textura registrada em sprites.ts`).toBe(true);
      expect(existsSync(new URL(`creatures-v2/${id}.png`, combat)), `${id}.png`).toBe(true);
    }
  }
  // Nenhuma textura ou alias aponta para monstro que não existe mais.
  for (const id of [...Object.keys(monsterTextures), ...Object.keys(monsterTextureAliases)]) expect(monsterIds).toContain(id);
});

test("os sprites de monstro têm as dimensões declaradas, com transparência, e a escala esperada", () => {
  for (const [id, dimensions] of Object.entries(monsterSizes)) {
    expect(size(`creatures-v2/${id}.png`), id).toEqual(dimensions);
    expect(colorType(`creatures-v2/${id}.png`), id).toBe(6);
    expect(spritesSource, id).toContain(`assets/combat/creatures-v2/${id}.png`);
  }
  // Escala: nenhum comum passa de 80 px de largura, o chefe é o maior de todos e as elites superam o comum da família.
  const area = (id: string) => (monsterSizes[id] ?? [0, 0]).reduce((a, b) => a * b);
  const boss = area("hollow-oak-guardian");
  for (const id of Object.keys(monsterSizes)) if (id !== "hollow-oak-guardian") expect(boss, id).toBeGreaterThan(area(id) * 1.8);
  for (const [elite, common] of [["veiled-weaver", "giant-spider"], ["outlaw-captain", "bandit-lurker"]] as const) {
    expect(area(elite), elite).toBeGreaterThan(area(common));
  }
});

test("Javali, Javali Cerdas-de-Ferro e Presa Ancestral têm arte própria, não aliases do mesmo PNG", () => {
  const variants = ["wild-boar", "bristleback-boar", "ancient-tusk"];
  expect(new Set(variants.map((id) => readFileSync(new URL(`creatures-v2/${id}.png`, combat)).toString("base64"))).size).toBe(3);
  for (const id of variants) expect(monsterTextureAliases[id]).toBeUndefined();
});

test("todas as localidades publicadas têm cenário de combate de 512 × 288", () => {
  expect(locationIds).toEqual(expect.arrayContaining(["green-fields", "fang-den", "eldoria-outskirts", "whispering-thicket", "mist-hollow", "hollow-oak-clearing"]));
  for (const id of locationIds) {
    const field = battlefieldFor(id);
    expect(field in battlefieldTextures, id).toBe(true);
    expect(size(battlefieldFiles[field]), id).toEqual([512, 288]);
  }
  for (const [field, file] of Object.entries(battlefieldFiles)) {
    expect(size(file), file).toEqual([512, 288]);
    expect(spritesSource, file).toContain(`assets/combat/${file}`);
    expect(field in battlefieldTextures, field).toBe(true);
  }
});

test("o Covil e cada localidade da região 2 têm fundo próprio", () => {
  expect(battlefieldFor("green-fields")).toBe("fields");
  expect(battlefieldFor("fang-den")).toBe("fang-den");
  for (const id of ["eldoria-outskirts", "whispering-thicket", "mist-hollow", "hollow-oak-clearing"]) expect(battlefieldFor(id)).toBe(id);
  expect(new Set(Object.keys(battlefieldTextures)).size).toBe(6);
});

test("localidade ausente ou desconhecida usa o campo padrão", () => {
  expect(battlefieldFor(undefined)).toBe("fields");
  expect(battlefieldFor(null)).toBe("fields");
  expect(battlefieldFor("localidade-inexistente")).toBe("fields");
  expect(battlefieldFor("__proto__")).toBe("fields");
});

test("sem localidade, o monstro indica o cenário; a localidade sempre prevalece", () => {
  expect(battlefieldOf(undefined, ["giant-spider"])).toBe("eldoria-outskirts");
  expect(battlefieldOf(null, [null, "bone-warden"])).toBe("mist-hollow");
  expect(battlefieldOf(undefined, ["wandering-wisp"])).toBe("fields");
  expect(battlefieldOf(undefined, [null, "wild-wolf"])).toBe("fields");
  expect(battlefieldOf("mist-hollow", ["wandering-wisp"])).toBe("mist-hollow");
  expect(battlefieldOf("fang-den", ["forest-bear"])).toBe("fang-den");
  expect(battlefieldOf(undefined, ["ancient-tusk"])).toBe("fang-den");
});

test("as folhas de combate comportam 23 quadros com margem de 20 px para a articulação", () => {
  const motion = new URL("creatures-v2/motion/", combat);
  const frames = JSON.parse(readFileSync(new URL("frames.json", motion), "utf8"));
  const bases = { ...monsterSizes, "wild-wolf": [80, 45] as const };
  expect(Object.keys(frames).sort()).toEqual(Object.keys(bases).sort());
  for (const [id,[width,height]] of Object.entries(bases)) {
    const file = `creatures-v2/motion/${id}.png`;
    expect(frames[id]).toEqual({ frameWidth: width + 40, frameHeight: height + 20 });
    expect(size(file), id).toEqual([(width + 40) * 23, height + 20]);
    expect(colorType(file), id).toBe(6);
  }
});

/** Pixels de um PNG RGBA de 8 bits, como um número por pixel (0 quando transparente). */
function pixels(file: string): { width: number; height: number; at: (x: number, y: number) => number } {
  const png = readFileSync(new URL(file, combat));
  const [width, height] = size(file);
  const parts: Buffer[] = [];
  for (let offset = 8; offset < png.length; offset += png.readUInt32BE(offset) + 12) {
    if (png.toString("ascii", offset + 4, offset + 8) === "IDAT") parts.push(png.subarray(offset + 8, offset + 8 + png.readUInt32BE(offset)));
  }
  const rows = inflateSync(Buffer.concat(parts));
  const stride = width * 4 + 1;
  for (let y = 0; y < height; y++) {
    const filter = rows.readUInt8(y * stride);
    for (let x = 1; x < stride; x++) {
      const pos = y * stride + x;
      const a = x > 4 ? rows.readUInt8(pos - 4) : 0;
      const b = y > 0 ? rows.readUInt8(pos - stride) : 0;
      const c = x > 4 && y > 0 ? rows.readUInt8(pos - stride - 4) : 0;
      const da = Math.abs(b - c), db = Math.abs(a - c), dc = Math.abs(a + b - 2 * c);
      const predictor = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3
        ? (a + b) >> 1 : da <= db && da <= dc ? a : db <= dc ? b : c;
      rows.writeUInt8((rows.readUInt8(pos) + predictor) & 255, pos);
    }
  }
  const at = (x: number, y: number) => {
    const pos = y * stride + x * 4 + 1;
    return rows.readUInt8(pos + 3) === 0 ? 0 : rows.readUInt32BE(pos);
  };
  return { width, height, at };
}

test("a marcha move o corpo todo, sem tirar as criaturas do chão", () => {
  const floating = new Set(["wandering-wisp", "grieving-banshee"]);
  for (const [id, [width, height]] of Object.entries(monsterSizes)) {
    const sheet = pixels(`creatures-v2/motion/${id}.png`);
    const frameWidth = width + 40;
    const frames = Array.from({ length: 9 }, (_, frame) =>
      Array.from({ length: height + 20 }, (_, y) => Array.from({ length: frameWidth }, (_, x) => sheet.at(frame * frameWidth + x, y))));
    const painted = (frame: number[][]) => frame.map((row) => row.some((pixel) => pixel !== 0));
    const rest = painted(frames[0] ?? []);
    const middle = Math.floor((rest.indexOf(true) + rest.lastIndexOf(true)) / 2);
    // Metade de cima: antes da marcha de corpo inteiro ela repetia no máximo quatro poses.
    const upper = new Set(frames.slice(1).map((frame) => frame.slice(0, middle).join()));
    expect(upper.size, `${id}: poses da metade superior`).toBeGreaterThanOrEqual(6);
    for (const [index, frame] of frames.slice(1).entries()) {
      const lowest = painted(frame).lastIndexOf(true);
      if (floating.has(id)) expect(lowest, `${id} quadro ${index + 1}`).toBeLessThan(height + 19);
      // Um pé no ar ou um fio de teia pode subir até 2 px; o apoio não sai da linha do chão.
      else expect(lowest, `${id} quadro ${index + 1}`).toBeGreaterThanOrEqual(rest.lastIndexOf(true) - 2);
    }
  }
});
