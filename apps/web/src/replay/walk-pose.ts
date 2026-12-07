/** Oito poses cíclicas: um pé faz apoio enquanto o outro avança e aterrissa. */
export const walkPoses = 8;
export const strideLength = 36;

export function walkFrame(distance: number): number {
  return Math.floor(Math.max(0, distance) / strideLength * walkPoses) % walkPoses;
}

export interface WalkOffset { readonly x: number; readonly lift: number }

export function walkOffset(frame: number, y: number, far: boolean): WalkOffset {
  const cycle = (frame + (far ? 4 : 0)) % walkPoses;
  const pivot = Math.max(0, Math.min(1, (y - 36) / 24));
  const swing = [1, 0.5, 0, -0.5, -1, -0.5, 0, 0.5][cycle] ?? 0;
  const lift = [0, 0, 0, 0, 0, 3, 5, 3][cycle] ?? 0;
  return {
    x: Math.round(((far ? 10 : -9) + swing * 13) * pivot),
    lift: Math.round(lift * pivot),
  };
}

/**
 * Articula a parte inferior do corpo já composto com armadura/botas. O torso e a
 * empunhadura ficam intactos. Um único pano contínuo cobre a parte superior das túnicas.
 * As poses são geradas uma vez por aparência, não a cada quadro de renderização.
 */
export function paintWalkPose(destination: CanvasRenderingContext2D, body: HTMLCanvasElement, frame: number, robe: boolean): void {
  const { width, height } = body;
  const waist = 36;
  const seam = 35;
  const split = robe ? 57 : waist;
  destination.drawImage(body, 0, 0, width, waist, 0, 0, width, waist);
  for (let y = waist; y < split; y++) {
    const sway = Math.round(Math.sin(frame * Math.PI / 4) * (y - waist) / 6);
    destination.drawImage(body, 0, y, width, 1, sway, y, width, 1);
  }

  // Pinta de baixo para cima: uma linha levantada sobrepõe a de cima sem abrir buracos.
  for (const far of [true, false]) {
    const left = far ? 0 : seam;
    const span = far ? seam : width - seam;
    for (let y = height - 1; y >= split; y--) {
      const offset = walkOffset(frame, y, far);
      const blendIn = robe ? (y - split + 1) / (height - split) : 1;
      const sway = robe ? Math.round(Math.sin(frame * Math.PI / 4) * (split - waist - 1) / 6 * (1 - blendIn)) : 0;
      // Sobe só o pé em balanço; a perna apoiada conserva a linha do chão.
      const lift = Math.round(offset.lift * blendIn);
      destination.drawImage(body, left, y, span, 1,
        left + Math.round(offset.x * blendIn) + sway, y - lift, span, 1);
    }
  }
}
