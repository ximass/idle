/** Matemática da câmera e do zoom. O canvas é desenhado em pixels do mundo e ampliado por um fator inteiro. */
export const zoomLevels = [1, 2, 3] as const;
export type Zoom = (typeof zoomLevels)[number];
type Size = { readonly width: number; readonly height: number };
type Point = { readonly x: number; readonly y: number };

/** Pixels da tela por pixel do mundo: sempre inteiro, para a arte não borrar em densidades fracionárias. */
export function deviceScale(zoom: number, dpr: number): number {
  return Math.max(1, Math.round(zoom * dpr));
}

/** Menor zoom em que a vista não ultrapassa o mapa, em telas muito grandes. */
export function minimumZoom(css: Size, dpr: number, map: Size): Zoom {
  return zoomLevels.find(zoom => {
    const scale = deviceScale(zoom, dpr);
    return css.width * dpr / scale <= map.width && css.height * dpr / scale <= map.height;
  }) ?? 3;
}

export function clampZoom(zoom: number, minimum: Zoom = 1): Zoom {
  return Math.max(minimum, Math.min(3, Math.round(zoom) || minimum)) as Zoom;
}

/** Celular em retrato ou tela baixa: 1×. Tablet e computador: 2×. Telas muito largas: 3×. */
export function defaultZoom(css: Size): Zoom {
  if (css.width < 600 || css.height < 500) return 1;
  return css.width >= 2200 && css.height >= 1100 ? 3 : 2;
}

/** Tamanho da vista em pixels do mundo e o tamanho CSS do canvas que a amplia sem sobras. */
export function viewport(css: Size, dpr: number, zoom: number) {
  const scale = deviceScale(zoom, dpr);
  const width = Math.max(1, Math.ceil(css.width * dpr / scale));
  const height = Math.max(1, Math.ceil(css.height * dpr / scale));
  return { width, height, cssWidth: width * scale / dpr, cssHeight: height * scale / dpr, cssPerWorld: scale / dpr };
}

/** Faixas da vista cobertas pelo HUD no alto e embaixo; só nelas a vista pode passar da borda do mapa. */
export interface ViewMargin { readonly top: number; readonly bottom: number }

/** Centro da vista preso ao mapa. Se a vista for maior que o mapa naquele eixo, fica no meio dele. */
export function clampCenter(center: Point, view: Size, map: Size, offset: Point = { x: 0, y: 0 },
  margin: ViewMargin = { top: 0, bottom: 0 }): Point {
  // `offset` é a distância do centro da vista ao ponto livre do HUD: nas bordas, o mapa cede essa margem.
  const axis = (value: number, size: number, extent: number, before = 0, after = 0) => size >= extent ? extent / 2
    : Math.max(size / 2 - before, Math.min(extent - size / 2 + after, value));
  return { x: axis(center.x - offset.x, view.width, map.width),
    y: axis(center.y - offset.y, view.height, map.height, margin.top, margin.bottom) };
}

/** Aproximação exponencial, independente da taxa de quadros. Sem suavização, salta ao alvo. */
export function follow(current: Point, target: Point, deltaMs: number, smooth: boolean, timeMs = 160): Point {
  if (!smooth) return target;
  const p = 1 - Math.exp(-Math.max(0, deltaMs) / timeMs);
  const x = current.x + (target.x - current.x) * p;
  const y = current.y + (target.y - current.y) * p;
  return Math.hypot(target.x - x, target.y - y) < 0.5 ? target : { x, y };
}
