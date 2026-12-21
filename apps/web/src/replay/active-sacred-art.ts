import type { ActiveArt } from "./active-art";

/** Marcas de conjuração, não de estado: a conclusão visual no alvo depende do trace. */
export const sacredActiveArt = {
  // Cálice aberto: a taça recebe a luz antes de a cura alcançar o aliado.
  heal: {
    color: 0x9ed4ac, glyph: ["#...#", "#####", ".###.", "..#..", ".###."],
    launch: "arc", resolve: "heal", duration: 480,
  },
  // Estrela de quatro pontas, com um núcleo vazado no centro.
  "holy-judgment": {
    color: 0xf6dd93, glyph: ["..#..", ".###.", "##.##", ".###.", "..#.."],
    launch: "bolt", resolve: "hit", duration: 320,
  },
  // Chama votiva de duas línguas; o dano periódico sagrado não é a aflição burn.
  "divine-flame": {
    color: 0xe6a969, glyph: ["..#..", ".##.#", ".#.##", "#####", ".###."],
    launch: "coil", resolve: "hit", duration: 580,
  },
  // Três gotas que se separam: não promete remoção nem concessão de HP.
  cleanse: {
    color: 0xb9ddcf, glyph: ["..#..", ".###.", "..#..", "#...#", "##.##"],
    launch: "wave", resolve: "cleanse", duration: 440,
  },
  // Escudo de pipa com nervura; a proteção só existe com uma barreira aplicada.
  "holy-shield": {
    color: 0xe8ca7b, glyph: ["#####", "#.#.#", "#.#.#", ".###.", "..#.."],
    launch: "seal", resolve: "barrier", duration: 530,
  },
  // Espada inclinada, com a guarda cruzando a base da lâmina.
  "righteous-strike": {
    color: 0xf1d499, glyph: ["....#", "...##", "#.##.", ".##..", "#.#.."],
    launch: "slash", resolve: "hit", duration: 250,
  },
  // Cabeça larga e cabo em diagonal; o trace público não certifica atordoamento.
  "divine-hammer": {
    color: 0xeab579, glyph: ["..##.", ".####", "..###", ".#...", "#...."],
    launch: "arc", resolve: "hit", duration: 460,
  },
  // Dois elos abertos de uma corrente, distintos das gotas de Dissipar do clérigo.
  purify: {
    color: 0xf2deb0, glyph: [".##..", "#....", ".#.#.", "....#", "..##."],
    launch: "seal", resolve: "cleanse", duration: 390,
  },
} as const satisfies Record<string, ActiveArt>;
