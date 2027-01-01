import { drawing, ramp, stride } from './volume.mjs';

const fur = {
  'wild-boar': ramp('211820 37242a 523138 754448 99634f b98463 d7a676 f3d7a6'),
  'bristleback-boar': ramp('221921 36282a 4e3c34 6b5642 92744a a98e57 c6ac71 f3d49a'),
  'ancient-tusk': ramp('171622 2b2833 423b45 625356 8a695f ae866a d9ad85 ffdfad'),
  'forest-bear': ramp('211821 352629 493330 664234 8f6140 b2804f d5aa69 f9d794'),
};

export function boar(id, size, frame) {
  const p = fur[id], coat = p.slice(0, 4), dark = p.slice(0, 3);
  const { dot, oval, limb, finish } = drawing(size, p[0]);
  const { bob, swing, step, cycle } = stride(frame);
  const nod = cycle([0,1,0,-1]) + Math.sign(swing(1));
  // Joelhos voltados para a frente, jarretes para trás e cascos perto da câmera.
  for (const [x, y, phase] of [[16,38,2],[30,37,6],[39,43,0],[54,43,4]]) {
    const [dx, lift] = step(phase, 3, 3);
    const foot = x+dx, bottom = y-lift;
    limb(phase === 6 ? dark : coat, [x,26+bob,4], [x-2,31+bob,3], [foot+2,bottom-5,2], [foot,bottom,1.5]);
    oval(dark, foot-1, bottom, 2, 1);
  }
  oval(coat, 14, 16+nod, 10, 9, -.19);
  oval(p.slice(1,4), 8, 21+nod, 6, 4);
  limb(coat, [13,12+nod,3], [9,5+nod,.6]);
  const tusk = id === 'ancient-tusk';
  limb(tusk ? p.slice(5) : p.slice(2,6), [7,23+nod,tusk ? 2.6 : 1.6], [4,21+nod,1.6], [3,(tusk ? 12 : 17)+nod,.6]);
  oval(coat, 29, 19+bob, 18, 15, .22);
  oval(coat, 39, 23+bob, 16, 13, .28);
  // Crina em escada da nuca até o dorso.
  for (let i = 0; i < 12; i++) {
    const x = 14+i*3, y = bob + 3 + Math.round(Math.abs(4-i)*1.65);
    limb(i%4 ? dark : coat, [x,y+5,2.8], [x+3,y-i%3,.55]);
  }
  oval(dark, 30, 14+bob, 13, 5, .25);
  oval(coat, 39, 27+bob, 10, 11, .15);
  oval(p.slice(0,3), 49, 24+bob, 8, 10, .23);
  for (const [x, y] of [[18,14],[26,16],[33,18],[35,21],[39,24],[49,19]]) {
    dot(x,y+bob,p[1]);
    dot(x+1,y+bob,p[1]);
    dot(x+2,y+1+bob,p[1]);
  }
  limb(dark, [47,20+bob,2], [56,24+bob,1.6], [59+swing(1),32+bob,1.1]);
  limb(coat, [59+swing(1),31+bob,2], [61+swing(1),35+bob,.7]);
  return finish();
}

export function bear(id, size, frame) {
  const p = fur[id], coat = p.slice(0,6), dark = p.slice(0,4);
  const { oval, limb, finish } = drawing(size, p[0]);
  const { step, cycle, swing } = stride(frame);
  const bob = cycle([1,0,-1,-1]), nod = cycle([0,1,0,-1]) + Math.sign(swing(1));
  for (const [x, y, phase] of [[18,46,2],[36,44,6],[46,51,0],[65,51,4]]) {
    const [dx, lift] = step(phase, 4, 4);
    limb(phase === 6 ? dark : coat, [x,31+bob,9], [x+dx,y-lift-1,6]);
    oval(dark, x+dx-1, y-lift, 7, 3);
  }
  oval(p.slice(2,7), 10, 22+nod, 7, 5);
  oval(coat, 18, 16+nod, 12, 11);
  for (const x of [11,25]) oval(coat, x, 6+nod, 4, 4);
  for (let i = 0; i < 7; i++) {
    const x = 31+5*i, y = 1+bob+Math.round(i*1.8);
    limb(coat, [x,y+4,1.6], [x+2,y,.5]);
  }
  oval(coat, 34, 19+bob, 17, 17);
  oval(coat, 45, 24+bob, 23, 17, .27);
  oval(coat, 61, 27+bob, 12, 15);
  oval(coat, 47, 31+bob, 13, 14, .2);
  oval(dark, 58, 28+bob, 5, 5);
  oval(coat, 58+swing(1), 28+bob, 4, 4);
  return finish();
}

export function spider(id, size, frame) {
  const elite = id === 'veiled-weaver';
  const p = elite ? ramp('141925 23313b 374755 4a6270 647f86 80a6a1 a8c8b4 d7ead2')
    : ramp('161526 262339 3e3452 56425f 775665 a46d6e ce9988 eac1a1');
  const { dot, oval, limb, finish } = drawing(size, p[0]);
  const { cycle, step, swing } = stride(frame);
  const y = cycle([1,0,-1,-1]) + (elite ? 3 : 0);
  const x = elite ? 3 : 0;
  // As oito patas alternam em dois grupos diagonais. A curva da perna fica visível acima do corpo.
  const legs = [[17,5,4,22],[32,2,24,19],[46,4,56,23],[58,9,66,32],
    [9,17,1,35],[16,23,10,43],[27,29,23,47],[54,26,63,47]];
  for (const [i,[kx,ky,tx,ty]] of legs.entries()) {
    const [dx,lift] = step((i % 2 ^ (i>=4 ? 1 : 0))*4, 3, 4);
    const knee = [x+kx+Math.round(dx/2),ky+y-Math.round(lift/2),2.4];
    limb(p.slice(0,i<4 ? 2 : 3), [x+22+i*2,26+y,3.4], knee,
      [x+tx+dx,ty-lift+(elite ? 10 : 0),1.15]);
  }
  const carapace = p.slice(0,5);
  oval(carapace, x+23, 21+y, 13, 9, .15);
  if (elite) for (let i=0; i<4; i++) limb(p.slice(4), [x+16+i*4,17+y,1.7], [x+14+i*4,11+y,.65]);
  const cx = x+42, cy = (elite ? 34 : 28)+cycle([0,1,0,-1]);
  oval(carapace, cx, cy, elite ? 19 : 17, elite ? 18 : 15, .21);
  // A mancha dorsal e o véu seguem o abdômen, um quadro depois do tórax.
  const spot = elite ? p.slice(5) : p.slice(3,6);
  oval(spot, cx-2, cy-5, 6, 7, .2);
  oval(spot, cx, cy+2, 3, 3);
  if (elite) {
    for (let i = 0; i < 48; i++) {
      const angle = i*Math.PI/24;
      for (const r of [10,16]) dot(cx+Math.cos(angle)*r, cy+Math.sin(angle)*r, p[i%2 ? 4 : 6]);
    }
    for (const offset of [-11,1,12]) for (let i = 0; i <= 16; i+=2) {
      dot(cx+offset+Math.round((swing(6)+offset/4)*i/16), cy+6+i, p[6]);
    }
  }
  return finish();
}
