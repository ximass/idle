/** Redesenho da cor e leitura dos corpos equipáveis sem mover um pixel da máscara. */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const sources = new URL('../fontes/', import.meta.url);
const output = new URL('characters/body-v2/', sources);
const ink = 0x191320;

const ramps = {
  steel: [0x302b3c, 0x49435a, 0x777e99, 0xb3b9d0, 0xf4eadf],
  skin: [0x482b33, 0x784439, 0xb47655, 0xe2aa79, 0xffd5a6],
  leather: [0x30222a, 0x56352e, 0x825137, 0xb5754a, 0xd9a76d],
  brass: [0x3d2b2e, 0x6c4a30, 0xa7753c, 0xd7a44d, 0xf9db83],
  blue: [0x182348, 0x21396c, 0x315cad, 0x4b82da, 0x8fb5f3],
  moss: [0x242a22, 0x39462d, 0x536738, 0x7c914d, 0xb6be72],
  plum: [0x2b1d34, 0x402743, 0x69405d, 0x99627e, 0xcb93aa],
  brick: [0x361d28, 0x5f2a33, 0x8f3e40, 0xc3594b, 0xe98d6d],
  wine: [0x2e1d2e, 0x492536, 0x6c354b, 0x965060, 0xc87d8a],
  linen: [0x453336, 0x785847, 0xad8964, 0xe3bf8c, 0xffe4b3],
};

const cloth = { warrior: 'brick', archer: 'moss', mage: 'plum', rogue: 'wine', cleric: 'linen', paladin: 'blue' };
const luma = (r, g, b) => (r * 3 + g * 5 + b * 2) / 10;

function material(id, r, g, b, chroma, light, hue, localY) {
  const neutral = id === 'warrior' ? 29 : id === 'paladin' ? 24 : 14;
  if (chroma < neutral) return id === 'cleric' && light >= 139 ? 'linen' : 'steel';
  if (id === 'paladin' && hue >= 175 && hue <= 280) return 'blue';
  if (id === 'archer' && hue >= 47 && hue <= 156) return 'moss';
  if (id === 'mage' && hue >= 225 && hue <= 335) return 'plum';
  if ((id === 'warrior' || id === 'rogue') && (hue < 17 || hue > 320) && r > g * 1.23) return cloth[id];
  if (id === 'cleric' && hue >= 22 && hue < 60 && light >= 147) return 'linen';
  if (hue >= 32 && hue < 63 && r - b > 30) return 'brass';
  if (hue >= 14 && hue < 42 && light > 107 && localY < 33 && g > b + 10) return 'skin';
  if (hue < 65 || hue > 335) return 'leather';
  return hue >= 180 && hue <= 278 && id !== 'mage' ? 'steel' : cloth[id];
}

function recolor(id, source, destination, inMotion = false) {
  const filename = fileURLToPath(source);
  const target = fileURLToPath(destination);
  const size = execFileSync('magick', ['identify', '-format', '%w %h', filename], { encoding: 'utf8' });
  const [width, height] = size.split(' ').map(Number);
  const pixels = execFileSync('magick', [filename, '-alpha', 'on', '-depth', '8', 'rgba:-']);
  if (pixels.length !== width * height * 4) throw new Error(`Tamanho inesperado: ${filename}`);
  const updated = Buffer.alloc(pixels.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const offset = (y * width + x) * 4;
    const a = pixels[offset + 3];
    if (a === 0) continue;
    if (a !== 255) throw new Error(`Alfa parcial no corpo ${id}: (${x}, ${y})`);
    const [r, g, b] = pixels.subarray(offset, offset + 3);
    const max = Math.max(r, g, b), chroma = max - Math.min(r, g, b);
    const light = luma(r, g, b);
    const hue = chroma === 0 ? 0
      : ((max === r ? (g - b) / chroma : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4) * 60 + 360) % 360;
    const top = y > 0 ? pixels[offset - width * 4 + 3] : 0;
    const northWest = y > 0 && x > 0 ? pixels[offset - (width + 1) * 4 + 3] : 0;
    const family = material(id, r, g, b, chroma, light, hue, inMotion ? y - 8 : y);
    // O pixel interno claro voltado à luz recebe um degrau a mais. As rampas são
    // compartilhadas com as peças equipáveis, mas nunca embutem armas ou escudos.
    const rim = family !== 'skin' && (top === 0 || northWest === 0) && light >= 102 ? 10 : 0;
    const sourceLight = light + rim;
    const level = sourceLight < 61 ? 0 : sourceLight < 97 ? 1 : sourceLight < 132 ? 2 : sourceLight < 173 ? 3 : 4;
    const color = light < 37 ? ink : ramps[family][level];
    updated.writeUInt32BE(((color << 8) | a) >>> 0, offset);
  }
  execFileSync('magick', ['-size', `${width}x${height}`, '-depth', '8', 'rgba:-', '-strip', `PNG32:${target}`], { input: updated });
}

mkdirSync(output, { recursive: true });
for (const id of Object.keys(cloth)) recolor(id, new URL(`characters/${id}.png`, sources), new URL(`${id}.png`, output));
recolor('paladin', new URL('combat/paladin-motion.png', sources), new URL('combat/paladin-motion-v2.png', sources), true);
