import type { ReplayCombatant, ReplayEvent } from "@medieval-rpg/contracts";
import { attackLeadMs, attackMotion, formationFor, motionAt, strikeFor, strikeMotion, trioRoute, type ActorMotion, type Formation, type MeleeApproach, type Point, type TrioIntent } from "./choreography";
import { entranceMs, type BattleTimeline } from "./timeline";

type Attack = Extract<ReplayEvent, { kind: "attack" }>;
type Leg = { start: number; hit: number; rest: ActorMotion; sample: (time: number) => ActorMotion };
type Track = { fighter: ReplayCombatant; home: Formation; legs: Leg[]; intent?: TrioIntent; down: number; lastContact: number; opening: (t: number) => ActorMotion };
const planted = (point: Point, facing: number): ActorMotion => ({ x: point.x, y: point.y, facing, angle: 0, stride: 0, walkDistance: null });
const ease = (p: number) => { const t = Math.min(1, Math.max(0, p)); return t * t * (3 - 2 * t); };

function lastLeg(track: Track, time: number) {
  let lo = 0, hi = track.legs.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const candidate = track.legs[mid];
    if (candidate && candidate.start <= time) lo = mid + 1;
    else hi = mid;
  }
  return track.legs[lo - 1];
}

const at = (track: Track, time: number) => {
  const t = Math.min(track.down, time);
  return lastLeg(track, t)?.sample(t) ?? track.opening(t);
};
export const castsFromPlace = (fighter: ReplayCombatant, attack: Attack) =>
  attack.skillId !== undefined && (fighter.classId === "mage" || fighter.classId === "cleric");

/** Rotas apenas de apresentação, indexadas uma vez por snapshot, consultadas por cursor.
 * Nenhum quadro anterior, posição persistida, resultado ou decisão do motor é necessário. */
export function planEngagement(timeline: BattleTimeline, animated = true, entries?: ReadonlyMap<string, Point>, entryMs = entranceMs, inset = 0) {
  const tracks = new Map<string, Track>();
  const indices = { player: 0, enemy: 0 };
  for (const fighter of timeline.combatants) {
    const home = formationFor(fighter, indices[fighter.side]++);
    tracks.set(fighter.id, { fighter, home, legs: [], down: Infinity, lastContact: -Infinity,
      opening: t => motionAt(home, "combat", t, t, entries?.get(fighter.id), entryMs, inset) });
  }
  const key = (source: string, skill: string, time: number) => JSON.stringify([source, skill, time]);
  const completions = new Set((timeline.casts ?? []).filter(c => c.stage === "complete").map(c => key(c.sourceId, c.skillId, c.atMs)));
  const isRanged = (member: Track, attack: Attack) => member.home.ranged || castsFromPlace(member.fighter, attack);
  for (let i = 0; i < timeline.events.length;) {
    const first = timeline.events[i];
    if (!first) break;
    const hit = first.atMs;
    const actions = new Map<string, Attack>();
    while (i < timeline.events.length) {
      const evt = timeline.events[i];
      if (!evt || evt.atMs !== hit) break;
      i++;
      if (evt.kind === "knockout") {
        const victim = tracks.get(evt.combatantId);
        if (victim) victim.down = Math.min(victim.down, hit);
      } else if (evt.kind === "attack" && !actions.has(evt.sourceId)
        && (!evt.skillId || evt.skillId === "ice-lance" || completions.has(key(evt.sourceId, evt.skillId, hit)))) {
        const source = tracks.get(evt.sourceId), target = tracks.get(evt.targetId);
        if (source && target && source.fighter.side !== target.fighter.side && source.down >= hit && target.down >= hit) actions.set(evt.sourceId, evt);
      }
    }
    const intents = new Map<string, TrioIntent>();
    for (const [id, action] of actions) {
      const member = tracks.get(id), target = tracks.get(action.targetId);
      if (member && target && !isRanged(member, action)) intents.set(id, { home: member.home, targetHome: target.home, targetId: action.targetId, age: 0 });
    }
    const occupied = new Map<string, TrioIntent>();
    for (const [id, member] of tracks) {
      const intent = intents.get(id) ?? member.intent;
      const enemy = intent && tracks.get(intent.targetId);
      if (intent && enemy && member.down >= hit && enemy.down >= hit) occupied.set(id, intent);
    }
    const legs = new Map<string, Leg>();
    // Um par recíproco divide a distância; numa cadeia, o terceiro chega ao
    // destino do seu alvo, não ao lugar onde ele estava antes da investida.
    const visiting = new Set<string>();
    function resolve(id: string): Leg | undefined {
      const existing = legs.get(id), action = actions.get(id);
      if (existing || !action || visiting.has(id)) return existing;
      const member = tracks.get(id), target = tracks.get(action.targetId);
      if (!member || !target) return undefined;
      visiting.add(id);
      const mutual = intents.get(action.targetId)?.targetId === id && intents.has(id);
      const aim = (!mutual && resolve(action.targetId)?.sample(hit)) || at(target, hit);
      const previous = member.legs.at(-1);
      const start = Math.max(hit - attackLeadMs, previous?.hit ?? -Infinity, member.lastContact);
      const from = at(member, start);
      const origin = planted(from, from.facing);
      const ranged = isRanged(member, action);
      const toward = aim.x === from.x ? member.home.direction : aim.x > from.x ? 1 : -1;
      const home = { ...member.home, direction: toward };
      const style: MeleeApproach = strikeFor(member.fighter) ?? "standard";
      const intent = intents.get(id), route = intent && trioRoute(intent, occupied.values());
      const flank = !mutual && toward === member.home.direction;
      const approach = (age: number) => strikeMotion(style, origin, home, aim, age, target.fighter,
        mutual ? 0 : Infinity, route, "standard", flank);
      const anchor = previous?.rest ?? planted(member.home, toward);
      // Alcances e pistas diferem: se um guerreiro e um lobo já se alcançam,
      // não empurre a dupla alguns pixels a cada troca para igualar os alcances.
      const inDuel = member.intent?.targetId === action.targetId || target.intent?.targetId === id;
      const reach = [member, target].some(t => t.fighter.monsterId === "hollow-oak-guardian") ? 96 : 62;
      const close = inDuel && Math.abs(aim.x - anchor.x) <= reach && Math.abs(aim.y - anchor.y) <= 35;
      const local = ranged || close;
      const contact = local ? anchor : approach(0);
      // Depois do impacto só uma curta recomposição do peso; o restante da
      // recuperação, inclusive a espera pelo próximo alvo, pertence a este chão.
      const rest = local ? planted(anchor, toward) : animated ? planted({ x: contact.x - contact.facing * 4, y: contact.y }, contact.facing) : planted(contact, contact.facing);
      const sample = (t: number): ActorMotion => {
        const age = t < hit && hit > start ? (t - hit) / (hit - start) * attackLeadMs : t - hit;
        if (local) {
          const accent = animated ? attackMotion(rest, aim, age, true) : rest;
          const pose = ranged ? accent : { ...accent, x: rest.x + (accent.x - rest.x) * 4 / 7 };
          // Interrupção entre disparos: a preparação visual não vira chão permanente.
          const tail = 1 - ease(1 + age / attackLeadMs);
          return { ...pose, x: pose.x + (from.x - rest.x) * tail, y: pose.y + (from.y - rest.y) * tail };
        }
        if (!animated) {
          const p = ease(1 + age / attackLeadMs);
          return planted({ x: from.x + (contact.x - from.x) * p, y: from.y + (contact.y - from.y) * p }, p < 0.5 ? toward : contact.facing);
        }
        if (age < 0) return approach(age);
        if (age >= 300) return rest;
        const p = ease((age - (style === "heavy" ? 118 : style === "shield" ? 96 : 64)) / 170);
        return planted({ x: contact.x + (rest.x - contact.x) * p, y: contact.y }, contact.facing);
      };
      const leg = { start, hit, rest, sample };
      legs.set(id, leg);
      visiting.delete(id);
      return leg;
    }
    for (const id of actions.keys()) resolve(id);
    for (const [id, leg] of legs) tracks.get(id)?.legs.push(leg);
    for (const [id, intent] of intents) {
      const member = tracks.get(id), target = tracks.get(intent.targetId);
      if (member && target) { member.intent = intent; target.lastContact = hit; }
    }
  }
  return (id: string, time: number): ActorMotion | undefined => {
    const track = tracks.get(id);
    if (!track) return undefined;
    const t = Math.min(time, track.down);
    const pose = lastLeg(track, t)?.sample(t);
    return pose && time >= track.down ? planted(pose, pose.facing) : pose;
  };
}
