/**
 * Lobo selvagem de costas, em 3/4, afastando-se para cima e para a esquerda.
 * Quadro, chão e escala de `creatures-v2/motion/wild-wolf.png`: 120 × 65, patas na linha 63.
 * Montado em peças articuladas; 0 é o repouso e 1–8 o passo.
 */
import { blank, get, grid, outline, plot, stamp } from './pixels.mjs';

/** Paleta do lobo frontal. */
const palette = {
  '#': 0x211d28ff, a: 0x332c3bff, b: 0x4f4452ff, c: 0x6b5e67ff, d: 0x8e7c7bff, e: 0xaf9e8cff, f: 0xd9c3a4ff,
};
const color = (key) => palette[key];

/**
 * Cola uma peça com contorno próprio: forte contra o vazio e suave sobre o corpo,
 * onde só precisa separar dois volumes. `soft` nulo funde a peça ao que já existe.
 */
function paste(target, part, soft = 'a') {
  const edged = { ...part, rgba: Buffer.from(part.rgba) };
  outline(edged, color('#'));
  for (let y = 0; y < part.h; y++) for (let x = 0; x < part.w; x++) {
    const own = get(part, x, y) & 255;
    const ring = !own && (get(edged, x, y) & 255);
    if (own) plot(target, x, y, get(part, x, y));
    else if (ring) {
      if (!(get(target, x, y) & 255)) plot(target, x, y, color('#'));
      else if (soft) plot(target, x, y, color(soft));
    }
  }
}

/** União de cápsulas: `[x, y, raio]` em sequência. Devolve, por pixel, o lado iluminado. */
function limb(joints, tones) {
  const image = blank(120, 65);
  for (let y = 0; y < 65; y++) for (let x = 0; x < 120; x++) {
    let best = null;
    for (let i = 1; i < joints.length; i++) {
      const [ax, ay, ar] = joints[i - 1];
      const [bx, by, br] = joints[i];
      const dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const px = ax + dx * t, py = ay + dy * t, radius = ar + (br - ar) * t;
      const depth = radius - Math.hypot(x - px, y - py);
      if (depth >= 0 && (!best || depth > best.depth)) best = { depth, i, t, radius, ox: x - px, oy: y - py };
    }
    if (!best) continue;
    // A luz vem do alto à esquerda.
    const light = -(best.ox * .9 + best.oy * .45) / Math.max(1, best.radius);
    const [shadow, base, lit] = tones(best.i - 1 + best.t, y);
    plot(image, x, y, color(light > .32 ? lit : light < -.3 ? shadow : base));
  }
  return image;
}

/** Tufos de pelo: traços curtos que descem para a direita, no sentido da corrida. */
function tufts(image, list, key) {
  for (const [x, y, length = 3] of list) for (let i = 0; i < length; i++) {
    const px = x + i, py = y + Math.floor((i + 1) / 2);
    if (get(image, px, py) & 255) plot(image, px, py, color(key));
  }
}

const gait = [1, .5, 0, -.5, -1, -.5, 0, .5];
const raise = [0, 0, 0, 0, 0, 2, 4, 2];
/** Onde cada pata está no passo: `reach` > 0 é à frente (alto à esquerda). */
function step(frame, offset) {
  if (frame === 0) return { dx: 0, dy: 0, lift: 0 };
  const cycle = (frame - 1 + offset) % 8;
  const reach = gait[cycle];
  return { dx: Math.round(-reach * 4), dy: -Math.round(reach), lift: raise[cycle] };
}

/** Pata traseira em Z: joelho para a frente, jarrete claro para trás, na direção da câmera. */
function hindLeg(hip, paw, move, far) {
  const [hx, hy] = hip, [px, py] = paw;
  const x = px + move.dx, y = Math.min(61, py + move.dy - move.lift);
  const kneeX = Math.round(hx + (x - hx) * .3) - 1 - Math.round(move.lift / 3);
  const kneeY = Math.round(hy + (y - hy) * .2);
  const hockX = Math.round(hx + (x - hx) * .55) + 3;
  const hockY = Math.round(hy + (y - hy) * .62);
  const leg = limb([[hx, hy, 3.8], [kneeX, kneeY, 2.9], [hockX, hockY, 1.7], [x + 1, y - 3, 1.3], [x, y - 1, 1.3]],
    (along) => (along < 1.3 ? ['a', 'b', 'c'] : along < 2 ? (far ? ['b', 'c', 'd'] : ['c', 'd', 'e']) : ['c', 'd', 'e']));
  // Os dedos entram sem contorno próprio: ele é posto uma vez só, na perna inteira.
  stamp(leg, limb([[x, y, 1.2], [x - 2, y, 1.1]], () => ['d', 'e', 'f']));
  return leg;
}

/** Pata dianteira: mais distante, com a canela e os dedos claros. */
function frontLeg(shoulder, paw, move, far) {
  const [sx, sy] = shoulder, [px, py] = paw;
  const x = px + move.dx, y = Math.min(60, py + move.dy - move.lift);
  const elbowX = Math.round(sx + (x - sx) * .3) + 1 + Math.round(move.lift / 2);
  const elbowY = Math.round(sy + (y - sy) * .45);
  const leg = limb([[sx, sy, 3], [elbowX, elbowY, 1.8], [x + 1, y - 3, 1.3], [x, y - 1, 1.3]],
    (along) => (along < 1 ? ['a', 'b', 'b'] : far ? ['a', 'b', 'c'] : ['c', 'd', 'e']));
  stamp(leg, limb([[x, y, 1.1], [x - 2.2, y, 1]], () => (far ? ['b', 'c', 'd'] : ['c', 'e', 'f'])));
  return leg;
}

/** Peça desenhada à mão. `.` é vazio; `a`–`f` e `#` são a paleta do lobo frontal. */
function drawn(rows, x, y) {
  const image = blank(120, 65);
  grid(image, x, y, rows, palette);
  return image;
}

/**
 * Cabeça vista por trás, erguida: duas orelhas em ponta, a bochecha clara e o
 * focinho pontudo. A nuca, à direita, tem os tons da juba para uma emendar na outra.
 */
const headRows = [
  '..............#...',
  '.............#c#..',
  '...#........#cb#..',
  '...##......#ccaa#.',
  '...#c#.....#cbaa#.',
  '...#cc#...#cbbaa#.',
  '...#ccb###cbbaaa#.',
  '..#ccbbccccbbaaaa#',
  '..#cccbbbbbabbaaa#',
  '.#cccbbbbaabbbbaaa',
  '##dcbbbbbbbbbbbbaa',
  '#feddbbbbbbbbbbbaa',
  '##.#eedcbbbbbbbbaa',
  '...#deddcbbbbbbbb.',
  '....#ddccbcccbbb#.',
  '......#c#bbcbbb...',
  '........##bbbb....',
];

/**
 * Tronco em diagonal: ombros e juba ao fundo, no alto à esquerda, e o lombo descendo
 * para a garupa. A espinha escura corre pelo meio, com o flanco esquerdo na luz.
 */
const bodyRows = [
  '...........#.............................',
  '..........#a#...#........................',
  '......#..#aa#..#a#.......................',
  '.....#a#.#aaa##aa#..#....................',
  '....#aaa#aaaaaaaaa##a#...................',
  '...#baaaaaaaaaaaaaaaaa#..................',
  '..#bbbaaaaaaaaaaaaaaaaa##................',
  '.#bbbbbbaaaaaaaaaaaaabbbb##..............',
  '#cccbbbbbbaaaaaaaaaaabbbbbbb##...........',
  '#cddcccbbbbbaaaaaaaaaaabbbbbbb#..........',
  '#cdccccbbbbbbbaaaaaaaaaaabbbbbb##........',
  '#bccccccbbbbbbbbaaaaaaaaaaaabbbbb#.......',
  '#bbccccbbbbbbbbbbaaaaaaaaaaaaabbbbb#.....',
  '.#bbcccbbbbbbbbbbbbaaaaaaaaaaaaabbbb#....',
  '.#abbbbbbbbbbbbbbbbbaaaaaaaaaabbbbbb#....',
  '.#aabbbbbbbbbbbbbbbbbbaaaaaaabbbbbbb#....',
  '..#aabbbbbbbbbbbbbbbbbbaaaaabbbbbbbb#....',
  '..#aaabbbbbbbbbbbbbbbbbbaaaabbbbbbba#....',
  '...#aaabbbbbcbbbbbbbbbbbbaaaabbbbbaa#....',
  '....#aaaabcacbbbbbbbbbbbbbaaaaaaaaaa#....',
  '....#dacaa#abbbbbbbbbbbbbbaaaaaaaaa#.....',
  '.....##d#.##abbbbbbbbbbbbbaaaaaaaa#......',
  '.......#....#abbbbbbbbbbbaaaaaaaa#.......',
  '.............#abbbbbbbbbaaaa#####........',
  '..............#abbbbbbbaaaa#.............',
  '...............##abbbbaaaa#..............',
  '.................##aaaa##................',
  '...................####..................',
];

/** As duas ancas, em volumes próprios: a esquerda recebe a luz, a direita fica na sombra. */
const haunchLeft = [
  '....bbbb.....',
  '..bccddcbb...',
  '.bcdddccbbb..',
  '.cddccbbbbbb.',
  'bccccbbbbbbba',
  'bccbbbbbbbbaa',
  'bcbbbbbbbbaaa',
  'abbbbbbbbaaaa',
  'abbbbbbbaaaaa',
  '.abbbbbaaaaa.',
  '..aaaaaaaaa..',
  '....aaaaa....',
];
const haunchRight = [
  '...aaaaa....',
  '.aabcccbaa..',
  'abcddccbbaa.',
  'acdcccbbbba.',
  'acccbbbbbbaa',
  'abcbbbbbbbaa',
  'abbbbbbbbaaa',
  '.abbbbbbaaaa',
  '.abbbbbaaaa.',
  '..abbaaaaa..',
  '...aaaaaa...',
];

/** Traseiro entre as ancas, sob a raiz da cauda. */
const seatRows = [
  '.aaa.',
  'abbaa',
  'abbba',
  'abcba',
  'abcca',
  'abcba',
  '.abba',
  '.abaa',
  '..a..',
];

/**
 * Cauda em escova: sai do fim da garupa, para a direita e para baixo, engrossa e
 * afina até a ponta, com o pelo desfiado nas bordas como na vista frontal.
 */
const tailRows = [
  '..aaa..................',
  '.abbbaaaa..............',
  '.abccbbaa..............',
  '..acddcbbaaaaa.........',
  '..abcddccbbaa..........',
  '.aabccddcccbbaaaa......',
  '...abccddccccbbaa......',
  '..aaabccddcccbbbaaaa...',
  '.....aabbccdccccbbaa...',
  '....aaaaabbccccbbbaaaa.',
  '.......aaabbccccbbaa...',
  '......aaaaaabbccbbbaaaa',
  '..........aaaabbbbbaa..',
  '.........aaaaaaabbbaaa.',
  '.............aaaabbaa..',
  '............aaaaaabaaa.',
  '................a#aaa..',
  '..................#aa..',
  '....................aa.',
  '.....................a.',
  '.....................#.',
];
function tail(sway, bob) {
  const image = blank(120, 65);
  // A ponta balança, a raiz fica presa na garupa.
  for (const [index, row] of tailRows.entries()) grid(image, 71 + Math.round(sway * index / 9), 36 + bob + index, [row], palette);
  return image;
}

function torso(bob) {
  const image = drawn(bodyRows, 42, 24 + bob);
  // Juba eriçada na espinha.
  tufts(image, [[50, 31 + bob], [55, 33 + bob, 4], [61, 35 + bob], [65, 38 + bob, 4], [56, 29 + bob], [52, 35 + bob, 2]], '#');
  tufts(image, [[50, 40 + bob, 4], [56, 43 + bob, 4], [61, 46 + bob], [58, 48 + bob], [70, 34 + bob]], 'a');
  tufts(image, [[46, 34 + bob], [52, 38 + bob], [57, 36 + bob, 2], [63, 41 + bob, 2], [55, 44 + bob, 2], [72, 36 + bob, 2]], 'c');
  tufts(image, [[47, 36 + bob, 2], [58, 41 + bob, 2]], 'd');
  // Mechas que seguem o sentido do corpo quebram as áreas lisas do flanco.
  tufts(image, [[53, 38 + bob, 4], [59, 41 + bob, 4], [64, 39 + bob, 4], [67, 43 + bob, 3], [57, 45 + bob, 3]], 'a');
  tufts(image, [[55, 36 + bob, 3], [61, 39 + bob, 3], [52, 41 + bob, 3], [66, 41 + bob, 2]], 'c');
  // Franja clara do peito e do ventre, como no quadro frontal.
  tufts(image, [[46, 40 + bob, 3], [49, 43 + bob, 3], [52, 45 + bob, 3], [44, 37 + bob, 3]], 'd');
  tufts(image, [[47, 42 + bob, 2], [51, 45 + bob, 2]], 'e');
  return image;
}

/**
 * Inclinação do corpo: cada coluna desce à frente e sobe atrás da garupa. Vale para
 * o tronco, que assim sobe menos na diagonal sem redesenhar a silhueta.
 */
const lean = (x) => Math.round((66 - x) * .09);
function tilt(image) {
  const moved = blank(120, 65);
  for (let y = 0; y < 65; y++) for (let x = 0; x < 120; x++) if (get(image, x, y) & 255) plot(moved, x, y + lean(x), get(image, x, y));
  return moved;
}

/**
 * Cola a cabeça e o tronco como um volume só: onde o contorno de um cruzaria o
 * outro, fica o pelo que está por baixo, para a nuca emendar na juba sem costura.
 */
function join(headImage, bodyImage) {
  const image = blank(120, 65);
  stamp(image, headImage);
  for (let y = 0; y < 65; y++) for (let x = 0; x < 120; x++) {
    const pixel = get(bodyImage, x, y);
    if (!(pixel & 255)) continue;
    const below = get(image, x, y);
    if (x < 51 && pixel === color('#') && (below & 255) && below !== color('#')) continue;
    plot(image, x, y, pixel);
  }
  // Traços de contorno que sobraram dentro da nuca viram sombra de pelo.
  const inner = [];
  for (let y = 24; y < 46; y++) for (let x = 41; x < 53; x++) {
    if (get(image, x, y) !== color('#')) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => get(image, x + dx, y + dy) & 255)) inner.push([x, y]);
  }
  for (const [x, y] of inner) plot(image, x, y, color('b'));
  return image;
}

export function wolfFrame(frame) {
  const image = blank(120, 65);
  const cycle = frame === 0 ? 0 : (frame - 1) % 8;
  const bob = frame === 0 ? 0 : [0, 1, 0, 0, 0, 1, 0, 0][cycle];
  const sway = frame === 0 ? 0 : [0, 0, 1, 1, 0, 0, -1, -1][cycle];
  // Passo em quatro tempos, com os pares diagonais quase juntos.
  paste(image, frontLeg([59, 43 + bob], [52, 58], step(frame, 1), true));
  paste(image, frontLeg([49, 41 + bob], [42, 58], step(frame, 5), false));
  paste(image, hindLeg([64, 49 + bob], [59, 61], step(frame, 0), false));
  paste(image, hindLeg([79, 47 + bob], [81, 61], step(frame, 4), true));
  paste(image, join(drawn(headRows, 33, 23 + bob), tilt(torso(bob))), null);
  const near = drawn(haunchLeft, 58, 41 + bob);
  tufts(near, [[61, 46 + bob, 4], [65, 49 + bob, 3], [60, 49 + bob, 2]], 'a');
  tufts(near, [[63, 44 + bob, 3], [66, 46 + bob, 2]], 'c');
  paste(image, near, null);
  paste(image, drawn(haunchRight, 73, 39 + bob), null);
  paste(image, drawn(seatRows, 70, 42 + bob), 'a');
  paste(image, tail(sway, bob - 1), '#');
  return image;
}
