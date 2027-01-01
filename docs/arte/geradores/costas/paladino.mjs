/**
 * Paladino de costas, em 3/4, afastando-se para cima e para a direita.
 * Grade de 64 × 64 na mesma origem de `hero-game/paladin.png`.
 *
 * A meia-volta se lê assim: elmo e ombreira direita (próxima) maiores e à direita,
 * ombreira esquerda (distante) menor e meio coberta, capa e cruz fora do centro,
 * à esquerda, deixando aparecer a lateral direita do tronco.
 */
import { blank, grid, outline, plot } from './pixels.mjs';

/** Cores tiradas do corpo frontal aprovado. O contorno é o tom de tinta do jogo. */
const palette = {
  '#': 0x211820ff, k: 0x211820ff,
  1: 0x433850ff, 2: 0x4c4a74ff, 3: 0x595575ff, 4: 0x777c9aff, 6: 0xb3a7a0ff, 7: 0xe0d5d1ff,
  a: 0x0e1432ff, b: 0x1b2859ff, c: 0x193691ff, d: 0x324ca3ff, e: 0x305fe2ff, f: 0x4783f5ff,
  g: 0x574235ff, h: 0x9c6420ff, i: 0xd49736ff, j: 0xf7cd64ff, l: 0xf8df9eff,
};

export const anchors = {
  center: 32, hand: [46, 43], offHand: [18, 39], shoulder: [42, 33], back: [30, 34],
  feet: [[22, 58], [37, 59]], head: [30, 15, 14, 15], chest: [19, 28, 31, 19], legs: [18, 45, 27, 13],
};

function part(name, layer, draw) {
  const image = blank();
  draw(image);
  return { name, layer, image };
}
const art = (name, layer, x, y, rows) => part(name, layer, (image) => grid(image, x, y, rows, palette));

// Perna esquerda (distante): acaba um pixel acima da outra.
const legFar = art('leg-far', 'lower', 18, 45, [
  '..#4432#.',
  '..#4432#.',
  '..#4432#.',
  '..#6443#.',
  '..#6443#.',
  '..#6443#.',
  '..#6443#.',
  '.#ljjih#.',
  '.#76443#.',
  '.#76432#.',
  '..#6432#.',
  '..#jjih#.',
  '.#776443#',
  '#7766443#',
  '#6644322#',
  '.#######.',
]);

const legNear = art('leg-near', 'lower', 32, 45, [
  '..#43321#..',
  '..#44322#..',
  '..#44322#..',
  '..#66432#..',
  '..#66432#..',
  '..#66432#..',
  '..#66432#..',
  '..#ljjih#..',
  '..#776432#.',
  '..#766432#.',
  '..#76432#..',
  '..#jjiih##.',
  '..#7764432#',
  '.#777664432',
  '.#76644321#',
  '.#44332221#',
  '..########.',
]);

// Lateral direita: as placas do flanco que a meia-volta deixa ver.
const flank = art('flank', 'upper', 33, 32, [
  '#6666432#..',
  '#6666432#..',
  '#7766443#..',
  '#7766443#..',
  '#4433221#..',
  '#7776443#..',
  '#7664432#..',
  '#6644322#..',
  '#4433221#..',
  '#7664432#..',
  '#6443322#..',
  '#gggggg1#..',
  '#jljjjih#..',
  '#hhhhhhg#..',
]);
const fauld = art('fauld', 'upper', 33, 46, [
  '#7664432#.',
  '#4332221#.',
  '#76644321#',
  '#ijjiihhg#',
  '.########.',
]);

/** Interpola uma linha quebrada `[y, x]`. */
function line(points, y) {
  if (y <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [y1, x1] = points[i];
    const [y0, x0] = points[i - 1];
    if (y <= y1) return Math.round(x0 + (x1 - x0) * (y - y0) / (y1 - y0));
  }
  return points.at(-1)[1];
}

const capeLeft = [[30, 27], [33, 26], [36, 25], [41, 22], [45, 19], [49, 17], [52, 16]];
const capeRight = [[30, 37], [33, 37], [36, 36], [41, 34], [45, 35], [50, 37]];
/** Sulcos das dobras, de cima para baixo, concentrados à esquerda. */
const folds = [
  [[33, 26], [38, 24], [44, 22], [52, 20]],
  [[34, 31], [40, 29], [46, 26], [52, 25]],
  [[31, 34], [39, 32], [45, 32], [52, 32]],
];
/** Última linha de tecido por coluna: a ponta cai para trás, sem cobrir os pés. */
const hem = (x) => ({
  16: 47, 17: 48, 18: 49, 19: 49, 20: 49, 21: 48, 22: 48, 23: 48, 24: 48, 25: 49, 26: 49, 27: 50, 28: 50, 29: 49,
  30: 48, 31: 48, 32: 48, 33: 49, 34: 49, 35: 49, 36: 48,
})[x] ?? 47;

const cape = part('cape', 'upper', (image) => {
  for (let y = 30; y <= 52; y++) {
    const left = line(capeLeft, y), right = line(capeRight, y);
    for (let x = left; x <= right; x++) {
      if (y > hem(x)) continue;
      const grooves = folds.map((fold) => (y >= fold[0][0] ? line(fold, y) : null)).filter((g) => g !== null);
      let tone;
      if (grooves.includes(x)) tone = 'b';
      else {
        const before = Math.max(left - 1, ...grooves.filter((g) => g < x));
        const after = Math.min(right + 1, ...grooves.filter((g) => g > x));
        const lit = x - before, shade = after - x;
        if (after === right + 1) tone = lit <= 1 ? 'd' : shade <= 2 ? 'b' : 'c';
        else if (shade <= 1) tone = 'c';
        else if (lit <= 2) tone = before === left - 1 && lit === 1 ? 'f' : 'e';
        else tone = 'd';
        // A sombra cresce para a direita, longe da luz.
        if (x >= 30 && tone === 'e') tone = 'd';
        if (x >= 30 && tone === 'd' && shade <= 2) tone = 'c';
      }
      // Barra dourada de duas linhas acompanhando a ondulação.
      if (y === hem(x) - 1) tone = x < 23 ? 'j' : x < 31 ? 'i' : 'h';
      else if (y === hem(x)) tone = x < 23 ? 'i' : x < 31 ? 'h' : 'g';
      plot(image, x, y, palette[tone]);
    }
  }
  outline(image, palette['#']);
});

// Cruz do tabardo repetida nas costas, deslocada para o lado distante.
const emblem = art('emblem', 'upper', 24, 35, [
  '..lj..',
  '..ji..',
  'ljjiih',
  'hhjihh',
  '..ji..',
  '..ji..',
  '..ji..',
  '..ih..',
  '..hh..',
]);

const armLeft = art('arm-left', 'upper', 17, 34, [
  '..#443#.',
  '..#4432#',
  '.#ijj32#',
  '.#4432#.',
  '.#432#..',
  '#4322#..',
  '#43221#.',
  '#32211#.',
  '.####...',
]);

const armUpper = art('arm-upper', 'upper', 42, 37, [
  '#66432#.',
  '#64432#.',
  '.#4432#.',
  '.#ljih#.',
]);
const armRight = art('arm-right', 'upper', 41, 41, [
  '..#64432#.',
  '...#ijjih#',
  '...#443221',
  '...#432211',
  '...#322111',
  '....#####.',
]);

// Ombreira distante: menor, mais alta e com o lado de dentro sob a capa.
const pauldronLeft = art('pauldron-left', 'upper', 19, 29, [
  '...####..',
  '.##7766#.',
  '#7766643#',
  '#7664443#',
  '#j644443#',
  '.#ijjjjh#',
  '..##hh##.',
  '....##...',
]);

// Ombreira próxima: a maior peça da silhueta depois da capa.
const pauldronRight = art('pauldron-right', 'upper', 36, 27, [
  '....#####.....',
  '..##77766##...',
  '.#777766644#..',
  '.#7776664443#.',
  '#777666644433#',
  '#776666444433#',
  '#j66664443332#',
  '#ij6644433321#',
  '#hij444333jjh#',
  '.#hiijjjjiih#.',
  '..##hhhhh##...',
  '....#####.....',
]);

const gorget = art('gorget', 'upper', 27, 27, [
  '.###...........',
  '.#66##.........',
  '.#666644443322.',
  '#ljjjjiiiihhhg#',
  '.#66444333322#.',
  '..###322221##..',
  '.....######....',
]);

// Elmo: cúpula mais alta que larga, crista até a nuca e um pequeno guarda-nuca.
const helm = art('helm', 'upper', 30, 15, [
  '.....#####....',
  '...##776ji##..',
  '..#77766ji44#.',
  '.#777766ji443#',
  '.#777766ji433#',
  '#777666ji4133#',
  '#777666ji4132#',
  '#776664ji4132#',
  '#776644ji4132#',
  '#766444ih4122#',
  '#664444ih3121#',
  '#hiiiiiiiihhg#',
  '.#4433333222#.',
  '..#33222211#..',
  '...########...',
]);

// A pluma nasce no alto da crista e escorre pelo dorso do elmo, até a gola.
const plume = art('plume', 'upper', 23, 13, [
  '..........#####.....',
  '........##ffeed##...',
  '......##fffeeddcc#..',
  '.....#fffeedd####cj#',
  '....#ffeedd##...#jj#',
  '...#ffeedc##........',
  '..#ffeddc#..........',
  '..#feedc#...........',
  '.#ffedc#............',
  '.#feddc#............',
  '#ffedcb#............',
  '#feddc#.............',
  '#feddb#.............',
  '#eedcb#.............',
  '#edc##..............',
  '.#cb#...............',
  '.#b#................',
  '..#.................',
]);

/** Ordem de pintura, de trás para a frente. */
export function parts() {
  return [legFar, legNear, armLeft, pauldronLeft, flank, fauld, cape, emblem, armUpper, armRight, pauldronRight, gorget, helm, plume];
}

/** Peças que cada armadura veste, limites de luz dos cinco tons e o friso que escurece. */
export const outfit = {
  head: ['helm'],
  chest: ['gorget', 'pauldron-left', 'pauldron-right', 'flank', 'fauld', 'emblem', 'arm-upper'],
  tiers: [38, 69, 112, 167],
  trim: (r, g, b, name) => r > b * 1.5 && name !== 'emblem',
};
