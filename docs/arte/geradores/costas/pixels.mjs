/** Utilitários de pixel compartilhados pelos desenhos de costas. */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function read(path) {
  const [w, h] = execFileSync('magick', ['identify', '-format', '%w %h', path]).toString().split(' ').map(Number);
  return { w, h, rgba: execFileSync('magick', [path, '-alpha', 'on', '-depth', '8', 'rgba:-']) };
}

export function write(path, { w, h, rgba }) {
  mkdirSync(dirname(path), { recursive: true });
  // Sem datas nos metadados, para a saída ser idêntica a cada execução.
  execFileSync('magick', ['-size', `${w}x${h}`, '-depth', '8', 'rgba:-', '-strip',
    '-define', 'png:exclude-chunk=date,time', `PNG32:${path}`], { input: rgba });
}

export const blank = (w = 64, h = 64) => ({ w, h, rgba: Buffer.alloc(w * h * 4) });
export const at = ({ w }, x, y) => (y * w + x) * 4;

export function plot(image, x, y, color) {
  if (x >= 0 && y >= 0 && x < image.w && y < image.h) image.rgba.writeUInt32BE(color >>> 0, at(image, x, y));
}

export const get = (image, x, y) => (x >= 0 && y >= 0 && x < image.w && y < image.h ? image.rgba.readUInt32BE(at(image, x, y)) : 0);

/** Copia os pixels opacos de `source` sobre `target`. */
export function stamp(target, source, dx = 0, dy = 0) {
  for (let y = 0; y < source.h; y++) for (let x = 0; x < source.w; x++) {
    const color = get(source, x, y);
    if (color & 255) plot(target, x + dx, y + dy, color);
  }
}

/** Desenha uma grade de texto; cada caractere é uma cor da paleta e '.' é transparente. */
export function grid(image, x0, y0, rows, palette) {
  rows.forEach((row, dy) => {
    [...row].forEach((char, dx) => {
      if (char === '.') return;
      const color = palette[char];
      if (color === undefined) throw Error(`Cor desconhecida "${char}" em ${rows.join('|')}`);
      plot(image, x0 + dx, y0 + dy, color);
    });
  });
}

/** Teste de ponto em polígono, pelo centro do pixel. */
export function inside(points, x, y) {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i], [bx, by] = points[j];
    if ((ay > y + .5) !== (by > y + .5) && x + .5 < (bx - ax) * (y + .5 - ay) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}

export function poly(image, points, color) {
  for (let y = 0; y < image.h; y++) for (let x = 0; x < image.w; x++) if (inside(points, x, y)) plot(image, x, y, color);
}

/** Contorno de um pixel por fora da silhueta (vizinhança em cruz). */
export function outline(image, color) {
  const edge = [];
  for (let y = 0; y < image.h; y++) for (let x = 0; x < image.w; x++) {
    if (get(image, x, y) & 255) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => get(image, x + dx, y + dy) & 255)) edge.push([x, y]);
  }
  for (const [x, y] of edge) plot(image, x, y, color);
}
