import { readFileSync, readdirSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { describe, expect, test } from "vitest";

const web = new URL("../apps/web/src/", import.meta.url);
const characters = new URL("assets/characters/", web);
const creatures = new URL("assets/combat/creatures-v2/", web);

function paeth(left: number, up: number, diagonal: number): number {
  const candidate = left + up - diagonal;
  const a = Math.abs(candidate - left), b = Math.abs(candidate - up), c = Math.abs(candidate - diagonal);
  return a <= b && a <= c ? left : b <= c ? up : diagonal;
}

/** PNG32 sem entrelaçamento, como os geradores gravam. Cada pixel vira `0xRRGGBBAA`. */
function png(url: URL) {
  const data = readFileSync(url);
  expect([data[24], data[25], data[28]], url.pathname).toEqual([8, 6, 0]);
  const width = data.readUInt32BE(16), height = data.readUInt32BE(20), stride = width * 4;
  const idat: Buffer[] = [];
  for (let pos = 8; pos + 12 <= data.length;) {
    const size = data.readUInt32BE(pos);
    if (data.toString("ascii", pos + 4, pos + 8) === "IDAT") idat.push(data.subarray(pos + 8, pos + 8 + size));
    pos += size + 12;
  }
  const filtered = inflateSync(Buffer.concat(idat));
  const bytes = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const row = y * stride, source = y * (stride + 1), filter = filtered.readUInt8(source);
    for (let x = 0; x < stride; x++) {
      const pos = row + x;
      const left = x >= 4 ? bytes.readUInt8(pos - 4) : 0;
      const up = y > 0 ? bytes.readUInt8(pos - stride) : 0;
      const diagonal = x >= 4 && y > 0 ? bytes.readUInt8(pos - stride - 4) : 0;
      const predict = [0, left, up, (left + up) >> 1, paeth(left, up, diagonal)][filter];
      if (predict === undefined) throw new Error(`Filtro de PNG desconhecido: ${filter}`);
      bytes.writeUInt8((filtered.readUInt8(source + 1 + x) + predict) & 255, pos);
    }
  }
  const pixels = Array.from({ length: width * height }, (_, i) => bytes.readUInt32BE(i * 4));
  return { width, height, pixels };
}

type Image = ReturnType<typeof png>;
const opaque = (pixel: number | undefined) => ((pixel ?? 0) & 255) !== 0;

function expectBinaryAlpha(image: Image, label: string) {
  expect(image.pixels.filter((pixel) => (pixel & 255) !== 0 && (pixel & 255) !== 255), label).toHaveLength(0);
}

/** Primeira e última linha com pixel desenhado. */
function rows(image: Image): [number, number] {
  const used = image.pixels.flatMap((pixel, i) => (opaque(pixel) ? [Math.floor(i / image.width)] : []));
  expect(used.length).toBeGreaterThan(0);
  return [Math.min(...used), Math.max(...used)];
}

function composite(lower: Image, upper: Image): number[] {
  return lower.pixels.map((pixel, i) => (opaque(upper.pixels[i]) ? upper.pixels[i] ?? 0 : opaque(pixel) ? pixel : 0));
}

const visible = (image: Image) => image.pixels.map((pixel) => (opaque(pixel) ? pixel : 0));

const layout: Record<string, Record<string, number[]>> = JSON.parse(readFileSync(new URL("content/hero-back-layout.json", web), "utf8"));
const reference = JSON.parse(readFileSync(new URL("content/hero-art-layout.json", web), "utf8"));

describe.each(Object.keys(layout))("costas: %s", (id) => {
  const art = (suffix = "") => png(new URL(`hero-back/${id}${suffix}.png`, characters));
  const body = art(), upper = art("-upper"), lower = art("-lower");

  test("o corpo usa o quadro, a linha dos pés e a altura do frontal", () => {
    const front = png(new URL(`hero-game/${id}.png`, characters));
    // A base do Clérigo guarda um fragmento do cajado junto ao capuz, que a cena recorta.
    if (id === "cleric") for (let y = 0; y < 19; y++) front.pixels.fill(0, y * 64 + 38, y * 64 + 64);
    for (const [label, image] of Object.entries({ body, upper, lower })) {
      expect([image.width, image.height], label).toEqual([64, 64]);
      expectBinaryAlpha(image, label);
    }
    const [top, bottom] = rows(body), [frontTop, frontBottom] = rows(front);
    expect(Math.abs(top - frontTop)).toBeLessThanOrEqual(2);
    expect(Math.abs(bottom - frontBottom)).toBeLessThanOrEqual(1);
    expect(Math.abs((bottom - top) - (frontBottom - frontTop))).toBeLessThanOrEqual(2);
  });

  test("pernas e tronco recompõem o corpo, e o pano fica por cima das pernas", () => {
    expect(composite(lower, upper)).toEqual(visible(body));
    expect(rows(lower)[0]).toBeGreaterThanOrEqual(45);
    // A caminhada divide as pernas na coluna do centro: cada pé fica inteiro no seu lado.
    const [, bottom] = rows(lower), center = Number(layout[id]?.center);
    const feet = Array.from({ length: 64 }, (_, x) => x)
      .filter((x) => [bottom, bottom - 1, bottom - 2].some((y) => opaque(lower.pixels[y * 64 + x])));
    expect(feet.some((x) => x < center - 2)).toBe(true);
    expect(feet.some((x) => x >= center)).toBe(true);
    expect(feet.some((x) => x === center - 1 || x === center - 2), "vão entre os pés").toBe(false);
  });

  test("o punho é um recorte de 5 × 5 em torno da mão declarada", () => {
    expect(Object.keys(layout[id] ?? {}).sort()).toEqual(Object.keys(reference[id]).sort());
    const [hx = 0, hy = 0] = layout[id]?.hand ?? [];
    const grip = art("-grip");
    expect([grip.width, grip.height]).toEqual([5, 5]);
    expectBinaryAlpha(grip, "grip");
    expect(opaque(grip.pixels[12])).toBe(true);
    grip.pixels.forEach((pixel, i) => {
      if (opaque(pixel)) expect(pixel).toBe(body.pixels[(hy - 2 + Math.floor(i / 5)) * 64 + hx - 2 + (i % 5)]);
    });
  });

  test("cada peça frontal tem a versão de costas, dentro da silhueta que veste", () => {
    const suffix = `--${id}.png`;
    const items = readdirSync(new URL("gear-game/", characters)).filter((file) => file.endsWith(suffix));
    expect(items.length).toBeGreaterThanOrEqual(14);
    for (const file of items) {
      const item = file.slice(0, -suffix.length);
      const piece = png(new URL(`gear-back/${file}`, characters));
      expect([piece.width, piece.height], file).toEqual([64, 64]);
      expectBinaryAlpha(piece, file);
      expect(piece.pixels.some(opaque), file).toBe(true);
      const legged = /boots|greaves|sandals|leggings|trousers/.test(item);
      const wearer = legged ? lower : body;
      expect(piece.pixels.some((pixel, i) => opaque(pixel) && !opaque(wearer.pixels[i])), file).toBe(false);
      if (!/mail|hauberk|cuirass|vest|jerkin|robe/.test(item) || legged) continue;
      const [bottom, top] = ["lower", "upper"].map((part) => png(new URL(`gear-back/${item}--${id}-${part}.png`, characters)));
      if (!bottom || !top) throw new Error(`Recorte ausente: ${item}`);
      expect(composite(bottom, top), item).toEqual(visible(piece));
    }
  });
});

const sizes: Record<string, { frameWidth: number; frameHeight: number }> =
  JSON.parse(readFileSync(new URL("motion/frames.json", creatures), "utf8"));

test("cada folha frontal tem uma folha de costas com o mesmo quadro", () => {
  const frames = JSON.parse(readFileSync(new URL("motion-back/frames.json", creatures), "utf8"));
  expect(frames).toEqual(sizes);
});

test.each(Object.entries(sizes))("%s de costas conserva a escala e o apoio no repouso e nos oito passos",
  (id, { frameWidth: width, frameHeight: height }) => {
    const sheet = png(new URL(`motion-back/${id}.png`, creatures));
    expect([sheet.width, sheet.height]).toEqual([width * 9, height]);
    expectBinaryAlpha(sheet, id);
    const frame = (source: Image, index: number): Image => ({
      width, height,
      pixels: Array.from({ length: width * height }, (_, i) =>
        source.pixels[Math.floor(i / width) * source.width + index * width + (i % width)] ?? 0),
    });
    const front = frame(png(new URL(`motion/${id}.png`, creatures)), 0);
    const [top, ground] = rows(front);
    const floating = id === "wandering-wisp" || id === "grieving-banshee";
    const poses = Array.from({ length: 9 }, (_, i) => frame(sheet, i));
    for (const [index, pose] of poses.entries()) {
      const label = `quadro ${index}`;
      const [head, bottom] = rows(pose);
      expect(Math.abs(head - top), label).toBeLessThanOrEqual(5);
      expect(Math.abs(bottom - ground), label).toBeLessThanOrEqual(floating ? 2 : 1);
      if (floating) expect(bottom, label).toBeLessThan(height - 1);
      const area = pose.pixels.filter(opaque).length / front.pixels.filter(opaque).length;
      expect(area, label).toBeGreaterThan(0.75);
      expect(area, label).toBeLessThan(1.25);
      expect(visible(pose), label).not.toEqual(visible(front));
    }
    // A passagem do último passo para o primeiro também precisa mover o corpo.
    for (let i = 1; i <= 8; i++) {
      const next = i === 8 ? 1 : i + 1;
      expect(poses[i]?.pixels, `quadros ${i} e ${next}`).not.toEqual(poses[next]?.pixels);
    }
  });
