/**
 * Guerreiro de costas, em 3/4, afastando-se para cima e para a direita.
 * Grade de 64 × 64 na mesma origem de `hero-game/warrior.png`.
 *
 * A meia-volta se lê assim: cabeleira solta caindo pela nuca (sem rosto, só uma nesga de barba à direita),
 * ombreira próxima enorme e baixa, a distante menor, correia e trapo de capa deslocados para a esquerda,
 * deixando aparecer o flanco direito. Base larga, com as duas pernas à mostra.
 */
import { blank, grid, outline, plot } from './pixels.mjs';

/** Só cores do corpo frontal aprovado. `#` é o tom de tinta mais escuro dele. */
const palette = {
  '#': 0x070608ff,
  a: 0x151014ff, b: 0x211820ff, c: 0x2c181aff, d: 0x1f1c24ff, e: 0x2d1d23ff, f: 0x302a33ff, g: 0x372830ff,
  i: 0x503837ff, j: 0x443d48ff, k: 0x6e3129ff, l: 0x60434aff, m: 0x554c56ff, n: 0x734534ff, o: 0x8f3a2fff,
  p: 0xa03f33ff, q: 0x885b5aff, s: 0x65565aff, u: 0x74676dff, v: 0xa67a64ff, w: 0xbb8070ff,
};

export const anchors = {
  center: 33, hand: [18, 40], offHand: [47, 42], shoulder: [42, 32], back: [30, 33],
  feet: [[25, 58], [40, 59]], head: [27, 14, 14, 13], chest: [22, 28, 25, 18], legs: [21, 45, 25, 12],
};

/** Cada peça é desenhada sem contorno; a tinta de um pixel entra por fora. */
function art(name, layer, x, y, rows) {
  const image = blank();
  grid(image, x, y, rows, palette);
  outline(image, palette['#']);
  // As pernas começam na linha 45: acima dela é o quadril, coberto pelo tronco.
  if (layer === 'lower') image.rgba.fill(0, 0, 45 * 64 * 4);
  return { name, layer, image };
}

// Perna esquerda (distante): acaba um pixel acima da outra.
const legFar = art('leg-far', 'lower', 20, 45, [
  '....jeeccee',
  '....jeeccee',
  '....geecce.',
  '...jgeecce.',
  '...geeccee.',
  '..lggfeec..',
  '..gffeece..',
  '..eecceea..',
  '...gfeece..',
  '...geecee..',
  '...feecee..',
  '...ccceee..',
  '..mmgeece..',
  '.mlgfeece..',
]);

const legNear = art('leg-near', 'lower', 33, 45, [
  'geeccee.....',
  'geecceed....',
  'ggeeccee....',
  '.ggeecce....',
  '.ggeeccee...',
  '..llggfec...',
  '..lggfeece..',
  '..eecceeaa..',
  '...lgfeece..',
  '...ggfeece..',
  '....gfecee..',
  '....gfeece..',
  '....cccceee.',
  '....mmgfeec.',
  '....mlggfeec',
]);

// Braço da arma (distante): braço sob a ombreira e antebraço aberto para fora do tronco.
const armFar = art('arm-far', 'upper', 21, 34, [
  '.lggfe',
  'llgfee',
  'lggfe.',
]);
const forearmFar = art('forearm-far', 'upper', 16, 37, [
  '.......',
  '.nvn.gg',
  'nvvniql',
  'vvniilg',
  'nniiglf',
  '.iic...',
]);

// Braço do escudo (próximo): mais grosso e mais baixo.
const armNear = art('arm-near', 'upper', 41, 35, [
  '.qlggf',
  '.llgfe',
  'qllgfe',
  '.ggfee',
]);
const forearmNear = art('forearm-near', 'upper', 42, 39, [
  '.wqlif.',
  '.qlige.',
  '..lige.',
  '..nvni.',
  '.nvvnic',
  '.vnniic',
  '..iicc.',
]);

// Couro e pele do tronco: espinha à esquerda do centro, flanco direito à mostra.
const torso = art('torso', 'upper', 24, 29, [
  '....iiggggffff....',
  '...liiggfggfffee..',
  '..liigfegiggffeee.',
  '.liiggfeiiggffeee.',
  '.iiggffegiggffeeed',
  '.igggfeeggggffeedd',
  '.gggffeaggggffeedd',
  '.ggffeeaggggffeedd',
  '..gffeeaggggffeed.',
  '..gfeeeagggfffeed.',
  '..ffeeeagggffeedd.',
  '..feeeaaggfffeedd.',
  '...eeeaaggffeedd..',
  '...eeeaafffeeddd..',
]);

// Correia atravessada, do ombro próximo ao quadril distante, e o cinto.
const strap = art('strap', 'upper', 31, 35, [
  '.........nv',
  '........vni',
  '.......wqn.',
  '......vqi..',
  '.....vni...',
  '....vqn....',
  '...vqi.....',
  '..vni......',
]);
const belt = art('belt', 'upper', 27, 42, [
  'iiiiiiiiivviigg',
  'ggggfffffnneeee',
]);

// Saiote de couro em tiras, abaixo do cinto.
const fauld = art('fauld', 'upper', 27, 45, [
  'lgf.lgf.lig.gfe',
  'lgf.lgf.lig.gfe',
  'ggf.ggf.ggf.fee',
  'fee.fee.gff.ee.',
  '.........ee....',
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

// Trapo de capa: preso sob a cabeleira no ombro distante, desce até o cinto e termina em farrapos.
const rag = { left: [[33, 23], [38, 22], [43, 21], [46, 19], [49, 17], [50, 17]], right: [[33, 25], [37, 27], [40, 29], [43, 31], [50, 31]] };
/** Um sulco só, enviesado: muitos vincos retos se confundiriam com a cabeleira. */
const folds = [[[37, 25], [41, 25], [44, 23], [47, 22], [50, 20]], [[43, 29], [46, 28], [50, 27]]];
/** As poucas quinas de dobra que pegam luz: o resto fica em vinho escuro. */
const lit = [
  [[39, 23], [40, 23], [41, 23]],
  [[44, 24], [45, 24], [45, 23], [46, 23]],
  [[46, 29], [47, 29], [47, 28]],
];
/** Última linha de pano por coluna: pontas desiguais e dois rasgos fundos. */
const hem = { 17: 49, 18: 50, 19: 48, 20: 49, 21: 50, 22: 45, 23: 44, 24: 48, 25: 50, 26: 49, 27: 47, 28: 44, 29: 48,
  30: 49, 31: 46 };

function cape() {
  const image = blank();
  for (let y = 33; y <= 50; y++) {
    const left = line(rag.left, y), right = line(rag.right, y);
    for (let x = left; x <= right; x++) {
      if (y > (hem[x] ?? 44)) continue;
      const grooves = folds.filter((fold) => y >= fold[0][0]).map((fold) => line(fold, y));
      let tone = 'k';
      if (grooves.includes(x)) tone = 'c';
      else if (grooves.includes(x + 1) || x >= right - 1 || y <= 35 || y >= (hem[x] ?? 44)) tone = 'e';
      plot(image, x, y, palette[tone]);
    }
  }
  for (const fold of lit) for (const [y, x] of fold) plot(image, x, y, palette.o);
  outline(image, palette['#']);
  return { name: 'cape', layer: 'upper', image };
}

// Ombreira distante: menor, meio coberta pela cabeleira.
const pauldronFar = art('pauldron-far', 'upper', 19, 28, [
  '....qqll.',
  '..qqlllgg',
  '.qqllllgg',
  'qqlllggge',
  'aaaaaaaaa',
  'qlllgggf.',
  '.iggffe..',
]);

// Ombreira próxima: a maior peça da silhueta, de aço gasto em duas lâminas.
const pauldronNear = art('pauldron-near', 'upper', 35, 27, [
  '....qqqll.....',
  '..wwqqlllg....',
  '.qwqqllllgg...',
  'qqqqllllgggf..',
  'qqqllllllggff.',
  'qqlllllllggfff',
  'aaaalllgggggff',
  'liiiaaaaagggff',
  '..qqllliaaaaae',
  '..lllgggggffee',
  '...iigggfffee.',
  '.....ffffee...',
]);

// Cabeleira solta e desgrenhada: uma massa só, com mechas que escapam à esquerda e pontas desiguais.
/** Trechos `[x0, x1]` de cada linha, a partir da 15. */
const locks = [
  [[31, 35]], [[29, 37]], [[29, 38]], [[27, 39]], [[28, 39]], [[26, 39]], [[28, 39]], [[27, 39]], [[25, 39]],
  [[27, 39]], [[26, 38]], [[24, 38]], [[26, 37]], [[25, 36]], [[25, 27], [29, 31], [33, 35]], [[25, 25], [30, 31]],
];
/** Sulcos entre as mechas, `[y, x]`, só abaixo do cocuruto: o elmo fica uma cúpula limpa. */
const partings = [
  [[24, 29], [27, 28], [30, 26]],
  [[25, 33], [27, 32], [30, 30]],
  [[24, 37], [27, 35], [30, 34]],
];
/** Brilho quebrado em diagonal; num tom que o elmo não distingue do fundo. */
const sheen = [
  [32, 19], [31, 20], [31, 21], [29, 22], [29, 23], [28, 24], [36, 21], [35, 22], [34, 23], [33, 24], [31, 27],
  [31, 28], [27, 27], [27, 28], [36, 26], [36, 27],
];
const [hair, mane] = (() => {
  const image = blank();
  locks.forEach((spans, row) => {
    const y = 15 + row;
    for (const [x0, x1] of spans) for (let x = x0; x <= x1; x++) {
      const gaps = partings.filter((p) => y >= p[0][0] && y <= p.at(-1)[0]).map((p) => line(p, y));
      let tone = 'g';
      // Sombra em crescente à direita e na nuca.
      if (y <= 25 ? Math.hypot(x - 31, (y - 18) * 1.3) >= 8 : x >= 35 || y >= 29) tone = 'e';
      if (gaps.includes(x)) tone = 'a';
      else if (gaps.includes(x + 1)) tone = 'c';
      plot(image, x, y, palette[tone]);
    }
  });
  // Abaixo da nuca, onde o elmo não chega, o brilho é mais forte.
  for (const [x, y] of sheen) plot(image, x, y, palette[y > 25 ? 'l' : 'i']);
  // Lume curto no alto à esquerda: reflexo no cabelo e brilho da cúpula sob o elmo.
  for (const [x, y] of [[30, 18], [31, 17]]) plot(image, x, y, palette.q);
  outline(image, palette['#']);
  // O elmo cobre o cocuruto; o que passa da nuca continua solto.
  // As mechas que escapam à esquerda ficam de fora, para o elmo sair sem espetos.
  return ['hair', 'mane'].map((name, half) => {
    const piece = blank();
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      if ((y <= 25 && x >= 27) !== (half === 0)) continue;
      const i = (y * 64 + x) * 4;
      image.rgba.copy(piece.rgba, i, i, i + 4);
    }
    return { name, layer: 'upper', image: piece };
  });
})();

// A nesga de orelha e barba da cabeça virada: peça própria, para o elmo não virar o rosto em metal.
const face = (() => {
  const image = blank();
  grid(image, 38, 20, ['.q#', 'qw#', 'qv#', 'nv#', '.n#', 'ei#', 'ce#', '##.'], palette);
  for (const [x, y] of [[37, 23], [37, 24]]) plot(image, x, y, palette['#']);
  return { name: 'face', layer: 'upper', image };
})();

/** Ordem de pintura, de trás para a frente. */
export function parts() {
  return [legFar, legNear, armFar, forearmFar, armNear, forearmNear, pauldronFar, torso, strap, belt, fauld, cape(), pauldronNear, mane, hair, face];
}

/** Peças que cada armadura veste e limites de luz dos cinco tons (couro e aço escuros). */
export const outfit = {
  head: ['hair'],
  chest: ['pauldron-far', 'pauldron-near', 'arm-far', 'arm-near', 'torso', 'strap', 'belt', 'fauld'],
  tiers: [22, 40, 63, 100],
};
