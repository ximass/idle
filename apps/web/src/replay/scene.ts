import type { ReplayCast, ReplayCombatant, ReplayEvent } from "@medieval-rpg/contracts";
import { activeShotLane, artOf, drawActiveSignature, stampActive } from "./active-effects";
import { activeReaction, celebrationMs, dominantReaction, impactOffset, type Reaction, reactionFor, reactionPose, sparks, victoryBanner } from "./battle-feedback";
import { defeatParticles, defeatPose } from "./defeat-motion";
import Phaser from "phaser";
import effects from "../assets/combat/combat-effects.png";
import { affliction, criticalBurst, fallingMeteor, meteorPosition, healingLight, spellFocus, ultimateSeal } from "./combat-signals";
import { arrowFlight, paintDrawString } from "./bow-motion";
import { type Contact, spellColor } from "./field-light";
import { monsterFrame, monsterSheets } from "./monster-motion";
import { heroRestFrame, isRestFrame, monsterRestFrame } from "./rest-motion";
import { monsterRestTexture } from "./rest-monster-texture";
import { castingPoint, characterLayers, characterTextures, spriteFrame } from "../content/character-sprite";
import { skillPresentation } from "../content/skills";
import { battleHeight as height, battleWidth as width } from "./ambience";
import { BattlefieldAmbience } from "./battlefield-ambience";
import { contactAttacksAt } from "./contact-attacks";
import { type ActorMotion, type BattleBounds, placeBattleLabel, attackLeadMs, attackMotion, meleeMotion, rogueDodge, strikeFor, strikeMotion, trioRoute, type MeleeApproach, type TrioIntent, attackRecoveryMs, type Formation, formationFor, motionAt, type Point, type Stance } from "./choreography";
import type { createMage, poseMage } from "./mage-rig";
import { groundImpact, meleeTrail, iceFragments, iceLance, sacredEmission, sacredShield } from "./skill-effects";
import { heroFrame, heroPose, projectileLeadMs, spellCue, spellFrame } from "./hero-motion";
import { type BattlefieldId, battlefieldOf, battlefieldTextures, monsterTextureAliases } from "./sprites";
import { afflictionsAt, aftermathMs, type BattleTimeline, entranceMs, frameAt, liveAftermathMs, liveEntranceMs, partialVisualLimit, type ReplaySpeed, sacredBarriersAt, startingTime } from "./timeline";
import { paintWalkPose, strideLength, walkFrame } from "./walk-pose";
import { drawUltimateSignature } from "./ultimate-effects";

const effectSize = 32;
const effectFrames = 5;
const effectFrameMs = 42;
type MageRig = typeof import("./mage-rig");
type MagePose = { name: Parameters<typeof poseMage>[1]; elapsedMs: number };
export type { Stance } from "./choreography";
export interface BattleFeed {
  timeline: BattleTimeline;
  key: string;
  stance: Stance;
  live: boolean;
  /** Localidade da atividade; define o cenário. Sem ela, o cenário vem dos monstros e, por fim, do campo padrão. */
  locationId?: string | null | undefined;
}

const battlefieldOfFeed = (feed: BattleFeed): BattlefieldId =>
  battlefieldOf(feed.locationId, feed.timeline.combatants.map(({ monsterId }) => monsterId));

export interface ReplayCallbacks {
  readonly onReady: () => void;
  readonly onProgress: (atMs: number) => void;
  readonly onEnd: () => void;
}

interface Actor {
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  home: Formation;
  entry: Point | undefined;
  motion: ActorMotion;
  monster: boolean;
  fighter: ReplayCombatant;
  bodyHeight: number;
  animationFrame: number;
  attackStep: number | undefined;
  mage: ReturnType<typeof createMage> | null;
  pose: MagePose;
}

type Attack = Extract<ReplayEvent, { kind: "attack" }>;

function isSpell(source: Actor, attack: Attack) {
  return attack.skillId !== undefined && (source.fighter.classId === "mage" || source.fighter.classId === "cleric");
}

function emissionPoint(actor: Actor, frame: number) {
  const { classId, equipmentAppearance } = actor.fighter;
  const { x, y } = actor.sprite;
  const facing = actor.motion.facing;
  if (actor.mage || (classId !== "mage" && classId !== "cleric" && classId !== "archer")) {
    return { x: x + facing * (actor.monster ? 12 : 24), y: y - 36 };
  }
  const point = castingPoint(classId, equipmentAppearance, heroPose(classId, frame));
  return { x: x + facing * point.x, y: y + point.y };
}

function fullyAbsorbed(event: Exclude<ReplayEvent, { kind: "knockout" }>): boolean {
  return event.kind === "attack" && event.hit && !event.damage && !!event.absorbedDamage;
}

function monsterTexture(fighter: ReplayCombatant): string | null {
  const id = fighter.monsterId;
  return id === null ? null : monsterTextureAliases[id] ?? id;
}

function skillColor(id: string): number {
  const skill = skillPresentation[id];
  if (skill?.icon === "flame") return skill.tone === "text-ember" ? 0xffa557 : 0xffd684;
  if (skill?.tone === "text-moss") return 0xa6ed9a;
  if (skill?.tone === "text-lapis") return 0x94e2ff;
  if (skill?.icon === "smoke" || skill?.icon === "dagger") return 0xe3b0fb;
  return 0xffd684;
}

class BattleScene extends Phaser.Scene {
  private readonly actors = new Map<string, Actor>();
  private readonly labels: Phaser.GameObjects.Text[] = [];
  private readonly impacts: Phaser.GameObjects.Image[] = [];
  private seals!: Phaser.GameObjects.Graphics;
  private healthBars!: Phaser.GameObjects.Graphics;
  private banner!: Phaser.GameObjects.Graphics;
  private victory!: Phaser.GameObjects.Text;
  private ink!: Phaser.GameObjects.Graphics;
  private background!: Phaser.GameObjects.Image;
  private ambience!: BattlefieldAmbience;
  private battlefield: BattlefieldId;
  private atMs = 0;
  private motionMs = 0;
  private atmosphereMs = 0;
  private playing = false;
  private walkBody: HTMLCanvasElement | undefined;
  private ready = false;
  private speed: ReplaySpeed = 1;
  private ended = false;

  constructor(private feed: BattleFeed, private readonly callbacks: ReplayCallbacks, private readonly rig: MageRig | null,
    private environmentMotion: boolean) {
    super("battle");
    this.battlefield = battlefieldOfFeed(feed);
    this.atMs = feed.stance === "combat" ? startingTime(feed.timeline, feed.live) : 0;
  }

  preload(): void {
    this.load.image(this.battlefield, battlefieldTextures[this.battlefield]);
    for (const [id, url] of Object.entries(characterTextures)) this.load.image(id, url);
    for (const { id, url, size } of monsterSheets) this.load.spritesheet(id, url, size);
    this.load.spritesheet("combat-effects", effects, { frameWidth: effectSize, frameHeight: effectSize });
    this.rig?.preloadMage(this);
  }

  create(): void {
    this.background = this.add.image(0, 0, this.battlefield).setOrigin(0).setScrollFactor(0).setDepth(-30);
    this.ambience = new BattlefieldAmbience(this, this.environmentMotion);
    this.ambience.setField(this.battlefield);
    this.showBattlefield(battlefieldOfFeed(this.feed));
    this.seals = this.add.graphics().setDepth(2);
    // Uma barra não deve cortar a silhueta de quem cruza a pista.
    this.healthBars = this.add.graphics().setDepth(3);
    this.ink = this.add.graphics().setDepth(height + 1);
    this.banner = this.add.graphics().setDepth(height + 4);
    this.victory = this.add.text(0, 0, "Dungeon concluída", {
      fontFamily: "monospace", fontStyle: "bold", fontSize: "17px", color: "#fff2b5",
    }).setOrigin(0.5).setDepth(height + 5);
    this.ready = true;
    this.populate();
    this.draw();
    this.callbacks.onReady();
  }

  private textureFor(fighter: ReplayCombatant, frame = 0, attackStep?: number): string {
    if (fighter.classId === null) {
      const texture = monsterTexture(fighter);
      return texture && this.textures.exists(texture) ? texture : "warrior";
    }

    const walking = frame > 0 && frame < 9;
    const action = heroPose(fighter.classId, frame);
    const pose = walking ? { walking } : action;
    const layers = characterLayers(fighter.classId, fighter.equipmentAppearance, pose);
    const drawingBow = layers.some(layer => layer.bowPull !== undefined);
    const id = `character:${layers.map(({ texture }) => texture).join(":")}:${frame}:${attackStep ?? ""}`;
    if (this.textures.exists(id)) return id;
    const size = spriteFrame;
    const texture = this.textures.createCanvas(id, size.width, size.height);
    if (texture === null) return "warrior";
    texture.context.imageSmoothingEnabled = false;
    let bodyContext: CanvasRenderingContext2D | null = null;
    if (walking || attackStep !== undefined) {
      this.walkBody ??= document.createElement("canvas");
      this.walkBody.width = size.width;
      this.walkBody.height = size.height;
      bodyContext = this.walkBody.getContext("2d");
    }
    let bodyStarted = false;
    let painted = false;
    const paintBody = () => {
      if (!painted && this.walkBody && bodyContext) {
        paintWalkPose(texture.context, this.walkBody, attackStep ?? frame - 1, fighter.classId === "cleric" || fighter.classId === "mage");
        painted = true;
      }
    };
    for (const layer of layers) {
      if (bodyStarted && !layer.steps) paintBody();
      if (action && !layer.steps) {
        const context = texture.context;
        context.save();
        context.translate(size.anchorX, 48);
        context.rotate(Phaser.Math.DegToRad(action.torsoAngle));
        context.translate(-size.anchorX, -48);
        // O corpo sem braço também contém as pernas. Deixar dois pixels
        // de sobreposição na cintura e manter as botas na base imóvel.
        if (layer.texture === `swing/${fighter.classId}-body`) {
          context.beginPath();
          context.rect(0, 0, size.width, 50);
          if (fighter.classId === "paladin") context.rect(12, 49, 11, 5);
          context.clip();
          if (drawingBow) {
            // Substituir o antebraço em repouso pelo que segura a corda.
            context.beginPath();
            context.rect(0, 0, size.width, 37);
            context.rect(30, 37, size.width - 30, 13);
            context.clip();
          }
        }
      }
      if (bodyContext && layer.steps) {
        bodyStarted = true;
        const source = this.textures.getFrame(layer.texture, layer.frame);
        if (source?.source.image) bodyContext.drawImage(source.source.image, source.cutX, source.cutY, source.cutWidth, source.cutHeight,
          layer.x, layer.y, source.cutWidth, source.cutHeight);
      } else {
        this.paintLayer(texture, layer);
      }
      if (action && !layer.steps) texture.context.restore();
    }
    paintBody();
    texture.update();
    return id;
  }

  private paintLayer(texture: Phaser.Textures.CanvasTexture, layer: ReturnType<typeof characterLayers>[number]): void {
    if (!layer.rotation && layer.scale === undefined) {
      // A base do Clérigo ainda contém um fragmento do cajado junto ao capuz.
      const cleric = layer.texture === "cleric" || layer.texture === "swing/cleric-body" || layer.texture === "gait/cleric-upper";
      if (cleric) {
        const context = texture.context;
        context.save();
        context.beginPath();
        context.rect(layer.x, layer.y, 64, 64);
        context.rect(layer.x + 38, layer.y + 11, 3, 8);
        context.clip("evenodd");
      }
      texture.drawFrame(layer.texture, layer.frame, layer.x, layer.y, false);
      if (cleric) texture.context.restore();
      return;
    }
    const source = this.textures.getFrame(layer.texture, layer.frame);
    if (!source?.source.image) return;
    const [x,y] = layer.rotation?.pivot ?? [0,0];
    const scale = layer.scale ?? 1;
    texture.context.save();
    texture.context.translate(x,y);
    if (layer.rotation) texture.context.rotate(Phaser.Math.DegToRad(layer.rotation.degrees));
    if (layer.mirror) texture.context.scale(-1,1);
    if (layer.bowPull !== undefined) paintDrawString(texture.context, layer.bowPull);
    texture.context.drawImage(source.source.image, source.cutX, source.cutY, source.cutWidth, source.cutHeight,
      layer.x - x, layer.y - y, source.cutWidth * scale, source.cutHeight * scale);
    texture.context.restore();
  }

  /** Parte do campo ocultada em cada lateral pelo enquadramento, em pixels do Phaser. */
  private fieldInset(): number {
    const size = this.game.canvas.clientWidth;
    return size > window.innerWidth ? Math.ceil((size - window.innerWidth) * width / (2 * size)) + 2 : 0;
  }

  private populate(): void {
    this.fallenRoutes?.poses.clear();
    const previous = new Map<string, Point>();
    for (const [id, actor] of this.actors) if (actor.home.direction === 1) previous.set(id, actor.motion);
    for (const actor of this.actors.values()) {
      actor.sprite.destroy();
      actor.shadow.destroy();
      actor.mage?.destroy();
    }
    this.actors.clear();
    const { timeline, stance, live } = this.feed;
    const nextIndex = { player: 0, enemy: 0 };
    const inset = this.fieldInset();
    for (const fighter of timeline.combatants) {
      const home = formationFor(fighter, nextIndex[fighter.side]++);
      const entry = previous.get(fighter.id);
      const motion = motionAt(home, stance, this.atMs, 0, entry, live ? liveEntranceMs : entranceMs, inset);
      const { x, y } = motion;
      const monster = fighter.classId === null;
      const size = spriteFrame;
      const sprite = this.add.image(x, y, this.textureFor(fighter), monster ? 0 : undefined)
        .setOrigin(fighter.classId === null ? 0.5 : size.anchorX / size.width, 1);
      const mage = fighter.classId === "mage" && this.rig ? this.rig.createMage(this, x, y) : null;
      if (mage) {
        this.rig?.equipMage(mage, fighter.equipmentAppearance);
        sprite.setVisible(false);
      }
      // Espaço para o machado erguido e o brilho no alto do cajado.
      const clearance = fighter.classId === "mage" || fighter.classId === "cleric" ? 9 : fighter.classId === "warrior" ? 6 : 0;
      const bodyHeight = monster ? sprite.height - 12 : sprite.height + clearance;
      const shadowWidth = monster ? Math.min(64, (sprite.width - 40) * 0.65) : 32;
      const shadow = this.add.ellipse(x, y - 3, shadowWidth, 10, 0x17251a, 0.42).setDepth(1);
      this.actors.set(fighter.id, {
        sprite, shadow, home, entry, motion, monster,
        fighter, bodyHeight, animationFrame: 0, attackStep: undefined, mage, pose: { name: "idle", elapsedMs: 0 },
      });
    }
  }

  /** Troca o cenário quando a localidade muda; o fundo novo é carregado sob demanda. */
  private showBattlefield(next: BattlefieldId): void {
    if (next === this.battlefield) return;
    this.battlefield = next;
    const apply = () => {
      if (next !== this.battlefield) return;
      this.background.setTexture(next);
      this.ambience.setField(next);
      this.drawAmbience();
    };
    if (this.textures.exists(next)) {
      apply();
      return;
    }
    this.load.image(next, battlefieldTextures[next]);
    this.load.once(Phaser.Loader.Events.COMPLETE, apply);
    this.load.start();
  }

  setFeed(next: BattleFeed): void {
    const changed = next.key !== this.feed.key;
    this.feed = next;
    if (this.ready) this.showBattlefield(battlefieldOfFeed(next));
    if (changed || (next.live && !next.timeline.completed && next.timeline.durationMs - this.atMs > 6_000)) {
      this.atMs = next.stance === "combat" ? startingTime(next.timeline, next.live) : 0;
      this.motionMs = 0;
      this.ended = false;
    } else if (next.live && next.timeline.completed && next.timeline.durationMs - this.atMs > 1_800) {
      this.atMs = Math.max(this.atMs, startingTime(next.timeline, true));
    }
    if (this.ready) {
      const combatants = next.timeline.combatants;
      if (changed || combatants.length !== this.actors.size || combatants.some(({ id }) => !this.actors.has(id))) this.populate();
      else {
        for (const fighter of combatants) {
          const actor = this.actors.get(fighter.id);
          if (!actor) continue;
          actor.fighter = fighter;
          actor.animationFrame = -1;
          if (actor.mage) this.rig?.equipMage(actor.mage, fighter.equipmentAppearance);
        }
      }
      this.draw();
    }
  }

  private drawSpriteFrame(actor: Actor, frame: number, attackStep?: number): void {
    if (frame === actor.animationFrame && actor.attackStep === attackStep) return;
    actor.animationFrame = frame;
    actor.attackStep = attackStep;
    if (actor.monster) {
      const base = this.textureFor(actor.fighter);
      const restFrame = isRestFrame(frame);
      const rest = restFrame ? monsterRestTexture(this.textures, base, frame) : undefined;
      actor.sprite.setTexture(rest ?? base, rest ? undefined : restFrame ? 0 : frame);
    } else actor.sprite.setTexture(this.textureFor(actor.fighter, frame, attackStep));
  }

  private drawActor(actor: Actor, defeat: ReturnType<typeof defeatPose>, reaction: ReturnType<typeof reactionPose> | undefined, dodge: number): void {
    const { sprite, shadow, motion, home } = actor;
    const fall = defeat.progress;
    const step = actor.mage || (actor.animationFrame >= 9 && actor.attackStep === undefined) ? 0 : Math.abs(motion.stride);
    const bob = actor.monster ? 0 : (1 - fall) * step * 1.4;
    const feet = motion.y + (home.lane === 1 ? 12 : -12) * dodge;
    sprite.setPosition(Math.round(motion.x + (reaction?.dx ?? 0) - motion.facing * dodge * 27), Math.round(feet - bob)).setDepth(feet);
    const facing = actor.monster ? -motion.facing : motion.facing;
    sprite.setScale(facing, 1);
    // Limitar a rotação das criaturas largas, cujo apoio fica longe do pivô central.
    const tilt = (reaction?.angle ?? 0) * (actor.monster ? 0.5 : 1);
    sprite.setAngle(tilt - home.direction * defeat.degrees).setAlpha(defeat.alpha).clearTint();
    if (reaction && reaction.hitAge < 80) sprite.setTint(0xffb1a3);
    shadow.setPosition(sprite.x, feet - 2).setAlpha((0.42 - bob * 0.05) * defeat.shadow);
    if (dodge > 0.35) {
      const start = sprite.x + facing * 13;
      const end = start + facing * 19 * dodge;
      const rise = (motion.y - feet) * 0.65;
      this.ink.lineStyle(1, 0xc1e8ff, dodge * 0.8)
        .lineBetween(start, feet - 33, end, feet - 33 + rise)
        .lineBetween(start, feet - 13, end - facing * 5, feet - 13 + rise);
    }
    if (fall === 0 && step > 0.8 && !home.ranged && this.environmentMotion) {
      const dustX = sprite.x - motion.facing * (7 + step * 6);
      this.ink.fillStyle(0xe1c58a, 0.48 * step).fillRect(dustX, feet - 2, 3, 2).fillRect(dustX - 5, feet - 5, 2, 2);
    }
    if (actor.mage) {
      actor.mage.skeleton.scaleX = facing;
      actor.mage.setPosition(sprite.x, sprite.y).setDepth(sprite.depth).setScale(Math.abs(sprite.scaleX), sprite.scaleY)
        .setAngle(sprite.angle).setAlpha(sprite.alpha);
      this.rig?.poseMage(actor.mage, actor.pose.name, actor.pose.elapsedMs);
    }
  }

  private drawHealth(id: string, hp: number, maxHp: number): void {
    const actor = this.actors.get(id);
    if (!actor) return;
    if (actor.monster && hp === 0) return;
    const { sprite, home } = actor;
    const ally = home.direction === 1;
    const left = Math.round(sprite.x - 23);
    const top = sprite.y - actor.bodyHeight - (actor.monster ? 12 : 3);
    this.healthBars.fillStyle(0x211d18).fillRect(left, top, 46, 7);
    this.healthBars.fillStyle(0x57453b).fillRect(left + 1, top + 1, 44, 5);
    const fill = Math.round(42 * hp / maxHp);
    this.healthBars.fillStyle(ally ? 0x4c9b66 : 0xb53f39).fillRect(left + 2, top + 2, fill, 3);
    this.healthBars.fillStyle(ally ? 0xb3e599 : 0xffa167).fillRect(left + 2, top + 2, fill, 1);
  }

  private drawProjectile(source: Actor, target: Point, event: Attack, age: number): void {
    const progress = 1 + age / projectileLeadMs;
    const direction = target.x >= source.sprite.x ? 1 : -1;
    const active = this.environmentMotion && !source.monster ? artOf(event.skillId) : undefined;
    const glow = this.environmentMotion && event.skillId ? spellColor(event.skillId) : undefined;
    if (event.skillId === "meteor" && this.environmentMotion) {
      const t = 1 + age / attackLeadMs;
      const point = meteorPosition(target, direction, t);
      if (glow) this.ambience.effects.illuminate(point, glow, 0.78 * t, 0);
      fallingMeteor(this.ink, target, direction, 1 + age / attackLeadMs);
      return;
    }
    if (progress < 0) return;
    const from = emissionPoint(source, isSpell(source, event) ? 19 : 12);
    if (source.fighter.classId === "archer") {
      const lane = active?.shots === 2 ? activeShotLane(event, this.feed.timeline.events) : 0;
      const aimY = target.y - 25 + lane * 3;
      const tip = arrowFlight({ x: from.x + direction * 7, y: from.y - 2 + lane * 2 }, { x: target.x, y: aimY }, progress);
      tip.y += lane * 8 * Math.sin(progress * Math.PI);
      this.ink.save().translateCanvas(Math.round(tip.x), Math.round(tip.y)).rotateCanvas(tip.angle);
      this.ink.fillStyle(0x382733).fillRect(-26,-1,24,3);
      this.ink.fillStyle(0xffda94).fillRect(-26,0,24,1);
      this.ink.fillStyle(0xd7f5fd).fillTriangle(0,0,-6,-3,-6,3).fillRect(-25,-2,5,5);
      this.ink.restore();
      if (active) stampActive(this.ink, active, { x: tip.x - direction * 4, y: tip.y - 5 }, direction, 0.91, 1);
      return;
    }
    if (event.skillId === "ice-lance") {
      const to = { x: target.x, y: target.y - 26 };
      iceLance(this.ink, from, to, progress, 1 + age / attackLeadMs);
      if (active) stampActive(this.ink, active, { x: Phaser.Math.Linear(from.x, to.x, progress),
        y: Phaser.Math.Linear(from.y, to.y, progress) - 6 }, direction, 0.9, 1);
      if (glow) this.ambience.effects.illuminate({ x: Phaser.Math.Linear(from.x, to.x, progress),
        y: Phaser.Math.Linear(from.y, to.y, progress) }, glow, 0.5 * (1 + age / attackLeadMs), 0);
      return;
    }
    const specter = source.monster;
    const x = Phaser.Math.Linear(from.x, target.x, progress);
    const arch = active?.launch === "arc" ? 22 : active?.launch === "bolt" ? 4 : 15;
    const y = Phaser.Math.Linear(from.y, target.y - 23, progress) - Math.sin(progress * Math.PI) * arch;
    if (glow) this.ambience.effects.illuminate({ x, y }, glow, 0.48 + 0.21 * progress, 0);
    const color = specter ? (source.fighter.monsterId === "wandering-wisp" ? 0x6fffc4 : 0xc6b5ff)
      : event.skillId ? skillColor(event.skillId) : 0x94e2ff;
    this.ink.lineStyle(4, color, 0.77).lineBetween(x - direction * 18 * Math.min(1, progress * 6), y + 4, x, y);
    this.ink.fillStyle(color, 0.3).fillCircle(x, y, 9);
    this.ink.fillStyle(color).fillCircle(x, y, 5);
    this.ink.fillStyle(0xfff5d9).fillCircle(x + direction * 2, y - 1, 2);
    if (active) stampActive(this.ink, active, { x, y }, direction, 0.92, 2);
  }

  private drawSkill(cast: ReplayCast, age: number): void {
    const source = this.actors.get(cast.sourceId);
    const target = this.actors.get(cast.targetId) ?? source;
    if (!source || !target) return;
    const charging = cast.stage === "start";
    if (cast.stage === "fizzle" || cast.stage === "interrupted" || (!charging && age > 720)) return;
    if (charging && drawUltimateSignature(this.seals, cast, age, source.sprite, source.motion.facing,
      this.environmentMotion, this.feed.timeline, id => this.actors.get(id)?.sprite)) return;
    if (!source.monster && drawActiveSignature(this.seals, cast, age, source.sprite, source.motion.facing,
      this.environmentMotion, this.feed.timeline, id => this.actors.get(id)?.sprite)
      && (charging || cast.skillId !== "holy-shield" || this.feed.timeline.barriers)) return;
    if (charging && (source.fighter.classId === "mage" || source.fighter.classId === "cleric")) return;
    if (cast.skillId === "ice-lance") return;
    if (cast.skillId === "holy-shield" || cast.skillId === "holy-bastion") {
      if (!charging) {
        sacredEmission(this.ink, source.sprite, source.motion.facing, age, cast.skillId === "holy-bastion");
        // Nos replays antigos só há confirmação do alvo inicial, sem o ciclo da barreira.
        if (!this.feed.timeline.barriers && cast.skillId === "holy-shield" && age < 420) {
          sacredShield(this.ink, target.sprite, target.home.direction, age);
        }
      }
      return;
    }
    // A cura vem do valor efetivo e as aflições vêm do ciclo confirmado pelo servidor.
    if (!charging && (cast.ultimate || cast.skillId === "heal" || cast.skillId === "ice-prison"
      || cast.skillId === "poisoned-blade" || cast.skillId === "fireball")) return;
    const color = skillColor(cast.skillId);
    const icon = skillPresentation[cast.skillId]?.icon;
    const anchor = charging ? source.sprite : target.sprite;
    const { x, y } = anchor;
    const progress = charging ? (1 + Math.sin(age / 95)) / 2 : age / 720;
    const radius = charging ? 18 + progress * 6 : 13 + progress * 28;
    const opacity = charging ? 0.82 : 1 - progress;
    this.ink.fillStyle(color, 0.18 * opacity).fillEllipse(x, y - 4, radius * 2, radius);
    this.ink.lineStyle(2, color, opacity).strokeEllipse(x, y - 4, radius * 2, radius);
    if (icon === "shield" || icon === "plus" || icon === "frost") {
      this.ink.lineStyle(2, color, 0.65 * opacity).strokeEllipse(x, y - 23, radius * 1.75, 39 + progress * 19);
    }
    for (let i = 0; i < 5; i++) {
      const angle = i * Math.PI * 0.4 + age / 240;
      const dotX = x + Math.cos(angle) * radius;
      const dotY = y - 6 + Math.sin(angle) * radius * 0.45 - progress * 22;
      this.ink.fillStyle(color, opacity).fillRect(dotX, dotY, 3, 3);
      if (icon === "plus") this.ink.fillRect(dotX + 1, dotY - 2, 1, 7).fillRect(dotX - 2, dotY + 1, 7, 1);
    }
  }

  private drawEvent(event: Exclude<ReplayEvent, { kind: "knockout" }>, age: number, slot: number, direct: boolean, occupied: BattleBounds[], absorptionCount: number, inset: number): number {
    const source = this.actors.get(event.sourceId);
    const target = this.actors.get(event.targetId);
    if (!target || !source) return slot;
    const aim = event.kind === "attack" && !event.hit ? target.motion : target.sprite;
    const ranged = source.home.ranged || (event.kind === "attack" && isSpell(source, event));
    if (event.kind === "attack" && direct && !ranged && this.environmentMotion) {
      const id = source.fighter.monsterId;
      const oak = id === "hollow-oak-guardian";
      if (age >= 0 && age < 260 && (oak || id === "ancient-tusk" || id === "forest-bear" || id === "bristleback-boar")) {
        groundImpact(this.ink, source.sprite, source.home.direction, age, oak);
      }
      if (age >= -90 && age < 135) meleeTrail(this.ink, source.sprite, aim, age, source.monster, strikeFor(source.fighter));
      const active = !source.monster && age >= -132 && age < 0 ? artOf(event.skillId) : undefined;
      if (active) {
        const side = Math.sign(aim.x - source.sprite.x) || source.motion.facing;
        stampActive(this.ink, active, { x: source.sprite.x + side * 23, y: source.sprite.y - 27 }, side,
          Math.min(0.95, 1 + age / 145), 1);
      }
    }
    if (age < 0) {
      if (event.kind === "attack" && direct && ranged && age >= -attackLeadMs) {
        this.drawProjectile(source, aim, event, age);
      }
      return slot;
    }
    const critical = event.kind === "attack" && event.hit && event.damage > 0 && event.critical;
    if (this.environmentMotion) {
      if (critical && age < 290) criticalBurst(this.ink, target.sprite, age);
      if (event.kind === "heal" && event.amount > 0 && age < 600) healingLight(this.ink, target.sprite, age);
    }
    if (event.kind === "attack" && event.absorbedDamage && age < 240) {
      const x = target.sprite.x + target.home.direction * 17;
      const y = target.sprite.y - 29;
      this.ink.lineStyle(3, 0xffefb6, 1 - age / 240).strokeEllipse(x, y, 14 + age / 14, 27 + age / 14);
    }
    const arrow = direct && source.fighter.classId === "archer" && this.environmentMotion;
    const showImpact = event.kind === "attack" && event.hit && !event.blocked && event.damage > 0;
    if (showImpact && event.skillId === "ice-lance" && age < 300) {
      iceFragments(this.ink, target.sprite, target.sprite.x >= source.sprite.x ? 1 : -1, age / 300);
    } else if (showImpact && !arrow && age < effectFrameMs * effectFrames) {
      const row = event.skillId === "fireball" || event.skillId === "meteor" ? 1
        : skillPresentation[event.skillId ?? ""]?.tone === "text-lapis" || ranged ? 2 : 0;
      const frame = row * effectFrames + Math.floor(age / effectFrameMs);
      let impact = this.impacts[slot];
      if (!impact) {
        impact = this.add.image(0, 0, "combat-effects").setDepth(height + 2);
        this.impacts[slot] = impact;
      }
      impact.setVisible(true).setFrame(frame).setFlipX(source.sprite.x > target.sprite.x)
        .setPosition(target.sprite.x, target.sprite.y - 23).setScale(!direct ? 1 : event.skillId || critical ? 2.1 : 1.4);
    }
    if (absorptionCount === 0) return slot;
    const absorbed = absorptionCount > 1 ? `Absorvido ×${absorptionCount}` : "Absorvido";
    const msg = event.kind === "heal" ? `+${event.amount}` : !event.hit ? "Esquiva"
      : event.damage === 0 ? (event.absorbedDamage ? absorbed : event.blocked ? "Bloqueio" : "Sem dano") : `−${event.damage}${critical ? "!" : ""}`;
    const color = event.kind === "heal" ? "#9bffa4" : !event.hit ? "#aedfff"
      : critical || (event.absorbedDamage && !event.damage) ? "#ffdb78" : "#ffffff";
    let label = this.labels[slot];
    if (!label) {
      label = this.add.text(0, 0, "", { fontFamily: "monospace", fontSize: "13px", fontStyle: "bold",
        stroke: "#211c22", strokeThickness: 3 }).setOrigin(0).setDepth(height + 3);
      this.labels.push(label);
    }
    const fontSize = this.game.canvas.clientWidth < 400 ? "19px" : "14px";
    if (label.style.fontSize !== fontSize) label.setFontSize(fontSize);
    label.setText(msg).setColor(color).setAlpha(Math.min(1, (780 - age) / 210));
    const anchor = { x: target.sprite.x, y: target.sprite.y - target.bodyHeight - 16 - age / 55 };
    const box = placeBattleLabel(anchor, label.width, label.height, occupied, inset);
    label.setVisible(!!box);
    if (box) {
      label.setPosition(box.x, box.y);
      occupied.push(box);
    }
    return slot + 1;
  }

  private fallenRoutes?: { timeline: BattleTimeline; inset: number; moving: boolean; poses: Map<string, ActorMotion> };

  private moveAttackers(attacks: ReadonlyMap<string, Attack>, positions: ReadonlyMap<string, ActorMotion>, knockedOut: ReadonlyMap<string, number>): void {
    const resolve = (at: number, actions: ReadonlyMap<string, Attack>, bases: ReadonlyMap<string, ActorMotion>) => {
      const result = new Map(bases);
      const close = new Map<string, { actor: Actor; target: Actor; age: number; style: MeleeApproach }>();
      const intents = new Map<string, TrioIntent>();
      for (const [id, attack] of actions) {
        const actor = this.actors.get(id);
        const target = this.actors.get(attack.targetId);
        const base = bases.get(attack.targetId);
        const origin = bases.get(id);
        if (!actor || !target || !base || !origin || (knockedOut.get(id) ?? Infinity) < at) continue;
        const age = at - attack.atMs;
        const meleeHero = !actor.monster && !actor.home.ranged && !isSpell(actor, attack);
        const inFormation = meleeHero && actor.fighter.position !== undefined && this.environmentMotion;
        const style = meleeHero ? strikeFor(actor.fighter) ?? (inFormation ? "standard" : undefined) : undefined;
        if (style) {
          close.set(id, { actor, target, age, style });
          if (inFormation) intents.set(id, { home: actor.home, targetHome: target.home, targetId: attack.targetId, age });
        } else result.set(id, actor.home.ranged || isSpell(actor, attack) ? attackMotion(origin, base, age, true)
          : meleeMotion(origin, actor.home, base, age, actor.fighter.monsterId === "hollow-oak-guardian" ? 88 : 40));
      }

      // Resolver primeiro os alvos. Em duelos, ambos partem das posições originais.
      // Um ciclo maior usa as formações como referência, sem depender da ordem do replay.
      const pending = new Set(close.keys());
      let cycle = false;
      while (pending.size) {
        const before = pending.size;
        for (const [id, { actor, target, age, style }] of close) {
          if (!pending.has(id)) continue;
          const other = close.get(target.fighter.id);
          const counter = other?.target === actor ? other.age : undefined;
          if (!cycle && counter === undefined && pending.has(target.fighter.id)) continue;
          const point = (cycle || counter !== undefined ? bases : result).get(target.fighter.id);
          const origin = bases.get(id);
          const intent = intents.get(id);
          if (point && origin) result.set(id, strikeMotion(style, origin, actor.home, point, age, target.fighter, counter,
            intent ? trioRoute(intent, intents.values()) : undefined, other?.style));
          pending.delete(id);
        }
        cycle = pending.size === before;
      }
      return result;
    };
    const { timeline, live, stance } = this.feed;
    const inset = this.fieldInset();
    if (!this.fallenRoutes || this.fallenRoutes.timeline !== timeline || this.fallenRoutes.inset !== inset
      || this.fallenRoutes.moving !== this.environmentMotion) {
      this.fallenRoutes = { timeline, inset, moving: this.environmentMotion, poses: new Map() };
    }
    const fallen = this.fallenRoutes.poses;
    for (const [id, at] of knockedOut) {
      if (fallen.has(id)) continue;
      const bases = new Map<string, ActorMotion>();
      for (const [key, member] of this.actors) {
        bases.set(key, motionAt(member.home, stance, at, at, member.entry, live ? liveEntranceMs : entranceMs, inset));
      }
      const sample = resolve(at, contactAttacksAt(timeline, at, knockedOut), bases);
      // Alvos simultâneos compartilham um só quadro, sem herdar o movimento dos sobreviventes.
      for (const [key, ko] of knockedOut) {
        const motion = sample.get(key);
        if (ko === at && motion) fallen.set(key, { ...motion, stride: 0, walkDistance: null });
      }
    }
    const anchors = new Map(positions);
    for (const [id, pose] of fallen) if ((knockedOut.get(id) ?? Infinity) < this.atMs) anchors.set(id, pose);
    const livePoses = resolve(this.atMs, attacks, anchors);
    for (const [id, actor] of this.actors) {
      actor.motion = (knockedOut.has(id) ? fallen.get(id) : livePoses.get(id)) ?? actor.motion;
    }
  }

  private draw(): void {
    const { timeline, stance, live } = this.feed;
    const { combatants, knockedOut } = frameAt(timeline, this.atMs);
    const casts = new Map<string, ReplayCast>();
    const ultimates: ReplayCast[] = [];
    const completed = new Set<string>();
    const actionKey = (source: string, skill: string, time: number) => `${source}:${skill}:${time}`;
    for (const event of timeline.casts ?? []) {
      if (event.atMs > this.atMs + attackLeadMs) break;
      if (event.atMs <= this.atMs) {
        casts.set(event.sourceId, event);
        if (event.ultimate && event.stage === "complete" && this.atMs - event.atMs < 640) ultimates.push(event);
      }
      if (event.stage === "complete" && event.atMs >= (knockedOut.get(event.sourceId) ?? this.atMs) - attackRecoveryMs) {
        completed.add(actionKey(event.sourceId, event.skillId, event.atMs));
      }
    }

    const attacks = new Map<string, Attack>();
    const reactions = new Map<string, Reaction>();
    const misses = new Map<string, number>();
    const absorptions = new Map<string, number>();
    const effects: Contact[] = [];
    for (const event of timeline.events) {
      const age = this.atMs - event.atMs;
      if (age < -attackLeadMs) break;
      if (event.kind === "knockout") continue;
      // Fixar a posição da queda no instante da derrota, inclusive ao saltar no replay.
      const actorTime = knockedOut.get(event.sourceId) ?? this.atMs;
      const strikeAge = actorTime - event.atMs;
      if (age >= 780 && (strikeAge >= attackRecoveryMs || strikeAge < -attackLeadMs)) continue;
      const direct = event.kind === "attack" && (event.skillId === undefined || event.skillId === "ice-lance" || completed.has(actionKey(event.sourceId, event.skillId, event.atMs)));
      if (event.kind === "attack" && direct && strikeAge < attackRecoveryMs && strikeAge >= -attackLeadMs) {
        const previous = attacks.get(event.sourceId);
        if (!previous || Math.abs(strikeAge) < Math.abs(actorTime - previous.atMs)) attacks.set(event.sourceId, event);
      }
      if (age >= 780) continue;
      effects.push({ event, age, direct });
      if (direct && event.kind === "attack" && !event.hit && Math.abs(age) < Math.abs(misses.get(event.targetId) ?? Infinity)) {
        misses.set(event.targetId, age);
      }
      if (age >= 0 && fullyAbsorbed(event)) absorptions.set(event.targetId, (absorptions.get(event.targetId) ?? 0) + 1);
      const source = this.actors.get(event.sourceId);
      const reaction = source && reactionFor(event, source.fighter.classId, direct, age);
      if (reaction) reactions.set(event.targetId, dominantReaction(reactions.get(event.targetId), reaction));
    }

    const victoryAge = stance === "combat" && timeline.dungeonCleared && (!live || timeline.completed)
      ? this.atMs - timeline.durationMs - (this.environmentMotion ? 320 : 0) : -1;
    victoryBanner(this.banner, this.victory, victoryAge, this.environmentMotion);
    let offset = 0;
    if (this.environmentMotion && stance === "combat" && !this.ended && (!live || timeline.completed || this.atMs < timeline.durationMs)) {
      for (const { event, direct, age } of effects) offset = impactOffset(event, direct, age) || offset;
    }
    this.cameras.main.setScroll(offset, offset === 2 ? -1 : 0);
    this.seals.clear();
    this.healthBars.clear();
    this.ink.clear();
    for (const impact of this.impacts) impact?.setVisible(false);

    const ambient = live ? this.motionMs : this.atMs;
    const positions = new Map<string, ActorMotion>();
    const inset = this.fieldInset();
    for (const [id, actor] of this.actors) {
      const down = combatants.get(id)?.knockedOut && stance === "combat";
      const time = down ? knockedOut.get(id) ?? 0 : this.atMs;
      actor.motion = motionAt(actor.home, stance, time, down ? time : ambient, actor.entry, live ? liveEntranceMs : entranceMs, inset);
      positions.set(id, actor.motion);
    }
    this.moveAttackers(attacks, positions, knockedOut);
    for (const [id, actor] of this.actors) {
      const attack = attacks.get(id);
      const target = attack && positions.get(attack.targetId);
      const down = combatants.get(id)?.knockedOut && stance === "combat";
      const age = attack ? (knockedOut.get(id) ?? this.atMs) - attack.atMs : Infinity;
      const cast = casts.get(id);
      const castAge = cast ? this.atMs - cast.atMs : Infinity;
      const reaction = activeReaction(reactions.get(id));
      const attacker = reaction && this.actors.get(reaction.event.sourceId);
      const direction = Math.sign(actor.motion.x - (attacker?.motion.x ?? actor.motion.x)) || -actor.home.direction;
      const recoil = reaction && this.environmentMotion && !down ? reactionPose(reaction, direction, attack?.atMs) : undefined;
      const hit = recoil?.hitAge ?? (reaction && reaction.kind !== "block" ? reaction.age : Infinity);
      const dodge = !down && this.environmentMotion && actor.fighter.classId === "rogue"
        ? rogueDodge(misses.get(id) ?? Infinity, age, hit) : 0;
      const distance = down ? null : actor.motion.walkDistance;
      const downAge = down ? this.atMs - (knockedOut.get(id) ?? -300) : null;
      const defeat = defeatPose(actor.fighter.monsterId, downAge, this.environmentMotion);
      const walkMs = distance === null ? null : distance / strideLength * 660;
      const salute = !down && !actor.monster && this.environmentMotion && victoryAge >= 0 && victoryAge < 950;
      const resting = this.environmentMotion && !down && !reaction && !target && distance === null
        && cast?.stage !== "start" && !(cast?.stage === "complete" && castAge < 280);
      if (actor.monster) {
        const frame = defeat.frame ?? monsterFrame(walkMs, target ? age : null, hit, cast?.stage, castAge, actor.home.ranged);
        this.drawSpriteFrame(actor, resting && frame === 0 ? monsterRestFrame(actor.fighter.monsterId, id, ambient) : frame);
      } else if (!actor.mage) {
        const style = strikeFor(actor.fighter);
        const spell = attack && isSpell(actor, attack);
        const nextCast = spell && cast && cast.atMs > attack.atMs;
        const casting = spell && !nextCast ? spellFrame(age, cast?.stage === "start" && cast.skillId === attack.skillId, hit) : undefined;
        const frame = down ? 0 : salute ? (victoryAge < 100 || victoryAge > 800 ? 16 : 17) : casting ?? heroFrame(distance,
          target && !nextCast ? age : Infinity, actor.home.ranged || !!spell, cast?.stage, castAge, hit, style, dodge);
        // A passada continua sob a pose de preparação. No contato as botas ficam plantadas.
        const moving = distance !== null && frame >= 9 && (style === "thrust"
          ? age < 0 || age > 64
          : (style === "heavy" || style === "shield") && (age < -42 || age > 150));
        const step = dodge > 0.1 ? walkFrame(30 * dodge) : moving ? walkFrame(distance) : undefined;
        const classId = actor.fighter.classId;
        this.drawSpriteFrame(actor, resting && frame === 0 && classId ? heroRestFrame(classId, id, ambient) : frame, step);
      }
      actor.pose = salute ? { name: "prepare", elapsedMs: victoryAge } : target && !down ? { name: "release", elapsedMs: age + attackLeadMs }
        : cast?.stage === "start" && !down ? { name: "prepare", elapsedMs: castAge }
        : cast?.stage === "complete" && castAge < 280 && !down ? { name: "release", elapsedMs: castAge }
        : hit < 160 ? { name: "hit", elapsedMs: hit }
        : walkMs === null ? { name: "idle", elapsedMs: this.environmentMotion ? Math.max(0, ambient) : 0 }
        : { name: "walk", elapsedMs: walkMs };
      this.drawActor(actor, defeat, recoil, dodge);
      if (reaction && !down && this.environmentMotion) sparks(this.ink, actor.sprite, direction, reaction);
      if (downAge !== null) {
        for (const p of defeatParticles(actor.fighter.monsterId, this.battlefield, downAge, actor.motion.facing, this.environmentMotion)) {
          this.ink.fillStyle(p.color, p.alpha).fillRect(actor.sprite.x + p.x, Math.round(actor.motion.y) + p.y, p.size, p.size);
        }
      }
    }
    const lighting = this.ambience.effects;
    lighting.reset();
    if (this.environmentMotion && stance === "combat") {
      for (const [id, actor] of this.actors) {
        const { classId } = actor.fighter;
        if ((classId !== "mage" && classId !== "cleric") || knockedOut.has(id)) continue;
        const cue = spellCue(casts.get(id), attacks.get(id), this.atMs);
        if (!cue) continue;
        const { age, releasing, skill } = cue;
        const origin = emissionPoint(actor, actor.animationFrame);
        spellFocus(this.ink, origin, actor.sprite, classId === "cleric", skillColor(skill), age, releasing);
        const light = spellColor(skill);
        if (light) lighting.illuminate(origin, light, releasing ? 0.6 * (1 - age / 230) : Math.min(0.5, age / 600), 0);
      }
      for (const contact of effects) {
        const target = this.actors.get(contact.event.targetId);
        if (target) lighting.contact(contact, target.sprite);
      }
      for (const cast of casts.values()) {
        const color = spellColor(cast.skillId);
        const age = this.atMs - cast.atMs;
        const charging = cast.stage === "start";
        const actor = this.actors.get(charging ? cast.sourceId : cast.targetId);
        if (!color || !actor || (charging && knockedOut.has(cast.sourceId))) continue;
        if (charging && actor.fighter.classId !== "mage" && actor.fighter.classId !== "cleric") lighting.illuminate(actor.sprite, color, Math.min(0.52, age / 1100));
        else if (cast.stage === "complete" && age < 480 && !effects.some(({ event }) =>
          event.atMs === cast.atMs && event.sourceId === cast.sourceId && event.kind === "attack" && event.skillId === cast.skillId)) {
          lighting.illuminate(actor.sprite, color, 0.48 * (1 - age / 480));
        }
      }
    }
    for (const cast of ultimates) {
      const source = this.actors.get(cast.sourceId);
      const sourceDownAt = knockedOut.get(cast.sourceId);
      // Uma resolução confirmada não desaparece se a fonte também cair no mesmo contato.
      if (source?.fighter.classId && (sourceDownAt === undefined || cast.atMs <= sourceDownAt)) {
        const age = this.atMs - cast.atMs;
        if (!drawUltimateSignature(this.seals, cast, age, source.sprite, source.motion.facing,
          this.environmentMotion, timeline, id => this.actors.get(id)?.sprite)) {
          ultimateSeal(this.seals, source.sprite, source.fighter.classId, this.environmentMotion ? age : 200);
        }
      }
    }
    for (const state of afflictionsAt(timeline.afflictions ?? [], this.atMs)) {
      const target = this.actors.get(state.targetId);
      if (target && !knockedOut.has(state.targetId)) {
        affliction(this.ink, target.sprite, state.effect, this.environmentMotion ? this.atMs - state.atMs : 270);
      }
    }
    for (const [id, barrier] of sacredBarriersAt(timeline.barriers ?? [], this.atMs)) {
      const actor = this.actors.get(id);
      if (actor && !combatants.get(id)?.knockedOut) {
        sacredShield(this.ink, actor.sprite, actor.home.direction, this.atMs - barrier.atMs);
      }
    }
    const occupied: BattleBounds[] = [];
    for (const { sprite, bodyHeight, fighter, monster } of this.actors.values()) {
      if (monster && knockedOut.has(fighter.id)) continue;
      occupied.push({ x: sprite.x - 23, y: sprite.y - bodyHeight - 12, width: 46, height: bodyHeight + 12 });
    }
    let slot = 0;
    // Prioridade ao aviso mais recente de cada alvo.
    for (const { event, age, direct } of effects.reverse()) {
      let count = 1;
      if (age >= 0 && fullyAbsorbed(event)) {
        count = absorptions.get(event.targetId) ?? 0;
        absorptions.delete(event.targetId);
      }
      slot = this.drawEvent(event, age, slot, direct, occupied, count, inset);
    }
    for (const cast of casts.values()) {
      if (cast.stage !== "start" || !combatants.get(cast.sourceId)?.knockedOut) this.drawSkill(cast, this.atMs - cast.atMs);
    }
    if (this.environmentMotion && stance === "combat") lighting.draw(this.actors.values());
    this.drawAmbience();
    if (stance === "combat") {
      for (const [id, state] of combatants) this.drawHealth(id, state.hp, state.maxHp);
    }
    for (let i = slot; i < this.labels.length; i++) this.labels[i]?.setVisible(false);
  }

  override update(_time: number, delta: number): void {
    if (!this.playing) {
      if (this.feed.live && this.feed.stance === "waiting" && this.environmentMotion) {
        this.atmosphereMs += delta;
        this.drawAmbience();
      }
      return;
    }
    if (this.feed.live) this.atmosphereMs += delta;
    const elapsed = delta * this.speed;
    this.motionMs += elapsed;
    const { timeline, stance, live } = this.feed;
    const finishing = stance === "combat" && (!live || timeline.completed === true);
    const tail = timeline.dungeonCleared && this.environmentMotion ? celebrationMs : live ? liveAftermathMs : aftermathMs;
    // Uma parcial atrasada nunca faz o cursor andar para trás. O HUD
    // acompanha este mesmo cursor; ao concluir, todo o resultado é drenado.
    const visualEnd = finishing ? timeline.durationMs + tail : live && stance === "combat"
      ? Math.max(this.atMs, partialVisualLimit(timeline)) : timeline.durationMs;
    this.atMs = Math.min(visualEnd, this.atMs + elapsed);
    this.draw();
    this.callbacks.onProgress(Math.min(this.atMs, timeline.durationMs));
    if (finishing && this.atMs >= visualEnd && !this.ended) {
      this.ended = true;
      if (!live) this.playing = false;
      this.callbacks.onEnd();
    }
  }

  private drawAmbience(): void {
    this.ambience.draw(this.feed.live ? this.atmosphereMs : this.atMs);
  }

  setEnvironmentMotion(enabled: boolean): void {
    this.environmentMotion = enabled;
    if (!this.ready) return;
    this.ambience.setEnabled(enabled);
    this.draw();
  }

  play(): void {
    if (!this.feed.live && this.ended) {
      this.atMs = startingTime(this.feed.timeline, false);
      this.ended = false;
    }
    this.playing = true;
  }
  pause(): void { this.playing = false; }
  setSpeed(speed: ReplaySpeed): void { this.speed = speed; }
  seek(atMs: number): void {
    this.atMs = Phaser.Math.Clamp(atMs, 0, this.feed.timeline.durationMs);
    this.ended = this.atMs === this.feed.timeline.durationMs;
    const cursor = this.atMs;
    if (this.ended && this.feed.timeline.dungeonCleared) this.atMs += celebrationMs;
    if (this.ready) this.draw();
    this.callbacks.onProgress(cursor);
  }
}

export async function loadMageRig(): Promise<MageRig | null> {
  // O rig antigo é uma bancada de avaliação. Nunca substitui o novo Mago
  // silenciosamente no servidor local, que é onde a direção visual é revisada.
  if (import.meta.env.VITE_SPINE_EVALUATION === "1") return import("./mage-rig");
  return null;
}

export function mountReplay(parent: HTMLElement, feed: BattleFeed, callbacks: ReplayCallbacks, rig: MageRig | null, environmentMotion: boolean) {
  const scene = new BattleScene(feed, callbacks, rig, environmentMotion);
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
    setEnvironmentMotion: (enabled: boolean) => scene.setEnvironmentMotion(enabled),
    sleep: () => game.loop.sleep(), wake: () => game.loop.wake(), destroy: () => game.destroy(true),
  };
}
export type ReplayHandle = ReturnType<typeof mountReplay>;
