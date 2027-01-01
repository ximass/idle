/** Acabamento v2 das criaturas e luz do Covil das Presas. */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const assets = fileURLToPath(new URL('../../../apps/web/src/assets/', import.meta.url));
const combat = join(assets, 'combat');
const sources = fileURLToPath(new URL('../fontes/', import.meta.url));
const read = (path) => {
  const [w, h] = execFileSync('magick', ['identify', '-format', '%w %h', path]).toString().split(' ').map(Number);
  return { w, h, rgba: execFileSync('magick', [path, '-alpha', 'on', '-depth', '8', 'rgba:-']) };
};
function write(path, { w, h, rgba }) {
  mkdirSync(dirname(path), { recursive: true });
  execFileSync('magick', ['-size', `${w}x${h}`, '-depth', '8', 'rgba:-', '-strip', '-define', 'png:compression-filter=0', `PNG32:${path}`], { input: rgba });
}

// Monstros mantêm os quadros e silhuetas próprias. Rampas firmes e específicas
// por espécie dão leitura à pelagem, carapaça, osso e tecido no fundo da cena.
const beast = {
  'wolf-motion': [0x211d28,0x332c3b,0x4f4452,0x6b5e67,0x8e7c7b,0xaf9e8c,0xd9c3a4,0xf0dcc3],
  'wild-boar': [0x211820,0x37242a,0x523138,0x754448,0x99634f,0xb98463,0xd7a676,0xf3d7a6],
  'bristleback-boar': [0x221921,0x36282a,0x4e3c34,0x6b5642,0x92744a,0xa98e57,0xc6ac71,0xf3d49a],
  'ancient-tusk': [0x171622,0x2b2833,0x423b45,0x625356,0x8a695f,0xae866a,0xd9ad85,0xffdfad],
  'forest-bear': [0x211821,0x352629,0x493330,0x664234,0x8f6140,0xb2804f,0xd5aa69,0xf9d794],
  'giant-spider': [0x161526,0x262339,0x3e3452,0x56425f,0x775665,0xa46d6e,0xce9988,0xeac1a1],
  'veiled-weaver': [0x141925,0x23313b,0x374755,0x4a6270,0x647f86,0x80a6a1,0xa8c8b4,0xd7ead2],
};
function finishMonster(image, ramp) {
  for (let i = 0; i < image.rgba.length; i += 4) {
    const [r, g, b, a] = image.rgba.subarray(i, i + 4);
    if (!a) { image.rgba.fill(0, i, i + 4); continue; }
    const light = (r * 3 + g * 5 + b * 2) / 10;
    const v = Math.max(0, Math.min(7, Math.round((light - 12) / 29)));
    const rgb = ramp?.[v];
    if (rgb === undefined) {
      for (let c = 0; c < 3; c++) image.rgba[i+c] = Math.max(0, Math.min(255, Math.round((image.rgba[i+c] * .77 + light * .35 - 7) / 9) * 9));
    } else {
      image.rgba[i] = rgb >> 16; image.rgba[i+1] = (rgb >> 8) & 255; image.rgba[i+2] = rgb & 255;
    }
  }
  return image;
}
for (const id of ['wolf-motion','wild-boar','bristleback-boar','ancient-tusk','forest-bear','giant-spider','veiled-weaver',
  'bandit-lurker','outlaw-captain','wandering-wisp','bone-warden','grieving-banshee','hollow-oak-guardian']) {
  const source = id === 'bristleback-boar' || id === 'ancient-tusk' ? 'wild-boar' : id;
  const image = finishMonster(read(join(sources, 'combat', `${source}.png`)), beast[id]);
  if (id === 'ancient-tusk') {
    // Presa em gancho, visível a 1×; a outra fica parcialmente atrás do focinho.
    for (const [y, x, line] of [[19,8,'#'],[20,8,'#o'],[21,8,'#Oo'],[22,8,'#Oo'],[23,9,'#OOo'],
      [24,9,'#OOo'],[25,9,'#OOoo'],[26,9,'#OOoo'],[27,9,'#OOoo'],[28,8,'#OOooo'],
      [29,8,'#OOooo'],[30,7,'#OOoo'],[31,8,'#ooo'],[32,9,'##']]) {
      [...line].forEach((key, i) => {
        const color = { '#': 0x29202bff, o: 0xaa8060ff, O: 0xffdfadff }[key];
        image.rgba.writeUInt32BE(color, (y * image.w + x + i) * 4);
      });
    }
  }
  write(join(combat, 'creatures-v2', `${id}.png`), image);
}

// No Covil a luz é fria e baixa nas bordas; o caminho e o centro ficam claros
// para leitura do combate. Não desloca pé, cenário, câmera ou formação.
const den = read(join(combat, 'green-fields.png'));
for (let y = 0; y < den.h; y++) for (let x = 0; x < den.w; x++) {
  const i = (y * den.w + x) * 4;
  const [r,g,b] = den.rgba.subarray(i, i + 3);
  const edge = Math.min(1, Math.hypot((x - 275) / 335, (y - 157) / 200));
  const light = .94 - edge * .26;
  den.rgba[i] = Math.round((r * .75 + b * .13) * light);
  den.rgba[i+1] = Math.round((g * .94 + r * .06) * light);
  den.rgba[i+2] = Math.round((b * .88 + g * .37 + 13) * light);
}
write(join(combat, 'battlefield-fang-den.png'), den);
