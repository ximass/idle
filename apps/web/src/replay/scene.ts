import type { ReplayCast, ReplayCombatant, ReplayEvent } from "@medieval-rpg/contracts";
import Phaser from "phaser";
import effects from "../assets/combat/combat-effects.png";
import { characterLayers, characterTextures, spriteFrame } from "../content/character-sprite";
import type { createMage, poseMage } from "./mage-rig";
import { battlefieldTextures, monsterTextureAliases } from "./sprites";
import { type BattleTimeline, frameAt, type ReplaySpeed } from "./timeline";

const width = 512;
const height = 288;
const effectSize = 32;
const effectFrames = 5;
const effectFrameMs = 42;
type MageRig = typeof import("./mage-rig");
type MagePose = { name: Parameters<typeof poseMage>[1]; elapsedMs: number };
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
  mage: ReturnType<typeof createMage> | null;
  pose: MagePose;
}

class BattleScene extends Phaser.Scene {
  private readonly actors = new Map<string, Actor>();
  private readonly labels: Phaser.GameObjects.Text[] = [];
  private readonly impacts: Phaser.GameObjects.Image[] = [];
  private ink!: Phaser.GameObjects.Graphics;
  private atMs = 0;
  private motionMs = 0;
  private playing = false;
  private ready = false;
  private speed: ReplaySpeed = 1;

  constructor(private feed: BattleFeed, private readonly callbacks: ReplayCallbacks, private readonly rig: MageRig | null) {
    super("battle");
  }

  preload(): void {
    for (const [id, url] of Object.entries({ ...battlefieldTextures, ...characterTextures })) this.load.image(id, url);
    this.load.spritesheet("combat-effects", effects, { frameWidth: effectSize, frameHeight: effectSize });
    this.rig?.preloadMage(this);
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
      const texture = fighter.monsterId ? monsterTextureAliases[fighter.monsterId] ?? fighter.monsterId : null;
      return texture && this.textures.exists(texture) ? texture : "warrior";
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
      actor.mage?.destroy();
    }
    this.actors.clear();
    const { timeline, stance } = this.feed;
    for (const [index, fighter] of timeline.combatants.entries()) {
      const ally = fighter.side === "player";
      const ranged = fighter.classId === "mage";
      const line = fighter.position === "front" ? 0 : fighter.position === "middle" ? 1 : 2;
      const x = fighter.position
        ? (ally ? (stance === "combat" ? 220 : 306) - line * 62 : 292 + line * 62)
        : stance !== "combat" ? 250 : ally ? (ranged ? 170 : 220) - index * 18 : 295 + (index - 1) * 25;
      const y = fighter.position ? 171 + (line === 1 ? 23 : 0)
        : ally ? 183 - index * 13 : 165 + (index - 1) * 15;
      const sprite = this.add.image(x, y, this.textureFor(fighter))
        .setOrigin(fighter.classId === null ? 0.5 : spriteFrame.anchorX / spriteFrame.width, 1);
      const mage = fighter.classId === "mage" && this.rig ? this.rig.createMage(this, x, y) : null;
      if (mage) {
        this.rig?.equipMage(mage, fighter.equipmentAppearance);
        sprite.setVisible(false);
      }
      const shadow = this.add.ellipse(x, y - 3, fighter.classId === null ? sprite.width * 0.65 : 32, 10, 0x17251a, 0.42).setDepth(1);
      this.actors.set(fighter.id, { sprite, shadow, x, y, ranged, ally, mage, pose: { name: "idle", elapsedMs: 0 } });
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
          if (texture !== actor.sprite.texture.key) {
            actor.sprite.setTexture(texture);
            if (actor.mage) this.rig?.equipMage(actor.mage, fighter.equipmentAppearance);
          }
        }
      }
      this.draw();
    }
  }

  private drawActor(fighter: ReplayCombatant, down: boolean, cast: ReplayCast | undefined): void {
    const actor = this.actors.get(fighter.id);
    if (!actor) return;
    const { sprite, x, y, ally } = actor;
    const walking = this.feed.stance === "searching";
    const motion = this.feed.stance === "combat" ? this.atMs : this.motionMs;
    const stride = motion / 145;
    const travel = walking ? Math.sin(motion / 1500) * 32 : 0;
    const bob = down ? 0 : walking ? Math.abs(Math.sin(stride)) * 2 : Math.sin(motion / 290 + x) * 1.1;
    sprite.setPosition(Math.round(x + travel), Math.round(y - bob - travel * 0.17)).setDepth(y);
    const facing = walking ? Math.sign(Math.cos(motion / 1500)) : ally ? 1 : -1;
    sprite.setScale(fighter.classId === null ? 1 : facing, 1);
    sprite.setAngle(down ? (ally ? -65 : 65) : 0).setAlpha(down ? 0.55 : 1).clearTint();
    actor.shadow.setPosition(sprite.x, y - travel * 0.17 - 3);
    actor.pose = { name: walking ? "walk" : "idle", elapsedMs: motion };
    if (!cast || down) return;
    const age = motion - cast.atMs;
    if (cast.stage === "start") {
      actor.pose = { name: "prepare", elapsedMs: age };
      const radius = 10 + Math.sin(age / 80) * 2;
      this.ink.lineStyle(1, 0x91d3e1, 0.7).strokeEllipse(sprite.x, sprite.y - 2, radius * 2, radius);
    } else if (cast.stage === "complete" && age < 280) {
      actor.pose = { name: "release", elapsedMs: age };
    }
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

  private strike(source: Actor, target: Actor, progress: number, skillId: string | undefined): void {
    if (source.ranged) {
      const direction = source.ally ? 1 : -1;
      const x = Phaser.Math.Linear(source.x + 16 * direction, target.x, progress);
      const y = Phaser.Math.Linear(source.y - 35, target.y - 19, progress) - Math.sin(progress * Math.PI) * 8;
      const fire = skillId === "fireball";
      this.ink.fillStyle(fire ? 0xe4743d : 0x4588e2, 0.8).fillCircle(x - 6 * direction, y + 1, 4);
      this.ink.fillStyle(fire ? 0xffdda1 : 0xbffaff).fillCircle(x, y, 4);
      return;
    }
    const eased = progress * progress * (3 - 2 * progress);
    source.sprite.x = Math.round(Phaser.Math.Linear(source.x, target.x + (source.ally ? -30 : 30), eased));
    source.sprite.y = Math.round(Phaser.Math.Linear(source.y, target.y + 3, eased) - Math.sin(eased * Math.PI) * 5);
    source.sprite.angle = (source.ally ? 1 : -1) * Math.sin(eased * Math.PI) * 9;
    source.shadow.setPosition(source.sprite.x, source.sprite.y - 2);
  }

  private drawEvent(
    event: Extract<ReplayEvent, { kind: "attack" | "heal" }>, age: number, slot: number, direct: boolean,
  ): number {
    const source = this.actors.get(event.sourceId);
    const target = this.actors.get(event.targetId);
    if (!target || !source) return slot;
    if (event.kind === "attack" && direct && age < 200) {
      const progress = age < 0 ? 1 + age / 200 : 1 - age / 200;
      if (!source.ranged || age < 0) this.strike(source, target, progress, event.skillId);
      if (source.ranged) source.pose = { name: "release", elapsedMs: age + 200 };
    }
    if (age < 0) return slot;
    if (event.kind === "attack" && event.hit && age < effectFrameMs * effectFrames) {
      target.sprite.setTint(0xffb1a3);
      if (target.pose.name === "idle" && age < 160) target.pose = { name: "hit", elapsedMs: age };
      const row = event.skillId === "fireball" ? 1 : event.skillId === "ice-lance" || source.ranged ? 2 : 0;
      const frame = row * effectFrames + Math.floor(age / effectFrameMs);
      let impact = this.impacts[slot];
      if (!impact) {
        impact = this.add.image(0, 0, "combat-effects").setDepth(height + 2);
        this.impacts[slot] = impact;
      }
      impact.setVisible(true).setFrame(frame).setFlipX(!source.ally)
        .setPosition(target.sprite.x, target.sprite.y - 20).setScale(event.critical ? 1.5 : 1.2);
    }
    const msg = event.kind === "heal" ? `+${event.amount}` : !event.hit ? "Esquiva" : `−${event.damage}${event.blocked ? " bloq." : ""}`;
    const color = event.kind === "heal" ? "#9bffa4" : event.hit && event.critical ? "#ffdb58" : "#ffffff";
    let label = this.labels[slot];
    if (!label) {
      label = this.add.text(0, 0, "", { fontFamily: "monospace", fontSize: "17px", fontStyle: "bold",
        stroke: "#211c22", strokeThickness: 4 }).setOrigin(0.5, 1).setDepth(height + 3);
      this.labels.push(label);
    }
    label.setVisible(true).setText(msg).setColor(color).setAlpha(Math.min(1, (850 - age) / 180))
      .setPosition(target.x + (slot % 2) * 9, Math.round(target.y - target.sprite.height - 14 - age / 36));
    return slot + 1;
  }

  private draw(): void {
    const timeline = this.feed.timeline;
    const { combatants } = frameAt(timeline, this.atMs);
    const casts = new Map<string, ReplayCast>();
    const completed = new Map<number, Map<string, string>>();
    for (const event of timeline.casts ?? []) {
      if (event.atMs > this.atMs + 200) break;
      if (event.atMs <= this.atMs) casts.set(event.sourceId, event);
      if (event.stage === "complete" && event.atMs >= this.atMs - 200) {
        const actions = completed.get(event.atMs) ?? new Map<string, string>();
        actions.set(event.sourceId, event.skillId);
        completed.set(event.atMs, actions);
      }
    }
    this.ink.clear();
    for (const impact of this.impacts) impact?.setVisible(false);
    for (const fighter of timeline.combatants) {
      const state = combatants.get(fighter.id);
      if (state) this.drawActor(fighter, this.feed.stance === "combat" && state.knockedOut, casts.get(fighter.id));
    }
    let slot = 0;
    for (const event of timeline.events) {
      const age = this.atMs - event.atMs;
      if (age < -200) break;
      if (event.kind !== "knockout" && age < 850) {
        const direct = event.kind === "attack" && (event.skillId === undefined
          || completed.get(event.atMs)?.get(event.sourceId) === event.skillId);
        slot = this.drawEvent(event, age, slot, direct);
      }
    }
    for (const { sprite, mage, pose } of this.actors.values()) {
      if (!mage) continue;
      mage.setPosition(sprite.x, sprite.y).setDepth(sprite.depth).setScale(sprite.scaleX, sprite.scaleY)
        .setAngle(sprite.angle).setAlpha(sprite.alpha);
      this.rig?.poseMage(mage, pose.name, pose.elapsedMs);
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

export async function loadMageRig(): Promise<MageRig | null> {
  if (import.meta.env.DEV || import.meta.env.VITE_SPINE_EVALUATION === "1") return import("./mage-rig");
  return null;
}

export function mountReplay(parent: HTMLElement, feed: BattleFeed, callbacks: ReplayCallbacks, rig: MageRig | null) {
  const scene = new BattleScene(feed, callbacks, rig);
  const game = new Phaser.Game({
    type: Phaser.CANVAS, parent, width, height, pixelArt: true, roundPixels: true,
    backgroundColor: "#253b2c", banner: false, audio: { noAudio: true }, scene,
    scale: { mode: Phaser.Scale.NONE },
    ...(rig ? { plugins: { scene: [{ key: "spine", plugin: rig.SpinePlugin, mapping: "spine" }] } } : {}),
  });
  return {
    play: () => scene.play(), pause: () => scene.pause(),
    setSpeed: (speed: ReplaySpeed) => scene.setSpeed(speed), seek: (atMs: number) => scene.seek(atMs),
    setFeed: (next: BattleFeed) => scene.setFeed(next),
    sleep: () => game.loop.sleep(), wake: () => game.loop.wake(), destroy: () => game.destroy(true),
  };
}
export type ReplayHandle = ReturnType<typeof mountReplay>;
