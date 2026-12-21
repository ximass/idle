import type { BattlefieldId } from "./sprites";

type Anatomy = "hero" | "upright" | "beast" | "spider" | "spirit" | "guardian";

const profiles = {
  hero: { frames: [52, 119, 190], settle: 245, fade: 0.5, dust: 102, count: 5, reach: 19 },
  upright: { frames: [56, 120, 198], settle: 244, fade: 0.3, dust: 129, count: 6, reach: 21 },
  beast: { frames: [43, 87, 154], settle: 205, fade: 0.24, dust: 103, count: 9, reach: 31 },
  spider: { frames: [38, 79, 131], settle: 177, fade: 0.32, dust: 72, count: 7, reach: 28 },
  spirit: { frames: [68, 138, 209], settle: 295, fade: 1, dust: 35, count: 7, reach: 15 },
  guardian: { frames: [65, 127, 191], settle: 270, fade: 0.2, dust: 147, count: 10, reach: 40 },
} as const;

const terrain = {
  fields: [0xc9ad72, 0x788956],
  "fang-den": [0xa8835e, 0x71696b],
  "eldoria-outskirts": [0xbb9c69, 0x73684b],
  "whispering-thicket": [0x9a945f, 0x5e7954],
  "mist-hollow": [0x9ea6b6, 0x647386],
  "hollow-oak-clearing": [0xc8aa64, 0x73874b],
} satisfies Record<BattlefieldId, readonly [number, number]>;

export function defeatAnatomy(id: string | null): Anatomy {
  switch (id) {
    case null: return "hero";
    case "wild-wolf": case "den-wolf": case "wild-boar": case "bristleback-boar": case "ancient-tusk": case "forest-bear": return "beast";
    case "giant-spider": case "veiled-weaver": return "spider";
    case "wandering-wisp": case "grieving-banshee": return "spirit";
    case "hollow-oak-guardian": return "guardian";
    default: return "upright";
  }
}

/** A derrota depende apenas do tempo do evento confirmado, inclusive ao buscar um quadro antigo. */
export function defeatPose(id: string | null, age: number | null, motion: boolean) {
  const anatomy = defeatAnatomy(id);
  const { frames, settle, fade } = profiles[anatomy];
  if (age === null) return { frame: undefined, progress: 0, alpha: 1, shadow: 1, degrees: 0 };
  const t = motion ? Math.max(0, Math.min(1, age / settle)) : 1;
  const progress = t * t * (3 - 2 * t);
  const frame = !motion ? 22 : age < frames[0] ? 19 : age < frames[1] ? 20 : age < frames[2] ? 21 : 22;
  return { frame, progress, alpha: 1 - progress * fade, shadow: 1 - progress * (anatomy === "spirit" ? 1 : 0.24), degrees: anatomy === "hero" ? progress * 68 : 0 };
}

export function defeatParticles(id: string | null, field: BattlefieldId, age: number, facing: number, motion: boolean) {
  const anatomy = defeatAnatomy(id);
  const { dust, count, reach } = profiles[anatomy];
  const spirit = anatomy === "spirit";
  const t = (age - dust) / (spirit ? 244 : 166);
  if (!motion || t < 0 || t >= 1) return [];
  return Array.from({ length: count }, (_, i) => {
    const side = i % 3 === 0 ? facing : -facing;
    const spread = 5 + (i + 1) * reach * t / count;
    const rise = (4 + (i * 11 % 15)) * (spirit ? t : 4 * t * (1 - t));
    const size = spirit ? (i % 2 ? 1 : 2) : Math.max(1, Math.round((i % 2 ? 4 : 3) * (1 - t)));
    return { x: side * Math.round(spread), y: Math.round(-3 - rise), size, color: spirit ? (i % 2 ? 0xb9dcff : 0x8f96dd) : terrain[field][i % 2 === 0 ? 0 : 1], alpha: (spirit ? 0.64 : 0.48) * (1 - t) ** 1.5 };
  });
}
