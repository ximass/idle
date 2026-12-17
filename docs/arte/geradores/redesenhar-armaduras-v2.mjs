/** Redesenho de material em pixel nativo: conserva a máscara RGBA e as âncoras originais. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const assets = fileURLToPath(new URL('../../../apps/web/src/assets/', import.meta.url));
const char = join(assets, 'characters');
const combat = join(assets, 'combat');
const sources = fileURLToPath(new URL('../fontes/', import.meta.url));
const originalChar = join(sources, 'characters');
const originalCombat = join(sources, 'combat');
const ramps = Object.freeze({
  steel: [0x171321, 0x292836, 0x484a66, 0x737998, 0xaab2c9, 0xe4e7e4],
  iron: [0x171321, 0x302731, 0x554951, 0x7f747b, 0xb6a8a4, 0xeee3d7],
  leather: [0x1b131b, 0x3e2530, 0x5f3a3c, 0x875047, 0xb67b56, 0xe3ad75],
  linen: [0x241924, 0x553e46, 0x85675d, 0xb49b7a, 0xe0cda0, 0xffebbd],
  ivory: [0x211721, 0x473a48, 0x746773, 0xb5a491, 0xe2d4b6, 0xfff5dc],
  gold: [0x271928, 0x66422e, 0xa5733a, 0xdaaa53, 0xffdc80, 0xffefae],
  copper: [0x251725, 0x5b322e, 0x925048, 0xb87655, 0xe5a96f, 0xffd792],
  scarlet: [0x27131e, 0x56242a, 0x8d3537, 0xba5448, 0xe3795b, 0xffaa78],
  blue: [0x16152c, 0x222c60, 0x2d4490, 0x3b69bb, 0x6a9ad9, 0xb8d8ed],
  moss: [0x11171c, 0x24342c, 0x415136, 0x687643, 0x91a457, 0xbcd788],
  violet: [0x191322, 0x331f47, 0x522e64, 0x7f497e, 0xaa6ca1, 0xd29aca],
  shadow: [0x100e17, 0x252030, 0x3d3349, 0x55465e, 0x78677f, 0xa88ea4],
  bone: [0x201722, 0x524244, 0x826d60, 0xb49a79, 0xe0c79b, 0xffebc4],
});
const paletteStops = {
  steel: [37, 68, 105, 156, 204],
  iron: [38, 60, 91, 129, 180],
  leather: [33, 60, 89, 126, 168],
  linen: [36, 69, 111, 161, 210],
  ivory: [43, 79, 137, 185, 234],
  gold: [37, 82, 135, 181, 224],
  copper: [40, 75, 112, 150, 185],
  scarlet: [32, 54, 78, 107, 143],
  blue: [28, 51, 76, 106, 149],
  moss: [27, 49, 71, 97, 127],
  violet: [22, 38, 58, 86, 123],
  shadow: [16, 27, 42, 60, 89],
  bone: [37, 73, 114, 165, 213],
};
const knownTrim = new Set([0x785622, 0xceaa50, 0xf0d682, 0x7a5420, 0xb0812f, 0xdcb055, 0xf5dc8e, 0xb0802c, 0xe0b454, 0xfff0a8]);
const linenTrim = new Set([0x5e4124, 0x8f6a3c, 0xc09a5e]);
const reds = new Set([0x2a0e0c, 0x5a1c17, 0x83302a, 0xa8473a, 0xc96a52, 0x2c0c14, 0x4c121c, 0x7a1e2a, 0x3c120e]);

function material(id, r, g, b, color) {
  if (knownTrim.has(color) || (id.startsWith('linen-') && linenTrim.has(color))) return 'gold';
  if (reds.has(color)) return 'scarlet';
  if (id.startsWith('consecrated-')) {
    if (b >= r + 37 && b >= g + 29) return 'blue';
    return r > b + 18 ? 'leather' : 'steel';
  }
  if (id === 'ancient-tusk-helm') {
    if (r - b < 15) return 'iron';
    return (g * 1.20 >= r && g - b <= 48) || r >= 224 ? 'bone' : 'copper';
  }
  if (id.startsWith('battle-')) return r > b + 16 ? 'copper' : 'iron';
  if (id.startsWith('iron-') || id.startsWith('chainmail-')) return r > b + 17 ? 'leather' : 'steel';
  if (id.startsWith('arcane-')) return r > b + 12 ? 'leather' : 'violet';
  if (id.startsWith('devout-')) return r > g * 1.25 ? 'copper' : 'ivory';
  if (id.startsWith('shadow-')) {
    if (r > b + 16) return 'leather';
    if (r >= 160 && g >= 160) return 'steel';
    return b >= r + 19 ? 'violet' : 'shadow';
  }
  if (id.startsWith('scout-')) return g > r && g > b ? 'moss' : 'leather';
  if (id.startsWith('linen-')) return id.includes('sandals') && r > g * 1.23 ? 'leather' : 'linen';
  return 'leather';
}

function convert(source, id) {
  const [width, height] = execFileSync('magick', ['identify', '-format', '%w %h', source], { encoding: 'utf8' }).split(' ').map(Number);
  const raw = execFileSync('magick', [source, '-depth', '8', 'RGBA:-'], { maxBuffer: 10 * 1024 * 1024 });
  if (raw.length !== width * height * 4) throw new Error(`Canvas inválido: ${source}`);
  const data = Buffer.from(raw);
  let changed = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const [r, g, b] = [raw[i], raw[i + 1], raw[i + 2]];
    const from = (r << 16) | (g << 8) | b;
    const type = material(id, r, g, b, from);
    const luma = (54 * r + 183 * g + 19 * b) / 256;
    const step = paletteStops[type].filter((stop) => luma >= stop).length;
    const to = ramps[type][step];
    if (to !== from) changed++;
    data.writeUIntBE(to, i, 3);
  }
  if (changed === 0 || !raw.every((value, i) => i % 4 !== 3 || data[i] === value)) throw new Error(`Máscara alterada ou peça sem redesenho: ${source}`);
  return { width, height, data };
}

function u32(n) {
  const out = Buffer.alloc(4);
  out.writeUInt32BE(n >>> 0);
  return out;
}

function chunk(name, data) {
  const bytes = Buffer.concat([Buffer.from(name), data]);
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return Buffer.concat([u32(data.length), bytes, u32(~crc)]);
}

function writePng(path, { width, height, data }) {
  const rows = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) data.copy(rows, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  writeFileSync(path, Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(width), u32(height), Buffer.from([8, 6, 0, 0, 0])])),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]));
}

function trim({ width, height, data }) {
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!data[(y * width + x) * 4 + 3]) continue;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const w = maxX - minX + 3, h = maxY - minY + 3;
  if (w < 3 || h < 3) throw new Error('Ícone de armadura sem pixels visíveis.');
  const out = Buffer.alloc(w * h * 4);
  for (let y = minY; y <= maxY; y++) data.copy(out, ((y - minY + 1) * w + 1) * 4, (y * width + minX) * 4, (y * width + maxX + 1) * 4);
  return { width: w, height: h, data: out };
}

function trousersIcon() {
  // A túnica cobre a maior parte da calça no corpo; a camada só desenha
  // os punhos. No inventário, complete a peça com a mesma rampa de linho.
  const pixels = [
    '..................',
    '..11111111111111..',
    '..1255554444321..',
    '..1244444333221..',
    '..1344433333221..',
    '..1344332332321..',
    '..1344321232321..',
    '..134431.132321..',
    '..134321.132221..',
    '..133321.132321..',
    '..134321.132321..',
    '..134421.132321..',
    '..144421.133321..',
    '..123321.122221..',
    '..111111.111111..',
    '..................',
  ];
  const width = 18, height = pixels.length;
  const data = Buffer.alloc(width * height * 4);
  for (const [y, row] of pixels.entries()) for (const [x, digit] of [...row].entries()) {
    if (digit === '.') continue;
    const i = (y * width + x) * 4;
    data.writeUIntBE(ramps.linen[Number(digit) - 1], i, 3);
    data[i + 3] = 255;
  }
  return { width, height, data };
}

const armor = join(char, 'armor-v2');
const icons = join(char, 'armor-icons-v2');
const motion = join(combat, 'armor-motion-v2');
const pieces = new Map();
for (const dir of [armor, icons, motion]) mkdirSync(dir, { recursive: true });
for (const file of [...readdirSync(join(originalChar, 'armor')).filter((name) => name.endsWith('.png')), 'training-boots.png', 'training-boots-far.png']) {
  const stem = file.slice(0, -4);
  const id = stem.split('--')[0].replace(/-far$/, '');
  const source = join(originalChar, id === 'training-boots' ? '' : 'armor', file);
  const piece = convert(source, id);
  const target = join(armor, file);
  writePng(target, piece);
  pieces.set(stem, piece);
  if (!stem.endsWith('-far')) {
    const previous = pieces.get(`icon/${id}`);
    // A variante mais familiar no elenco fornece o ícone comum a todas as classes.
    const priority = stem.endsWith('--paladin') || stem.endsWith('--archer') || (stem.endsWith('--mage') && id.startsWith('arcane-'));
    if (!previous || priority) pieces.set(`icon/${id}`, trim(piece));
  }
}
pieces.set('icon/linen-trousers', trousersIcon());
for (const [name, icon] of pieces) if (name.startsWith('icon/')) writePng(join(icons, `${name.slice(5)}.png`), icon);
for (const file of readdirSync(join(originalCombat, 'armor-motion')).filter((name) => name.endsWith('.png'))) {
  const id = file.split('--')[0];
  writePng(join(motion, file), convert(join(originalCombat, 'armor-motion', file), id));
}

if (process.argv.includes('--sync-mage-rig')) {
  const rigPath = join(originalCombat, 'mage-rig.png');
  const atlas = readFileSync(join(combat, 'mage-rig.atlas'), 'utf8').split('\n').map((v) => v.trim());
  const dimensions = atlas.find((line) => line.startsWith('size:')).slice(5).split(',').map(Number);
  const [width, height] = dimensions;
  const raw = execFileSync('magick', [rigPath, '-depth', '8', 'RGBA:-']);
  const data = Buffer.from(raw);
  if (raw.length !== width * height * 4) throw new Error('Dimensões do atlas inesperadas.');
  const touched = new Set();
  const names = ['linen-hood', 'arcane-hat', 'devout-mitre', 'ancient-tusk-helm', 'linen-robe', 'arcane-robe', 'devout-vestments', 'linen-trousers', 'linen-sandals', 'linen-sandals-far', 'near-boot', 'far-boot'];
  const updates = names.map((name) => {
    const piece = pieces.get(`${name}--mage`) ?? pieces.get(({ 'near-boot': 'training-boots', 'far-boot': 'training-boots-far' })[name] ?? name);
    if (!piece) throw new Error(`Peça sem textura: ${name}`);
    return [name, piece];
  });
  if (process.argv.includes('--include-body')) {
    const path = join(originalChar, 'body-v2', 'mage.png');
    const [w, h] = execFileSync('magick', ['identify', '-format', '%w %h', path], { encoding: 'utf8' }).split(' ').map(Number);
    updates.push(['body', { width: w, height: h, data: execFileSync('magick', [path, '-depth', '8', 'RGBA:-']) }]);
  }
  for (const [name, piece] of updates) {
    const bounds = atlas[atlas.indexOf(name) + 1];
    if (!bounds?.startsWith('bounds:')) throw new Error(`Região sem coordenadas: ${name}`);
    const [x, y, w, h] = bounds.slice(7).split(',').map(Number);
    if (w !== piece.width || h !== piece.height || x < 0 || y < 0 || x + w > width || y + h > height) throw new Error(`Encaixe incorreto no atlas: ${name}`);
    for (let row = 0; row < h; row++) {
      const from = row * w * 4, to = ((y + row) * width + x) * 4;
      piece.data.copy(data, to, from, from + w * 4);
      for (let col = 0; col < w; col++) touched.add(to / 4 + col);
      if (!data.subarray(to, to + w * 4).equals(piece.data.subarray(from, from + w * 4))) throw new Error(`Região diverge do PNG: ${name}`);
    }
  }
  if (!raw.every((value, i) => touched.has(i >> 2) || value === data[i])) throw new Error('Houve alteração fora das regiões.');
  writePng(rigPath, { width, height, data });
  console.log(`${updates.length} regiões sincronizadas; todos os pixels externos foram preservados.`);
}
