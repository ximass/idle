import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { worldCatalog, worldContent } from "../packages/game-content/src/index.js";
import { battlefieldFor, battlefieldOf, battlefieldTextures, monsterTextureAliases, monsterTextures } from "../apps/web/src/replay/sprites.js";

const combat = new URL("../apps/web/src/assets/combat/", import.meta.url);
const spritesSource = readFileSync(new URL("../apps/web/src/replay/sprites.ts", import.meta.url), "utf8");

/** Largura e altura do cabeçalho IHDR do PNG. */
function size(file: string): [number, number] {
  const png = readFileSync(new URL(file, combat));
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

/** Tipo de cor do IHDR: 6 é RGBA (sprites com transparência); 2 e 3 são os cenários opacos. */
function colorType(file: string): number {
  return readFileSync(new URL(file, combat)).readUInt8(25);
}

/** Sprites estáticos de monstro (decisão P-11), um por ID do conteúdo, no tamanho em pixels da arte aprovada. */
const monsterSizes: Readonly<Record<string, readonly [number, number]>> = {
  "wild-boar": [64, 46],
  "bristleback-boar": [64, 46],
  "ancient-tusk": [64, 46],
  "forest-bear": [78, 56],
  "giant-spider": [68, 50],
  "bandit-lurker": [52, 57],
  "wandering-wisp": [42, 52],
  "bone-warden": [45, 62],
  "veiled-weaver": [74, 60],
  "outlaw-captain": [61, 64],
  "grieving-banshee": [58, 69],
  "hollow-oak-guardian": [126, 120],
};

/** Monstros cujo desenho é a folha de movimento do lobo. */
const wolfSheetMonsters = new Set(["wild-wolf"]);

const battlefieldFiles: Readonly<Record<keyof typeof battlefieldTextures, string>> = {
  fields: "green-fields.png",
  "fang-den": "battlefield-fang-den.png",
  "eldoria-outskirts": "battlefield-eldoria-outskirts.png",
  "whispering-thicket": "battlefield-whispering-thicket.png",
  "mist-hollow": "battlefield-mist-hollow.png",
  "hollow-oak-clearing": "battlefield-hollow-oak-clearing.png",
};

const monsterIds = worldContent.monsters.map(({ id }) => id);
const locationIds = worldCatalog.regions.flatMap(({ locationIds: ids }) => ids);

test("todo monstro do conteúdo de combate vigente tem textura própria ou alias declarado", () => {
  expect(monsterIds).toHaveLength(14);
  for (const id of monsterIds) {
    const alias = monsterTextureAliases[id];
    if (wolfSheetMonsters.has(id)) {
      expect(existsSync(new URL("creatures-v2/wolf-motion.png", combat)), id).toBe(true);
    } else if (alias !== undefined) {
      expect(monsterIds, `${id} -> ${alias}`).toContain(alias);
      expect(alias === "wild-wolf" || id in monsterSizes || alias in monsterSizes, id).toBe(true);
    } else {
      expect(id in monsterTextures, `${id} sem textura registrada em sprites.ts`).toBe(true);
      expect(existsSync(new URL(`creatures-v2/${id}.png`, combat)), `${id}.png`).toBe(true);
    }
  }
  // Nenhuma textura ou alias aponta para monstro que não existe mais.
  for (const id of [...Object.keys(monsterTextures), ...Object.keys(monsterTextureAliases)]) expect(monsterIds).toContain(id);
});

test("os sprites de monstro têm as dimensões declaradas, com transparência, e a escala esperada", () => {
  for (const [id, dimensions] of Object.entries(monsterSizes)) {
    expect(size(`creatures-v2/${id}.png`), id).toEqual(dimensions);
    expect(colorType(`creatures-v2/${id}.png`), id).toBe(6);
    expect(spritesSource, id).toContain(`assets/combat/creatures-v2/${id}.png`);
  }
  // Escala: nenhum comum passa de 80 px de largura, o chefe é o maior de todos e as elites superam o comum da família.
  const area = (id: string) => (monsterSizes[id] ?? [0, 0]).reduce((a, b) => a * b);
  const boss = area("hollow-oak-guardian");
  for (const id of Object.keys(monsterSizes)) if (id !== "hollow-oak-guardian") expect(boss, id).toBeGreaterThan(area(id) * 1.8);
  for (const [elite, common] of [["veiled-weaver", "giant-spider"], ["outlaw-captain", "bandit-lurker"]] as const) {
    expect(area(elite), elite).toBeGreaterThan(area(common));
  }
});

test("Javali, Javali Cerdas-de-Ferro e Presa Ancestral têm arte própria, não aliases do mesmo PNG", () => {
  const variants = ["wild-boar", "bristleback-boar", "ancient-tusk"];
  expect(new Set(variants.map((id) => readFileSync(new URL(`creatures-v2/${id}.png`, combat)).toString("base64"))).size).toBe(3);
  for (const id of variants) expect(monsterTextureAliases[id]).toBeUndefined();
});

test("todas as localidades publicadas têm cenário de combate de 512 × 288", () => {
  expect(locationIds).toEqual(expect.arrayContaining(["green-fields", "fang-den", "eldoria-outskirts", "whispering-thicket", "mist-hollow", "hollow-oak-clearing"]));
  for (const id of locationIds) {
    const field = battlefieldFor(id);
    expect(field in battlefieldTextures, id).toBe(true);
    expect(size(battlefieldFiles[field]), id).toEqual([512, 288]);
  }
  for (const [field, file] of Object.entries(battlefieldFiles)) {
    expect(size(file), file).toEqual([512, 288]);
    expect(spritesSource, file).toContain(`assets/combat/${file}`);
    expect(field in battlefieldTextures, field).toBe(true);
  }
});

test("o Covil e cada localidade da região 2 têm fundo próprio", () => {
  expect(battlefieldFor("green-fields")).toBe("fields");
  expect(battlefieldFor("fang-den")).toBe("fang-den");
  for (const id of ["eldoria-outskirts", "whispering-thicket", "mist-hollow", "hollow-oak-clearing"]) expect(battlefieldFor(id)).toBe(id);
  expect(new Set(Object.keys(battlefieldTextures)).size).toBe(6);
});

test("localidade ausente ou desconhecida usa o campo padrão", () => {
  expect(battlefieldFor(undefined)).toBe("fields");
  expect(battlefieldFor(null)).toBe("fields");
  expect(battlefieldFor("localidade-inexistente")).toBe("fields");
  expect(battlefieldFor("__proto__")).toBe("fields");
});

test("sem localidade, o monstro indica o cenário; a localidade sempre prevalece", () => {
  expect(battlefieldOf(undefined, ["giant-spider"])).toBe("eldoria-outskirts");
  expect(battlefieldOf(null, [null, "bone-warden"])).toBe("mist-hollow");
  expect(battlefieldOf(undefined, ["wandering-wisp"])).toBe("fields");
  expect(battlefieldOf(undefined, [null, "wild-wolf"])).toBe("fields");
  expect(battlefieldOf("mist-hollow", ["wandering-wisp"])).toBe("mist-hollow");
  expect(battlefieldOf("fang-den", ["forest-bear"])).toBe("fang-den");
  expect(battlefieldOf(undefined, ["ancient-tusk"])).toBe("fang-den");
});

test("as folhas de combate comportam 23 quadros com margem de 20 px para a articulação", () => {
  const motion = new URL("creatures-v2/motion/", combat);
  const frames = JSON.parse(readFileSync(new URL("frames.json", motion), "utf8"));
  const bases = { ...monsterSizes, "wild-wolf": [80, 45] as const };
  expect(Object.keys(frames).sort()).toEqual(Object.keys(bases).sort());
  for (const [id,[width,height]] of Object.entries(bases)) {
    const file = `creatures-v2/motion/${id}.png`;
    expect(frames[id]).toEqual({ frameWidth: width + 40, frameHeight: height + 20 });
    expect(size(file), id).toEqual([(width + 40) * 23, height + 20]);
    expect(colorType(file), id).toBe(6);
  }
});
