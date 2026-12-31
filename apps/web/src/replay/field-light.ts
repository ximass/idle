import type { ReplayEvent } from "@medieval-rpg/contracts";
import type Phaser from "phaser";
import { battleHeight, battleWidth } from "./ambience";
import { heavyHit } from "./battle-feedback";
import type { BattlefieldId } from "./sprites";
import { groundPulseMs, groundSpecks, type GroundPulse, LightBudget, preferPulse } from "./terrain-response";

type Point = { x: number; y: number };
export type Contact = { event: Exclude<ReplayEvent, { kind: "knockout" }>; age: number; direct: boolean };

const colors = {
  fire: "#ff802e", frost: "#67ddff", holy: "#ffdb76", healing: "#6bffbb", arcane: "#b89cff",
};

export function spellColor(skill: string) {
  switch (skill) {
    case "fireball": case "meteor": return colors.fire;
    case "ice-lance": case "ice-prison": case "blizzard": return colors.frost;
    case "arcane-barrier": case "arcane-overload": return colors.arcane;
    case "heal": case "divine-miracle": case "cleanse": return colors.healing;
    case "divine-hammer": case "holy-shield": case "holy-bastion": case "holy-judgment":
    case "divine-flame": case "celestial-wrath": return colors.holy;
    default: return undefined;
  }
}

// Cada borda responde quando a frente de ar chega até ela. O retorno é amortecido.
export function gust(distance: number, age: number) {
  const t = (age - distance * 0.55) / 460;
  return t <= 0 || t >= 1 ? 0 : Math.sin(t * Math.PI * 2) * (1 - t) ** 2;
}

export function projection(feet: Point, light: Point) {
  const dx = feet.x - light.x;
  // O plano do chão comprime a profundidade em relação à altura do clarão.
  const dy = (feet.y - light.y) * 1.6;
  const distance = Math.hypot(dx, dy);
  return { x: dx / (distance + 25), y: 0.68 * dy / (distance + 30),
    alpha: Math.max(0, 1 - distance / 330) };
}

/** Uma luz dominante e uma rajada por lado. Acertos simultâneos nunca somam clarões. */
export class FieldLight {
  private readonly mask: Phaser.Textures.CanvasTexture;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly pool: Phaser.GameObjects.Image;
  private readonly lights = new LightBudget();
  private readonly debris: Phaser.GameObjects.Graphics;
  private readonly pulses: (GroundPulse | undefined)[] = [];
  field: BattlefieldId = "fields";
  private readonly reflections: Phaser.GameObjects.Image[] = [];
  left = 0;
  right = 0;

  /** `size` é a área desenhada (o campo fixo ou a vista do mapa); `bounds`, até onde o chão responde. */
  constructor(private readonly scene: Phaser.Scene, private readonly texture: (color: string) => string,
    private size = { width: battleWidth, height: battleHeight }, private readonly bounds: { width: number; height: number } = size) {
    const mask = scene.textures.createCanvas("projected-shadows", size.width, size.height);
    if (!mask) throw new Error("Camada de sombras indisponível.");
    this.debris = scene.add.graphics().setDepth(-1);
    this.mask = mask;
    mask.context.imageSmoothingEnabled = false;
    this.shadow = scene.add.image(0, 0, mask.key).setOrigin(0).setDepth(-2).setVisible(false);
    this.pool = scene.add.image(0, 0, "__WHITE").setDepth(-3).setVisible(false);
  }

  resize(width: number, height: number) {
    this.size = { width, height };
    this.mask.setSize(width, height);
    this.mask.context.imageSmoothingEnabled = false;
    this.shadow.setTexture(this.mask.key).setVisible(false);
  }

  reset() {
    this.lights.clear();
    this.pulses.length = 0;
    this.debris.clear();
    for (const image of this.reflections) image.setVisible(false);
    this.left = this.right = 0;
    this.shadow.setVisible(false);
    this.pool.setVisible(false);
  }

  illuminate(point: Point, color: string, power: number, elevation = 20) {
    this.lights.offer({ x: point.x, y: point.y - elevation }, color, power);
  }

  contact({ event, direct, age }: Contact, point: Point) {
    if (age < 0 || age >= 760) return;
    if (event.kind === "attack") {
      if (!direct || !event.hit || !event.damage) return;
      const strength = heavyHit(event) ? 1 : 0.4;
      if (age < groundPulseMs) {
        const side = Number(point.x >= battleWidth / 2);
        this.pulses[side] = preferPulse(this.pulses[side], { x: point.x, y: point.y, age, strength });
      }
      const left = strength * gust(point.x, age);
      const right = strength * gust(battleWidth - point.x, age);
      if (Math.abs(left) > Math.abs(this.left)) this.left = left;
      if (Math.abs(right) > Math.abs(this.right)) this.right = right;
      const color = spellColor(event.skillId ?? "") ?? (strength === 1 ? colors.holy : undefined);
      if (color) this.illuminate(point, color, (1 - age / 760) ** 2 * (strength === 1 ? 1 : 0.75));
    } else if (event.amount > 0) this.illuminate(point, colors.healing, 0.72 * (1 - age / 760) ** 2);
  }

  draw(actors: Iterable<{ sprite: Phaser.GameObjects.Image }>, origin: Point = { x: 0, y: 0 }) {
    for (const pulse of this.pulses) {
      if (pulse) {
        for (const p of groundSpecks(this.field, pulse, this.bounds)) {
          this.debris.fillStyle(p.color, p.alpha).fillRect(p.x, p.y, p.w, p.h);
        }
      }
    }
    const sources = this.lights.sources();
    const light = sources[0];
    if (!light) return;
    // Quando três magias coincidem, o total das opacidades dos reflexos continua
    // limitado ao de um único clarão; o HUD e as silhuetas ficam acima do chão.
    const divisor = Math.max(1, sources.reduce((sum, lamp, i) => sum + lamp.power * (i ? 0.55 : 1), 0));
    sources.slice(1).forEach((other, i) => {
      let image = this.reflections[i];
      if (!image) {
        image = this.scene.add.image(0, 0, "__WHITE").setDepth(-3);
        this.reflections[i] = image;
      }
      image.setTexture(this.texture(other.color)).setPosition(other.x, other.y + 8)
        .setDisplaySize(144, 79).setAlpha(0.82 * 0.55 * other.power / divisor).setVisible(true);
    });
    const size = 145 + 128 * light.power;
    this.pool.setTexture(this.texture(light.color)).setPosition(light.x, light.y + 8)
      .setDisplaySize(size, size * 0.59).setAlpha(0.82 * light.power / divisor).setVisible(true);
    const ctx = this.mask.context;
    ctx.clearRect(0, 0, this.size.width, this.size.height);
    for (const { sprite } of actors) {
      if (!sprite.visible || sprite.alpha < 1) continue;
      const nearest = sources.reduce((best, candidate) =>
        candidate.power / (50 + Math.hypot(sprite.x - candidate.x, sprite.y - candidate.y)) >
        best.power / (50 + Math.hypot(sprite.x - best.x, sprite.y - best.y)) ? candidate : best);
      const { x, y, alpha } = projection(sprite, nearest);
      const frame = sprite.frame;
      const source = frame.source.image;
      if (!source || !alpha) continue;
      ctx.save();
      ctx.globalAlpha = alpha * nearest.power / light.power;
      ctx.setTransform(sprite.scaleX, 0, -x, -y, sprite.x - origin.x, sprite.y - 2 - origin.y);
      ctx.drawImage(source, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight,
        -sprite.displayOriginX, -sprite.displayOriginY, frame.cutWidth, frame.cutHeight);
      ctx.restore();
    }
    ctx.save();
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = "#100f22";
    ctx.fillRect(0, 0, this.size.width, this.size.height);
    ctx.restore();
    this.shadow.setPosition(origin.x, origin.y).setAlpha(0.56 * light.power).setVisible(true);
  }
}
