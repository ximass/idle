/**
 * Mago de costas, em 3/4, afastando-se para cima e para a direita.
 * Grade de 64 × 64 na mesma origem de `hero-game/mage.png`.
 *
 * A meia-volta se lê assim: o chapéu é visto um pouco de cima, com a aba caindo para trás
 * (baixa à esquerda, alta à direita) e a ponta dobrada para a esquerda; a manga direita
 * (próxima) é maior e mais baixa; a costura das costas fica à esquerda do centro e deixa
 * aparecer o flanco direito da túnica.
 */
import { blank, grid, outline, plot, poly, get } from './pixels.mjs';

/** Cores tiradas do corpo frontal aprovado. O contorno é o tom de tinta mais escuro dele. */
const palette = {
  '#': 0x040306ff, k: 0x0f0a14ff, C: 0x211820ff,
  // Roxo da túnica, da sombra para a luz.
  i: 0x1a1225ff, f: 0x2d1a2eff, d: 0x382432ff, g: 0x542f49ff, a: 0x66324dff, b: 0x69334fff, z: 0x674956ff,
  // Faixa azulada do chapéu.
  s: 0x363259ff, m: 0x433c65ff,
  // Friso laranja.
  q: 0x9c5b34ff, j: 0xca792fff, o: 0xda8934ff, O: 0xe49236ff, A: 0xf1a339ff,
  // Cabelo, barba e sapatos.
  x: 0x2b1a19ff, p: 0x5e3532ff, w: 0x754639ff, l: 0x8b5444ff, e: 0x4d2c33ff,
  // Pele.
  D: 0xa0694eff, r: 0xad694bff, t: 0xe29a5dff, E: 0xf3bc81ff,
};

export const anchors = {
  center: 33, hand: [19, 40], offHand: [45, 45], shoulder: [25, 33], back: [31, 34],
  feet: [[27, 58], [37, 59]], head: [23, 13, 22, 16], chest: [23, 29, 20, 15], legs: [23, 45, 19, 12],
};

function part(name, layer, draw) {
  const image = blank();
  draw(image);
  return { name, layer, image };
}
const art = (name, layer, x, y, rows) => part(name, layer, (image) => grid(image, x, y, rows, palette));

// Perna esquerda (distante): acaba um pixel acima da outra. A canela fica quase toda sob a túnica.
const legFar = art('leg-far', 'lower', 22, 45, [
  '..#ddf#.',
  '..#ddf#.',
  '..#ddf#.',
  '..#ddf#.',
  '..#ddf#.',
  '..#ddf#.',
  '..#ddf#.',
  '..#ddf#.',
  '..#ddf#.',
  '..#ddf#.',
  '..#ddf#.',
  '.#Dllwp#',
  '.#llwwp#',
  '.#lwwpp#',
  '..#####.',
]);

const legNear = art('leg-near', 'lower', 33, 45, [
  '..#ddf#...',
  '..#ddf#...',
  '..#ddf#...',
  '..#ddf#...',
  '..#ddf#...',
  '..#ddf#...',
  '..#ddf#...',
  '..#ddf#...',
  '..#ddf#...',
  '..#ddf#...',
  '..#ddf#...',
  '..#ddf##..',
  '.#Dlllwp#.',
  '.#llwwwpp#',
  '.#lwwpppx#',
  '..#######.',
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

const skirtLeft = [[40, 26], [44, 25], [48, 24], [51, 23], [54, 22]];
const skirtRight = [[40, 40], [44, 40], [48, 41], [51, 42], [54, 43]];
/** Dobras verticais: sulco escuro com a crista iluminada logo à direita. */
const folds = [
  [[44, 27], [49, 26], [55, 25]],
  [[45, 34], [49, 34], [55, 33]],
  [[44, 38], [49, 39], [55, 40]],
];
/** Última linha de tecido por coluna: a barra ondula e desce do lado próximo. */
const hem = (x) => (x <= 24 ? 52 : x <= 26 ? 53 : x <= 29 ? 52 : x <= 32 ? 53 : x <= 34 ? 52 : x <= 39 ? 53 : x <= 41 ? 54 : 53);
/** Costura das costas, deslocada para o lado distante. */
const seam = [[44, 30], [48, 30], [49, 29], [54, 29]];

const skirt = part('skirt', 'upper', (image) => {
  for (let y = 41; y <= 54; y++) {
    const left = line(skirtLeft, y), right = line(skirtRight, y);
    for (let x = left; x <= right; x++) {
      if (y > hem(x)) continue;
      const grooves = folds.map((fold) => (y >= fold[0][0] ? line(fold, y) : null));
      let tone = x <= left + 1 ? 'a' : x <= 31 ? 'g' : 'd';
      // Flanco direito, na sombra.
      if (x >= right - 1) tone = 'f';
      for (const groove of grooves) {
        if (groove === null) continue;
        if (x === groove) tone = x >= 37 ? 'i' : 'f';
        else if (x === groove + 1) tone = x < 30 ? 'b' : 'g';
        else if (x === groove + 2 && x < 37) tone = x < 30 ? 'a' : 'g';
        else if (x === groove - 1 && y >= 48) tone = x < 30 ? 'd' : 'f';
      }
      if (y >= 46 && y <= 49 && (x === line(folds[1], y) + 1 || x === line(folds[2], y) + 1)) tone = 'b';
      if (y >= 44 && x === line(seam, y)) tone = 'j';
      else if (y >= 44 && x === line(seam, y) - 1) tone = 'f';
      // Barra laranja de duas linhas acompanhando a ondulação.
      if (y === hem(x) - 1) tone = x < 27 ? 'A' : x < 36 ? 'O' : 'j';
      else if (y === hem(x)) tone = x < 27 ? 'o' : x < 36 ? 'j' : 'q';
      // Como na frente, a barra não é uma faixa contínua: as dobras a interrompem.
      if (y >= hem(x) - 1 && (grooves.includes(x) || x === grooves[1] + 1)) tone = 'f';
      plot(image, x, y, palette[tone]);
    }
  }
  outline(image, palette['#']);
});

// Cinto: aperta a túnica e separa o tronco da saia.
const belt = art('belt', 'upper', 25, 40, [
  '.fffffffffffff.',
  '#OOOOOOOooojjjq#',
  '#qqjjjqqqqwwwp#',
  '.##############',
]);

const torso = art('torso', 'upper', 25, 32, [
  '#aaaaggggggddff#',
  '#aaaaggfggggdff#',
  '#aagggdfggggdff#',
  '#aagggdfbggddff#',
  '.#agggdfbgddfff#',
  '.#aggdfbggddff#.',
  '.#aggdfbgdddff#.',
  '.#agddfagddfff#.',
]);

// Manga esquerda (distante): antebraço afastado do corpo, boca larga caindo atrás do punho.
const sleeveFar = art('sleeve-far', 'upper', 19, 32, [
  '....###...',
  '...#aag#..',
  '..#aaagd#.',
  '..#abggd#.',
  '.#abbggd#.',
  '.#abaggf#.',
  '.#baagdf#.',
  '.#aaggdf#.',
  '.#aaggdf#.',
  '.#AOggdf#.',
  '..#jOgdf#.',
  '..#dqOOf#.',
  '...#dqjf#.',
  '....####..',
]);

const handFar = art('hand-far', 'upper', 17, 38, [
  '.CCC.',
  'CEEtC',
  'CEtrC',
  'CtrDC',
  '.CCC.',
]);

// Manga direita (próxima): a maior, abre em sino sobre o punho.
const sleeveNear = art('sleeve-near', 'upper', 39, 33, [
  '#aag#......',
  '#aaggd#....',
  '.#abgdd#...',
  '.#abbgdd#..',
  '.#abggdd#..',
  '..#abggdf#.',
  '..#aaggdf#.',
  '..#aaggddf#',
  '..#aaggddf#',
  '..#jqOOOOj#',
  '...##qjjq#.',
  '.....####..',
]);

const handNear = art('hand-near', 'upper', 43, 43, [
  '.CCC.',
  'CEtrC',
  'CtrDC',
  '.CCC.',
]);

/** Preenche um polígono e sombreia da esquerda (luz) para a direita, com friso na borda de baixo. */
function mantlePart(image) {
  const shape = blank();
  poly(shape, [[28, 28], [38, 28], [42, 30], [45, 33], [47, 36], [43, 36], [39, 37], [35, 39], [31, 40], [28, 38], [25, 36], [22, 34], [24, 30]], 0xffffffff);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    if (!get(shape, x, y)) continue;
    const below = !get(shape, x, y + 1), second = !get(shape, x, y + 2);
    let tone = x + (y - 30) * .5 < 29 ? 'a' : x < 37 ? 'g' : 'd';
    // Brilho no ombro próximo e no alto do ombro distante.
    if ((x >= 41 && x <= 42 && y >= 32 && y <= 33) || (x >= 26 && x <= 27 && y >= 31 && y <= 32)) tone = 'b';
    // Vinco das costas e dobra do ombro próximo.
    if (x === 31 && y >= 33) tone = 'd';
    if (x === 32 && y >= 33) tone = y <= 36 ? 'b' : 'a';
    if (x === 39 && y >= 33) tone = 'f';
    // Sombra projetada pela aba do chapéu.
    if (y <= 30 && x >= 27 && x <= 39) tone = 'f';
    if (below) tone = x < 29 ? 'o' : x < 39 ? 'j' : 'q';
    else if (second) tone = x < 29 ? 'A' : x < 39 ? 'O' : 'j';
    plot(image, x, y, palette[tone]);
  }
  outline(image, palette['#']);
}
const mantle = part('mantle', 'upper', mantlePart);

// Nuca: só três linhas de cabelo sob a aba e, na borda direita, uma fresta de bochecha.
const head = art('head', 'upper', 28, 26, [
  '.#########.',
  '#pxxpxxpxx#',
  '#lwpwwpxpt#',
  '#lwpwpxwxw#',
  '.#########.',
]);

// Gola alta do manto: passa por cima do cabelo, com as pontas erguidas.
const collar = art('collar', 'upper', 27, 28, [
  '.#...........#.',
  '#O#.........#j#',
  '#aOOOOOOOOOOjd#',
  '#abbaaaaggggdd#',
  '.#aaggggggggd#.',
  '..###########..',
]);

// Duas mechas soltas do lado esquerdo, sobre a gola.
const locks = art('locks', 'upper', 30, 29, [
  'lw',
  'wp',
  '.p',
]);

// Chapéu: copa dobrada para a esquerda, faixa azul e aba larga vista um pouco de cima.
const hat = art('hat', 'upper', 17, 10, [
  '..........######.............',
  '........##bbaagg#............',
  '......##bzzbaaggdd#..........',
  '.....#bzzbbaaaagggdf#........',
  '....#bzbaaaffaaaggdff#.......',
  '...#bbaaff###bzaaggdff#......',
  '..#baff##..#bbzaaggddff#.....',
  '..###......#bbaaggfggff#.....',
  '..........#bbaaaaggfggff###..',
  '......####mmmmmmsssssss#OOj#.',
  '....##OOa#mmmmmmsssssss#dgOj#',
  '...#Obbaaa#OOOOOOoooj#gggOj#.',
  '..#Obbaaaaaffffffffffgggdjq#.',
  '..#AObaaaaaaaaaggggggddOj#...',
  '...##OOAaaaaaaggggggOOj##....',
  '.....###OOOOOOOOooojj##......',
  '........#############........',
]);

/** Ordem de pintura, de trás para a frente. */
export function parts() {
  return [legFar, legNear, torso, skirt, belt, sleeveFar, handFar, sleeveNear, handNear, mantle, head, collar, locks, hat];
}

/** Peças que cada armadura veste, limites de luz dos cinco tons e o friso que escurece. */
export const outfit = {
  head: ['hat'],
  chest: ['collar', 'mantle', 'torso', 'skirt', 'belt', 'sleeve-far', 'sleeve-near'],
  // O segundo tom intermediário fica só para o friso: em mantos de poucas cores ele é o dourado.
  // A luz cheia pega só as pinceladas `b`/`z`, para mantos claros não virarem uma mancha.
  tiers: [38, 68, 68, 100],
  trim: (r, _g, b) => r > b * 1.8,
};
