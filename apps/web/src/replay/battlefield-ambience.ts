import type Phaser from "phaser";
import { battleHeight, battleWidth, battlefieldMoods, moteAt, windAt } from "./ambience";
import { FieldLight } from "./field-light";
import { edgeResponse } from "./terrain-response";
import type { BattlefieldId } from "./sprites";

/** Luz e sombra são texturas macias, criadas só na troca de localidade e desenhadas abaixo dos combatentes. */
function glow(scene: Phaser.Scene, key: string, color: string): string {
  if (scene.textures.exists(key)) return key;
  const texture = scene.textures.createCanvas(key, 96, 96);
  if (!texture) return "__WHITE";
  const ctx = texture.context;
  const gradient = ctx.createRadialGradient(48, 48, 0, 48, 48, 47);
  gradient.addColorStop(0, color);
  gradient.addColorStop(0.47, `${color}91`);
  gradient.addColorStop(0.77, `${color}39`);
  gradient.addColorStop(1, `${color}00`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 96, 96);
  texture.update();
  return key;
}

/**
 * Reaproveita os pixels nas bordas do cenário em uma camada com topo esmaecido.
 * O fundo pintado continua no lugar; só a folhagem periférica ganha deslocamento.
 */
function foreground(scene: Phaser.Scene, field: BattlefieldId, index: number, x: number, y: number, width: number, height: number): string | null {
  const key = `ambience-edge:${field}:${index}`;
  if (scene.textures.exists(key)) return key;
  const texture = scene.textures.createCanvas(key, width, height);
  if (!texture) return null;
  const ctx = texture.context;
  ctx.imageSmoothingEnabled = false;
  texture.drawFrame(field, undefined, -x, -y, false);
  ctx.save();
  ctx.globalCompositeOperation = "destination-in";
  const feather = ctx.createLinearGradient(0, 0, 0, height);
  feather.addColorStop(0, "#00000000");
  feather.addColorStop(0.35, "#00000038");
  feather.addColorStop(0.86, "#000000d0");
  feather.addColorStop(1, "#000000ee");
  ctx.fillStyle = feather;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = "destination-in";
  const side = index === 0 ? ctx.createLinearGradient(width, 0, 0, 0) : ctx.createLinearGradient(0, 0, width, 0);
  side.addColorStop(0, "#00000000");
  side.addColorStop(0.56, "#000000ff");
  ctx.fillStyle = side;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
  texture.update();
  return key;
}

export class BattlefieldAmbience {
  readonly effects: FieldLight;
  private readonly fog: Phaser.GameObjects.Image[];
  private readonly landmark: Phaser.GameObjects.Image;
  private field: BattlefieldId = "fields";
  private readonly light: Phaser.GameObjects.Image;
  private readonly shade: Phaser.GameObjects.Image;
  private readonly far: Phaser.GameObjects.Graphics;
  private readonly near: Phaser.GameObjects.Graphics;
  private readonly edges: { image: Phaser.GameObjects.Image; x: number; y: number }[] = [];
  private mood: (typeof battlefieldMoods)[BattlefieldId] = battlefieldMoods.fields;
  private drawn: number | null = null;
  private enabled: boolean;

  constructor(private readonly scene: Phaser.Scene, enabled: boolean) {
    this.enabled = enabled;
    const tint = (color: string) => glow(scene, `field-light:${color}`, color);
    this.effects = new FieldLight(scene, tint);
    this.fog = Array.from({ length: 4 }, () => scene.add.image(0, 0, "__WHITE").setDepth(-18).setVisible(false));
    this.landmark = scene.add.image(0, 0, "__WHITE").setDepth(-19).setVisible(false);
    this.light = scene.add.image(0, 0, "__WHITE").setDepth(-21).setVisible(false);
    this.shade = scene.add.image(0, 0, "__WHITE").setDepth(-22).setVisible(false);
    this.far = scene.add.graphics().setDepth(-20);
    this.near = scene.add.graphics().setDepth(battleHeight);
  }

  setField(field: BattlefieldId): void {
    this.field = field;
    this.effects.field = field;
    this.mood = battlefieldMoods[field];
    this.effects.reset();
    this.landmark.setVisible(false);
    for (const wisp of this.fog) wisp.setVisible(false);
    this.light.setTexture(glow(this.scene, `ambience-light:${field}`, this.mood.light));
    this.shade.setTexture(glow(this.scene, `ambience-shade:${field}`, this.mood.shade));
    for (const { image } of this.edges.splice(0)) image.destroy();
    this.mood.edges.forEach(([x, y, width, height], index) => {
      const key = foreground(this.scene, field, index, x, y, width, height);
      if (key) this.edges.push({ image: this.scene.add.image(x, y, key).setOrigin(0).setDepth(battleHeight - 1).setVisible(this.enabled), x, y });
    });
    this.drawn = null;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.effects.reset();
    this.landmark.setVisible(false);
    for (const wisp of this.fog) wisp.setVisible(false);
    this.light.setVisible(enabled);
    this.shade.setVisible(enabled);
    for (const { image } of this.edges) image.setVisible(enabled);
    this.far.clear();
    this.near.clear();
    this.drawn = null;
  }

  private drawRegion(time: number, wind: number, drift: number) {
    const field = this.field;
    const pulse = 0.5 + 0.5 * Math.sin(time * Math.PI / 2000);
    if (field === "fang-den" || field === "hollow-oak-clearing" || field === "mist-hollow") {
      const oak = field === "hollow-oak-clearing";
      const vale = field === "mist-hollow";
      const x = oak ? 256 : vale ? 92 : 59;
      const y = oak ? 112 : vale ? 85 : 60;
      const color = oak ? "#ff9c33" : vale ? "#95a6ff" : "#60e7ff";
      this.landmark.setTexture(glow(this.scene, `field-light:${color}`, color)).setVisible(true)
        .setPosition(x, y).setDisplaySize(75 + 22 * pulse, 85 + 18 * pulse).setAlpha(0.26 + pulse * 0.24);
      for (let i = 0; i < 10; i++) {
        const t = ((time / 3000 + i * 0.37) % 1 + 1) % 1;
        const px = Math.round(x + (i * 17 % 33) - 16 + Math.sin(7 * t + i) * 5);
        this.far.fillStyle(oak ? 0xffdb73 : 0xb7f9ff, Math.sin(t * Math.PI) * 0.88)
          .fillRect(px, Math.round(y + 22 - t * 65), 2, 2);
      }
      if (!oak) {
        this.fog.forEach((wisp, i) => {
          wisp.setTexture(this.light.texture.key).setVisible(true)
            .setPosition(Math.round(i * 146 + 46 + wind * (i + 1) * 13), 101 + i % 2 * 13)
            .setDisplaySize(288, 22 + i * 4).setAlpha((vale ? 0.32 : 0.18) + drift * 0.055);
        });
      }
      return;
    }
    // Feixes entre as copas, inclinados na direção da luz pintada.
    const thicket = field === "whispering-thicket";
    const start = thicket ? 122 : field === "fields" ? 208 : 320;
    for (const gap of [0, 17, 52, 61]) {
      const x = Math.round(start + gap + wind * 12);
      this.far.fillStyle(this.mood.mote, (thicket ? 0.052 : 0.083) + drift * 0.025)
        .fillTriangle(x, 0, x + 9, 0, x + 94, 145)
        .fillTriangle(x, 0, x + 94, 145, x + 65, 145);
    }
  }

  draw(elapsedMs: number): void {
    if (!this.enabled) return;
    const tick = Math.floor(elapsedMs / 42);

    const time = tick * 42;
    const wind = windAt(time);
    const drift = windAt(time + 3_700);
    const { mist, mote, leaf } = this.mood;
    this.edges.forEach(({ image, x, y }, index) => {
      const sway = index % 2 ? drift : wind;
      const gust = index === 0 ? this.effects.left : this.effects.right;
      const side = index === 0 ? -1 : 1;
      const bend = edgeResponse(this.field, gust);
      image.setPosition(x + Math.round(side * (bend - sway * 3)), y + Math.round(sway * 2 + bend * 0.4))
        .setAlpha(Math.min(0.91, 0.58 + Math.abs(gust) * 0.36));
    });
    if (tick === this.drawn) return;
    this.drawn = tick;
    this.light.setVisible(true).setPosition(Math.round((mist ? 267 : 226) + wind * 33), mist ? 134 : 100)
      .setDisplaySize(mist ? 400 : 340, mist ? 91 : 112).setAngle(mist ? -8 : -18)
      .setAlpha(mist ? 0.22 + drift * 0.045 : 0.23 + drift * 0.06);
    this.shade.setVisible(true).setPosition(Math.round(117 + drift * 31), mist ? 177 : 79)
      .setDisplaySize(319, mist ? 111 : 130).setAngle(-15).setAlpha(0.24);
    this.far.clear();
    this.near.clear();
    this.drawRegion(time, wind, drift);
    for (let i = 0; i < 23; i++) {
      const near = i >= 15;
      const { x, y, alpha, size, tilt } = moteAt(i, time, near, mist);
      if (alpha < 0.09 || x < 1 || x >= battleWidth - 2 || y >= battleHeight - 1) continue;
      const graphics = near ? this.near : this.far;
      graphics.fillStyle(near ? leaf : mote, alpha).fillRect(x, y, size, near && !mist ? 2 : 1);
      if (near && !mist) graphics.fillStyle(mote, alpha * 0.52).fillRect(x + tilt, y - 1, 2, 1);
    }
  }
}
