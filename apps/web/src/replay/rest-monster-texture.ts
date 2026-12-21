import type Phaser from "phaser";
import { isRestFrame, monsterAnatomy, monsterRestOffset } from "./rest-motion";

// Usa o primeiro quadro da própria espécie. Cada faixa contígua é copiada
// sem interpolação, inclusive a transparência. O cache é por espécie e pose,
// nunca por combatente, tempo ou encontro; os quadros de ação ficam intocados.
export function monsterRestTexture(textures: Phaser.Textures.TextureManager, id: string, pose: number): string | undefined {
  const anatomy = monsterAnatomy(id);
  if (!anatomy || !isRestFrame(pose)) return undefined;
  const key = `rest/${id}/${pose}`;
  if (textures.exists(key)) return key;
  const base = textures.getFrame(id, 0);
  if (!base?.source.image) return undefined;
  const w = base.cutWidth, h = base.cutHeight;
  const output = textures.createCanvas(key, w, h);
  if (!output) return undefined;
  const context = output.context;
  context.imageSmoothingEnabled = false;
  // O gerador animar-criaturas reserva 20 px nas laterais e no alto.
  for (let y = 0; y < h; y++) {
    const v = (y - 20) / (h - 20);
    let x = 0;
    while (x < w) {
      const [dx, dy] = monsterRestOffset(anatomy, pose, (x - 20) / (w - 40), v);
      let end = x + 1;
      while (end < w) {
        const next = monsterRestOffset(anatomy, pose, (end - 20) / (w - 40), v);
        if (next[0] !== dx || next[1] !== dy) break;
        end++;
      }
      const left = Math.max(x, dx), right = Math.min(end, w + dx), sy = y - dy;
      if (right > left && sy >= 0 && sy < h) {
        context.drawImage(base.source.image, base.cutX + left - dx, base.cutY + sy, right - left, 1,
          left, y, right - left, 1);
      }
      x = end;
    }
  }
  output.refresh();
  return key;
}
