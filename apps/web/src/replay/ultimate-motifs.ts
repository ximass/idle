export type UltimatePath = "rise" | "fan" | "drive" | "fall" | "orbit" | "close";
type Motif = readonly [color: number, path: UltimatePath, duration: number, rows: readonly string[]];

// Pequenas gravuras em dois valores; a silhueta, o percurso e o tempo também identificam a habilidade sem cor.
// Massa e rebites do Guerreiro; penas e espinhos do Arqueiro; cristais do Mago; lâminas e névoa do Ladino;
// lírios e raios do Clérigo; heráldica do Paladino. Os tons de ouro unem as supremas ao selo da interface.
export const ultimateMotifs = {
  "unbreakable-fortress": [0xd69a70, "close", 610, ["#.#.#", "#####", ".###.", ".#.#.", "##.##"]],
  "berserker-rage": [0xe3754a, "rise", 360, ["..#.#", ".###.", "#.##.", ".##..", ".#..."]],
  "devastating-charge": [0xf2aa68, "drive", 330, ["...#.", ".###.", "#####", ".###.", "...#."]],
  "ruin-arrow": [0xb7dd89, "drive", 300, ["....#","..###",".#.##","..#..","##..."]],
  "relentless-barrage": [0x9ac777, "fan", 430, ["#..#.",".#..#","..#..","#..#.",".#..#"]],
  "trap-field": [0xc1a46b, "close", 540, ["#...#","##.##",".#.#.",".###.","#...#"]],
  meteor: [0xf4904e, "fall", 500, ["....#","...#.",".###.","####.",".##.."]],
  blizzard: [0x9ae3ec, "fan", 620, ["#.#.#",".###.","#####",".###.","#.#.#"]],
  "arcane-overload": [0xb69beb, "orbit", 570, ["..#..",".#.#.","#.#.#",".#.#.","..#.."]],
  "blade-dance": [0xd2b0d9, "fan", 290, ["...##","..##.",".##.#","##.#.","..#.."]],
  epidemic: [0xb0cf69, "orbit", 600, [".#.#.","#...#","..#..",".###.","..#.."]],
  "shadow-veil": [0x9287ad, "close", 510, ["..##.",".###.","##.#.","#..##","..#.."]],
  "divine-miracle": [0x99e8bf, "rise", 620, ["#...#","#.#.#",".###.","..#..",".###."]],
  "celestial-wrath": [0xf8cf82, "fall", 340, ["..###",".###.","####.","..#..",".#..."]],
  consecration: [0xead99c, "fan", 590, ["..#..","#.#.#",".###.","..#..","#####"]],
  "holy-bastion": [0xf1c367, "close", 600, ["#####","#.#.#","#####",".###.","..#.."]],
  "final-judgment": [0xffbe71, "fall", 400, [".###.",".###.","..#..","..#..",".##.."]],
  redemption: [0xaeebd2, "rise", 570, ["#...#","##.##","#####","..#..",".#.#."]],
} as const satisfies Record<string, Motif>;

export type UltimateId = keyof typeof ultimateMotifs;
