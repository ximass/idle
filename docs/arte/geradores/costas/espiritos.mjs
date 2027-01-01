import { drawing, ramp, stride } from './volume.mjs';

const fire = ramp('00091b 122d5a 24517e 367e99 48b4a2 90eabd e1fff3 ffffff');
const veil = ramp('09091b 121b36 242d5a 3f5187 6c87b4');
const frost = ramp('242d5a 3f5187 6c87b4 abbdd8 e1f3fc ffffff');

export function wisp(size, frame) {
  const { dot, oval, limb, finish } = drawing(size, fire[0]);
  const { swing, cycle } = stride(frame);
  // O núcleo se afasta para o alto à esquerda. Os rastros frios passam por cima dele.
  const y = cycle([0,-1,-2,-1,0,1,2,1]);
  for (const [i, [x, end, top]] of [[9,4,11],[14,11,2],[21,23,6],[26,32,17]].entries()) {
    const tip = end+swing(i);
    limb(fire, [x,33+y,7], [x-1,23+y,5], [tip,top+y,.65]);
    limb(fire.slice(4), [x,30+y,3], [tip,top+5+y,.6]);
  }
  oval(fire.slice(1,7), 17, 33+y, 13, 11);
  for (const [i, x] of [12,19,25].entries()) {
    limb(fire.slice(1,6), [x,37+y,5], [x+4,32+y,4], [x+9+swing(i),24+i*2+y,.7]);
  }
  for (const [i,[x,top]] of [[31,9],[37,15],[40,8],[38,30]].entries()) dot(x+swing(i),top+y,fire[4]);
  return finish();
}

export function banshee(size, frame) {
  const { dot, oval, limb, finish } = drawing(size, veil[0]);
  const { swing, cycle } = stride(frame);
  const y = cycle([0,-1,-2,-1,0,1,2,1]);
  // Mão estendida e farrapos translúcidos sob os cabelos.
  limb(frost, [24,23+y,5], [15,29+y,3], [6,25+y+swing(),2.5]);
  for (const dy of [-4,0,4]) limb(frost, [6,25+y+swing(),1.3], [1,25+y+swing()+dy,.6]);
  for (let i=0; i<4; i++) {
    const cx = 19+i*8, end = 63 - i%2*5;
    for (let row = 32; row <= end; row++) {
      const drift = Math.round((swing(i)+5)*(row-32)/26);
      for (let dx=-6; dx<=6; dx++) if ((row+dx)%2 === 0 && Math.abs(dx) < (end-row)/3+1) {
        dot(cx+dx+drift,row+y,frost[Math.max(0,3-Math.floor((row-32)/10))]);
      }
    }
  }
  oval(frost, 30, 32+y, 12, 15);
  oval(veil, 28, 12+y, 11, 11);
  // Mechas azuis em camadas.
  for (let i=0; i<6; i++) {
    const x = 17+i*4, tip = x+8+swing(i), length = [32,44,50,42,47,38][i];
    limb(i%2 ? veil : veil.slice(0,4), [x+2,8+y,3], [x+4,18+y,4], [tip-2,length-9+y,3], [tip+3,length+y,.8]);
  }
  limb(veil, [31,5+y,4], [44,8+y,4], [51,17+y,3], [54+swing(1),29+y,.7]);
  return finish();
}
