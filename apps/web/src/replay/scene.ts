import type { ReplayCombatant, ReplayEvent } from "@medieval-rpg/contracts";
import Phaser from "phaser";
import { characterLayers, characterTextures, spriteFrame } from "../content/character-sprite";
import { battlefieldTextures } from "./sprites";
import { type BattleTimeline, frameAt, type ReplaySpeed } from "./timeline";

const width = 512;
const height = 288;
export type Stance = "combat" | "searching" | "recovering" | "waiting";
export interface BattleFeed {
  timeline: BattleTimeline;
  key: string;
  stance: Stance;
  live: boolean;
}

export interface ReplayCallbacks {
  readonly onReady: () => void;
  readonly onProgress: (atMs: number) => void;
  readonly onEnd: () => void;
}

interface Actor {
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  x: number;
  y: number;
  ranged: boolean;
  ally: boolean;
}

class BattleScene extends Phaser.Scene {
  private readonly actors = new Map<string, Actor>();
  private readonly labels: Phaser.GameObjects.Text[] = [];
  private ink!: Phaser.GameObjects.Graphics;
  private atMs = 0;
  private motionMs = 0;
  private playing = false;
  private ready = false;
  private speed: ReplaySpeed = 1;

  constructor(private feed: BattleFeed, private readonly callbacks: ReplayCallbacks) { super("battle"); }

  preload(): void {
    for (const [id, url] of Object.entries({ ...battlefieldTextures, ...characterTextures })) this.load.image(id, url);
  }

  create(): void {
    this.add.image(0, 0, "fields").setOrigin(0);
    this.ink = this.add.graphics().setDepth(height + 1);
    this.ready = true;
    this.populate();
    this.draw();
    this.callbacks.onReady();
  }

  private textureFor(fighter: ReplayCombatant): string {
    if (fighter.classId === null) {
      return fighter.monsterId && this.textures.exists(fighter.monsterId) ? fighter.monsterId : "warrior";
    }

    const layers = characterLayers(fighter.classId, fighter.equipmentAppearance);
    const id = `character:${layers.map(({ texture }) => texture).join(":")}`;
    if (this.textures.exists(id)) return id;
    const texture = this.textures.createCanvas(id, spriteFrame.width, spriteFrame.height);
    if (texture === null) return "warrior";
    for (const layer of layers) texture.drawFrame(layer.texture, undefined, layer.x, layer.y, false);
    texture.update();
    return id;
  }

  private populate(): void {
    for (const actor of this.actors.values()) {
      actor.sprite.destroy();
      actor.shadow.destroy();
    }
    this.actors.clear();
    const { timeline, stance } = this.feed;
    for (const [index, fighter] of timeline.combatants.entries()) {
      const ally = fighter.side === "player";
      const ranged = fighter.classId === "mage";
      const x = stance !== "combat" ? 250 : ally ? (ranged ? 170 : 220) - index * 18 : 295 + (index - 1) * 25;
      const y = ally ? 183 - index * 13 : 165 + (index - 1) * 15;
      const sprite = this.add.image(x, y, this.textureFor(fighter))
        .setOrigin(fighter.classId === null ? 0.5 : spriteFrame.anchorX / spriteFrame.width, 1);
      const shadow = this.add.ellipse(x, y - 3, fighter.classId === null ? sprite.width * 0.65 : 32, 10, 0x17251a, 0.42).setDepth(1);
      this.actors.set(fighter.id, { sprite, shadow, x, y, ranged, ally });
    }
  }

  setFeed(next: BattleFeed): void {
    const changed = next.key !== this.feed.key;
    this.feed = next;
    if (changed || (next.live && next.timeline.durationMs - this.atMs > 3200)) {
      this.atMs = next.live ? Math.max(0, next.timeline.durationMs - 1400) : 0;
      this.motionMs = 0;
    }
    if (this.ready) {
      if (changed) this.populate();
      else {
        for (const fighter of next.timeline.combatants) {
          const actor = this.actors.get(fighter.id);
          if (!actor) continue;
          const texture = this.textureFor(fighter);
          if (texture !== actor.sprite.texture.key) actor.sprite.setTexture(texture);
        }
      }
      this.draw();
    }
  }

  private drawActor(fighter: ReplayCombatant, down: boolean): void {
    const actor = this.actors.get(fighter.id);
    if (!actor) return;
    const { sprite, x, y, ally } = actor;
    const walking = this.feed.stance === "searching";
    const stride = this.motionMs / 210;
    const travel = walking ? Math.sin(this.motionMs / 1900) * 24 : 0;
    const bob = down ? 0 : walking ? Math.abs(Math.sin(stride)) * 3 : Math.sin(this.motionMs / 290 + x) * 1.1;
    sprite.setPosition(Math.round(x + travel), Math.round(y - bob - travel * 0.17)).setDepth(y);
    sprite.setScale(walking && Math.cos(this.motionMs / 1900) < 0 ? -1 : 1, 1);
    sprite.setAngle(down ? (ally ? -65 : 65) : 0).setAlpha(down ? 0.55 : 1).clearTint();
    actor.shadow.setPosition(sprite.x, y - travel * 0.17 - 3);
  }

  private drawHealth(id: string, hp: number, maxHp: number): void {
    const actor = this.actors.get(id);
    if (!actor) return;
    const { sprite, ally } = actor;
    const left = Math.round(sprite.x - 23);
    const top = sprite.y - sprite.height - 12;
    this.ink.fillStyle(0x211d18).fillRect(left, top, 46, 7);
    this.ink.fillStyle(0x57453b).fillRect(left + 1, top + 1, 44, 5);
    const fill = Math.round(42 * hp / maxHp);
    this.ink.fillStyle(ally ? 0x4c9b66 : 0xb53f39).fillRect(left + 2, top + 2, fill, 3);
    this.ink.fillStyle(ally ? 0xb3e599 : 0xffa167).fillRect(left + 2, top + 2, fill, 1);
  }

  private strike(source: Actor, target: Actor, progress: number): void {
    if (source.ranged) {
      const x = Phaser.Math.Linear(source.x + 16, target.x, progress);
      const y = Phaser.Math.Linear(source.y - 40, target.y - 19, progress);
      this.ink.fillStyle(0x4588e2, 0.8).fillCircle(x - 3, y, 6);
      this.ink.fillStyle(0xbffaff).fillCircle(x, y, 3);
      return;
    }
    source.sprite.x = Math.round(Phaser.Math.Linear(source.x, target.x + (source.ally ? -34 : 34), progress));
    source.sprite.y = Math.round(Phaser.Math.Linear(source.y, target.y + 3, progress) - Math.sin(progress * Math.PI) * 4);
    source.shadow.setPosition(source.sprite.x, source.sprite.y - 2);
  }

  private drawEvent(event: Exclude<ReplayEvent, { kind: "knockout" }>, age: number, slot: number): number {
    const source = this.actors.get(event.sourceId);
    const target = this.actors.get(event.targetId);
    if (!target || !source) return slot;
    if (event.kind === "attack" && age < 180) {
      const progress = age < 0 ? 1 + age / 200 : 1 - age / 180;
      if (!source.ranged || age < 0) this.strike(source, target, progress);
    }
    if (age < 0) return slot;
    if (event.kind === "attack" && event.hit && age < 130) {
      target.sprite.setTint(0xffb1a3);
      const x = target.sprite.x;
      const y = target.sprite.y - 22;
      this.ink.lineStyle(3, event.critical ? 0xffd45b : 0xfff3cf).lineBetween(x - 12, y + 9, x + 12, y - 9);
      this.ink.lineStyle(2, 0xffde8b).lineBetween(x - 5, y - 7, x + 4, y + 5);
    }
    const msg = event.kind === "heal" ? `+${event.amount}` : !event.hit ? "Esquiva" : `−${event.damage}${event.blocked ? " bloq." : ""}`;
    const color = event.kind === "heal" ? "#9bffa4" : event.hit && event.critical ? "#ffdb58" : "#ffffff";
    let label = this.labels[slot];
    if (!label) {
      label = this.add.text(0, 0, "", { fontFamily: "monospace", fontSize: "17px", fontStyle: "bold",
        stroke: "#211c22", strokeThickness: 4 }).setOrigin(0.5, 1).setDepth(height + 2);
      this.labels.push(label);
    }
    label.setVisible(true).setText(msg).setColor(color).setAlpha(Math.min(1, (850 - age) / 180))
      .setPosition(target.x + (slot % 2) * 9, Math.round(target.y - target.sprite.height - 14 - age / 36));
    return slot + 1;
  }

  private draw(): void {
    const timeline = this.feed.timeline;
    const { combatants } = frameAt(timeline, this.atMs);
    this.ink.clear();
    for (const fighter of timeline.combatants) {
      const state = combatants.get(fighter.id);
      if (state) this.drawActor(fighter, this.feed.stance === "combat" && state.knockedOut);
    }
    let slot = 0;
    for (const event of timeline.events) {
      const age = this.atMs - event.atMs;
      if (age < -200) break;
      if (event.kind !== "knockout" && age < 850) slot = this.drawEvent(event, age, slot);
    }
    if (this.feed.stance === "combat") {
      for (const [id, state] of combatants) this.drawHealth(id, state.hp, state.maxHp);
    }
    for (let i = slot; i < this.labels.length; i++) this.labels[i]?.setVisible(false);
  }

  override update(_time: number, delta: number): void {
    if (!this.playing) return;
    this.motionMs += delta * this.speed;
    const end = this.feed.timeline.durationMs;
    this.atMs = Math.min(end, this.atMs + delta * this.speed);
    this.draw();
    this.callbacks.onProgress(this.atMs);
    if (!this.feed.live && this.atMs >= end) {
      this.playing = false;
      this.callbacks.onEnd();
    }
  }

  play(): void {
    if (!this.feed.live && this.atMs >= this.feed.timeline.durationMs) this.atMs = 0;
    this.playing = true;
  }
  pause(): void { this.playing = false; }
  setSpeed(speed: ReplaySpeed): void { this.speed = speed; }
  seek(atMs: number): void {
    this.atMs = Phaser.Math.Clamp(atMs, 0, this.feed.timeline.durationMs);
    if (this.ready) this.draw();
    this.callbacks.onProgress(this.atMs);
  }
}

export function mountReplay(parent: HTMLElement, feed: BattleFeed, callbacks: ReplayCallbacks) {
  const scene = new BattleScene(feed, callbacks);
  const game = new Phaser.Game({
    type: Phaser.CANVAS, parent, width, height, pixelArt: true, roundPixels: true,
    backgroundColor: "#253b2c", banner: false, audio: { noAudio: true }, scene,
    scale: { mode: Phaser.Scale.NONE },
  });
  return {
    play: () => scene.play(), pause: () => scene.pause(),
    setSpeed: (speed: ReplaySpeed) => scene.setSpeed(speed), seek: (atMs: number) => scene.seek(atMs),
    setFeed: (next: BattleFeed) => scene.setFeed(next),
    sleep: () => game.loop.sleep(), wake: () => game.loop.wake(), destroy: () => game.destroy(true),
  };
}
export type ReplayHandle = ReturnType<typeof mountReplay>;
