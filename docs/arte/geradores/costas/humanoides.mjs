import { drawing, ramp, stride } from './volume.mjs';

const ink = 0x090909ff;
const boot = ramp('090000 120909 241b12 362d24 483f36');
const trousers = ramp('120909 241b12 2d2424 3f3f36 5a5a51');
const hood = ramp('090909 121b1b 12241b 24362d 2d4836 486348');
const cloak = ramp('120909 2d1212 481b1b 632424 7e362d');
const leather = ramp('241b12 3f2d24 63482d 876c48 ab8751');
const brass = ramp('241209 361b12 5a3624 7e482d ab6c3f d8905a');
const steel = ramp('1b1212 3f3f48 6c6c7e b4b4bd e1e1ea ffffff');
const bone = ramp('36362d 635a51 a29987 d8cfbd fcf3e1');
const sash = ramp('090909 121b1b 243f3f 365151');
const hat = ramp('090000 1b1212 2d2424 483f36 635151');

export function humanoid(id, size, frame) {
  const captain = id === 'outlaw-captain', warden = id === 'bone-warden';
  const { dot, limb, oval, finish } = drawing(size, ink);
  const { step, swing, bob } = stride(frame);
  const x = captain ? 32 : warden ? 22 : 26;
  const floor = size.frameHeight-21;
  const y = floor - 33 + bob, arm = swing(), drift = swing(7);

  // Apoio alternado, com a sola visível quando o pé sobe atrás do corpo.
  for (const side of [-1,1]) {
    const [dx, lift] = step(side === 1 ? 0 : 4, 5, 4);
    const knee = x + side*7 + Math.round(dx/2);
    const foot = x + side*9 + dx, ankle = floor-4-lift;
    limb(warden ? bone : trousers, [x+side*5,y+11,4], [knee,y+20-lift,3], [foot,ankle,2.6]);
    if (!warden) limb(boot, [knee,y+22-lift,3.1], [foot,ankle,3.3]);
    oval(warden ? bone : boot, foot-2, ankle+1, 5, 2);
    limb(boot, [foot-5,ankle+2,.8], [foot+1,ankle+2,.9]);
  }
  // O punho armado passa por trás do ombro. Lâmina e guarda ficam do lado esquerdo da silhueta.
  const fist = x-(warden ? 16 : captain ? 22 : 19)+arm, hand = y+arm;
  limb(warden ? bone : captain ? leather : hood, [x-7,y-5,4], [x-13,y+2,3], [fist,hand,2]);
  if (warden) {
    limb(boot, [fist,hand-11,1.7], [fist,hand+2,1.7]);
    limb(brass, [fist-6,hand,1.6], [fist+6,hand,1.6]);
    limb(bone, [fist,hand+3,3.4], [fist-2,hand+22,3.5], [fist-3,hand+28,.7]);
    limb(trousers, [fist+1,hand+3,.9], [fist-1,hand+23,.7]);
  } else {
    limb(steel, [fist-1,hand-2,2], [fist-(captain ? 10 : 8),hand-(captain ? 14 : 9),.7]);
    limb(leather, [fist-4,hand+1,1], [fist+2,hand-4,1]);
  }
  oval(warden ? bone : leather, fist, hand, 2, 2);

  oval(warden ? brass : leather, x, y+4, 10, 11);
  limb(boot, [x-9,y+11,1.7], [x+9,y+10,1.7]);
  if (warden) {
    limb(sash, [x+4,y+13,5], [x+7+drift,y+22,3], [x+10+drift,y+26,.6]);
    for (let i = 0; i < 3; i++) limb(brass, [x-8,y-5+i*5,3], [x+7,y-6+i*5,3]);
    limb(boot, [x-6,y-7,1], [x+4,y+9,1.1]);
    for (const side of [-1,1]) oval(brass, x+side*10, y-8, 5, 4);
    limb(bone, [x+11,y-5,2.7], [x+15-arm,y+4,2], [x+11-arm,y+11,1.6]);
    oval(bone, x+11-arm, y+11, 2, 2);
    limb(bone, [x,y-8,2], [x-2,y-15,2]);
    oval(bone, x-3, y-21, 7, 7);
    oval(bone.slice(0,4), x-2, y-17, 5, 3);
    for (const [dx,dy] of [[-2,-26],[-1,-25],[-2,-24],[-2,-23]]) dot(x+dx,y+dy,bone[1]);
  } else {
    const cloth = captain ? cloak : hood;
    // A barra da capa segue o quadril com um tempo de atraso.
    for (let i = -2; i <= 2; i++) {
      const hem = y+17+(i+2)%2*3+(captain ? 2 : 0);
      const end = x+5+i*5+drift;
      limb(cloth, [x+2+i*3,y-5,4], [x+3+i*4,y+9,4], [end,hem,3.4]);
      if (captain) limb(leather, [end-2,hem+2,1], [end+2,hem+1,.8]);
    }
    if (captain) {
      for (const side of [-1,1]) oval(steel, x+side*10, y-7, 6, 4);
      oval(boot, x-2, y-15, 7, 8);
      oval(hat, x-3, y-23, 8, 6);
      limb(cloak, [x+2,y-23,2], [x+11,y-27+drift,2.4], [x+15,y-28+drift,.6]);
      limb(cloak, [x+1,y-23,1.6], [x+12,y-22+drift,1]);
      limb(leather, [x-10,y-21,1.3], [x+5,y-21,1.4]);
      oval(hat, x-3, y-19, 12, 2);
    } else {
      oval(hood, x-3, y-13, 9, 9);
      limb(hood, [x,y-14,6], [x+10,y-11+drift,1]);
      limb(hood, [x-10,y-6,3], [x+4,y-5,4], [x+10,y-7,2]);
    }
  }
  return finish();
}
