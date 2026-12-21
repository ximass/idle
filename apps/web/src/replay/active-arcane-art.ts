import type { ActiveArt } from "./active-art";

// As linhas são gravuras sem antialiasing; o desenho continua legível sem a cor.
export const arcaneActiveArt = {
  fireball: {
    color: 0xf28e49,
    glyph: ["...#...", ".#.###.", "..#####", "#######", "...###."],
    launch: "arc",
    resolve: "hit",
    status: "burn",
    duration: 350,
  },
  "ice-lance": {
    color: 0xa4e8f0,
    glyph: [".......", "...##..", "#######", "...##..", "......."],
    launch: "bolt",
    resolve: "hit",
    duration: 225,
  },
  "ice-prison": {
    color: 0x86bfdc,
    glyph: ["#..#..#", "##.#.##", ".#####.", ".##.##.", "..###.."],
    launch: "seal",
    resolve: "affliction",
    status: "freeze",
    duration: 425,
  },
  "arcane-barrier": {
    color: 0xc2a4e5,
    glyph: ["..###..", ".#...#.", "#..#..#", ".#...#.", "..###.."],
    launch: "wave",
    resolve: "barrier",
    duration: 495,
  },
  "sneak-attack": {
    color: 0xd6c4d9,
    glyph: [".....##", "....##.", ".#.##..", "..##...", "##.#..."],
    launch: "slash",
    resolve: "hit",
    duration: 185,
  },
  "poisoned-blade": {
    color: 0xa9c967,
    glyph: ["..#####", "...###.", "####...", ".#...#.", "....###"],
    launch: "slash",
    resolve: "affliction",
    status: "poison",
    duration: 305,
  },
  "smoke-bomb": {
    color: 0xaba0b4,
    glyph: ["..##...", ".#..##.", "..##..#", ".###.#.", "#####.."],
    launch: "coil",
    resolve: "self",
    duration: 470,
  },
  "weakening-toxin": {
    color: 0xd2a366,
    glyph: [".###.", "..#..", ".#.#.", "#.###", ".###."],
    launch: "arc",
    // A mira anuncia o frasco; o trace não expõe a redução de cura como aflição.
    resolve: "target",
    duration: 385,
  },
} as const satisfies Record<string, ActiveArt>;
