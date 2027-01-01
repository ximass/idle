/** Objetos do mapa no Phaser: chão, cenário, câmera, restos e o que o herói carrega de um encontro ao outro. */
import type Phaser from "phaser";
import { moteAt } from "../replay/ambience";
import { defeatPose } from "../replay/defeat-motion";
import { FieldLight } from "../replay/field-light";
import type { BattleTimeline } from "../replay/timeline";
import { clampCenter, follow, type ViewMargin } from "./camera";
import { type EncounterStage, type FieldPose, type FieldSight, hashKey, heroSpeed, partyFocusShift, type Presence, remainsAlpha,
  stageEncounter } from "./encounter";
import type { ViewRect } from "./entrance";
import type { FieldMap, FieldPoint } from "./field-map";
import { headingView, type Path, routeCircuit } from "./path";
import type { RingBounds } from "./ring";

export interface FieldView {
  /** Vista em pixels do mundo (tamanho do canvas). */
  readonly width: number;
  readonly height: number;
  /** Do centro da vista ao meio da área livre do HUD, em pixels do mundo. */
  readonly offset: FieldPoint;
  /** Faixas cobertas pelo HUD: nelas a vista pode passar da borda do mapa, sobre a mata de preenchimento. */
  readonly margin: ViewMargin;
  /** Faixa à direita ocupada pela coluna dos comandos da câmera. */
  readonly aside: number;
}

/** Folga, em pixels do mundo, entre os pés de quem espera e as bordas livres: metade do corpo, nome e barra. */
const ringSide = 30;
const ringHead = 80;

export interface CameraState {
  readonly following: boolean;
  readonly scroll: FieldPoint;
  /** Pés do herói na vista, em pixels do mundo. */
  readonly hero: FieldPoint;
}

export interface FieldOptions {
  readonly map: FieldMap;
  readonly view: FieldView;
  readonly onCamera: (state: CameraState) => void;
  /** Retrato dos atores a cada mudança, para conferência da cena. */
  readonly onActors?: (state: string) => void;
}

interface Remains {
  readonly sprite: Phaser.GameObjects.Image;
  readonly shadow: Phaser.GameObjects.Ellipse;
  readonly monsterId: string | null;
  ageMs: number;
}

/** Quanto a mata de preenchimento se estende além do mapa, acima e abaixo. */
const fillDepth = 420;
const fillFrames = ["thicket-wide", "oak-great", "oak-broad", "pine-tall", "thicket-small", "oak-light"];
/** Rocha além das bordas do Covil: nada de chão espelhado nem de mata dentro de uma caverna. */
export const caveDark = 0x0a090b;
export const caveMaps: ReadonlySet<string> = new Set(["fang-den"]);
/** Ritmo máximo do trio quando precisa alcançar a próxima sala a tempo, e o tempo em que tenta chegar. */
const partyRushSpeed = 260;
const partyArrivalSeconds = 2.5;
const partyEntrance = 160;

const groundKey = (map: FieldMap) => `field-ground:${map.id}`;
const propsKey = (map: FieldMap) => `field-props:${map.id}`;

export class FieldWorld {
  readonly map: FieldMap;
  readonly loop: Path;
  /** Distância no circuito de cada clareira de `route`; no Covil, uma por sala. */
  private readonly stops: readonly number[];
  /** O herói (ou o trio) já tem lugar no circuito: o próximo é alcançado andando. */
  private placed = false;
  private focusShift = 0;
  /** Camadas acima de qualquer ator, cuja profundidade é o `y` dos pés. */
  readonly top: number;
  effects!: FieldLight;
  private view: FieldView;
  /** Distância do herói no circuito; começa na primeira clareira e nunca salta entre encontros. */
  private heroS = 0;
  private cached: { key: string; timeline: BattleTimeline; animated: boolean; presence: ReadonlyMap<string, Presence> | undefined;
    start: number; stage: EncounterStage } | null = null;
  private props: { image: Phaser.GameObjects.Image; left: number; top: number; width: number; height: number; base: number }[] = [];
  private motes!: Phaser.GameObjects.Graphics;
  private remains: Remains[] = [];
  private center: FieldPoint | null = null;
  private following = true;
  private hero: FieldPoint = { x: 0, y: 0 };
  private elapsedMs = 0;
  private published = "";
  private scroll: FieldPoint = { x: 0, y: 0 };
  /** Do encontro atual: faixa do anel e caminhos de entrada já escolhidos. */
  private ring: RingBounds | null = null;
  private readonly paths = new Map<string, Path>();

  constructor(private readonly options: FieldOptions) {
    this.map = options.map;
    this.view = options.view;
    ({ loop: this.loop, stops: this.stops } = routeCircuit(options.map));
    this.top = options.map.height;
  }

  preload(scene: Phaser.Scene): void {
    scene.load.image(groundKey(this.map), this.map.ground);
    scene.load.image(propsKey(this.map), this.map.props);
  }

  create(scene: Phaser.Scene, light: (color: string) => string): void {
    scene.add.image(0, 0, groundKey(this.map)).setOrigin(0).setDepth(-30);
    const atlas = scene.textures.get(propsKey(this.map));
    for (const [name, { x, y, width, height }] of Object.entries(this.map.propFrames)) atlas.add(name, 0, x, y, width, height);
    const place = (frame: string, x: number, y: number, depth: number) => {
      const size = this.map.propFrames[frame];
      if (!size) return [];
      const image = scene.add.image(x, y, propsKey(this.map), frame).setOrigin(0.5, 1).setDepth(depth);
      return [{ image, left: x - size.width / 2, top: y - size.height, width: size.width, height: size.height, base: y }];
    };
    this.props = [...this.fill(scene, place), ...this.map.placements.flatMap(({ frame, x, y }) => place(frame, x, y, y))];
    this.effects = new FieldLight(scene, light, { width: this.view.width, height: this.view.height }, this.map);
    this.motes = scene.add.graphics().setScrollFactor(0).setDepth(this.top + 1);
  }

  /**
   * Além das bordas de cima e de baixo, onde a câmera pode passar sob o HUD: o chão espelhado, coberto de mata
   * fechada e escurecido. Sem ele, apareceria uma faixa lisa.
   */
  private fill(scene: Phaser.Scene, place: (frame: string, x: number, y: number, depth: number) => FieldWorld["props"]) {
    const { width, height } = this.map;
    if (caveMaps.has(this.map.id)) {
      scene.add.graphics().setDepth(-31).fillStyle(caveDark).fillRect(0, -fillDepth, width, fillDepth).fillRect(0, height, width, fillDepth);
      // A beira da caverna escurece aos poucos até a rocha.
      const edge = scene.add.graphics().setDepth(-6);
      for (let step = 0; step < 8; step++) {
        edge.fillStyle(caveDark, 1 - step / 8).fillRect(0, step * 4, width, 4).fillRect(0, height - (step + 1) * 4, width, 4);
      }
      return [];
    }
    scene.add.image(0, 0, groundKey(this.map)).setOrigin(0, 1).setFlipY(true).setDepth(-31);
    scene.add.image(0, height, groundKey(this.map)).setOrigin(0).setFlipY(true).setDepth(-31);
    const trees: FieldWorld["props"] = [];
    for (let row = 0; row * 54 < fillDepth; row++) {
      for (let column = 0; column * 104 < width + 104; column++) {
        const seed = hashKey(`${this.map.id}:${row}:${column}`);
        const frame = fillFrames[seed % fillFrames.length] as string;
        const x = column * 104 + (row % 2) * 52 + (seed >>> 8) % 34 - 17;
        const jitter = (seed >>> 16) % 20;
        // A primeira fileira de cada lado apoia a copa na borda do mapa.
        trees.push(...place(frame, x, 14 - row * 54 - jitter, -20 + 1 / (row + 2)));
        // Embaixo a mata está mais perto da câmera: as copas cobrem quem passa junto à borda, em vez de ficar sob os pés.
        trees.push(...place(frame, x, height + 74 + row * 54 + jitter, height - 1 + row / 100));
      }
    }
    const above = scene.add.graphics().setDepth(-6), below = scene.add.graphics().setDepth(height - 0.5);
    above.fillStyle(0x0d1c16, 0.34).fillRect(0, -fillDepth, width, fillDepth);
    below.fillStyle(0x0d1c16, 0.34).fillRect(0, height, width, fillDepth);
    for (let step = 1; step <= 3; step++) {
      above.fillStyle(0x0d1c16, 0.2).fillRect(0, -fillDepth, width, fillDepth - step * 70);
      below.fillStyle(0x0d1c16, 0.2).fillRect(0, height + step * 70, width, fillDepth - step * 70);
    }
    return trees;
  }

  /** Posição do encontro no cursor; refeita quando o trace cresce, partindo sempre do mesmo ponto. */
  stage(key: string, timeline: BattleTimeline, animated: boolean, presence: ReadonlyMap<string, Presence> | undefined,
    room?: number): EncounterStage {
    const cached = this.cached;
    if (cached?.key === key && cached.timeline === timeline && cached.animated === animated && cached.presence === presence) return cached.stage;
    const start = cached?.key === key ? cached.start : this.heroS;
    if (cached && cached.key !== key) {
      this.ring = null;
      this.paths.clear();
    }
    // Na primeira vez o grupo já está na sala; depois, caminha até a próxima.
    const from = room !== undefined && !this.placed ? this.stopAhead(room, 0) : start;
    const roomStop = room === undefined ? undefined : this.stopAhead(room, from);
    this.focusShift = room === undefined ? 0 : partyFocusShift;
    if (room !== undefined && !this.placed) this.heroS = from;
    this.placed = true;
    const stage = stageEncounter({ map: this.map, loop: this.loop, heroStart: from, key, timeline, animated, presence,
      camera: this.sight, roomStop });
    this.cached = { key, timeline, animated, presence, start: from, stage };
    return stage;
  }

  /** Distância da clareira `room` no circuito, na volta que ainda está à frente de `from`. */
  private stopAhead(room: number, from: number): number {
    const stop = this.stops[((room % this.stops.length) + this.stops.length) % this.stops.length] ?? 0;
    const lap = this.loop.length || 1;
    return stop + Math.max(0, Math.ceil((from - 2 - stop) / lap)) * lap;
  }

  /** Vista com a câmera no herói, parado em `anchor`: é a que vale enquanto o jogador não arrasta o mapa. */
  private homeRect(anchor: FieldPoint): ViewRect {
    const center = this.clamp({ x: anchor.x + this.focusShift, y: anchor.y - 26 }, this.view.offset);
    const { width, height } = this.view;
    return { left: center.x - width / 2, top: center.y - height / 2, right: center.x + width / 2, bottom: center.y + height / 2 };
  }

  private readonly sight: FieldSight = {
    paths: this.paths,
    visible: anchor => {
      const home = this.homeRect(anchor);
      if (!this.center) return home;
      // Também o que está na tela agora: a câmera pode estar chegando ou ter sido arrastada.
      const { x, y } = this.scroll;
      return { left: Math.min(home.left, x), top: Math.min(home.top, y),
        right: Math.max(home.right, x + this.view.width), bottom: Math.max(home.bottom, y + this.view.height) };
    },
    ringBounds: anchor => {
      const home = this.homeRect(anchor);
      const { margin, aside } = this.view;
      this.ring ??= {
        left: Math.min(anchor.x - 60, home.left + ringSide),
        right: Math.max(anchor.x + 60, home.right - aside - ringSide),
        // Mesmo com o HUD cobrindo quase tudo, sobra uma faixa mínima em volta do herói.
        top: Math.min(anchor.y - 36, home.top + margin.top + ringHead),
        bottom: Math.max(anchor.y + 40, home.bottom - margin.bottom - 4),
      };
      return this.ring;
    },
  };

  /** Faixa da vista atual livre do HUD, em coordenadas do mapa. */
  freeRect(): ViewRect {
    const { x, y } = this.scroll;
    const { width, height, margin, aside } = this.view;
    return { left: x + 2, top: y + margin.top, right: x + width - aside - 2, bottom: y + height - margin.bottom };
  }

  setHeroDistance(distance: number): void { this.heroS = distance; }

  /** Caminhada em tempo real pelo circuito: busca e intervalo depois de uma vitória. */
  walk(deltaMs: number): void {
    this.heroS += heroSpeed * deltaMs / 1000;
  }

  /** Trio a caminho da sala `room`: acelera o bastante para chegar e para na âncora. Devolve se ainda anda. */
  walkToRoom(room: number, deltaMs: number): boolean {
    // Primeira vez sem combate na tela: o trio entra na sala andando. A distância fica positiva: o passo depende dela.
    if (!this.placed) {
      this.placed = true;
      this.heroS = this.stopAhead(room, 0) + this.loop.length - partyEntrance;
    }
    const target = this.stopAhead(room, this.heroS);
    const left = target - this.heroS;
    if (left <= 0.5) return false;
    const speed = Math.max(heroSpeed, Math.min(partyRushSpeed, left / partyArrivalSeconds));
    this.heroS = Math.min(target, this.heroS + speed * deltaMs / 1000);
    return true;
  }

  /** Há quanto falta para a âncora da sala `room`. */
  awayFrom(room: number): boolean { return this.placed && this.stopAhead(room, this.heroS) - this.heroS > 0.5; }

  /** Posição sem encontro: no circuito, com o deslocamento de cada um na formação do trio. */
  roamPose(walking: boolean, offset?: FieldPoint): FieldPose {
    const distance = this.heroS;
    const { x, y, facing } = this.loop.at(distance);
    return { x: x + (offset?.x ?? 0), y: y + (offset?.y ?? 0), facing: offset && !walking ? 1 : facing, angle: 0,
      stride: walking ? Math.sin(distance / 36 * Math.PI * 2) : 0, walkDistance: walking ? distance : null, visible: true, alpha: 1,
      view: walking ? headingView(this.loop, distance) : "front" };
  }

  /** Centro do trio sem encontro: é o que a câmera segue. */
  partyCenter(): FieldPoint {
    this.focusShift = partyFocusShift;
    const { x, y } = this.loop.at(this.heroS);
    return { x: x + partyFocusShift, y };
  }

  keepRemains(sprite: Phaser.GameObjects.Image, shadow: Phaser.GameObjects.Ellipse, monsterId: string | null, ageMs: number): void {
    sprite.clearTint();
    this.remains.push({ sprite, shadow, monsterId, ageMs });
    while (this.remains.length > 8) this.drop(0);
  }

  private drop(index: number): void {
    const [old] = this.remains.splice(index, 1);
    old?.sprite.destroy();
    old?.shadow.destroy();
  }

  /** Avança o relógio visual dos restos e das partículas. */
  tick(deltaMs: number, animated: boolean): void {
    this.elapsedMs += deltaMs;
    for (let i = this.remains.length - 1; i >= 0; i--) {
      const rest = this.remains[i] as Remains;
      rest.ageMs += deltaMs;
      const pose = defeatPose(rest.monsterId, rest.ageMs, animated);
      const fade = remainsAlpha(rest.ageMs);
      if (!fade) { this.drop(i); continue; }
      if (pose.frame !== undefined && rest.sprite.texture.has(String(pose.frame))) rest.sprite.setFrame(pose.frame);
      rest.sprite.setAlpha(pose.alpha * fade);
      rest.shadow.setAlpha(0.42 * pose.shadow * fade);
    }
  }

  resize(view: FieldView): void {
    const scaled = view.width !== this.view.width || view.height !== this.view.height;
    this.view = view;
    if (!scaled) return; // Só a área livre do HUD mudou: a câmera desliza até o novo ponto.
    this.effects?.resize(view.width, view.height);
    if (this.following) this.center = null;
    else if (this.center) this.center = this.clamp(this.center);
  }

  pan(dx: number, dy: number): void {
    const from = this.center ?? { x: this.scroll.x + this.view.width / 2, y: this.scroll.y + this.view.height / 2 };
    this.following = false;
    this.center = this.clamp({ x: from.x - dx, y: from.y - dy });
  }

  private clamp(center: FieldPoint, offset?: FieldPoint): FieldPoint {
    return clampCenter(center, this.view, this.map, offset, this.view.margin);
  }

  recenter(): void { this.following = true; }

  /** Segue o herói, prende a vista ao mapa e devolve a área visível em pixels do mundo. */
  applyCamera(camera: Phaser.Cameras.Scene2D.Camera, hero: FieldPoint, deltaMs: number, smooth: boolean, shake: number,
    watched: readonly FieldPoint[] = []) {
    this.hero = hero;
    // Meio do corpo, não os pés.
    const target = this.clamp({ x: hero.x, y: hero.y - 26 }, this.view.offset);
    if (this.following) this.center = this.center ? follow(this.center, target, deltaMs, smooth) : target;
    const center = this.center ?? target;
    this.scroll = { x: Math.round(center.x - this.view.width / 2), y: Math.round(center.y - this.view.height / 2) };
    camera.setScroll(this.scroll.x + shake, this.scroll.y - (shake === 2 ? 1 : 0));
    this.cull(watched);
    this.options.onCamera({ following: this.following, scroll: this.scroll,
      hero: { x: hero.x - this.scroll.x, y: hero.y - this.scroll.y } });
    return { left: this.scroll.x, top: this.scroll.y, right: this.scroll.x + this.view.width, bottom: this.scroll.y + this.view.height };
  }

  /** Fora da vista não é desenhado; o que cobriria o herói ou um inimigo observado quase por inteiro fica translúcido. */
  private cull(watched: readonly FieldPoint[]): void {
    const bodies = [this.hero, ...watched].map(({ x, y }) => ({ y, box: { left: x - 13, top: y - 48, width: 26, height: 48 } }));
    const view = { left: this.scroll.x - 4, top: this.scroll.y - 4, width: this.view.width + 8, height: this.view.height + 8 };
    for (const prop of this.props) {
      const seen = overlap(prop, view) > 0;
      prop.image.setVisible(seen);
      if (seen) prop.image.setAlpha(bodies.some(({ y, box }) =>
        prop.base > y && overlap(prop, box) >= box.width * box.height * 0.6) ? 0.42 : 1);
    }
  }

  /** Meio da vista, logo abaixo do HUD: onde cabem os avisos fixos na tela. */
  bannerPlace(): FieldPoint { return { x: this.view.width / 2, y: this.view.margin.top + 20 }; }

  /** Altura, em pixels do mundo, coberta pelo HUD no alto da vista. */
  get hudTop(): number { return this.view.margin.top; }

  publish(state: string): void {
    if (state === this.published) return;
    this.published = state;
    this.options.onActors?.(state);
  }

  drawMotes(enabled: boolean): void {
    this.motes.clear();
    if (!enabled) return;
    for (let i = 0; i < 16; i++) {
      const { x, y, alpha, size } = moteAt(i, this.elapsedMs, false, false);
      if (alpha < 0.09) continue;
      this.motes.fillStyle(0xeade92, alpha).fillRect(Math.round(x / 512 * this.view.width), Math.round((y + 12) / 190 * this.view.height), size, 1);
    }
  }
}

type Box = { left: number; top: number; width: number; height: number };
function overlap(a: Box, b: Box): number {
  const width = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const height = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  return width > 0 && height > 0 ? width * height : 0;
}
