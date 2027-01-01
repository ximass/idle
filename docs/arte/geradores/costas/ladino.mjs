/**
 * Ladino de costas, em 3/4, afastando-se para cima e para a direita.
 * Grade de 64 × 64 na mesma origem de `hero-game/rogue.png`.
 *
 * A meia-volta se lê assim: braço e ombro direitos (próximos) maiores e mais baixos,
 * braço esquerdo (distante) menor, dobras do capuz e cruzamento das
 * correias fora do centro, à esquerda, deixando aparecer a lateral direita do tronco.
 */
import { blank, grid } from './pixels.mjs';

/** Cores tiradas do corpo frontal aprovado. O contorno é o tom de tinta mais escuro dele. */
const palette = {
  '#': 0x030204ff,
  // Capuz e gola: cinza-carvão.
  1: 0x181517ff, 2: 0x1d1c22ff, 3: 0x2f2c33ff, 4: 0x3e4048ff, 5: 0x4d474fff, 6: 0x756e76ff,
  // Couro e tecido marrom.
  a: 0x261b19ff, b: 0x32231dff, c: 0x382923ff, d: 0x4e332bff, e: 0x5a4136ff, f: 0x6e4936ff, g: 0x88563cff, h: 0x94664cff,
  m: 0x5a3b30ff, n: 0xad7a53ff,
  // Faixa vermelha escura.
  r: 0x35181aff, s: 0x452121ff, t: 0x6b3335ff, u: 0x863e41ff,
  // Metal da fivela.
  x: 0xa09fa1ff, y: 0xe1e0ddff, z: 0x6d5951ff,
};

export const anchors = {
  center: 33, hand: [19, 42], offHand: [46, 43], shoulder: [40, 32], back: [30, 34],
  feet: [[23, 58], [42, 59]], head: [27, 14, 16, 15], chest: [25, 31, 16, 13], legs: [21, 44, 26, 13],
};

function art(name, layer, x, y, rows) {
  const image = blank();
  grid(image, x, y, rows, palette);
  return { name, layer, image };
}

// Perna esquerda (distante): aberta para fora, calça folgada; acaba um pixel acima da outra.
const legFar = art('leg-far', 'lower', 19, 45, [
  '.....#ddcccbbb',
  '....#ddcccbbb#',
  '...#edddcccb#.',
  '..#eddcccbb#..',
  '..#ddccbbbb#..',
  '.#eddccbba#...',
  '.#ddaacbbb#...',
  '.#dddccaaa#...',
  '.#eddccbbb#...',
  '..#aaaaaa#....',
  '..#feemda#....',
  '..#emddba#....',
  '.#feemdba#....',
  '.#ddbbaaa#....',
  '..#######.....',
]);

const legNear = art('leg-near', 'lower', 33, 45, [
  'ccdccbb#.......',
  'cddccccb#......',
  '#cddccccbb#....',
  '.#cddcccbbb#...',
  '..#cddccbbbb#..',
  '...#eddccbb#...',
  '...#aaddcbbb#..',
  '....#ccaaabb#..',
  '....#edccbbb#..',
  '.....#cbbba#...',
  '.....#aaaaaa#..',
  '.....#feemda#..',
  '.....#femdddb#.',
  '.....#feemdddb#',
  '.....#dddbbbaa#',
  '......########.',
]);

// Braço da arma (distante): cotovelo dobrado, meio escondido atrás do tronco.
const sleeveFar = art('arm-left', 'upper', 17, 29, [
  '........#####',
  '......#ggfdd#',
  '.....#gffddd#',
  '....#gffdddd#',
  '...#gfddddd#.',
  '..#gfaaddd#..',
  '.#fcaacccc#..',
  '.#fcccccc#...',
  '.#aaaac##....',
  '#ffccc#......',
  '#######......',
]);

// Punho fechado na adaga.
const gloveFar = art('glove-left', 'upper', 16, 39, [
  '.#aaaaa#',
  '#aacccb#',
  '#gnhmmb#',
  '#hgmmbb#',
  '#gmmcbb#',
  '.#mbbb#.',
  '..####..',
]);

// Gibão em trapézio, inclinado para a direita: correias cruzadas, coluna à esquerda e flanco na sombra.
const jerkin = art('jerkin', 'upper', 24, 29, [
  '...###############..',
  '.##eddddddddddddbc##',
  '#ehadbbdddddffgafcc#',
  '#efhaaddfbdffgabbcc#',
  '.#fehaaafbdfgahggc#.',
  '.#eedhadebdgaggbbc#.',
  '.#eeddhaddgadffbcc#.',
  '..#ebbdaxyabbbbcc#..',
  '..#eeddazxaddbcc#...',
  '..#ebbdeaaadbcc#....',
  '..#eedeabdgacc#.....',
  '...#eeaebddbbc#.....',
  '...#eadebddbga#.....',
  '...#azxaaaaaaa#.....',
  '...#bbbbbbbbbb#.....',
]);

// Aba do gibão aberta sobre os quadris, com o forro vermelho na barra.
const skirt = art('skirt', 'upper', 24, 44, [
  '..########b####..',
  '.#effdddddbdeec#.',
  '#effdddddddbdeec#',
  '#sseddddddssttsr#',
  '.###############.',
]);

// Faixa vermelha: duas tiras rasgadas, presas no cinto, sobre o quadril distante.
const sash = art('sash', 'upper', 23, 43, [
  '..#tttt#.',
  '..#ttsts#',
  '.#ttss#s#',
  '.#tts#ts#',
  '.#tss#tr#',
  '#tts##sr#',
  '#tss#.#r#',
  '#tsr#..#.',
  '#s#r#....',
  '.#.#.....',
]);

// Braço próximo: ombro maior e mais baixo, braçadeira no antebraço.
const sleeveNear = art('arm-right', 'upper', 38, 29, [
  '.#####......',
  '#dggff##....',
  '#gggffcc#...',
  '.#gfffdcc#..',
  '.#ffdddcc#..',
  '.#dffdddcc#.',
  '..#aaaaddcc#',
  '...#dffdccd#',
  '....#aaaaaa#',
  '....#gfddcc.',
  '....#aaaaaa.',
  '....#fddccb.',
]);

// Punho próximo, mais baixo.
const gloveNear = art('glove-right', 'upper', 42, 40, [
  '#aaaaaa#',
  '#aacccb#',
  '#gnhmmb#',
  '#ghmmmb#',
  '#hmmmcb#',
  '.#mcbb#.',
  '..####..',
]);

// Gola: segunda camada sobre os ombros, borda de cima clara e barra rasgada.
const cowl = art('cowl', 'upper', 23, 25, [
  '.......########.......',
  '.....##55555555###....',
  '...#5554444433344455..',
  '..#56644422444323344#.',
  '.#5644334444333333334#',
  '#54#34334443333#3#22#.',
  '.##.#3#4224#2##.#.#.#.',
  '..#..#.#4##.#.#.......',
  '.......##.#...........',
  '........#.............',
]);

// Capuz de coroa redonda, canto curto no alto das costas e uma dobra dele até a nuca.
const hood = art('hood', 'upper', 25, 14, [
  '.......######......',
  '.....##666333##....',
  '....#6666533333#...',
  '....#66655533333#..',
  '...#6655555433333#.',
  '...#6555554433322#.',
  '..#65555554444333#.',
  '.#665555554444332#.',
  '#6553555554443332#.',
  '.##53355555443332#.',
  '..#55335554433322#.',
  '..#55532355443322#.',
  '..#55553235443322#.',
  '...5555322344322...',
]);

/** Ordem de pintura, de trás para a frente. */
export function parts() {
  return [legFar, legNear, sleeveFar, gloveFar, jerkin, skirt, sash, sleeveNear, gloveNear, cowl, hood];
}

/** Peças que cada armadura veste e limites de luz dos cinco tons (couro e pano escuros). */
export const outfit = {
  head: ['hood', 'cowl'],
  chest: ['jerkin', 'skirt', 'arm-left', 'arm-right'],
  tiers: [38, 68, 112, 150],
};
