// Caminhada do corpo inteiro: quique, inclinação, balanço dos braços e panos que arrastam. Tudo sai do passo
// (0–7, o mesmo das pernas), portanto é determinístico e segue a distância, nunca o relógio.
// Os pés se afastam e apoiam em 0 e 4 (o corpo desce) e se cruzam em 2 e 6 (o corpo sobe).
import type { ClassId } from "@medieval-rpg/contracts";
import heroLayout from "../content/hero-art-layout.json";
import heroBackLayout from "../content/hero-back-layout.json";

type Offset = readonly [x: number, y: number];

const backLayout: Partial<Record<ClassId, { center: number }>> = heroBackLayout;

// Quatro fases por passada de um pé. Juntas, descida e inclinação fazem a cabeça descrever um pequeno círculo.
const dips = [1, 1, 0, 0];
const leans = [0, 1, 1, 0];
// Balanço do braço do lado próximo: positivo é para trás, junto com o pé do mesmo lado à frente.
const swings = [1, 0.7, 0, -0.7, -1, -0.7, 0, 0.7];
// Vista de costas: o peso passa para o pé apoiado e a capa responde um passo depois.
const sways = [0, 1, 1, 0, 0, -1, -1, 0];
const capes = [-1, 0, 1, 2, 1, 0, -1, -2];

const at = (values: readonly number[], step: number) => values[(step + values.length) % values.length] ?? 0;

/**
 * Movimento do que está preso ao corpo na vista lateral. `carried` é arco ou cajado, levado quase parado;
 * a arma atrasa um passo em relação ao braço e gira menos. A mão secundária quica um passo depois.
 */
export function walkUpper(classId: ClassId, step: number, carried: boolean) {
  const art = heroLayout[classId];
  // O Ladino anda mais abaixado e solta a lâmina sem atraso.
  const crouch = classId === "rogue" ? 1 : 0;
  const reach = carried ? 3 : classId === "warrior" ? 5 : classId === "rogue" ? 9 : 8;
  // A maça do Paladino fica na mão de trás e acompanha o pé oposto.
  const side = (art.hand[0] ?? 0) < art.center ? -1 : 1;
  return {
    torso: [at(leans, step) + crouch, at(dips, step) + crouch] as Offset,
    armAngle: Math.round(side * reach * at(swings, step)),
    weaponAngle: Math.round(side * reach * 0.6 * at(swings, step - 1 + crouch)),
    offHand: [at(leans, step - 1) + crouch, at(dips, step - 1) + crouch] as Offset,
    guardAngle: Math.round(3 * at(swings, step - 1)),
  };
}

/** De costas, os dois braços sobem e descem um pixel em oposição, levando arma e escudo. */
export function walkBackUpper(step: number) {
  const dy = at(dips, step);
  const arm = at(sways, step + 2);
  return { weaponHand: [0, dy + arm] as Offset, otherHand: [0, dy - arm] as Offset };
}

// Trechos soltos, em coordenadas da arte (64 × 64). `keep` lista os lados presos ao corpo: neles o pixel
// original é mantido sob o deslocado, para o contorno nunca abrir.
type Cloth = { area: readonly [x0: number, y0: number, x1: number, y1: number]; keep: string;
  move: (step: number) => Offset };

// Arrasto para trás (a arte olha para a direita): o pano fica para trás e as pontas, mais.
const drag = (lag: number) => (step: number): Offset => [-at(leans, step - lag), 0];
const tip = (step: number): Offset => [-1 - at([0, 0, 1, 1], step), 0];
const flap = (step: number): Offset => [0, at([0, 0, 1, 1], step)];
const cloth = (area: Cloth["area"], move: Cloth["move"], keep = "right"): Cloth => ({ area, move, keep });

// Mão secundária e manga que descem além da cintura, como no recorte de `gait/<classe>-upper`: sem elas abre
// uma fresta sob a mão.
const hands: Partial<Record<ClassId, readonly [number, number, number, number]>> = {
  rogue: [14, 45, 24, 48], archer: [20, 45, 29, 47], mage: [19, 45, 28, 48], cleric: [19, 45, 28, 48],
};

// Capa que desce abaixo da cintura: sai das pernas (que a puxavam junto com o pé) e segue o tronco.
const tails: Partial<Record<ClassId, readonly [number, number, number, number]>> = {
  paladin: [0, 45, 18, 61],
  warrior: [0, 45, 19, 54],
};
const front: Record<ClassId, readonly Cloth[]> = {
  warrior: [cloth([9, 36, 20, 45], drag(1)), cloth([0, 45, 19, 54], tip)],
  paladin: [cloth([13, 12, 27, 29], drag(1)), cloth([8, 37, 21, 45], drag(0)), cloth([0, 45, 18, 61], tip)],
  rogue: [cloth([23, 18, 30, 31], drag(1))],
  archer: [cloth([22, 14, 29, 26], drag(1)), cloth([18, 26, 25, 37], flap, "top")],
  mage: [cloth([14, 14, 24, 22], flap, ""), cloth([15, 34, 23, 45], drag(1))],
  cleric: [cloth([20, 18, 27, 30], drag(1)), cloth([17, 34, 23, 45], drag(2))],
};
const arm = (hand: "weaponHand" | "otherHand") => (step: number): Offset => [0, walkBackUpper(step)[hand][1] - at(dips, step)];
const back: Partial<Record<ClassId, readonly Cloth[]>> = {
  paladin: [
    // Penacho, capa (mais solta na barra) e os dois braços.
    cloth([20, 17, 29, 29], step => [Math.sign(at(capes, step)), 0], "left right"),
    cloth([22, 38, 37, 45], step => [Math.sign(at(capes, step)), 0], "left right"),
    cloth([16, 45, 37, 53], step => [at(capes, step), 0]),
    cloth([42, 38, 52, 49], arm("weaponHand"), "top"),
    cloth([16, 37, 22, 45], arm("otherHand"), "top"),
  ],
  warrior: [
    // Pontas da cabeleira, barra esfarrapada do trapo e os dois braços.
    cloth([28, 28, 36, 32], step => [Math.sign(at(capes, step)), 0], "left right"),
    cloth([14, 44, 33, 52], step => [Math.sign(at(capes, step)), 0]),
    cloth([14, 36, 22, 45], arm("weaponHand"), "top"),
    cloth([41, 38, 51, 49], arm("otherHand"), "top"),
  ],
  archer: [
    // Canto do capuz, barra da túnica e os dois braços (o esquerdo leva o arco).
    cloth([23, 19, 27, 24], step => [Math.sign(at(capes, step)), 0]),
    cloth([24, 45, 43, 48], step => [Math.sign(at(capes, step)), 0], "left right"),
    cloth([15, 37, 23, 45], arm("weaponHand"), "top"),
    cloth([41, 37, 48, 45], arm("otherHand"), "top"),
  ],
  mage: [
    // Ponta do chapéu, saia da túnica (mais solta na barra) e os dois braços (o esquerdo leva o cajado).
    cloth([16, 14, 23, 20], flap, "top"),
    cloth([19, 47, 46, 51], step => [Math.sign(at(capes, step)), 0], ""),
    cloth([19, 51, 46, 56], step => [at(capes, step), 0], ""),
    cloth([16, 38, 25, 47], arm("weaponHand"), "top"),
    cloth([43, 38, 51, 48], arm("otherHand"), "top"),
  ],
  rogue: [
    // Canto rasgado do capuz, pontas soltas das tiras da faixa e os dois braços.
    cloth([23, 20, 29, 25], step => [Math.sign(at(capes, step)), 0], "left right"),
    cloth([23, 49, 32, 54], step => [Math.sign(at(capes, step)), 0], "left right"),
    cloth([15, 37, 24, 46], arm("weaponHand"), "top"),
    cloth([41, 37, 51, 47], arm("otherHand"), "top"),
  ],
  cleric: [
    // Barra da veste (a ponta segue o passo) e as duas mangas.
    cloth([19, 49, 46, 57], step => [Math.sign(at(capes, step)), 0], "left right"),
    // A manga próxima só desce: ao subir, o recorte levaria junto a borda da veste e abriria um talho.
    cloth([37, 39, 49, 47], step => [0, Math.max(0, arm("otherHand")(step)[1])], "top"),
    cloth([15, 38, 23, 46], arm("weaponHand"), "top"),
  ],
};

/** A arte fica centrada na âncora do quadro, três linhas abaixo do topo. */
function origin(classId: ClassId, away: boolean): Offset {
  const art = away ? backLayout[classId] ?? heroLayout[classId] : heroLayout[classId];
  return [35 - art.center, 3];
}

function rect(classId: ClassId, [x0, y0, x1, y1]: Cloth["area"]): [number, number, number, number] {
  const [left, top] = origin(classId, false);
  return [left + x0, top + y0, x1 - x0, y1 - y0];
}

/**
 * Recorte das camadas do tronco. O corpo sem braço inclui as pernas paradas: só vale até a cintura, além da
 * capa. Do braço parado fica só a raiz, sob o corpo, para o giro não abrir frestas no ombro.
 */
export function clipWalkLayer(context: CanvasRenderingContext2D, classId: ClassId, texture: string): void {
  if (!texture.startsWith("swing/")) return;
  context.beginPath();
  if (texture.endsWith("-arm")) {
    const [x = 0, y = 0] = heroLayout[classId].shoulder;
    context.rect(...rect(classId, [x - 3, y - 3, x + 4, y + 6]));
  } else {
    context.rect(0, 0, 80, 48);
    for (const area of [tails[classId], hands[classId]]) if (area) context.rect(...rect(classId, area));
  }
  context.clip();
}

export function clearWalkTail(context: CanvasRenderingContext2D, classId: ClassId): void {
  const tail = tails[classId];
  if (tail) context.clearRect(...rect(classId, tail));
}

/**
 * Leva o tronco vestido, já montado em `upper`, para cima das pernas. `work` é um rascunho do mesmo tamanho:
 * nele os panos se deslocam; depois a parte acima do peito inclina e o conjunto desce no apoio, sempre em
 * pixels inteiros (rotacionar um ou dois graus serrilharia o contorno).
 */
export function paintWalkUpper(destination: CanvasRenderingContext2D, upper: HTMLCanvasElement, work: HTMLCanvasElement,
  classId: ClassId, step: number, away: boolean): void {
  const { width, height } = upper;
  const context = work.getContext("2d");
  if (!context) return;
  work.width = width;
  context.drawImage(upper, 0, 0);
  const [left, top] = origin(classId, away);
  const copy = (x: number, y: number, w: number, h: number, dx = 0, dy = 0) =>
    context.drawImage(upper, x, y, w, h, x + dx, y + dy, w, h);
  for (const { area: [x0, y0, x1, y1], keep, move } of (away ? back : front)[classId] ?? []) {
    const [dx, dy] = move(step);
    if (!dx && !dy) continue;
    const x = left + x0, y = top + y0, w = x1 - x0, h = y1 - y0;
    context.clearRect(x, y, w, h);
    if (dx < 0 && keep.includes("right")) copy(x + w + dx, y, -dx, h);
    if (dx > 0 && keep.includes("left")) copy(x, y, dx, h);
    if (dy > 0 && keep.includes("top")) copy(x, y, w, dy);
    copy(x, y, w, h, dx, dy);
  }
  const [lean, dip] = away ? [at(sways, step), at(dips, step)] : walkUpper(classId, step, false).torso;
  const chest = away ? 40 : 38;
  destination.drawImage(work, 0, 0, width, chest, lean, dip, width, chest);
  destination.drawImage(work, 0, chest, width, height - chest, 0, chest + dip, width, height - chest);
}
