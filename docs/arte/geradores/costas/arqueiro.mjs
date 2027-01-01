/**
 * Arqueiro de costas, em 3/4, afastando-se para cima e para a direita.
 * Grade de 64 × 64 na mesma origem de `hero-game/archer.png`.
 *
 * A meia-volta se lê assim: capuz virado um pouco à direita (só um fio do rosto na borda),
 * canto do capuz para a esquerda, braço próximo (direito) maior e
 * o braço do arco (esquerdo) estendido para fora do corpo, deixando o arco aparecer.
 */
import { blank, grid } from './pixels.mjs';

/** Só cores do corpo frontal aprovado. O contorno é o tom mais escuro dele. */
const palette = {
  '#': 0x070808ff,
  // Verdes do capuz, da capa curta e da túnica.
  1: 0x1c2414ff, 2: 0x2c2b1bff, 3: 0x394723ff, 4: 0x576b34ff, 5: 0x697739ff, 6: 0x778b46ff, 7: 0x9e9152ff,
  // Couros do gibão, das braçadeiras, das luvas e das botas.
  a: 0x281b16ff, b: 0x382a23ff, c: 0x4d352bff, d: 0x6e4934ff, e: 0x79533bff, f: 0x976649ff, g: 0xac7450ff,
  // Fio de bochecha.
  s: 0xd19d6cff,
};

export const anchors = {
  center: 33, hand: [18, 41], offHand: [44, 41], shoulder: [28, 31], back: [32, 35],
  feet: [[25, 58], [38, 59]], head: [24, 13, 19, 16], chest: [24, 27, 20, 21], legs: [23, 45, 20, 13],
};

const art = (name, layer, x, y, rows) => {
  const image = blank();
  grid(image, x, y, rows, palette);
  return { name, layer, image };
};

// Perna distante: acaba um pixel acima da outra.
const legFar = art('leg-far', 'lower', 21, 45, [
  '....#baaa#.',
  '...#cbbaa#.',
  '..#cbbaaa#.',
  '..#cbbaa#..',
  '.#feedcc#..',
  '.#dcbbaa#..',
  '..#cbbaa#..',
  '..#cbbaa#..',
  '..#eedcb#..',
  '..#cbbaa#..',
  '..#cbbaa#..',
  '.#eddcbb#..',
  '.#dcbbaa#..',
  '.#bbbaaa#..',
  '..#####....',
]);

const legNear = art('leg-near', 'lower', 33, 45, [
  '.#cbbaaa#..',
  '.#ccbbaa#..',
  '.#ccbbaa#..',
  '.#ccbbaa#..',
  '.#cbbbaa#..',
  '#feeddcc#..',
  '#dccbbaa#..',
  '.#ccbbaa#..',
  '.#cbbbaa#..',
  '.#eeddcb#..',
  '.#ccbbaa#..',
  '.#ccbbaa#..',
  '.#eeddcb##.',
  '.#dccbbaad#',
  '.#cbbaaabb#',
  '..########.',
]);

// Braço do arco: sai de sob a capa e se afasta do corpo até o punho.
const armFar = art('arm-far', 'upper', 18, 30, [
  '......####..',
  '.....#eedd#.',
  '....#feddcb#',
  '....#eddcb#.',
  '...#eddcb#..',
  '...#544332#.',
  '..#gfedcb#..',
  '.#gfedcb#...',
  '.#feddb#....',
  '#aaaaa#.....',
  '.####.......',
]);
const gloveFar = art('glove-far', 'upper', 15, 39, [
  '..###..',
  '.#gfe#.',
  '#gfeed#',
  '#feedc#',
  '.#ddc#.',
  '..###..',
]);

// Gibão de couro: duas correias em pé moldam a aljava e outras se cruzam por baixo.
const torso = art('torso', 'upper', 26, 31, [
  '#ddcccdccbbbaa#',
  '#d#accdccb#efa#',
  '#a#dcdcbbb#eab#',
  '#c#fdcbbbe#abb#',
  '#c#afdaaef#baa#',
  '#d#aafefaa#baa#',
  '#daaefabbbaaaa#',
  '#cbaefabbcaacb#',
  '#aefaaccbbabba#',
  '#ffaee#ggacccb#',
  '#aaaaaaaaaaaaa#',
]);

// Túnica em tiras abaixo do cinto, com a aba de couro do meio e vãos escuros.
const skirt = art('skirt', 'upper', 25, 42, [
  '.#554#3dcb3#332#.',
  '.#654#4dcb3#321#.',
  '#6544#4cba#3#321#',
  '#654#543ba33#221#',
  '#54##432##32##21#',
  '.##..###..##..##.',
]);

// Braço próximo: maior e mais baixo que o distante.
const armNear = art('arm-near', 'upper', 37, 31, [
  '#edc#...',
  '#fedc#..',
  '.#edcb#.',
  '.#edcb#.',
  '.#5433#.',
  '..#dcbb#',
  '..#gfed#',
  '..#fdcb#',
  '..#aaaa#',
]);
const gloveNear = art('glove-near', 'upper', 41, 39, [
  '..##..',
  '.#fe#.',
  '#feed#',
  '#eddb#',
  '.#cb#.',
  '..##..',
]);

// Capa curta sobre os ombros: o lado próximo desce mais e tem duas dobras.
const capelet = art('capelet', 'upper', 24, 26, [
  '....##65554444##...',
  '..##6655533444443#.',
  '.#677655534443344#.',
  '.#6655335554433322#',
  '#66553555344354321#',
  '#55435533443343211#',
  '.#4#35544#34#33211#',
  '..#.#445#.##.#33##.',
  '.....###.......##..',
]);

// Capuz: canto curto e esfarrapado atrás, duas dobras que se juntam na nuca, rolo da gola e fio do rosto.
const hood = art('hood', 'upper', 22, 13, [
  '..........#####.......',
  '........##66554##.....',
  '.......#7766554444#...',
  '......#776555554443#..',
  '.....#6655555552443#..',
  '.....#5555555562433#..',
  '....#55555555462433a#.',
  '...#6666555554323#aa#.',
  '..#66522655546233#ds#.',
  '...#543326554323#as#..',
  '....###5225622333#a#..',
  '......#432422333##....',
  '......#44224333#......',
  '.....#223344433222#...',
  '....#3443334433221#...',
  '....#22322232221111#..',
  '.....###....#####.....',
]);

/** Ordem de pintura, de trás para a frente. */
export function parts() {
  return [legFar, legNear, armFar, gloveFar, torso, skirt, armNear, gloveNear, capelet, hood];
}

/** Peças que cada armadura veste (nunca as luvas), limites de luz dos cinco tons e o friso que escurece. */
export const outfit = {
  head: ['hood'],
  chest: ['arm-far', 'torso', 'skirt', 'arm-near', 'capelet'],
  tiers: [26, 60, 112, 144],
};
