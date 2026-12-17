/** Desenha equipamento em pixel nativo, preservando canvas e pontos de encaixe. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const output = new URL('../../../apps/web/src/assets/characters/equipment-v2/', import.meta.url);
const p = {
  ink: 0x17101e,
  shade: 0x393247,
  steelDark: 0x454863,
  steelMid: 0x747c9a,
  steel: 0xb3bad3,
  silver: 0xf4ead9,
  darkWood: 0x4d2b28,
  wood: 0x844b32,
  warmWood: 0xae6d43,
  leather: 0x684035,
  leatherLight: 0xca8d54,
  brassDark: 0x69482c,
  brass: 0xc69249,
  gold: 0xf9d985,
  blueDark: 0x203764,
  blue: 0x397abc,
  cyan: 0x85dfef,
  greenDark: 0x2a5543,
  green: 0x5d9e64,
  lime: 0xaad78a,
  purple: 0x594276,
  purpleLight: 0x896ba4,
  red: 0xa94947,
  redDark: 0x612834,
  ember: 0xf18746,
  copperLight: 0xe4a276,
};

function u32(value) {
  const out = Buffer.alloc(4);
  out.writeUInt32BE(value >>> 0);
  return out;
}

function chunk(name, bytes) {
  const data = Buffer.concat([Buffer.from(name), bytes]);
  let crc = -1;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return Buffer.concat([u32(bytes.length), data, u32(~crc)]);
}

function sprite(name, width, height, draw) {
  const data = Buffer.alloc(height * (1 + width * 4));
  function dot(x, y, color) {
    if (x < 0 || y < 0 || x >= width || y >= height) throw new RangeError(`${name}: (${x}, ${y})`);
    data.writeUInt32BE(((p[color] << 8) | 255) >>> 0, y * (1 + width * 4) + 1 + x * 4);
  }
  function line(color, x, y, endX, endY) {
    const dx = Math.abs(endX - x), dy = -Math.abs(endY - y);
    const sx = x < endX ? 1 : -1, sy = y < endY ? 1 : -1;
    let error = dx + dy;
    for (;;) {
      dot(x, y, color);
      if (x === endX && y === endY) break;
      const next = 2 * error;
      if (next >= dy) { error += dy; x += sx; }
      if (next <= dx) { error += dx; y += sy; }
    }
  }
  function shape(color, coords, outline = undefined) {
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      let inside = false;
      for (let i = 0, j = coords.length - 1; i < coords.length; j = i++) {
        const [ax, ay] = coords[i], [bx, by] = coords[j];
        if ((ay > y + 0.5) !== (by > y + 0.5) && x + 0.5 < (bx - ax) * (y + 0.5 - ay) / (by - ay) + ax) inside = !inside;
      }
      if (inside) dot(x, y, color);
    }
    if (outline) coords.forEach(([x, y], i) => line(outline, x, y, ...coords[(i + 1) % coords.length]));
  }
  function box(color, x, y, w, h) {
    for (let py = y; py < y + h; py++) for (let px = x; px < x + w; px++) dot(px, py, color);
  }
  draw({ dot, line, shape, box });
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(width), u32(height), Buffer.from([8, 6, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(new URL(`${name}.png`, output), png);
}

mkdirSync(output, { recursive: true });

sprite('training-sword', 30, 34, ({ shape, line, dot }) => {
  // Mão [7, 26]. Gume de aço frio, cabo de couro e guarda de latão sem ornato.
  shape('wood', [[2, 29], [10, 20], [13, 23], [6, 32], [3, 33], [1, 32]], 'ink');
  line('leatherLight', 4, 29, 9, 23); line('darkWood', 5, 30, 10, 24);
  shape('steelMid', [[8, 21], [23, 4], [28, 1], [27, 7], [14, 24]], 'ink');
  shape('steel', [[10, 21], [23, 5], [27, 2], [23, 8], [12, 22]]);
  line('silver', 10, 20, 23, 5); line('steelDark', 14, 22, 25, 8);
  shape('brass', [[7, 18], [16, 25], [14, 28], [5, 21]], 'ink');
  line('gold', 7, 19, 14, 25); dot(3, 31, 'brass');
});

sprite('apprentice-staff', 25, 56, ({ shape, line, dot }) => {
  // Mão [12, 30]. Madeira curva e cristal azul frio, sem luz pintada fora do item.
  shape('wood', [[1, 54], [5, 41], [10, 30], [13, 20], [16, 7], [20, 8], [17, 22], [13, 33], [8, 44], [5, 54], [3, 55]], 'ink');
  line('warmWood', 4, 51, 12, 31); line('warmWood', 12, 30, 17, 16);
  line('brass', 13, 18, 17, 20); line('gold', 14, 17, 17, 19);
  shape('blue', [[15, 9], [17, 3], [21, 1], [24, 5], [22, 10], [18, 14]], 'ink');
  shape('cyan', [[16, 9], [18, 4], [21, 2], [20, 7], [18, 10]]);
  line('blueDark', 20, 11, 23, 5); dot(19, 4, 'silver');
});

function mace(name, head, accent, facet) {
  sprite(name, 30, 35, ({ shape, line, dot }) => {
    // Mão [8, 26], com o peso do cabeçote acima e à direita da empunhadura.
    shape('wood', [[1, 31], [17, 14], [21, 17], [7, 32], [5, 34], [1, 33]], 'ink');
    line('warmWood', 4, 31, 16, 17); line('shade', 7, 30, 18, 19);
    line('gold', 9, 22, 12, 25); line('brass', 11, 20, 14, 23); dot(4, 32, accent);
    shape(head, [[14, 12], [15, 8], [19, 7], [19, 4], [24, 2], [28, 5], [28, 11], [24, 12], [24, 16], [20, 19], [16, 18]], 'ink');
    shape(accent, [[16, 12], [18, 8], [22, 8], [25, 3], [27, 6], [25, 10], [22, 12], [21, 16], [17, 16]]);
    line(facet, 16, 12, 18, 8); line(facet, 21, 8, 24, 4); line(facet, 17, 16, 20, 15);
    line('shade', 23, 15, 24, 12); dot(26, 7, facet);
  });
}
mace('acolyte-mace', 'brassDark', 'brass', 'gold');
mace('initiate-mace', 'steelDark', 'steelMid', 'silver');

sprite('training-bow', 13, 32, ({ shape, line, box }) => {
  // Mão [10, 16]. A curvatura de madeira continua legível contra a corda clara.
  line('shade', 1, 2, 1, 29); line('silver', 2, 3, 2, 28);
  shape('wood', [[0, 0], [3, 0], [7, 4], [10, 10], [12, 14], [12, 18], [10, 22], [7, 27], [3, 31], [0, 31], [3, 27], [6, 22], [8, 17], [8, 14], [6, 9], [3, 4]], 'ink');
  line('leatherLight', 2, 2, 6, 7); line('warmWood', 6, 8, 9, 14);
  line('leatherLight', 9, 19, 6, 25); line('warmWood', 5, 26, 2, 29);
  box('greenDark', 9, 13, 2, 6); box('green', 9, 14, 1, 4);
});

sprite('training-dagger', 21, 23, ({ shape, line, dot }) => {
  // Mão [7, 15]. A lâmina é curta e larga na base, não uma espada reduzida.
  shape('leather', [[2, 19], [8, 12], [12, 15], [6, 22], [2, 22]], 'ink');
  line('red', 3, 19, 8, 14); line('leatherLight', 4, 18, 8, 14);
  shape('steelMid', [[8, 12], [14, 5], [19, 2], [18, 8], [13, 15]], 'ink');
  shape('steel', [[9, 12], [14, 6], [18, 3], [16, 7], [11, 13]]);
  line('silver', 10, 11, 15, 5);
  shape('steelDark', [[6, 10], [14, 15], [13, 18], [5, 13]], 'ink');
  line('steel', 6, 11, 12, 15); dot(3, 21, 'steel');
});

sprite('wooden-shield', 13, 14, ({ shape, line, box, dot }) => {
  // Centro da mão secundária [6, 7]. Madeira aparente, aro bronze e bossa de ferro.
  shape('brassDark', [[1, 1], [11, 1], [12, 3], [11, 8], [9, 11], [6, 13], [3, 11], [1, 8], [0, 3]], 'ink');
  shape('wood', [[2, 3], [10, 3], [10, 7], [8, 10], [6, 12], [4, 10], [2, 7]]);
  line('brass', 2, 2, 10, 2); line('gold', 2, 3, 2, 6);
  line('warmWood', 4, 3, 4, 9); line('warmWood', 8, 3, 8, 9);
  box('steelDark', 4, 5, 5, 4); box('steelMid', 5, 5, 3, 3); box('silver', 5, 5, 2, 2);
  dot(9, 4, 'brass'); dot(6, 10, 'brass');
});

sprite('leather-quiver', 8, 14, ({ shape, line, box, dot }) => {
  // Âncora nas costas [4, 7]. Flechas marfim e couro tingido de musgo.
  shape('leather', [[1, 4], [7, 4], [6, 12], [5, 13], [2, 13]], 'ink');
  box('greenDark', 2, 6, 4, 3); line('green', 2, 6, 5, 6); dot(4, 7, 'brass');
  line('warmWood', 2, 5, 6, 5); line('leatherLight', 2, 9, 2, 11);
  for (const x of [1, 3, 5]) { line('brassDark', x + 1, 1, x + 1, 4); dot(x, 0, 'silver'); dot(x, 1, 'red'); }
});

sprite('enchanted-grimoire', 11, 13, ({ shape, line, box, dot }) => {
  // Centro da mão secundária [5, 6]. Capa ameixa, lombada e fecho dourados.
  shape('purple', [[1, 1], [9, 0], [10, 1], [10, 11], [8, 12], [1, 12], [0, 11], [0, 2]], 'ink');
  line('purpleLight', 2, 2, 8, 1); line('purpleLight', 2, 2, 2, 9);
  line('gold', 2, 10, 8, 10); line('silver', 1, 11, 7, 11);
  box('brass', 7, 4, 3, 3); dot(8, 4, 'gold'); box('blueDark', 4, 4, 2, 3); dot(4, 4, 'cyan');
});

sprite('poison-pouch', 8, 10, ({ shape, box, dot }) => {
  // Centro da mão secundária [4, 5]. Bolsa de couro com pequeno vidrinho verde.
  shape('leather', [[1, 3], [2, 1], [5, 1], [5, 2], [7, 4], [7, 8], [5, 9], [2, 9], [0, 7]], 'ink');
  box('brass', 2, 2, 3, 1); box('warmWood', 2, 4, 2, 3); dot(2, 4, 'leatherLight');
  box('greenDark', 4, 5, 2, 3); dot(4, 6, 'green'); dot(4, 7, 'lime');
});

// Patamares avançados: cada família preserva os pontos de pega e os quadros originais.
sprite('iron-longsword', 30, 34, ({ shape, line, dot }) => {
  shape('leather', [[1, 30], [8, 22], [13, 25], [5, 33], [1, 33]], 'ink');
  line('redDark', 4, 31, 9, 25);
  shape('steelMid', [[8, 22], [24, 4], [28, 0], [29, 5], [14, 26]], 'ink');
  shape('steel', [[9, 22], [24, 5], [28, 1], [26, 8], [12, 24]]);
  line('silver', 10, 22, 26, 4); line('steelDark', 14, 23, 26, 7);
  shape('brass', [[5, 18], [8, 19], [12, 24], [16, 25], [17, 29], [13, 29], [5, 23], [4, 20]], 'ink');
  line('gold', 6, 20, 13, 27); dot(2, 31, 'steel');
});

function haft({ shape, line }, wood = 'wood', wrap = 'leatherLight') {
  shape(wood, [[1, 31], [18, 10], [23, 13], [8, 31], [5, 34], [1, 33]], 'ink');
  line(wrap, 4, 31, 15, 19);
  line('darkWood', 7, 30, 18, 17);
  line('brass', 8, 24, 11, 26);
}

sprite('iron-axe', 30, 35, (draw) => {
  const { shape, line, dot } = draw;
  haft(draw);
  shape('steelMid', [[14, 8], [17, 7], [21, 9], [25, 3], [28, 4], [29, 10], [27, 16], [23, 19], [20, 15], [17, 13], [14, 13]], 'ink');
  shape('steelDark', [[17, 8], [22, 10], [25, 6], [27, 11], [24, 15], [22, 13], [17, 12]]);
  line('silver', 27, 5, 28, 10); line('steel', 28, 10, 25, 16); line('steel', 25, 16, 23, 17);
  dot(20, 11, 'silver'); dot(18, 10, 'steel');
});
sprite('tuskbreaker-axe', 30, 35, (draw) => {
  const { shape, line, dot } = draw;
  haft(draw, 'redDark', 'red');
  shape('steelDark', [[12, 10], [16, 7], [20, 8], [25, 1], [28, 1], [29, 8], [27, 16], [22, 21], [20, 19], [22, 14], [18, 14], [14, 15]], 'ink');
  shape('steelMid', [[16, 8], [21, 9], [26, 4], [27, 9], [24, 15], [21, 14], [15, 13]]);
  shape('silver', [[25, 2], [28, 2], [28, 9], [26, 15], [22, 20], [24, 15], [26, 8]]);
  line('gold', 19, 11, 22, 10); line('brass', 18, 13, 22, 13); dot(20, 11, 'red');
});
sprite('iron-mace', 30, 35, (draw) => {
  const { shape, line, dot } = draw;
  haft(draw);
  shape('steelMid', [[17, 9], [20, 6], [24, 7], [26, 4], [29, 8], [27, 10], [28, 14], [25, 17], [22, 16], [19, 18], [16, 15], [17, 12]], 'ink');
  line('steel', 18, 11, 24, 8); line('silver', 21, 7, 23, 8);
  line('steelDark', 19, 15, 27, 10); line('steel', 22, 16, 26, 14); dot(25, 12, 'steelDark');
});
sprite('oathkeeper-mace', 30, 35, (draw) => {
  const { shape, line, dot } = draw;
  haft(draw, 'blueDark', 'blue');
  shape('steelDark', [[14, 11], [17, 6], [21, 6], [23, 2], [27, 2], [29, 7], [28, 13], [23, 15], [22, 18], [17, 17]], 'ink');
  shape('brass', [[15, 11], [18, 7], [21, 8], [24, 3], [26, 3], [28, 7], [26, 10], [23, 10], [21, 16], [18, 16]]);
  shape('steelMid', [[17, 11], [19, 8], [22, 10], [24, 7], [27, 7], [25, 11], [22, 13], [20, 16], [17, 14]]);
  line('silver', 17, 11, 19, 8); line('steel', 22, 12, 26, 8); dot(25, 5, 'gold');
});

function advancedBow(name, longbow) {
  sprite(name, 13, 32, ({ shape, line, box, dot }) => {
    line('shade', 1, 1, 1, 30); line('silver', 2, 2, 2, 29);
    const limb = longbow
      ? [[1, 0], [5, 1], [5, 4], [8, 7], [9, 11], [12, 14], [12, 18], [9, 21], [8, 25], [5, 28], [5, 30], [1, 31], [3, 27], [6, 23], [7, 18], [8, 16], [7, 13], [6, 8], [3, 4]]
      : [[0, 1], [3, 0], [6, 4], [8, 5], [10, 10], [12, 14], [12, 18], [10, 22], [8, 26], [6, 27], [3, 31], [0, 30], [4, 26], [6, 21], [8, 17], [8, 14], [6, 10], [4, 5]];
    shape(longbow ? 'darkWood' : 'wood', limb, 'ink');
    line(longbow ? 'leatherLight' : 'brass', 3, 2, 6, 6);
    line('warmWood', 6, 8, 9, 14); line('warmWood', 9, 18, 6, 24);
    line(longbow ? 'silver' : 'brass', 6, 25, 3, 29);
    box('greenDark', 9, 13, 2, 6); line('green', 9, 14, 9, 17);
    dot(3, 2, longbow ? 'silver' : 'gold'); dot(4, 3, longbow ? 'silver' : 'gold');
  });
}
advancedBow('hunter-bow', false);
advancedBow('oakheart-longbow', true);

function advancedDagger(name, fang) {
  sprite(name, 21, 23, ({ shape, line, dot }) => {
    shape(fang ? 'greenDark' : 'redDark', [[2, 19], [8, 12], [12, 16], [6, 22], [2, 22]], 'ink');
    line(fang ? 'green' : 'red', 3, 19, 8, 14);
    const edge = fang
      ? [[8, 12], [11, 7], [15, 6], [19, 1], [20, 2], [19, 8], [16, 12], [14, 15], [10, 16]]
      : [[8, 12], [14, 5], [18, 3], [20, 1], [19, 7], [15, 12], [13, 15], [10, 16]];
    shape(fang ? 'brass' : 'steelMid', edge, 'ink');
    shape(fang ? 'silver' : 'steel', [[9, 12], [13, 7], [16, 6], [19, 2], [18, 7], [14, 12], [12, 14]]);
    line('silver', 10, 11, 14, 7);
    shape(fang ? 'brass' : 'steelDark', [[5, 11], [9, 11], [14, 15], [13, 18], [10, 17], [5, 14]], 'ink');
    line(fang ? 'gold' : 'steel', 6, 12, 11, 15);
    dot(3, 21, fang ? 'gold' : 'steel'); dot(10, 14, fang ? 'lime' : 'steel');
  });
}
advancedDagger('steel-dagger', false);
advancedDagger('fang-stiletto', true);

function staffShaft({ shape, line }, wood, highlight, wrap) {
  shape(wood, [[1, 55], [4, 44], [10, 30], [13, 20], [16, 9], [20, 8], [18, 20], [15, 33], [9, 46], [5, 55]], 'ink');
  line(highlight, 3, 53, 12, 27); line(highlight, 13, 25, 16, 13);
  line(wrap, 10, 29, 14, 31); line(wrap, 10, 31, 13, 33);
}
sprite('runed-staff', 25, 56, (draw) => {
  const { shape, line, dot } = draw;
  staffShaft(draw, 'wood', 'warmWood', 'brass');
  shape('purple', [[14, 12], [15, 8], [13, 4], [16, 2], [20, 0], [24, 3], [24, 9], [22, 11], [23, 14], [19, 17], [16, 16]], 'ink');
  shape('blue', [[15, 4], [20, 1], [23, 4], [22, 9], [19, 13], [16, 9]], 'steelDark');
  line('cyan', 16, 4, 20, 2); line('cyan', 17, 8, 19, 11); dot(20, 6, 'silver');
  line('purpleLight', 15, 12, 17, 15); line('brass', 18, 14, 21, 13);
});
sprite('emberheart-staff', 25, 56, (draw) => {
  const { shape, line, dot } = draw;
  staffShaft(draw, 'shade', 'steelDark', 'redDark');
  shape('red', [[15, 12], [16, 8], [14, 4], [19, 0], [23, 2], [22, 5], [24, 8], [23, 11], [19, 15]], 'ink');
  shape('ember', [[16, 4], [19, 1], [22, 3], [21, 5], [23, 8], [21, 10], [19, 12], [17, 9]]);
  line('gold', 17, 5, 19, 2); line('gold', 19, 5, 21, 8);
  shape('steelDark', [[14, 15], [12, 7], [15, 8], [17, 14], [20, 12], [23, 7], [24, 8], [23, 13], [20, 17], [17, 18]], 'ink');
  dot(14, 10, 'steel'); dot(22, 12, 'steelMid');
});
sprite('pilgrim-staff', 25, 56, (draw) => {
  const { shape, line, dot } = draw;
  staffShaft(draw, 'leatherLight', 'gold', 'wood');
  shape('brass', [[12, 7], [14, 4], [14, 2], [17, 2], [19, 0], [21, 2], [23, 2], [22, 5], [24, 7], [23, 10], [22, 11], [23, 13], [20, 15], [18, 14], [15, 15], [15, 11]], 'ink');
  shape('gold', [[14, 6], [18, 3], [21, 4], [23, 7], [20, 12], [18, 13], [16, 10]], 'brassDark');
  line('silver', 16, 6, 18, 4); line('ember', 19, 11, 21, 8);
  dot(19, 6, 'silver'); dot(19, 8, 'gold'); line('wood', 14, 17, 17, 18);
});

// Joias não participam da silhueta de combate: quadros de ícone próprios, em escala de 20 × 20.
function band({ dot }, shape, top, middle, bottom) {
  const { outerX, outerY, innerX, innerY, centerY, tilt } = shape;
  for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) {
    const dx = x - 9.5, dy = y - centerY + dx * tilt;
    const radius = (dx / outerX) ** 2 + (dy / outerY) ** 2;
    const hole = (dx / innerX) ** 2 + (dy / innerY) ** 2;
    if (radius > 1 || hole < 1) continue;
    dot(x, y, radius >= 0.81 || hole <= 1.17 ? 'ink' : dy < 0 && dx < 3 ? top : dx < 2 ? middle : bottom);
  }
}
const standardBand = { outerX: 7.6, outerY: 6.2, innerX: 4.2, innerY: 3.1, centerY: 10.5, tilt: 0.19 };

sprite('copper-ring', 20, 20, (draw) => {
  band(draw, standardBand, 'copperLight', 'warmWood', 'darkWood');
  const { line, dot } = draw;
  line('copperLight', 4, 8, 7, 6); line('brass', 7, 6, 10, 5);
  dot(11, 5, 'gold'); dot(7, 15, 'leatherLight');
});
sprite('silver-ring', 20, 20, (draw) => {
  band(draw, { ...standardBand, tilt: -0.14 }, 'silver', 'steel', 'steelDark');
  const { shape, dot } = draw;
  shape('blue', [[6, 5], [7, 3], [11, 2], [13, 4], [12, 6], [8, 7]], 'steelDark');
  dot(8, 4, 'cyan'); dot(9, 3, 'silver'); dot(12, 12, 'steelMid');
});
sprite('thornwood-ring', 20, 20, (draw) => {
  band(draw, { ...standardBand, outerX: 8, tilt: -0.18 }, 'green', 'warmWood', 'darkWood');
  const { shape, dot } = draw;
  shape('greenDark', [[4, 7], [2, 3], [6, 3], [9, 5], [9, 7], [6, 9]], 'ink');
  shape('lime', [[5, 6], [4, 4], [7, 5], [8, 7]]); dot(12, 6, 'leatherLight'); dot(14, 12, 'green');
});
sprite('outlaw-signet', 20, 20, (draw) => {
  band(draw, { ...standardBand, centerY: 11.5 }, 'brass', 'steelMid', 'shade');
  const { shape, box, dot, line } = draw;
  shape('brass', [[4, 5], [6, 2], [13, 2], [16, 5], [14, 9], [7, 10], [5, 8]], 'ink');
  box('redDark', 7, 4, 6, 4); line('gold', 6, 3, 12, 3); dot(8, 6, 'gold'); dot(10, 5, 'copperLight'); dot(11, 6, 'brass');
});
sprite('heartwood-ring', 20, 20, (draw) => {
  band(draw, { ...standardBand, centerY: 11.5, tilt: -0.21 }, 'gold', 'warmWood', 'redDark');
  const { shape, line, dot } = draw;
  shape('wood', [[4, 7], [5, 4], [8, 2], [11, 3], [13, 2], [15, 5], [14, 7], [10, 11], [8, 10]], 'ink');
  shape('ember', [[6, 5], [8, 4], [10, 5], [12, 4], [13, 6], [10, 9], [8, 8]]);
  line('gold', 7, 5, 8, 4); dot(8, 6, 'copperLight'); dot(13, 13, 'brass');
});

function chain({ line, dot }, cord, links) {
  line('ink', 3, 2, 4, 7); line('ink', 4, 7, 8, 12);
  line('ink', 16, 2, 15, 7); line('ink', 15, 7, 11, 12);
  line(cord, 4, 2, 5, 7); line(cord, 5, 7, 9, 11);
  line(cord, 15, 2, 14, 7); line(cord, 14, 7, 10, 11);
  for (const [x, y] of [[4, 3], [5, 7], [7, 9], [15, 3], [14, 7], [12, 9]]) dot(x, y, links);
}
sprite('boar-tusk-pendant', 20, 20, (draw) => {
  chain(draw, 'wood', 'warmWood');
  const { shape, dot } = draw;
  shape('brass', [[6, 10], [11, 9], [14, 12], [13, 15], [10, 18], [5, 19], [3, 18], [7, 16], [8, 13]], 'ink');
  shape('silver', [[9, 11], [12, 11], [12, 14], [9, 17], [5, 18], [8, 16]]);
  dot(9, 11, 'gold'); dot(11, 12, 'silver');
});
sprite('fang-amulet', 20, 20, (draw) => {
  chain(draw, 'steelDark', 'steel');
  const { shape, dot } = draw;
  shape('brass', [[5, 11], [9, 10], [10, 13], [8, 16], [4, 18], [5, 15]], 'ink');
  shape('gold', [[10, 11], [15, 10], [16, 13], [14, 17], [10, 19], [11, 15]], 'ink');
  shape('silver', [[6, 12], [8, 11], [8, 14], [5, 17]]);
  shape('silver', [[12, 11], [14, 11], [14, 14], [11, 17]]); dot(9, 10, 'steel');
});
sprite('bramble-necklace', 20, 20, (draw) => {
  chain(draw, 'greenDark', 'green');
  const { shape, line, dot } = draw;
  shape('greenDark', [[10, 8], [16, 10], [16, 14], [11, 18], [6, 18], [7, 13]], 'ink');
  shape('green', [[10, 9], [15, 11], [14, 14], [9, 17], [8, 15]]);
  line('lime', 10, 11, 13, 11); line('lime', 8, 16, 12, 13);
  dot(5, 8, 'warmWood'); dot(13, 13, 'brass');
});
sprite('moonlit-pendant', 20, 20, (draw) => {
  chain(draw, 'steelMid', 'silver');
  const { shape, line, dot } = draw;
  shape('blue', [[12, 7], [10, 10], [10, 13], [13, 14], [16, 13], [15, 16], [12, 19], [7, 18], [5, 15], [5, 11], [8, 8]], 'ink');
  shape('steel', [[10, 8], [8, 11], [8, 14], [11, 16], [15, 14], [13, 17], [8, 17], [6, 14], [6, 11]]);
  line('silver', 6, 11, 9, 8); dot(7, 14, 'cyan'); dot(11, 16, 'silver');
});
sprite('heartwood-amulet', 20, 20, (draw) => {
  chain(draw, 'brassDark', 'brass');
  const { shape, line, dot } = draw;
  shape('wood', [[4, 12], [6, 9], [9, 9], [11, 7], [15, 9], [16, 12], [15, 15], [10, 19], [9, 18], [6, 16]], 'ink');
  shape('ember', [[6, 12], [7, 10], [10, 11], [12, 9], [14, 11], [12, 15], [10, 17], [8, 15]], 'brassDark');
  line('gold', 6, 12, 8, 11); line('gold', 11, 11, 13, 10); dot(10, 14, 'red');
});

if (process.argv.includes('--sync-mage-rig')) {
  const combat = new URL('../../../apps/web/src/assets/combat/', import.meta.url);
  const atlas = readFileSync(new URL('mage-rig.atlas', combat), 'utf8');
  const atlasPng = new URL('../fontes/combat/mage-rig.png', import.meta.url);
  const canvas = readFileSync(atlasPng);
  const [canvasWidth, canvasHeight] = [canvas.readUInt32BE(16), canvas.readUInt32BE(20)];
  const args = [fileURLToPath(atlasPng)];
  const attachments = [
    ['staff', 'apprentice-staff'],
    ['acolyte-mace', 'acolyte-mace'],
    ['enchanted-grimoire', 'enchanted-grimoire'],
    ['runed-staff', 'runed-staff'],
    ['emberheart-staff', 'emberheart-staff'],
    ['pilgrim-staff', 'pilgrim-staff'],
    ['iron-mace', 'iron-mace'],
  ];
  const pixels = (input) => execFileSync('magick', ['-', '-depth', '8', 'rgba:-'], { input });
  const regions = [];
  for (const [region, name] of attachments) {
    const match = new RegExp(`^${region}\\nbounds: (\\d+),(\\d+),(\\d+),(\\d+)$`, 'm').exec(atlas);
    if (match === null) throw new Error(`Região do atlas ausente ou diferente: ${region}`);
    const [x, y, width, height] = match.slice(1).map(Number);
    const source = new URL(`${name}.png`, output);
    const png = readFileSync(source);
    if (width !== png.readUInt32BE(16) || height !== png.readUInt32BE(20)
      || x + width > canvasWidth || y + height > canvasHeight) {
      throw new Error(`Dimensões incompatíveis na região: ${region}`);
    }
    // Copy alpha within the original rectangle, leaving neighbors and Spine configuration intact.
    args.push(fileURLToPath(source), '-geometry', `+${x}+${y}`, '-define', 'compose:outside-overlay=false', '-compose', 'Src', '-composite');
    regions.push({ name, x, y, width, height, pixels: pixels(png) });
  }
  const packed = execFileSync('magick', [...args, '-strip', 'PNG32:-']);
  const before = pixels(canvas);
  const after = pixels(packed);
  for (let y = 0; y < canvasHeight; y++) for (let x = 0; x < canvasWidth; x++) {
    const region = regions.find((r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height);
    const offset = 4 * (y * canvasWidth + x);
    const expected = region === undefined
      ? before.readUInt32BE(offset)
      : region.pixels.readUInt32BE(4 * ((y - region.y) * region.width + x - region.x));
    if (after.readUInt32BE(offset) !== expected) throw new Error(`O atlas mudou incorretamente no pixel (${x}, ${y}).`);
  }
  writeFileSync(atlasPng, packed);
}
