import type { EncounterReplay, ReplayEvent } from "@medieval-rpg/contracts";
import Phaser from "phaser";
import { frameSize, grassCanvas, heroCanvas, monsterCanvas, tileSize } from "./sprites";
import { eventsBetween, frameAt, type ReplaySpeed } from "./timeline";

/** Resolução lógica da cena; a exibição usa zoom inteiro para manter os pixels nítidos. */
export const stageWidth = 256;
export const stageHeight = 144;

export interface ReplayCallbacks {
  readonly onReady: () => void;
  readonly onProgress: (atMs: number) => void;
  readonly onEnd: () => void;
}

export interface ReplayHandle {
  play(): void;
  pause(): void;
  setSpeed(speed: ReplaySpeed): void;
  seek(atMs: number): void;
  setZoom(zoom: number): void;
  sleep(): void;
  wake(): void;
  destroy(): void;
}

interface Actor {
  readonly sprite: Phaser.GameObjects.Image;
  readonly bar: Phaser.GameObjects.Graphics;
  readonly homeX: number;
}

const groundY = 104;

/**
 * Reproduz eventos confirmados pelo servidor. A cena só anima o que recebe; as barras de vida
 * vêm de `frameAt`, que independe de velocidade e de pausas.
 */
class ReplayScene extends Phaser.Scene {
  private readonly actors = new Map<string, Actor>();
  private atMs = 0;
  private playing = false;
  private speed: ReplaySpeed = 1;

  constructor(
    private readonly replay: EncounterReplay,
    private readonly callbacks: ReplayCallbacks,
  ) {
    super("replay");
  }

  create(): void {
    this.textures.addCanvas("grass", grassCanvas());
    for (let y = 0; y < stageHeight; y += tileSize) {
      for (let x = 0; x < stageWidth; x += tileSize) this.add.image(x, y, "grass").setOrigin(0);
    }
    const players = this.replay.combatants.filter(({ side }) => side === "player");
    const enemies = this.replay.combatants.filter(({ side }) => side === "enemy");
    players.forEach((combatant, index) => {
      this.addActor(combatant.id, `hero-${combatant.classId}`, heroCanvas(combatant.classId ?? "warrior"), 72 - index * 20);
    });
    enemies.forEach((combatant, index) => {
      this.addActor(combatant.id, `monster-${combatant.monsterId}`, monsterCanvas(combatant.monsterId ?? "wild-wolf"), 184 + index * 20);
    });
    this.redraw();
    this.callbacks.onReady();
  }

  private addActor(id: string, key: string, canvas: HTMLCanvasElement, x: number): void {
    if (!this.textures.exists(key)) this.textures.addCanvas(key, canvas);
    const sprite = this.add.image(x, groundY, key).setOrigin(0.5, 1);
    const bar = this.add.graphics();
    this.actors.set(id, { sprite, bar, homeX: x });
  }

  private redraw(): void {
    const frame = frameAt(this.replay, this.atMs);
    for (const [id, actor] of this.actors) {
      const state = frame.combatants.get(id);
      if (state === undefined) continue;
      const width = 32;
      const x = Math.round(actor.homeX - width / 2);
      const y = groundY - frameSize - 6;
      const filled = Math.round((width - 2) * (state.hp / state.maxHp));
      actor.bar.clear();
      actor.bar.fillStyle(0x15191d).fillRect(x, y, width, 4);
      actor.bar.fillStyle(0xc95f52).fillRect(x + 1, y + 1, filled, 2);
      actor.sprite.setAlpha(state.knockedOut ? 0.35 : 1);
      actor.sprite.setAngle(state.knockedOut ? (actor.homeX < stageWidth / 2 ? -90 : 90) : 0);
    }
  }

  private animate(event: ReplayEvent): void {
    if (event.kind === "knockout") return;
    const source = this.actors.get(event.sourceId);
    const target = this.actors.get(event.targetId);
    if (target === undefined) return;
    const duration = 120 / this.speed;
    if (event.kind === "attack" && source !== undefined) {
      const direction = target.homeX > source.homeX ? 1 : -1;
      this.tweens.add({ targets: source.sprite, x: source.homeX + 10 * direction, duration, yoyo: true, ease: "Quad.easeOut" });
    }
    let label: string;
    let color: string;
    if (event.kind === "heal") {
      label = `+${event.amount}`;
      color = "#6dba7d";
    } else if (!event.hit) {
      label = "errou";
      color = "#a39e94";
    } else {
      label = `${event.critical ? "!" : ""}-${event.damage}${event.blocked ? " bloq." : ""}`;
      color = event.critical ? "#dcc08a" : "#e4e0d8";
    }
    const text = this.add.text(target.homeX, groundY - frameSize - 10, label, {
      fontFamily: "Alegreya Sans, sans-serif", fontSize: "10px", fontStyle: "bold", color,
      stroke: "#15191d", strokeThickness: 2,
    }).setOrigin(0.5, 1);
    this.tweens.add({ targets: text, y: text.y - 14, alpha: 0, duration: 700 / this.speed, onComplete: () => text.destroy() });
    if (event.kind === "attack" && event.hit) {
      target.sprite.setTint(0xffffff);
      this.time.delayedCall(90 / this.speed, () => target.sprite.clearTint());
    }
  }

  override update(_time: number, delta: number): void {
    if (!this.playing) return;
    const previous = this.atMs;
    this.atMs = Math.min(this.replay.durationMs, this.atMs + delta * this.speed);
    // Eventos em 0 ms entram no primeiro avanço.
    for (const event of eventsBetween(this.replay, previous === 0 ? -1 : previous, this.atMs)) this.animate(event);
    this.redraw();
    this.callbacks.onProgress(this.atMs);
    if (this.atMs >= this.replay.durationMs) {
      this.playing = false;
      this.callbacks.onEnd();
    }
  }

  play(): void {
    if (this.atMs >= this.replay.durationMs) this.atMs = 0;
    this.playing = true;
  }

  pause(): void {
    this.playing = false;
  }

  setSpeed(speed: ReplaySpeed): void {
    this.speed = speed;
  }

  seek(atMs: number): void {
    this.atMs = Math.min(this.replay.durationMs, Math.max(0, atMs));
    this.tweens.killAll();
    for (const actor of this.actors.values()) actor.sprite.setX(actor.homeX).clearTint();
    this.redraw();
    this.callbacks.onProgress(this.atMs);
    if (this.atMs >= this.replay.durationMs) {
      this.playing = false;
      this.callbacks.onEnd();
    }
  }
}

export function mountReplay(parent: HTMLElement, replay: EncounterReplay, zoom: number, callbacks: ReplayCallbacks): ReplayHandle {
  const scene = new ReplayScene(replay, callbacks);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: stageWidth,
    height: stageHeight,
    zoom,
    pixelArt: true,
    roundPixels: true,
    backgroundColor: "#15191d",
    banner: false,
    audio: { noAudio: true },
    scale: { mode: Phaser.Scale.NONE },
    scene,
  });
  return {
    play: () => scene.play(),
    pause: () => scene.pause(),
    setSpeed: (speed) => scene.setSpeed(speed),
    seek: (atMs) => scene.seek(atMs),
    setZoom: (value) => game.scale.setZoom(value),
    sleep: () => game.loop.sleep(),
    wake: () => game.loop.wake(),
    destroy: () => game.destroy(true),
  };
}
