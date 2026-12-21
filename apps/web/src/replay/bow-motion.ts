import type { Point } from "./choreography";

// O pivô dos três arcos v2 é [10,16] no PNG de 13 × 32. A corda em
// repouso ocupa as colunas 1 e 2. Manter as pontas de madeira e marfim.
export function paintDrawString(ctx: CanvasRenderingContext2D, pull: number) {
  const nock = -8 - pull;
  const fingers = pull > 0 ? nock : -22;
  const elbow = fingers - 8;
  // Antebraço de couro e mão da corda. O outro punho continua na empunhadura.
  ctx.fillStyle = "#201821";
  for (let i = 0; i <= 8; i++) ctx.fillRect(elbow + i - 2, Math.round(1 - i * 0.75), 5, 7);
  for (let i = 0; i <= 8; i++) {
    const y = Math.round(4 - i * 0.75);
    ctx.fillStyle = i < 6 ? "#714633" : "#d39764";
    ctx.fillRect(elbow + i - 1, y - 2, 3, 4);
    ctx.fillStyle = i < 6 ? "#a47545" : "#ffda94";
    ctx.fillRect(elbow + i, y - 2, 1, 1);
  }
  for (let y = -14; y <= 14; y++) {
    const x = Math.round(nock + pull * Math.abs(y + 2) / (y < -2 ? 12 : 16));
    ctx.fillStyle = "#393247";
    ctx.fillRect(x - 1, y, 2, 1);
    ctx.fillStyle = "#f5e8ca";
    ctx.fillRect(x, y, 1, 1);
  }
  if (pull > 0) {
    ctx.fillStyle = "#382733";
    ctx.fillRect(nock, -3, 25, 3);
    ctx.fillStyle = "#ffda94";
    ctx.fillRect(nock, -2, 25, 1);
    ctx.fillStyle = "#d7f5fd";
    ctx.fillRect(nock + 22, -4, 3, 5);
    ctx.fillRect(nock + 25, -3, 2, 3);
    ctx.fillRect(nock + 2, -4, 3, 4);
  }
  ctx.beginPath();
  ctx.rect(-7, -16, 11, 32);
  ctx.rect(-10, -16, 3, 4);
  ctx.rect(-10, 12, 3, 4);
  ctx.clip();
}

/** A ponta segue uma parábola e a haste acompanha sua tangente, inclusive no lado oposto. */
export function arrowFlight(from: Point, to: Point, progress: number) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const rise = Math.min(12, Math.abs(dx) * 0.08);
  return {
    x: from.x + dx * progress,
    y: from.y + dy * progress - 4 * rise * progress * (1 - progress),
    angle: Math.atan2(dy - 4 * rise * (1 - 2 * progress), dx),
  };
}
