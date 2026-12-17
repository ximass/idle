import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { expect, test } from "vitest";

const characters = new URL("../apps/web/src/assets/characters/", import.meta.url);
const combat = new URL("../apps/web/src/assets/combat/", import.meta.url);
const sources = new URL('../docs/arte/fontes/', import.meta.url);
const classIds = ["warrior", "archer", "mage", "rogue", "cleric", "paladin"];

function paeth(left: number, up: number, diagonal: number): number {
  const candidate = left + up - diagonal;
  const a = Math.abs(candidate - left), b = Math.abs(candidate - up), c = Math.abs(candidate - diagonal);
  return a <= b && a <= c ? left : b <= c ? up : diagonal;
}

function bodyArt(url: URL) {
  const data = readFileSync(url);
  expect([data[24], data[25], data[28]]).toEqual([8, 6, 0]);
  const width = data.readUInt32BE(16), height = data.readUInt32BE(20), stride = width * 4;
  const idat: Buffer[] = [];
  for (let pos = 8; pos + 12 <= data.length;) {
    const size = data.readUInt32BE(pos);
    if (data.toString("ascii", pos + 4, pos + 8) === "IDAT") idat.push(data.subarray(pos + 8, pos + 8 + size));
    pos += size + 12;
  }
  const filtered = inflateSync(Buffer.concat(idat));
  expect(filtered.length).toBe(height * (stride + 1));
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const row = y * stride, source = y * (stride + 1), filter = filtered.readUInt8(source);
    for (let x = 0; x < stride; x++) {
      const pos = row + x;
      const left = x >= 4 ? pixels.readUInt8(pos - 4) : 0;
      const up = y > 0 ? pixels.readUInt8(pos - stride) : 0;
      const diagonal = x >= 4 && y > 0 ? pixels.readUInt8(pos - stride - 4) : 0;
      const predict = [0, left, up, (left + up) >> 1, paeth(left, up, diagonal)][filter];
      if (predict === undefined) throw new Error(`Filtro de PNG desconhecido: ${filter}`);
      pixels.writeUInt8((filtered.readUInt8(source + 1 + x) + predict) & 255, pos);
    }
  }
  const alpha = Buffer.alloc(width * height);
  const colors = new Set<number>();
  for (let i = 0; i < alpha.length; i++) {
    const pixel = pixels.readUInt32BE(i * 4);
    const opacity = pixel & 255;
    alpha[i] = opacity;
    if (opacity !== 0) colors.add(pixel >>> 8);
  }
  return { width, height, pixels, alpha, colors };
}

function verifySameGeometry(legacy: URL, current: URL) {
  const a = bodyArt(legacy), b = bodyArt(current);
  expect([a.width, a.height]).toEqual([b.width, b.height]);
  expect(a.alpha.equals(b.alpha), "pixels de contorno, mãos e pés não mudam de lugar").toBe(true);
  expect(a.pixels.equals(b.pixels), "a arte foi atualizada sem trocar o formato").toBe(false);
  expect(b.colors.size).toBeGreaterThanOrEqual(10);
  expect(b.colors.size).toBeLessThanOrEqual(32);
}

test.each(classIds)("%s em jogo preserva pixels e proporções da referência, não do corpo antigo", (id) => {
  verifySameGeometry(new URL(`characters/${id}.png`, sources), new URL(`characters/body-v2/${id}.png`, sources));
  const layers = readFileSync(new URL("../apps/web/src/content/character-sprite.ts", import.meta.url), "utf8");
  expect(layers).toContain(`characters/hero-game/${id}.png`);
  const reference = bodyArt(new URL(`${id}-v2.png`, characters));
  const visible = bodyArt(new URL(`hero-game/${id}.png`, characters));
  expect([visible.width, visible.height]).toEqual([64,64]);
  let shared = 0, removed = 0;
  for (let y=0;y<64;y++) for(let x=0;x<64;x++) {
    const source = reference.pixels.readUInt32BE((y*reference.width+x)*4);
    const game = visible.pixels.readUInt32BE((y*visible.width+x)*4);
    if ((source & 255) > 0 && source === game) shared++;
    if ((source & 255) > 0 && (game & 255) === 0) removed++;
  }
  expect(shared, "o corpo vem do quadro aprovado").toBeGreaterThan(180);
  expect(removed, "os acessórios do conceito não vêm colados no personagem").toBeGreaterThan(20);
});

test("o renderer de jogo não volta à folha antiga do Paladino nem ao Spine antigo por padrão", () => {
  verifySameGeometry(new URL("combat/paladin-motion.png", sources), new URL("combat/paladin-motion-v2.png", sources));
  const scene = readFileSync(new URL("../apps/web/src/replay/scene.ts", import.meta.url), "utf8");
  expect(scene).not.toContain("combat/paladin-motion");
  expect(scene).not.toContain("import.meta.env.DEV ||");
  expect(scene).toContain("characterLayers(fighter.classId");
});
