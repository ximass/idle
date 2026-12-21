import type { ActiveArt } from "./active-art";

/** A silhueta identifica o lançamento mesmo sem cor. Somente o trace confirma o resultado. */
export const martialActiveArt = {
  // Corneta aberta: chama a atenção; não é dano nem um sinal persistente de provocação.
  challenge: {
    color: 0xe4ac65, launch: "wave", resolve: "target", duration: 360,
    glyph: [".....##", "...####", "#######", ".##..##", "..#...#"],
  },
  // Cutelo pesado, com gume largo e punho curto.
  "brutal-strike": {
    color: 0xe98b64, launch: "slash", resolve: "hit", duration: 275,
    glyph: ["...####", "..#####", "...###.", "..#....", ".#....."],
  },
  // Brasão fendido. O modificador não conta com um evento público de impacto.
  "guard-break": {
    color: 0xce9c80, launch: "slash", resolve: "target", duration: 320,
    glyph: ["###.###", "#..#..#", "#.#...#", ".#.#.#.", "...#..."],
  },
  // Lâmina em espiral, com abertura lateral para indicar o sentido da rotação.
  whirlwind: {
    color: 0xd1be94, launch: "arc", resolve: "hit", duration: 430,
    glyph: ["..####.", ".#....#", "#..##..", "#...#..", ".###..."],
  },
  // Alça e massa de mira: um só ponto no centro.
  "precise-shot": {
    color: 0xc8ddb1, launch: "arrow", resolve: "hit", duration: 235,
    glyph: [".#...#.", "#.....#", "#..#..#", "#.....#", ".#...#."],
  },
  // Ponta farpada: atravessa defesa no cálculo, mas nunca sugere um segundo alvo.
  "piercing-arrow": {
    color: 0xb6d8dd, launch: "arrow", resolve: "hit", duration: 205,
    glyph: ["....#..", "...###.", "#######", "...###.", "....#.."],
  },
  // Duas hastes paralelas: dois disparos, não a promessa de dois acertos.
  "double-shot": {
    color: 0xf1cc87, launch: "arrow", resolve: "hit", duration: 300, shots: 2,
    glyph: ["....#..", "######.", ".......", ".######", ".....#."],
  },
  // Mandíbulas ainda abertas: indica a tentativa, sem imobilizar o personagem.
  "snaring-trap": {
    color: 0xb6c887, launch: "coil", resolve: "target", duration: 385,
    glyph: ["#.....#", "##.#.##", ".#.#.#.", "..###..", ".#...#."],
  },
} as const satisfies Record<string, ActiveArt>;
