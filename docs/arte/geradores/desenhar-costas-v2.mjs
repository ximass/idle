/**
 * Vista de costas em 3/4 (afastando-se da câmera): as seis classes e os monstros.
 *
 * Toda a arte nasce aqui, pixel a pixel, com as paletas dos sprites frontais aprovados.
 * Os heróis se afastam para cima e para a direita; os monstros, para cima e para a esquerda
 * (a arte base de monstro olha para a esquerda). Saída determinística.
 *
 * Cada classe é um módulo em `costas/` que exporta `anchors`, `parts()` e `outfit`.
 *
 * Uso: node docs/arte/geradores/desenhar-costas-v2.mjs [classe | monsters | id do monstro]...
 * Sem argumentos, gera tudo. Com argumentos, só o que foi pedido.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { at, blank, stamp, write, read } from './costas/pixels.mjs';

const web = fileURLToPath(new URL('../../../apps/web/src/', import.meta.url));
const assets = join(web, 'assets');
const characters = join(assets, 'characters');
const layoutPath = join(web, 'content', 'hero-back-layout.json');

const heroes = { paladin: 'paladino', warrior: 'guerreiro', archer: 'arqueiro', mage: 'mago', rogue: 'ladino', cleric: 'clerigo' };
const creatures = join(assets, 'combat', 'creatures-v2');
const frames = JSON.parse(readFileSync(join(creatures, 'motion', 'frames.json'), 'utf8'));
const asked = process.argv.slice(2);
for (const name of asked) {
  if (!['wolf', 'monsters'].includes(name) && !Object.hasOwn(heroes, name) && !Object.hasOwn(frames, name)) {
    throw Error('Classe ou criatura desconhecida: ' + name);
  }
}
const wants = (name) => asked.length === 0 || asked.includes(name);

const ink = 0x211820ff;
/** Mesma rampa de cinco tons de `recortar-elenco-aprovado.mjs`. */
function material(source) {
  const colors = new Set();
  for (let i = 0; i < source.rgba.length; i += 4) if (source.rgba[i + 3] === 255) colors.add(source.rgba.readUInt32BE(i));
  const luma = (rgba) => (rgba >>> 24) * .27 + ((rgba >>> 16) & 255) * .62 + ((rgba >>> 8) & 255) * .11;
  const sorted = [...colors].sort((a, b) => luma(a) - luma(b));
  return [.04, .27, .51, .74, .94].map((fraction) => sorted[Math.round((sorted.length - 1) * fraction)] ?? ink);
}

const legs = ['leg-far', 'leg-near'];

/** Desenha o corpo e as peças de uma classe e devolve as âncoras. */
function hero(id, { parts, anchors, outfit }) {
  const body = blank(), lower = blank(), upper = blank();
  /** Nome da peça visível em cada pixel, usado para vestir o equipamento. */
  const owner = new Array(64 * 64).fill(null);
  /** Nome da perna em cada pixel da camada de baixo, inclusive sob a capa. */
  const legOwner = new Array(64 * 64).fill(null);
  const drawn = parts();
  for (const part of drawn) {
    stamp(part.layer === 'lower' ? lower : upper, part.image);
    if (part.layer !== 'lower') continue;
    for (let i = 0; i < legOwner.length; i++) if (part.image.rgba[i * 4 + 3]) legOwner[i] = part.name;
  }
  // As pernas são sempre pintadas primeiro: a capa cobre o que passa por baixo dela.
  for (const layer of ['lower', 'upper']) for (const part of drawn) {
    if (part.layer !== layer) continue;
    stamp(body, part.image);
    for (let i = 0; i < owner.length; i++) if (part.image.rgba[i * 4 + 3]) owner[i] = part.name;
  }
  write(join(characters, 'hero-back', `${id}.png`), body);
  write(join(characters, 'hero-back', `${id}-upper.png`), upper);
  write(join(characters, 'hero-back', `${id}-lower.png`), lower);

  const [handX, handY] = anchors.hand;
  const fingers = blank(5, 5);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
    if ((x === 0 || x === 4) && (y === 0 || y === 4)) continue;
    const from = at(body, handX + x - 2, handY + y - 2);
    body.rgba.copy(fingers.rgba, at(fingers, x, y), from, from + 4);
  }
  write(join(characters, 'hero-back', `${id}-grip.png`), fingers);

  const wears = (slot, far, name, y) => {
    if (slot === 'head') return outfit.head.includes(name);
    if (slot === 'chest') return outfit.chest.includes(name);
    const boot = legs.indexOf(name);
    if (slot === 'feet') return boot === (far ? 0 : 1) && y >= anchors.feet[boot][1] - 4;
    // Calças: as pernas acima das botas.
    return boot >= 0 && y < anchors.feet[boot][1] - 2;
  };
  const fitted = (source, slot, far) => {
    const canvas = blank();
    const ramp = material(source);
    // Calças e botas só são desenhadas na caminhada, antes da capa: cobrem a perna inteira,
    // para o passo não descobrir um trecho sem a peça.
    const legged = slot === 'legs' || slot === 'feet';
    const worn = legged ? lower : body;
    const names = legged ? legOwner : owner;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const name = names[y * 64 + x];
      if (!wears(slot, far, name, y)) continue;
      // Os punhos ficam livres, como na vista frontal.
      if (Math.abs(x - handX) <= 3 && Math.abs(y - handY) <= 2) continue;
      const [r, g, b, a] = worn.rgba.subarray(at(worn, x, y), at(worn, x, y) + 4);
      if (!a) continue;
      const lum = r * .27 + g * .62 + b * .11;
      let tier = outfit.tiers.filter((limit) => lum >= limit).length;
      // O friso do corpo vira um friso escuro da peça, para o desenho não virar uma mancha lisa.
      if (tier > 2 && outfit.trim?.(r, g, b, name)) tier -= 2;
      canvas.rgba.writeUInt32BE(ramp[tier], at(canvas, x, y));
    }
    return canvas;
  };
  const split = (image) => {
    const top = blank(), bottom = blank();
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const i = at(image, x, y);
      image.rgba.copy((legs.includes(owner[y * 64 + x]) ? bottom : top).rgba, i, i, i + 4);
    }
    return { upper: top, lower: bottom };
  };

  const suffix = `--${id}.png`;
  for (const file of readdirSync(join(characters, 'gear-game')).filter((name) => name.endsWith(suffix)).sort()) {
    const item = file.slice(0, -suffix.length);
    const feet = /boots|greaves|sandals/.test(item);
    const slot = feet ? 'feet' : /helm|hood|hat|mitre|cap$|mask/.test(item) ? 'head' : /leggings|trousers/.test(item) ? 'legs' : 'chest';
    // As botas guardam a textura sem classe (`<item>.png`); o resto é `<item>--<classe>.png`.
    const image = fitted(read(join(characters, 'armor-v2', feet ? `${item}.png` : file)), slot, item.endsWith('-far'));
    write(join(characters, 'gear-back', file), image);
    if (slot !== 'chest') continue;
    for (const [part, half] of Object.entries(split(image))) write(join(characters, 'gear-back', `${item}--${id}-${part}.png`), half);
  }
  return anchors;
}

if (Object.keys(heroes).some(wants)) {
  const layout = asked.length && existsSync(layoutPath) ? JSON.parse(readFileSync(layoutPath, 'utf8')) : {};
  for (const [id, file] of Object.entries(heroes)) {
    const url = new URL(`./costas/${file}.mjs`, import.meta.url);
    if (wants(id) && existsSync(url)) layout[id] = hero(id, await import(url.href));
  }
  const rows = Object.keys(heroes).filter((id) => id in layout).map((id) => {
    const fields = Object.entries(layout[id]).map(([key, value]) => `"${key}": ${JSON.stringify(value).replaceAll(',', ', ')}`);
    return `  "${id}": { ${fields.join(', ')} }`;
  });
  writeFileSync(layoutPath, `{\n${rows.join(',\n')}\n}\n`);
}

const selected = Object.keys(frames).filter(id => wants('monsters') || wants(id) || (id === 'wild-wolf' && wants('wolf')));
if (selected.length) {
  const { wolfFrame } = await import('./costas/lobo.mjs');
  const { bear, boar, spider } = await import('./costas/feras.mjs');
  const { humanoid } = await import('./costas/humanoides.mjs');
  const { wisp, banshee } = await import('./costas/espiritos.mjs');
  const { oak } = await import('./costas/guardiao.mjs');
  const frameCount = 9; // Repouso e oito passos.
  const motion = join(creatures, 'motion-back');
  const draw = {
    'wild-wolf': (_, size, frame) => wolfFrame(frame),
    'wild-boar': boar, 'bristleback-boar': boar, 'ancient-tusk': boar, 'forest-bear': bear,
    'giant-spider': spider, 'veiled-weaver': spider,
    'bandit-lurker': humanoid, 'outlaw-captain': humanoid, 'bone-warden': humanoid,
    'wandering-wisp': (_, size, frame) => wisp(size, frame),
    'grieving-banshee': (_, size, frame) => banshee(size, frame),
    'hollow-oak-guardian': (_, size, frame, front) => oak(size, frame, front),
  };
  for (const id of selected) {
    const size = frames[id];
    const front = id === 'hollow-oak-guardian' ? read(join(creatures, id + '.png')) : null;
    const sheet = blank(size.frameWidth * frameCount, size.frameHeight);
    for (let frame = 0; frame < frameCount; frame++) {
      stamp(sheet, draw[id](id, size, frame, front), frame * size.frameWidth, 0);
    }
    write(join(motion, id + '.png'), sheet);
  }
  writeFileSync(join(motion, 'frames.json'), JSON.stringify(frames, null, 2) + '\n');
}
