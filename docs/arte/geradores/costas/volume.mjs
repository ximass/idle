/** Pixel art dos monstros. Coordenadas da base frontal, com a margem de animação do lado de fora. */
import { blank, outline, plot } from './pixels.mjs';

export const ramp = (colors) => colors.split(' ').map(hex => Number.parseInt(hex + 'ff', 16));

export function drawing({ frameWidth, frameHeight }, ink) {
  const image = blank(frameWidth, frameHeight);
  const dot = (x, y, color) => plot(image, 20 + Math.round(x), 20 + Math.round(y), color);

  // Luz do alto à esquerda e grão fixo na peça, para o pelo não cintilar durante o passo.
  function shade(colors, u, v, x, y) {
    const z = Math.sqrt(Math.max(0, 1 - u*u - v*v));
    const light = Math.max(0, -.46*u - .65*v + .6*z);
    const grain = ((Math.imul(x*733 + y*317, 2654435761) >>> 24) / 255 - .5) * .22;
    const tone = Math.round((.08 + .9*light**1.3 + grain) * (colors.length - 1));
    return colors[Math.max(0, Math.min(colors.length - 1, tone))];
  }

  function oval(colors, cx, cy, rx, ry, tilt = 0) {
    for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) {
      const u = x/rx, v = y/ry;
      if (u*u + v*v <= 1) dot(cx+x, cy+y+Math.round(x*tilt), shade(colors, u, v, x, y));
    }
  }

  /** Membro articulado, da raiz à ponta. Cada junta dá centro e raio. */
  function limb(colors, ...joints) {
    for (let i = 1; i < joints.length; i++) {
      const [ax, ay, a] = joints[i-1], [bx, by, b] = joints[i];
      const dx = bx-ax, dy = by-ay, margin = Math.ceil(Math.max(a, b));
      for (let y = Math.min(ay, by)-margin; y <= Math.max(ay, by)+margin; y++) {
        for (let x = Math.min(ax, bx)-margin; x <= Math.max(ax, bx)+margin; x++) {
          const t = Math.max(0, Math.min(1, ((x-ax)*dx + (y-ay)*dy)/(dx*dx + dy*dy || 1)));
          const radius = a + (b-a)*t;
          const u = (x-ax-t*dx)/radius, v = (y-ay-t*dy)/radius;
          if (u*u + v*v <= 1) dot(x, y, shade(colors, u, v, x-ax, y-ay));
        }
      }
    }
  }

  function finish() {
    outline(image, ink);
    return image;
  }
  return { dot, oval, limb, finish };
}

/** A pata apoia por cinco quadros e volta pelo ar. Fases opostas mantêm um apoio no chão. */
export function stride(frame) {
  const cycle = (values, offset = 0) => frame ? values[(frame-1+offset) % values.length] : 0;
  const swing = (offset = 0) => cycle([-2,-1,0,1,2,1,0,-1], offset);
  function step(offset, reach, height) {
    return [Math.round(swing(offset)*reach/2), Math.round(cycle([0,0,0,0,0,1,2,1], offset)*height/2)];
  }
  return { cycle, swing, step, bob: cycle([0,0,-1,-1]) };
}
