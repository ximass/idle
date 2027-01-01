import type { ReplayCast, ReplayCombatant, ReplayEvent } from "@medieval-rpg/contracts";
import { activeShotLane, artOf, drawActiveSignature, stampActive } from "./active-effects";
import { activeReaction, celebrationMs, dominantReaction, impactOffset, type Reaction, reactionFor, reactionPose, sparks, victoryBanner } from "./battle-feedback";
import { defeatParticles, defeatPose } from "./defeat-motion";
import Phaser from "phaser";
import effects from "../assets/combat/combat-effects.png";
import { affliction, criticalBurst, fallingMeteor, meteorPosition, healingLight, spellFocus, ultimateSeal } from "./combat-signals";
import { arrowFlight, paintDrawString } from "./bow-motion";
import { type Contact, spellColor } from "./field-light";
import { monsterBackSheets, monsterFrame, monsterSheets } from "./monster-motion";
import { stepTurn, type Turn, turnDuration, turnScale } from "./turn-motion";
import { heroRestFrame, isRestFrame, monsterRestFrame } from "./rest-motion";
import { monsterRestTexture } from "./rest-monster-texture";
import { castingPoint, characterLayers, characterTextures, hasBackView, spriteFrame } from "../content/character-sprite";
import { skillPresentation } from "../content/skills";
import { battleHeight as height, battleWidth as width } from "./ambience";
import { BattlefieldAmbience } from "./battlefield-ambience";
import { castsFromPlace, planEngagement } from "./engagement";
import { type ActorMotion, type BattleBounds, placeBattleLabel, attackLeadMs, rogueDodge, strikeFor, attackRecoveryMs, type Formation, formationFor, motionAt, type Point, type Stance } from "./choreography";
import type { createMage, poseMage } from "./mage-rig";
import { groundImpact, meleeTrail, iceFragments, iceLance, sacredEmission, sacredShield } from "./skill-effects";
import { monsterNames } from "../content/labels";
import { type EncounterStage, type FieldPose, partyOffsets, type Presence, remainsAlpha } from "../field/encounter";
import { type FieldOptions, type FieldView, FieldWorld } from "../field/field-world";
import type { ViewRect } from "../field/entrance";
import { castChange, chooseNames, enterFrom, type NameCandidate, fitName } from "../field/waves";
import { heroFrame, heroPose, projectileLeadMs, spellCue, spellFrame } from "./hero-motion";
import { type BattlefieldId, battlefieldOf, battlefieldTextures, monsterTextureAliases } from "./sprites";
import { afflictionsAt, aftermathMs, type BattleTimeline, entranceMs, frameAt, liveAftermathMs, liveEntranceMs, partialVisualLimit, type ReplaySpeed, sacredBarriersAt, startingTime } from "./timeline";
import { clearWalkTail, clipWalkLayer, paintWalkUpper } from "./walk-body";
import { paintWalkPose, strideLength, walkFrame } from "./walk-pose";
import { drawUltimateSignature } from "./ultimate-effects";

const bossMonsters = new Set(["ancient-tusk", "hollow-oak-guardian"]);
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
  /** Só no mapa: quando cada inimigo surge, chega e engaja. Ausente, a cena deduz do trace atual. */
  presence?: ReadonlyMap<string, Presence> | undefined;
  /** Só no mapa e com o trio: sala da dungeon (0 é a primeira) do encontro ou a que o grupo procura. */
  room?: number | undefined;
}

const battlefieldOfFeed = (feed: BattleFeed): BattlefieldId =>
  battlefieldOf(feed.locationId, feed.timeline.combatants.map(({ monsterId }) => monsterId));

export interface ReplayCallbacks {
  readonly onReady: () => void;
  readonly onProgress: (atMs: number) => void;
  readonly onEnd: () => void;
}

interface Actor {
  /** No mapa: há quanto tempo caiu, para o corpo continuar sumindo depois da troca de encontro. */
  fallenMs?: number | undefined;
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
  /** Há arte de costas para este corpo, e se o quadro desenhado é o de costas. */
  backArt: boolean;
  back: boolean;
  /** Giro em curso ao mudar de lado; ausente, o próximo quadro já aparece no lado final. */
  turn: Turn | undefined;
  mage: ReturnType<typeof createMage> | null;
  pose: MagePose;
  /** Nome sobre o inimigo, só no mapa. */
  name: Phaser.GameObjects.Text | null;
  /** Só no mapa: contraluz suave que separa o herói do chão escuro. */
  halo: Phaser.GameObjects.Image | null;
  /** Ordem de criação na cena: muda se o ator for refeito. */
  serial: number;
  /** Nas ondas, nome e barra só aparecem quando cabem ou quando importam. */
  named: boolean;
  nameShift: number;
  barred: boolean;
}

type Attack = Extract<ReplayEvent, { kind: "attack" }>;

function isSpell(source: Actor, attack: Attack) {
  return castsFromPlace(source.fighter, attack);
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
  private background: Phaser.GameObjects.Image | undefined;
  private ambience!: Pick<BattlefieldAmbience, "effects" | "draw" | "setEnabled" | "setField">;
  /** Presente só na expedição solo ao vivo com mapa; sem ele, a cena é o campo fixo de 512 × 288. */
  private readonly world: FieldWorld | null;
  private stage: EncounterStage | null = null;
  /** Caídos já sumidos e liberados neste encontro; não voltam à cena. */
  private readonly released = new Set<string>();
  /** Instante do cursor em que cada recém-chegado foi descoberto. */
  private readonly seen = new Map<string, number>();
  private presence: BattleFeed["presence"];
  private serial = 0;
  private roaming = false;
  private roamedMs = 0;
  private frameMs = 0;
  private battlefield: BattlefieldId;
  private atMs = 0;
  private motionMs = 0;
  private atmosphereMs = 0;
  private playing = false;
  private walkBody: HTMLCanvasElement | undefined;
  private walkTorso: HTMLCanvasElement | undefined;
  private walkWork: HTMLCanvasElement | undefined;
  private ready = false;
  private speed: ReplaySpeed = 1;
  private ended = false;

  constructor(private feed: BattleFeed, private readonly callbacks: ReplayCallbacks, private readonly rig: MageRig | null,
    private environmentMotion: boolean, field?: FieldOptions) {
    super("battle");
    this.world = field ? new FieldWorld(field) : null;
    this.presence = feed.presence;
    this.battlefield = field ? "fields" : battlefieldOfFeed(feed);
    this.atMs = feed.stance === "combat" ? startingTime(feed.timeline, feed.live) : 0;
  }

  preload(): void {
    if (this.world) this.world.preload(this);
    else this.load.image(this.battlefield, battlefieldTextures[this.battlefield]);
    for (const [id, url] of Object.entries(characterTextures)) this.load.image(id, url);
    for (const { id, url, size } of monsterSheets) this.load.spritesheet(id, url, size);
    for (const { key, url, size } of monsterBackSheets) this.load.spritesheet(key, url, size);
    this.load.spritesheet("combat-effects", effects, { frameWidth: effectSize, frameHeight: effectSize });
    this.rig?.preloadMage(this);
  }

  /** Primeira profundidade acima dos atores: a altura do campo ou, no mapa, a do mapa. */
  private get top(): number { return this.world?.top ?? height; }

  private createBackdrop(): void {
    const world = this.world;
    if (!world) {
      this.background = this.add.image(0, 0, this.battlefield).setOrigin(0).setScrollFactor(0).setDepth(-30);
      const ambience = new BattlefieldAmbience(this, this.environmentMotion);
      ambience.setField(this.battlefield);
      this.ambience = ambience;
      this.showBattlefield(battlefieldOfFeed(this.feed));
      return;
    }
    world.create(this, color => this.glow(color));
    let enabled = this.environmentMotion;
    this.ambience = {
      effects: world.effects,
      setField: () => undefined,
      setEnabled: next => { enabled = next; world.effects.reset(); world.drawMotes(next); },
      draw: () => world.drawMotes(enabled),
    };
  }

  /** Clarão macio para as luzes das habilidades no mapa. */
  private glow(color: string): string {
    const key = `field-light:${color}`;
    if (this.textures.exists(key)) return key;
    const texture = this.textures.createCanvas(key, 96, 96);
    if (!texture) return "__WHITE";
    const gradient = texture.context.createRadialGradient(48, 48, 0, 48, 48, 47);
    gradient.addColorStop(0, color);
    gradient.addColorStop(0.47, `${color}91`);
    gradient.addColorStop(0.77, `${color}39`);
    gradient.addColorStop(1, `${color}00`);
    texture.context.fillStyle = gradient;
    texture.context.fillRect(0, 0, 96, 96);
    texture.update();
    return key;
  }

  create(): void {
    this.createBackdrop();
    this.seals = this.add.graphics().setDepth(2);
    // Uma barra não deve cortar a silhueta de quem cruza a pista. No mapa, atores e árvores não a cobrem.
    this.healthBars = this.add.graphics().setDepth(this.world ? this.top + 2 : 3);
    this.ink = this.add.graphics().setDepth(this.top + 1);
    this.banner = this.add.graphics().setDepth(this.top + 4);
    this.victory = this.add.text(0, 0, "Dungeon concluída", {
      fontFamily: "monospace", fontStyle: "bold", fontSize: "17px", color: "#fff2b5",
    }).setOrigin(0.5).setDepth(this.top + 5);
    // No mapa o aviso fica preso à tela, não a um ponto do terreno.
    if (this.world) { this.banner.setScrollFactor(0); this.victory.setScrollFactor(0); }
    this.ready = true;
    this.populate();
    this.draw();
    this.callbacks.onReady();
  }

  private textureFor(fighter: ReplayCombatant, frame = 0, attackStep?: number, back = false): string {
    if (fighter.classId === null) {
      const texture = monsterTexture(fighter);
      if (back) return `back/${texture}`;
      return texture && this.textures.exists(texture) ? texture : "warrior";
    }

    const walking = frame > 0 && frame < 9;
    const classId = fighter.classId;
    const action = heroPose(classId, frame);
    // Com movimento reduzido, só as pernas andam.
    const step = walking && this.environmentMotion ? frame - 1 : undefined;
    const pose = !walking ? action : step === undefined ? { walking, back } : { walking, back, step };
    const layers = characterLayers(fighter.classId, fighter.equipmentAppearance, pose);
    const drawingBow = layers.some(layer => layer.bowPull !== undefined);
    const id = `character:${layers.map(({ texture }) => texture).join(":")}:${frame}:${attackStep ?? ""}:${step ?? ""}`;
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
    let torsoContext: CanvasRenderingContext2D | null = null;
    if (step !== undefined) {
      this.walkTorso ??= document.createElement("canvas");
      this.walkWork ??= document.createElement("canvas");
      this.walkTorso.width = size.width;
      this.walkTorso.height = this.walkWork.height = size.height;
      torsoContext = this.walkTorso.getContext("2d");
    }
    let torsoPending = false;
    const paintTorso = () => {
      if (torsoPending && step !== undefined && this.walkTorso && this.walkWork) {
        paintWalkUpper(texture.context, this.walkTorso, this.walkWork, classId, step, back);
        torsoPending = false;
      }
    };
    let bodyStarted = false;
    let painted = false;
    const paintBody = () => {
      if (!painted && this.walkBody && bodyContext) {
        if (step !== undefined && !back) clearWalkTail(bodyContext, classId);
        paintWalkPose(texture.context, this.walkBody, attackStep ?? frame - 1, fighter.classId === "cleric" || fighter.classId === "mage");
        painted = true;
      }
    };
    for (const layer of layers) {
      if (bodyStarted && !layer.steps) paintBody();
      if (layer.upper && torsoContext) {
        torsoPending = true;
        torsoContext.save();
        clipWalkLayer(torsoContext, classId, layer.texture);
        this.paintLayer(torsoContext, layer);
        torsoContext.restore();
        continue;
      }
      paintTorso();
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
        this.paintLayer(texture.context, layer);
      }
      if (action && !layer.steps) texture.context.restore();
    }
    paintBody();
    paintTorso();
    texture.update();
    return id;
  }

  private paintLayer(context: CanvasRenderingContext2D, layer: ReturnType<typeof characterLayers>[number]): void {
    const source = this.textures.getFrame(layer.texture, layer.frame);
    if (!source?.source.image) return;
    if (!layer.rotation && layer.scale === undefined) {
      // A base do Clérigo ainda contém um fragmento do cajado junto ao capuz.
      const cleric = layer.texture === "cleric" || layer.texture === "swing/cleric-body" || layer.texture === "gait/cleric-upper";
      if (cleric) {
        context.save();
        context.beginPath();
        context.rect(layer.x, layer.y, 64, 64);
        context.rect(layer.x + 38, layer.y + 11, 3, 8);
        context.clip("evenodd");
      }
      context.drawImage(source.source.image, source.cutX, source.cutY, source.cutWidth, source.cutHeight,
        layer.x, layer.y, source.cutWidth, source.cutHeight);
      if (cleric) context.restore();
      return;
    }
    const [x,y] = layer.rotation?.pivot ?? [0,0];
    const scale = layer.scale ?? 1;
    context.save();
    context.translate(x,y);
    if (layer.rotation) context.rotate(Phaser.Math.DegToRad(layer.rotation.degrees));
    if (layer.mirror) context.scale(-1,1);
    if (layer.bowPull !== undefined) paintDrawString(context, layer.bowPull);
    context.drawImage(source.source.image, source.cutX, source.cutY, source.cutWidth, source.cutHeight,
      layer.x - x, layer.y - y, source.cutWidth * scale, source.cutHeight * scale);
    context.restore();
  }

  /** Parte do campo ocultada em cada lateral pelo enquadramento, em pixels do Phaser. */
  private fieldInset(): number {
    if (this.world) return 0;
    const size = this.game.canvas.clientWidth;
    return size > window.innerWidth ? Math.ceil((size - window.innerWidth) * width / (2 * size)) + 2 : 0;
  }

  private populate(): void {
    this.engagement = undefined;
    const previous = new Map<string, Point>();
    for (const [id, actor] of this.actors) if (actor.home.direction === 1) previous.set(id, actor.motion);
    this.released.clear();
    this.seen.clear();
    this.presence = this.feed.presence;
    for (const actor of this.actors.values()) {
      actor.name?.destroy();
      actor.halo?.destroy();
      actor.mage?.destroy();
      // No mapa, quem caiu fica no chão onde caiu e some aos poucos.
      if (this.world && actor.monster && actor.fallenMs !== undefined && actor.sprite.visible) {
        this.world.keepRemains(actor.sprite, actor.shadow, actor.fighter.monsterId, actor.fallenMs);
        continue;
      }
      actor.sprite.destroy();
      actor.shadow.destroy();
    }
    this.actors.clear();
    const nextIndex = { player: 0, enemy: 0 };
    for (const fighter of this.feed.timeline.combatants) this.createActor(fighter, nextIndex[fighter.side]++, previous.get(fighter.id));
  }

  private createActor(fighter: ReplayCombatant, sideIndex: number, entry: Point | undefined): void {
    const { stance, live } = this.feed;
    const home = formationFor(fighter, sideIndex);
    const motion = motionAt(home, stance, this.atMs, 0, entry, live ? liveEntranceMs : entranceMs, this.fieldInset());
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
    const backArt = fighter.classId === null ? this.textures.exists(`back/${monsterTexture(fighter)}`)
      : !mage && hasBackView(fighter.classId);
    const shadowWidth = monster ? Math.min(64, (sprite.width - 40) * 0.65) : 32;
    const shadow = this.add.ellipse(x, y - 3, shadowWidth, 10, 0x17251a, 0.42).setDepth(1);
    const name = this.world && fighter.monsterId !== null
      ? this.add.text(x, y, monsterNames[fighter.monsterId] ?? fighter.monsterId, { fontFamily: "monospace", fontSize: "11px",
        fontStyle: "bold", color: "#f4e7c3", stroke: "#1b1712", strokeThickness: 3 }).setOrigin(0.5, 1).setDepth(this.top + 2)
      : null;
    const halo = this.world && !monster ? this.add.image(x, y, this.glow("#f4e6bd")).setDisplaySize(62, 74).setDepth(0) : null;
    this.actors.set(fighter.id, {
      sprite, shadow, halo, home, entry, motion, monster, name, serial: ++this.serial, named: true, nameShift: 0, barred: true,
      fighter, bodyHeight, animationFrame: 0, attackStep: undefined, backArt, back: false, turn: undefined, mage,
      pose: { name: "idle", elapsedMs: 0 },
    });
  }

  /** Quem acabou de surgir entra pelo ponto de surgimento, mesmo que o cursor já tenha passado do instante. */
  private enter(added: readonly ReplayCombatant[]): void {
    for (const fighter of added) {
      const index = this.feed.timeline.combatants.filter(({ side }) => side === fighter.side).findIndex(({ id }) => id === fighter.id);
      this.createActor(fighter, index, undefined);
      this.seen.set(fighter.id, this.atMs);
    }
  }

  private presenceNow(): BattleFeed["presence"] {
    const presence = this.feed.presence;
    if (!presence || !this.seen.size) return presence;
    return new Map([...presence].map(([id, entry]) => {
      const seenAt = this.seen.get(id);
      return [id, seenAt === undefined ? entry : enterFrom(entry, seenAt)] as const;
    }));
  }

  /** O corpo já sumiu: solta os objetos do Phaser sem mexer no resto da cena. */
  private release(id: string, actor: Actor): void {
    actor.name?.destroy();
    actor.halo?.destroy();
    actor.mage?.destroy();
    actor.sprite.destroy();
    actor.shadow.destroy();
    this.actors.delete(id);
    this.released.add(id);
  }

  /** Troca o cenário quando a localidade muda; o fundo novo é carregado sob demanda. */
  private showBattlefield(next: BattlefieldId): void {
    if (next === this.battlefield) return;
    this.battlefield = next;
    const apply = () => {
      if (next !== this.battlefield) return;
      this.background?.setTexture(next);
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
    if (changed) { this.roamedMs = 0; this.roaming = false; }
    if (this.ready && !this.world) this.showBattlefield(battlefieldOfFeed(next));
    if (changed || (next.live && !next.timeline.completed && next.timeline.durationMs - this.atMs > 6_000)) {
      this.atMs = next.stance === "combat" ? startingTime(next.timeline, next.live) : 0;
      this.motionMs = 0;
      this.ended = false;
    } else if (next.live && next.timeline.completed && next.timeline.durationMs - this.atMs > 1_800) {
      const caughtUp = Math.max(this.atMs, startingTime(next.timeline, true));
      if (caughtUp !== this.atMs) this.dropTurns();
      this.atMs = caughtUp;
    }
    if (this.ready) {
      const combatants = next.timeline.combatants;
      // No mapa, a lista de um mesmo encontro só cresce: quem já está em cena não é refeito.
      const cast = !changed && this.world ? castChange(this.actors.keys(), this.released, combatants) : undefined;
      const rebuild = changed || (cast ? cast.kind === "rebuild"
        : combatants.length !== this.actors.size || combatants.some(({ id }) => !this.actors.has(id)));
      if (rebuild) this.populate();
      else {
        if (cast?.kind === "update") this.enter(cast.added);
        this.presence = this.presenceNow();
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

  private drawSpriteFrame(actor: Actor, frame: number, attackStep?: number, back = false): void {
    if (frame === actor.animationFrame && actor.attackStep === attackStep && actor.back === back) return;
    actor.animationFrame = frame;
    actor.attackStep = attackStep;
    actor.back = back;
    if (actor.monster) {
      const base = this.textureFor(actor.fighter, 0, undefined, back);
      const restFrame = isRestFrame(frame);
      const rest = restFrame ? monsterRestTexture(this.textures, base, frame) : undefined;
      actor.sprite.setTexture(rest ?? base, rest ? undefined : restFrame ? 0 : frame);
    } else actor.sprite.setTexture(this.textureFor(actor.fighter, frame, attackStep, back));
  }

  /** Lado para o qual o ator está voltado: o da formação no campo fixo; no mapa, o do movimento. */
  private facingOf(actor: Actor): 1 | -1 {
    return this.world ? (actor.motion.facing < 0 ? -1 : 1) : actor.home.direction;
  }

  private drawActor(actor: Actor, defeat: ReturnType<typeof defeatPose>, reaction: ReturnType<typeof reactionPose> | undefined, dodge: number,
    turnMs: number): void {
    const { sprite, shadow, motion, home } = actor;
    const fall = defeat.progress;
    const step = actor.mage || (actor.animationFrame >= 9 && actor.attackStep === undefined) ? 0 : Math.abs(motion.stride);
    const bob = actor.monster ? 0 : (1 - fall) * step * 1.4;
    const feet = motion.y + (home.lane === 1 ? 12 : -12) * dodge;
    // Na caminhada do herói o quique já vai no tronco: o pé de apoio fica na linha do chão.
    const lift = this.environmentMotion && !actor.monster && actor.animationFrame >= 1 && actor.animationFrame <= 8 ? 0 : bob;
    sprite.setPosition(Math.round(motion.x + (reaction?.dx ?? 0) - motion.facing * dodge * 27), Math.round(feet - lift)).setDepth(feet);
    const facing = actor.monster ? -motion.facing : motion.facing;
    // O desenho gira aos poucos; efeitos e golpes usam o lado lógico. Quem não está em cena aparece já virado.
    actor.turn = shadow.visible ? stepTurn(actor.turn, facing < 0 ? -1 : 1, this.motionMs, turnMs) : undefined;
    sprite.setScale(actor.turn ? turnScale(actor.turn) : facing, 1);
    // Limitar a rotação das criaturas largas, cujo apoio fica longe do pivô central.
    const tilt = (reaction?.angle ?? 0) * (actor.monster ? 0.5 : 1);
    sprite.setAngle(tilt - this.facingOf(actor) * defeat.degrees).setAlpha(defeat.alpha).clearTint();
    if (reaction && reaction.hitAge < 80) sprite.setTint(0xffb1a3);
    shadow.setPosition(sprite.x, feet - 2).setAlpha((0.42 - bob * 0.05) * defeat.shadow);
    actor.halo?.setPosition(sprite.x, feet - 24).setVisible(sprite.visible).setAlpha(0.3 * (1 - fall));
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
      actor.mage.skeleton.scaleX = Math.sign(sprite.scaleX);
      actor.mage.setPosition(sprite.x, sprite.y).setDepth(sprite.depth).setScale(Math.abs(sprite.scaleX), sprite.scaleY)
        .setAngle(sprite.angle).setAlpha(sprite.alpha);
      this.rig?.poseMage(actor.mage, actor.pose.name, actor.pose.elapsedMs);
    }
  }

  private drawHealth(id: string, hp: number, maxHp: number): void {
    const actor = this.actors.get(id);
    if (!actor) return;
    const hidden = !actor.sprite.visible || (actor.monster && hp === 0);
    actor.name?.setVisible(!hidden && actor.named);
    if (hidden || !actor.barred) return;
    const { sprite, home } = actor;
    const ally = home.direction === 1;
    const left = Math.round(sprite.x - 23);
    const top = sprite.y - actor.bodyHeight - (actor.monster ? 12 : 3);
    actor.name?.setPosition(Math.round(sprite.x + actor.nameShift), Math.round(top) - 1).setAlpha(sprite.alpha);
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
          sacredShield(this.ink, target.sprite, this.facingOf(target), age);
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

  private drawEvent(event: Exclude<ReplayEvent, { kind: "knockout" }>, age: number, slot: number, direct: boolean, occupied: BattleBounds[], absorptionCount: number, inset: number,
    area: { left: number; top: number; right: number } | undefined): number {
    const source = this.actors.get(event.sourceId);
    const target = this.actors.get(event.targetId);
    if (!target || !source) return slot;
    const aim = event.kind === "attack" && !event.hit ? target.motion : target.sprite;
    const ranged = source.home.ranged || (event.kind === "attack" && isSpell(source, event));
    if (event.kind === "attack" && direct && !ranged && this.environmentMotion) {
      const id = source.fighter.monsterId;
      const oak = id === "hollow-oak-guardian";
      if (age >= 0 && age < 260 && (oak || id === "ancient-tusk" || id === "forest-bear" || id === "bristleback-boar")) {
        groundImpact(this.ink, source.sprite, this.facingOf(source), age, oak);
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
      const x = target.sprite.x + this.facingOf(target) * 17;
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
        impact = this.add.image(0, 0, "combat-effects").setDepth(this.top + 2);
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
        stroke: "#211c22", strokeThickness: 3 }).setOrigin(0).setDepth(this.top + 3);
      this.labels.push(label);
    }
    const fontSize = !this.world && this.game.canvas.clientWidth < 400 ? "19px" : "14px";
    if (label.style.fontSize !== fontSize) label.setFontSize(fontSize);
    label.setText(msg).setColor(color).setAlpha(Math.min(1, (780 - age) / 210));
    const anchor = { x: target.sprite.x, y: target.sprite.y - target.bodyHeight - 16 - age / 55 };
    const box = placeBattleLabel(anchor, label.width, label.height, occupied, inset, area);
    label.setVisible(!!box);
    if (box) {
      label.setPosition(box.x, box.y);
      occupied.push(box);
    }
    return slot + 1;
  }

  private engagement: { inset: number; timeline: BattleTimeline; animated: boolean; sample: ReturnType<typeof planEngagement> } | undefined;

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
    victoryBanner(this.banner, this.victory, victoryAge, this.environmentMotion, this.world?.bannerPlace());
    let offset = 0;
    if (this.environmentMotion && stance === "combat" && !this.ended && (!live || timeline.completed || this.atMs < timeline.durationMs)) {
      for (const { event, direct, age } of effects) offset = impactOffset(event, direct, age) || offset;
    }
    if (!this.world) this.cameras.main.setScroll(offset, offset === 2 ? -1 : 0);
    this.seals.clear();
    this.healthBars.clear();
    this.ink.clear();
    for (const impact of this.impacts) impact?.setVisible(false);

    const ambient = live ? this.motionMs : this.atMs;
    const inset = this.fieldInset();
    const party = this.isParty();
    this.stage = this.world && stance === "combat"
      ? this.world.stage(this.feed.key, timeline, this.environmentMotion, this.presence, party ? this.feed.room ?? 0 : undefined) : null;
    if (this.stage && !this.roaming) this.world?.setHeroDistance(this.stage.heroDistance(this.atMs));
    if (!this.world && stance === "combat" && (this.engagement?.timeline !== timeline || this.engagement.animated !== this.environmentMotion || this.engagement.inset !== inset)) {
      const entries = new Map<string, Point>();
      for (const [id, actor] of this.actors) if (actor.entry) entries.set(id, actor.entry);
      this.engagement = { timeline, inset, animated: this.environmentMotion, sample: planEngagement(timeline, this.environmentMotion, entries, live ? liveEntranceMs : entranceMs, inset) };
    }
    const positions = new Map<string, ActorMotion>();
    let area: { left: number; top: number; right: number } | undefined;
    for (const [id, actor] of this.actors) {
      const down = combatants.get(id)?.knockedOut && stance === "combat";
      const time = down ? knockedOut.get(id) ?? 0 : this.atMs;
      if (this.world) {
        const roam = !actor.monster && !down && (stance !== "combat" || this.roaming);
        const staged = roam ? this.roamPose(actor) : this.stage?.sample(id, this.atMs);
        actor.sprite.setVisible(!actor.mage && staged?.visible !== false);
        actor.shadow.setVisible(staged?.visible !== false);
        actor.motion = staged ?? actor.motion;
      } else {
        actor.motion = (stance === "combat" ? this.engagement?.sample(id, this.atMs) : undefined)
          ?? motionAt(actor.home, stance, time, down ? time : ambient, actor.entry, live ? liveEntranceMs : entranceMs, inset);
      }
      positions.set(id, actor.motion);
    }
    const waves = !!this.world && stance === "combat" && this.presence !== undefined;
    if (this.world) {
      // Num trecho de ondas a câmera não acompanha as investidas: o campo inteiro tremeria a cada golpe.
      const hero = (this.roaming ? undefined : this.stage?.focus(this.atMs))
        ?? (party ? this.world.partyCenter() : [...this.actors.values()].find(actor => !actor.monster)?.motion) ?? this.world.roamPose(false);
      // Quem ainda se aproxima pode sair de trás de uma árvore sem que ela fique translúcida.
      const watched = waves ? [...this.actors].filter(([id, actor]) => actor.monster && actor.sprite.visible && !knockedOut.has(id)
        && (this.presence?.get(id)?.arriveAtMs ?? 0) <= this.atMs).map(([, actor]) => actor.motion) : [];
      if (party) watched.push(...[...this.actors.values()].filter(actor => !actor.monster).map(actor => actor.motion));
      // Câmera antes dos avisos: eles se ajustam à área visível.
      area = this.world.applyCamera(this.cameras.main, hero, this.frameMs, this.environmentMotion, offset, watched);
      this.frameMs = 0;
    }
    for (const [id, actor] of this.actors) {
      // Ao seguir caminho depois da vitória, o herói deixa a pose do último golpe.
      const attack = this.roaming && !actor.monster ? undefined : attacks.get(id);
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
      // Sem golpe, reação ou conjuração: só aí há descanso ou vista de costas.
      const calm = !down && !reaction && !target
        && cast?.stage !== "start" && !(cast?.stage === "complete" && castAge < 280);
      const resting = this.environmentMotion && calm && distance === null;
      const turnedAway = calm && actor.backArt && actor.motion.view === "back";
      if (actor.monster) {
        const frame = defeat.frame ?? monsterFrame(walkMs, target ? age : null, hit, cast?.stage, castAge, actor.home.ranged);
        // De costas há só o parado (0) e a caminhada (1–8).
        const back = turnedAway && frame <= 8;
        this.drawSpriteFrame(actor, resting && !back && frame === 0 ? monsterRestFrame(actor.fighter.monsterId, id, ambient) : frame,
          undefined, back);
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
        this.drawSpriteFrame(actor, resting && frame === 0 && classId ? heroRestFrame(classId, id, ambient) : frame, step,
          turnedAway && frame >= 1 && frame <= 8);
      }
      actor.pose = salute ? { name: "prepare", elapsedMs: victoryAge } : target && !down ? { name: "release", elapsedMs: age + attackLeadMs }
        : cast?.stage === "start" && !down ? { name: "prepare", elapsedMs: castAge }
        : cast?.stage === "complete" && castAge < 280 && !down ? { name: "release", elapsedMs: castAge }
        : hit < 160 ? { name: "hit", elapsedMs: hit }
        : walkMs === null ? { name: "idle", elapsedMs: this.environmentMotion ? Math.max(0, ambient) : 0 }
        : { name: "walk", elapsedMs: walkMs };
      // Disparo e magia saem antes do impacto: o que vale para eles é o instante da saída.
      const strikeAge = attack ? age + (actor.home.ranged || isSpell(actor, attack) ? projectileLeadMs : 0) : undefined;
      const turnMs = this.environmentMotion && !down ? turnDuration(bossMonsters.has(actor.fighter.monsterId ?? ""), strikeAge) : 0;
      this.drawActor(actor, defeat, recoil, dodge, turnMs);
      if (this.world) {
        const fallen = downAge === null ? undefined : downAge + this.roamedMs;
        actor.fallenMs = fallen;
        const spawned = (actor.motion as { alpha?: number }).alpha ?? 1;
        const fade = actor.monster && fallen !== undefined ? remainsAlpha(fallen) : 1;
        actor.sprite.setAlpha(actor.sprite.alpha * spawned * fade);
        actor.shadow.setAlpha(actor.shadow.alpha * spawned * fade);
        // Ao vivo não se volta no tempo: o corpo sumido libera os objetos. No replay, ele fica para o retorno.
        if (waves && live && actor.monster && fade === 0) {
          this.release(id, actor);
          continue;
        }
      }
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
        sacredShield(this.ink, actor.sprite, this.facingOf(actor), this.atMs - barrier.atMs);
      }
    }
    const free = this.world?.freeRect();
    this.chooseLabels(waves, combatants, free);
    const occupied: BattleBounds[] = [];
    for (const { sprite, bodyHeight, fighter, monster, name, named, nameShift } of this.actors.values()) {
      if (!sprite.visible || monster && knockedOut.has(fighter.id)) continue;
      // No mapa o nome fica acima da barra: os números de dano desviam dele.
      if (name && named) occupied.push({ x: sprite.x + nameShift - name.width / 2, y: sprite.y - bodyHeight - 12 - name.height, width: name.width, height: name.height });
      occupied.push({ x: sprite.x - 23, y: sprite.y - bodyHeight - 12, width: 46, height: bodyHeight + 12 });
    }
    // Os avisos também não sobem para baixo do cartão do combate.
    if (waves && area && this.world) area = { ...area, top: area.top + this.world.hudTop };
    let slot = 0;
    // Prioridade ao aviso mais recente de cada alvo.
    for (const { event, age, direct } of effects.reverse()) {
      let count = 1;
      if (age >= 0 && fullyAbsorbed(event)) {
        count = absorptions.get(event.targetId) ?? 0;
        absorptions.delete(event.targetId);
      }
      slot = this.drawEvent(event, age, slot, direct, occupied, count, inset, area);
    }
    for (const cast of casts.values()) {
      if (cast.stage !== "start" || !combatants.get(cast.sourceId)?.knockedOut) this.drawSkill(cast, this.atMs - cast.atMs);
    }
    if (this.environmentMotion && stance === "combat") lighting.draw(this.actors.values(), area && { x: area.left, y: area.top });
    this.drawAmbience();
    if (stance === "combat") {
      for (const [id, state] of combatants) this.drawHealth(id, state.hp, state.maxHp);
    }
    for (let i = slot; i < this.labels.length; i++) this.labels[i]?.setVisible(false);
    this.publishActors();
  }

  /** Barra inteira dentro da vista: quem entra ou sai pela borda não deixa uma barra cortada. */
  private barFits({ sprite }: Actor, free: ViewRect | undefined): boolean {
    return !free || sprite.x - 23 >= free.left && sprite.x + 23 <= free.right;
  }

  private chooseLabels(waves: boolean, combatants: ReturnType<typeof frameAt>["combatants"], free: ViewRect | undefined): void {
    if (!waves) {
      for (const actor of this.actors.values()) {
        const { name, sprite } = actor;
        const inward = name && free ? fitName({ x: sprite.x - name.width / 2, y: sprite.y - actor.bodyHeight - 12 - name.height,
          width: name.width, height: name.height }, free) : 0;
        actor.named = inward !== null;
        actor.nameShift = inward ?? 0;
        actor.barred = this.barFits(actor, free);
      }
      return;
    }
    const heroes = [...this.actors.values()].filter(actor => !actor.monster);
    // Referência de distância e de lado: o herói ou o meio do trio.
    const hero = heroes[0] && { x: heroes.reduce((sum, { sprite }) => sum + sprite.x, 0) / heroes.length,
      y: heroes.reduce((sum, { sprite }) => sum + sprite.y, 0) / heroes.length };
    const candidates: NameCandidate[] = [];
    const engaged = new Set<string>();
    for (const [id, actor] of this.actors) {
      if (!actor.monster || !actor.sprite.visible || combatants.get(id)?.knockedOut) continue;
      if ((this.presence?.get(id)?.engageAtMs ?? Infinity) <= this.atMs) engaged.add(id);
      if (!actor.name) continue;
      const { x, y } = actor.sprite;
      const top = y - actor.bodyHeight - 12;
      candidates.push({ id, engaged: engaged.has(id), distance: Math.hypot(x - (hero?.x ?? x), y - (hero?.y ?? y)),
        boss: bossMonsters.has(actor.fighter.monsterId ?? ""),
        name: { x: x - actor.name.width / 2, y: top - actor.name.height, width: actor.name.width, height: actor.name.height },
        body: { x: x - 23, y: top, width: 46, height: actor.bodyHeight + 12 }, away: x < (hero?.x ?? x) ? -1 : 1 });
    }
    const shown = chooseNames(candidates, heroes.map(({ sprite, bodyHeight }) =>
      ({ x: sprite.x - 23, y: sprite.y - bodyHeight - 3, width: 46, height: bodyHeight + 3 })), free);
    for (const [id, actor] of this.actors) {
      const state = combatants.get(id);
      actor.named = !actor.monster || shown.has(id);
      actor.nameShift = shown.get(id) ?? 0;
      actor.barred = !actor.monster || this.barFits(actor, free) && (shown.has(id) || engaged.has(id) || (!!state && state.hp < state.maxHp));
    }
  }

  /** `id#ordem:x,y,opacidade,nome,barra,vista` de cada ator em cena. */
  private publishActors(): void {
    if (!this.world) return;
    this.world.publish([...this.actors].map(([id, { sprite, serial, name, barred, back }]) =>
      `${id}#${serial}:${Math.round(sprite.x)},${Math.round(sprite.y)},${sprite.visible ? sprite.alpha.toFixed(2) : "0.00"},${
        name?.visible ? 1 : 0},${barred ? 1 : 0},${back ? "back" : "front"}`).join(";"));
  }

  /** Trio em cena no mapa: anda de sala em sala, em formação. */
  private isParty(): boolean {
    return !!this.world && this.feed.timeline.combatants.filter(({ side }) => side === "player").length > 1;
  }

  /** Sala para a qual o trio caminha: a que ele procura ou, depois de vencer, a seguinte. */
  private targetRoom(): number {
    return (this.feed.room ?? 0) + (this.roaming ? 1 : 0);
  }

  /** Sem encontro, ou depois da vitória: cada herói no circuito, na sua posição da formação. */
  private roamPose(actor: Actor): FieldPose {
    const world = this.world as FieldWorld;
    const searching = this.feed.stance === "searching" || this.roaming;
    if (!this.isParty()) return world.roamPose(searching);
    const index = this.feed.timeline.combatants.filter(({ side }) => side === "player").findIndex(({ id }) => id === actor.fighter.id);
    const position = actor.fighter.position ?? (["front", "middle", "rear"] as const)[index] ?? "rear";
    return world.roamPose(searching && world.awayFrom(this.targetRoom()), partyOffsets[position]);
  }

  /** Sem inimigo de pé num encontro encerrado, o herói segue para a próxima clareira. */
  private roams(): boolean {
    const { timeline, stance } = this.feed;
    if (!this.world || stance !== "combat" || !timeline.completed) return false;
    const { combatants, knockedOut } = frameAt(timeline, this.atMs);
    let last = 0;
    const party = this.isParty();
    // No trio, quem caiu fica no chão e os outros seguem; concluída a dungeon, ficam para comemorar.
    if (party && (timeline.dungeonCleared || timeline.combatants.every(({ id, side }) => side !== "player" || combatants.get(id)?.knockedOut))) return false;
    for (const { id, side } of timeline.combatants) {
      const down = combatants.get(id)?.knockedOut;
      if (side === "player" && down && !party) return false;
      if (side === "enemy" && !down) return false;
      if (side === "enemy") last = Math.max(last, knockedOut.get(id) ?? 0);
    }
    return this.atMs >= last + 260;
  }

  private tickWorld(delta: number): void {
    const world = this.world;
    if (!world || !this.ready) return;
    this.frameMs += delta;
    world.tick(delta, this.environmentMotion);
    if (this.playing) {
      this.roaming = this.roams();
      if (this.roaming) this.roamedMs += delta;
      if (this.roaming || this.feed.stance === "searching") {
        if (this.isParty()) world.walkToRoom(this.targetRoom(), delta);
        else world.walk(delta);
      }
    }
  }

  override update(_time: number, delta: number): void {
    this.tickWorld(delta);
    if (!this.playing) {
      // A câmera responde a arraste e zoom mesmo com a cena parada.
      if (this.world && this.ready) this.draw();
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

  /** No replay, voltar no tempo desfaz a caminhada de depois da vitória. */
  private rewind(): void {
    this.roaming = false;
    this.roamedMs = 0;
    this.dropTurns();
  }

  /** O cursor saltou: cada ator reaparece já no lado final, sem girar. */
  private dropTurns(): void {
    for (const actor of this.actors.values()) actor.turn = undefined;
  }

  play(): void {
    if (!this.feed.live && this.ended) {
      this.atMs = startingTime(this.feed.timeline, false);
      this.ended = false;
      this.rewind();
    }
    this.playing = true;
  }
  pause(): void { this.playing = false; }
  setSpeed(speed: ReplaySpeed): void { this.speed = speed; }

  /** Comandos da câmera; sem efeito no campo fixo. */
  setView(view: FieldView): void {
    // Antes do `create` o Phaser ainda não tem escala; `onReady` mede de novo.
    if (!this.world || !this.ready) return;
    if (this.scale.width !== view.width || this.scale.height !== view.height) this.scale.resize(view.width, view.height);
    this.world.resize(view);
    this.draw();
  }
  pan(dx: number, dy: number): void { this.world?.pan(dx, dy); if (this.ready) this.draw(); }
  recenter(): void { this.world?.recenter(); if (this.ready) this.draw(); }
  seek(atMs: number): void {
    this.rewind();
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

export function mountReplay(parent: HTMLElement, feed: BattleFeed, callbacks: ReplayCallbacks, rig: MageRig | null, environmentMotion: boolean,
  field?: FieldOptions) {
  const scene = new BattleScene(feed, callbacks, rig, environmentMotion, field);
  const game = new Phaser.Game({
    type: Phaser.CANVAS, parent, width: field?.view.width ?? width, height: field?.view.height ?? height, pixelArt: true, roundPixels: true,
    backgroundColor: "#253b2c", banner: false, audio: { noAudio: true }, scene,
    scale: { mode: Phaser.Scale.NONE },
    ...(rig ? { plugins: { scene: [{ key: "spine", plugin: rig.SpinePlugin, mapping: "spine" }] } } : {}),
  });
  return {
    play: () => scene.play(), pause: () => scene.pause(),
    setSpeed: (speed: ReplaySpeed) => scene.setSpeed(speed), seek: (atMs: number) => scene.seek(atMs),
    setFeed: (next: BattleFeed) => scene.setFeed(next),
    setEnvironmentMotion: (enabled: boolean) => scene.setEnvironmentMotion(enabled),
    setView: (view: FieldView) => scene.setView(view),
    pan: (dx: number, dy: number) => scene.pan(dx, dy),
    recenter: () => scene.recenter(),
    sleep: () => game.loop.sleep(), wake: () => game.loop.wake(), destroy: () => game.destroy(true),
  };
}
export type ReplayHandle = ReturnType<typeof mountReplay>;
