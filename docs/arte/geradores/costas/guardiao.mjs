import { get } from './pixels.mjs';
import { drawing, ramp, stride } from './volume.mjs';

const bark = ramp('090909 1b1212 2d241b 483624 635136 876c51 ab9063');
const moss = ramp('090909 1b3624 365a36 487e48 75ab5a');

export function oak(size, frame, front) {
  const { dot, oval, limb, finish } = drawing(size, 0x090909ff);
  const { swing, step, cycle } = stride(frame);
  const y = cycle([1,0,-1,-1]);
  const x = swing();
  const twig = bark.slice(0,4);

  for (const [side, shoulder] of [[-1,32],[1,94]]) {
    const hand = shoulder + side*23 - x*2, wrist = 57 + side*(6+x*2) + y;
    limb(bark, [shoulder+x,37+y,10], [shoulder+side*16,38+y,8], [hand,wrist,6]);
    for (const dx of [-7,0,7]) limb(twig, [hand,wrist,4], [hand+dx,wrist+16-Math.abs(dx),.8]);
  }
  oval(bark, 63+x, 58+y, 38, 49);
  oval(bark, 63, 85+y, 41, 18);
  // Fendas na casca no lugar do oco iluminado da face. O veio acompanha o balanço do tronco.
  for (let i = -4; i <= 4; i++) {
    const sx = 63+x+i*7;
    const top = 16+y+Math.abs(i)*4;
    limb(i>1 ? twig : bark, [sx,top,5], [sx+3,51+y,6], [sx-2,88+y,5]);
    limb(twig, [sx-2,top+5,.7], [sx,52+y,1.2], [sx-4,72+y,.6]);
  }
  for (const [cx,cy,r] of [[46,42,8],[75,61,6]]) {
    oval(bark, cx+x, cy+y, r, r+4);
    oval(twig, cx+x, cy+y, r-3, r);
    oval(bark, cx+x, cy+y, r-5, r-3);
    oval(moss, cx+x-2, cy+y-r, r, 3);
  }
  for (const [sx,tx,ty,phase] of [[38,12,107,2],[83,112,106,6],[52,49,113,0],[73,91,113,4]]) {
    const [dx,lift] = step(phase,5,5);
    limb(bark, [sx,86+y,12], [Math.round((sx+tx)/2)+dx,101-lift,9], [tx+dx,ty-lift,5]);
    oval(twig, tx+dx, ty-lift, 7, 4);
    if (phase === 2 || phase === 4) oval(moss, sx, 81+y, 7, 3);
  }
  // Mesmo topo da copa frontal. A folhagem oculta as pontas dos galhos em ambas as vistas.
  for (let row=0; row<27; row++) for (let col=0; col<front.w; col++) {
    const pixel = get(front, col, row);
    if ((pixel & 255) && (row < 16 || (pixel >>> 16 & 255) > (pixel >>> 24))) {
      dot(col+swing(7), row+y, pixel);
    }
  }
  return finish();
}
