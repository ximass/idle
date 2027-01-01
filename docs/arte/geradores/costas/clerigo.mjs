/**
 * Clérigo de costas, em 3/4, afastando-se para cima e para a direita.
 * Grade de 64 × 64 na mesma origem de `hero-game/cleric.png`.
 *
 * A meia-volta se lê assim: ombro e manga direitos (próximos) maiores e mais baixos, manga
 * esquerda (distante) menor e meio coberta, costura do capuz, cruz e dobra central à
 * esquerda do centro. Na borda direita do capuz aparece o friso da abertura, sem rosto.
 * A veste é um manto macio e volumoso até os tornozelos, não uma capa.
 */
import { blank, grid, outline, plot } from './pixels.mjs';

/** Somente cores do corpo frontal aprovado. O contorno é o tom de tinta mais escuro dele. */
const palette = {
  '#': 0x090302ff, d: 0x211820ff,
  // Pano marfim, do claro ao escuro.
  1: 0xf7e8ceff, 2: 0xefddc4ff, 3: 0xecd8b4ff, 4: 0xcab093ff, 5: 0xb69e88ff, 6: 0xa98c71ff, 7: 0x8f7866ff, 8: 0x705b4dff,
  // Ouro.
  y: 0xedc671ff, u: 0xdca95bff, s: 0xd49e2bff, r: 0xcd962cff, p: 0xb88524ff, k: 0x996822ff,
  // Couro, corda e sapatos.
  e: 0x2a1711ff, f: 0x39261cff, g: 0x4d2c17ff, h: 0x573625ff, i: 0x694927ff,
  // Pele das mãos.
  n: 0xa27547ff, w: 0xe6bc82ff,
};

export const anchors = {
  center: 33, hand: [19, 42], offHand: [44, 43], shoulder: [39, 33], back: [31, 32],
  feet: [[25, 58], [38, 59]], head: [23, 15, 18, 16], chest: [21, 28, 23, 15], legs: [22, 44, 21, 13],
};

function part(name, layer, draw) {
  const image = blank();
  draw(image);
  return { name, layer, image };
}
const art = (name, layer, x, y, rows) => part(name, layer, (image) => grid(image, x, y, rows, palette));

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
/** Coluna da dobra na linha, ou `null` acima de onde ela nasce. */
const groove = (fold, y) => (y >= fold[0][0] && y <= fold.at(-1)[0] ? line(fold, y) : null);

// Tornozelos sob a saia; dos sapatos, três tons de couro, para as botas calçadas não virarem um borrão.
// O pé distante acaba um pixel acima.
const ankle = Array(10).fill('.#ffee#');
const legFar = art('leg-far', 'lower', 22, 45, [
  ...ankle,
  '.#ihgf#',
  '.#niih#',
  '#nniihf#',
  '#iihhgf#',
  '########',
]);
const legNear = art('leg-near', 'lower', 34, 45, [
  ...ankle,
  '.#ihgf#',
  '.#niih#',
  '.#niihh#',
  '#nniihhf#',
  '#iihhggf#',
  '#########',
]);

// Manga distante: sino menor, meio escondida atrás do tronco, com o punho dourado.
const sleeveFar = art('sleeve-far', 'upper', 17, 31, [
  '........###',
  '......##233#',
  '.....#22g44#',
  '....#123h45#',
  '...#122h455#',
  '..#1223g455#',
  '.#12233g455#',
  '.#yu123g4556#',
  '.#kpyu13g456#',
  '..##kpyu4g56#',
  '....##kp5h68#',
  '......#46g78#',
  '.......#6788#',
  '........####',
]);
const handFar = art('hand-far', 'upper', 17, 40, [
  '.dddd.',
  'dwwnnd',
  'dwnnnd',
  'dnnnhd',
  '.dddd.',
]);

// Tronco: o pouco de costas que sobra entre o manto dos ombros e o cinto.
const torso = art('torso', 'upper', 23, 34, [
  '#1122333344445566#',
  '#1123333344455566#',
  '#1123343333445566#',
  '#5555556666666778#',
  '#888877777788888h#',
  '#33g2233h34456h77#',
  '#22g3344g34456g77#',
  '#2233443334455667#',
]);

/** Barra ondulada da saia: os tornozelos quase não aparecem. */
const hem = (x) => (x <= 23 ? 54 : x <= 29 ? 55 : x <= 31 ? 54 : x <= 39 ? 55 : 54);
const skirtLeft = [[42, 24], [48, 23], [55, 22]];
const skirtRight = [[42, 40], [48, 41], [55, 41]];
const hemTone = (x, y) => (y === hem(x) - 1 ? (x < 27 ? 'y' : x < 36 ? 'u' : 's') : x < 27 ? 's' : x < 36 ? 'p' : 'k');
/** Duas dobras longas, desigualmente espaçadas (a do lado distante é a funda), e uma curta. */
const deep = [[43, 29], [48, 28], [55, 26]];
const mid = [[44, 35], [49, 37], [55, 37]];
const short = [[50, 32], [55, 33]];

const skirt = part('skirt', 'upper', (image) => {
  for (let y = 42; y <= 55; y++) {
    const left = line(skirtLeft, y), right = line(skirtRight, y);
    for (let x = left; x <= right; x++) {
      if (y > hem(x)) continue;
      const a = groove(deep, y), b = groove(mid, y), c = groove(short, y);
      // Luz do alto à esquerda, escurecendo aos poucos para o flanco próximo.
      let tone = x - left <= 1 ? '2' : x < 33 ? '2' : x < 38 ? '3' : right - x <= 1 ? '6' : '4';
      if (a !== null) {
        if (x === a) tone = y < 46 ? 'i' : 'h';
        else if (x === a - 1) tone = y >= 50 ? 'i' : '6';
        else if (x === a - 2) tone = y >= 50 ? '6' : '4';
        else if (x === a + 1 || x === a + 2) tone = '1';
      }
      if (b !== null) {
        if (x === b) tone = y < 47 ? '6' : '8';
        else if (x === b - 1) tone = '5';
        else if (x === b + 1) tone = '2';
      }
      if (x === c) tone = '6';
      else if (c !== null && x === c + 1) tone = '1';
      // Sombra do cinto.
      if (y === 43 && x !== a) tone = tone < '4' ? '5' : '6';
      if (y >= hem(x) - 1) tone = hemTone(x, y);
      plot(image, x, y, palette[tone]);
    }
  }
  outline(image, palette['#']);
});

// Cinto de corda escura, com o nó e as pontas caídos no quadril próximo.
const belt = art('belt', 'upper', 24, 41, [
  'iiiiiihhhhhhhggg#',
  'hggggggggffffffe#',
  '############hi#',
  '............#hg#',
  '............#hf#',
  '............#iy#',
  '............#us#',
  '.............##',
]);

// Manga próxima: a maior massa depois da saia, friso no punho e o sino caído do lado de dentro.
const sleeveNear = art('sleeve-near', 'upper', 35, 32, [
  '.####',
  '#22345#',
  '#22g345#',
  '.#23h345#',
  '.#233h455#',
  '..#233g455#',
  '..#2234g456#',
  '..#2344yyuur#',
  '..#344yuukkp#',
  '..#3g57kkp##',
  '..#4g67##',
  '..#4g78#',
  '..#5h78#',
  '..#yyur#',
  '...#kk#',
  '....##',
]);
const handNear = art('hand-near', 'upper', 41, 40, [
  '.dddd.',
  'dwwnnd',
  'dwnnnd',
  'dwnnnd',
  'dnnnhd',
  '.dddd.',
]);

const mantleLeft = [[27, 28], [29, 25], [31, 23], [33, 22], [37, 21]];
const mantleRight = [[27, 37], [29, 39], [31, 41], [33, 42], [39, 42]];
/** Barra do manto: alta no ombro distante, caída no próximo e em bico nas costas. */
const mantleHem = (x) => ({
  21: 34, 22: 35, 23: 35, 24: 36, 25: 37, 26: 37, 27: 38, 28: 39, 29: 39, 30: 40, 31: 39, 32: 39, 33: 38, 34: 38,
  35: 37, 36: 37, 37: 37, 38: 37, 39: 37, 40: 37, 41: 36, 42: 36,
})[x] ?? 35;
/** Percorre o manto: `paint(x, y, barra)`. */
function eachMantle(paint) {
  for (let y = 27; y <= 40; y++) for (let x = line(mantleLeft, y); x <= line(mantleRight, y); x++) {
    const end = mantleHem(x);
    if (y <= end) paint(x, y, end);
  }
}

const mantle = part('mantle', 'upper', (image) => {
  eachMantle((x, y, end) => {
    let tone = x - line(mantleLeft, y) <= 2 ? '1' : x < 33 ? '2' : x < 37 ? '4' : x < 40 ? '2' : '4';
    if (y <= 29 && x >= 33) tone = '4';
    // Vinco que separa o ombro próximo das costas.
    const crease = Math.round(33 + (y - 30) * .5);
    if (y >= 30 && x === crease) tone = y >= 33 ? '8' : '6';
    else if (y >= 30 && x === crease - 1) tone = '5';
    else if (y >= 31 && x === crease + 1) tone = '1';
    // Sombra curta acima do friso.
    if (y === end - 2 && x >= 33 && tone >= '2' && tone <= '4') tone = '5';
    plot(image, x, y, palette[tone]);
  });
  outline(image, palette['#']);
});

/**
 * O ouro pintado que nenhuma veste recobre, para continuar legível em todas: a cruz (deslocada para o
 * lado distante), o friso do manto e a barra da saia.
 */
const gold = part('gold', 'upper', (image) => {
  eachMantle((x, y, end) => {
    if (y === end - 1) plot(image, x, y, palette[x < 26 ? 'y' : x < 36 ? 'u' : x < 40 ? 'y' : 's']);
    else if (y === end) plot(image, x, y, palette[x < 26 ? 's' : x < 36 ? 'p' : x < 40 ? 's' : 'k']);
  });
  grid(image, 26, 32, [
    '..yu..',
    'yyyuss',
    'ppyskk',
    '..us..',
    '..pk..',
  ], palette);
  for (let x = line(skirtLeft, 54); x <= line(skirtRight, 54); x++)
    for (const y of [hem(x) - 1, hem(x)]) plot(image, x, y, palette[hemTone(x, y)]);
});

/**
 * Contorno do capuz por linha: copa baixa e tombada para trás, canto em ponta no alto à esquerda, estreito
 * na altura dos olhos e abrindo até os ombros, onde o pano se acumula num rolo macio.
 */
const hoodSpan = {
  16: [30, 34], 17: [28, 36], 18: [27, 37], 19: [25, 38], 20: [25, 38], 21: [26, 38], 22: [27, 37], 23: [27, 37],
  24: [26, 38], 25: [26, 38], 26: [25, 39], 27: [24, 39], 28: [25, 39], 29: [27, 36], 30: [29, 32],
};
/** Duas dobras longas da copa até a nuca: a do lado distante e a larga, que atravessa em diagonal. */
const drapes = [
  [[18, 30], [20, 28], [22, 27], [24, 27]],
  [[18, 35], [20, 35], [22, 34], [24, 32], [26, 30], [28, 29]],
];
/** Friso estreito e interrompido que segue a abertura, na borda direita: coluna de dentro por linha. */
const trim = [[17, 31], [18, 33], [19, 34], [21, 35], [23, 34], [25, 34], [27, 35]];
const trimBreaks = [21, 25];
/** Vãos curtos e escuros sob o rolo; no resto, a borda de baixo é só sombra sobre o manto. */
const gaps = [27, 28, 35];

// Capuz marfim de pano caído: sem linha contínua sobre o manto, só a sombra do rolo.
const hood = part('hood', 'upper', (image) => {
  const filled = new Set();
  for (const [row, [left, right]] of Object.entries(hoodSpan)) {
    const y = Number(row);
    for (let x = left; x <= right; x++) {
      const [near, far] = drapes.map((fold) => groove(fold, y));
      // Luz do alto à esquerda: clara antes da primeira dobra, sombreada depois da segunda.
      let tone = near !== null && x < near ? '1' : far !== null && x > far ? '3' : y < 22 && x < 33 ? '1' : '2';
      if (x === near) tone = y < 21 ? '6' : y < 25 ? '7' : 'i';
      else if (near !== null && x === near + 1) tone = y < 23 ? '2' : '4';
      if (x === far) tone = y < 20 ? '6' : y < 23 ? '8' : 'i';
      else if (far !== null && x === far + 1) tone = '4';
      else if (far !== null && x === far - 1 && y >= 21) tone = '6';
      // Rolo sobre os ombros: um vinco que cede no meio e o pano claro logo abaixo.
      const sag = x <= 27 ? 25 : x <= 29 ? 26 : x <= 34 ? 27 : x <= 36 ? 26 : 25;
      // A dobra diagonal atravessa o rolo inteira, sem virar tracejado.
      if (x !== far && y === sag) tone = x < 33 ? '5' : '6';
      else if (x !== far && y === sag + 1) tone = x < 33 ? '1' : '2';
      const below = hoodSpan[y + 1];
      if (y >= 27 && (!below || x < below[0] || x > below[1])) tone = x < 31 ? '5' : '6';
      const rim = y >= trim[0][0] && y <= trim.at(-1)[0] ? line(trim, y) : null;
      if (rim !== null) {
        const broken = trimBreaks.includes(y);
        if (x === rim - 1) tone = '5';
        else if (x === rim) tone = broken ? '4' : y < 21 ? 'y' : y < 25 ? 'u' : 's';
        else if (x === rim + 1) tone = broken ? '6' : y < 21 ? 's' : y < 25 ? 'r' : 'k';
        // Abertura: no máximo dois pixels de sombra.
        else if (x > rim + 1) tone = y < 19 ? '4' : x === rim + 2 ? 'g' : x === rim + 3 ? 'e' : '6';
      }
      plot(image, x, y, palette[tone]);
      filled.add(y * 64 + x);
    }
  }
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    if (filled.has(y * 64 + x)) continue;
    if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => filled.has((y + dy) * 64 + x + dx))) continue;
    const onMantle = y >= 28 && x >= line(mantleLeft, y) && x <= line(mantleRight, y) && y <= mantleHem(x);
    plot(image, x, y, palette[!onMantle ? '#' : gaps.includes(x) ? 'g' : x < 31 ? '6' : '7']);
  }
});

/** Ordem de pintura, de trás para a frente. */
export function parts() {
  return [legFar, legNear, sleeveFar, handFar, torso, skirt, belt, sleeveNear, handNear, mantle, gold, hood];
}

/** Peças que cada armadura veste, limites de luz dos cinco tons e o friso que escurece. */
export const outfit = {
  head: ['hood'],
  chest: ['sleeve-far', 'torso', 'skirt', 'belt', 'sleeve-near', 'mantle'],
  tiers: [55, 115, 168, 212],
  trim: (r, _g, b) => r > b * 1.9,
};
