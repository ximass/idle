<script setup lang="ts">
import { MAX_SKILL_RANK, type Character, type CharacterSkillProgress } from "@medieval-rpg/contracts";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from "vue";
import { specializationPresentation } from "../content/labels";
import SkillArtIcon from "./SkillArtIcon.vue";
import SkillFacts from "./SkillFacts.vue";

type Skill = CharacterSkillProgress["skills"][number];
const props = defineProps<{
  character: Character;
  skills: Skill[];
  equippedModes: (id: string) => string[];
}>();
const emit = defineEmits<{ inspect: [id: string] }>();
const paths = computed(() => {
  const known = specializationPresentation[props.character.classId];
  const extra = [...new Set(props.skills.map(skill => skill.specializationId))]
    .filter(id => !known.some(path => path.id === id)).map(id => ({ id, name: id }));
  return [...known, ...extra].map(path => {
    const skills = props.skills.filter(skill => skill.specializationId === path.id);
    return { ...path, skills, learned: skills.filter(skill => skill.rank > 0).length };
  }).filter(path => path.skills.length > 0);
});
const kinds = { active: "Ativa", passive: "Passiva", ultimate: "Suprema" };
const learnedLabel = (skill: Skill) => skill.rank > 0 ? `Aprendida. Rank ${skill.rank}/${MAX_SKILL_RANK}.`
  : props.character.level < skill.requiredLevel ? `Não aprendida. Requer nível ${skill.requiredLevel}.` : "Não aprendida.";

const tipId = useId();
const tip = ref<HTMLElement | null>(null);
const previewId = ref("");
const preview = computed(() => props.skills.find(skill => skill.id === previewId.value));
const tipPosition = ref({ left: 0, top: 0 });
const positioned = ref(false);
let anchor: HTMLElement | null = null;
let inspectedId = "";
let closing: ReturnType<typeof setTimeout> | undefined;
function placeTip() {
  if (!tip.value || !anchor) return;
  const r = anchor.getBoundingClientRect();
  const b = tip.value.getBoundingClientRect();
  const edge = 8;
  const x = Math.min(window.innerWidth - b.width - edge, Math.max(edge, r.left + (r.width - b.width) / 2));
  const y = r.top - b.height - edge >= edge ? r.top - b.height - edge : r.bottom + edge;
  tipPosition.value = { left: x, top: Math.max(edge, Math.min(window.innerHeight - b.height - edge, y)) };
  positioned.value = true;
}
function hideTip() {
  clearTimeout(closing);
  previewId.value = "";
  positioned.value = false;
  anchor = null;
}
function dismissSoon() {
  clearTimeout(closing);
  closing = setTimeout(hideTip, 130);
}
function cancelDismiss() {
  clearTimeout(closing);
}
function showTip(skill: Skill, event: PointerEvent | FocusEvent) {
  const button = event.currentTarget;
  if (!(button instanceof HTMLElement)) return;
  if (event instanceof PointerEvent && (event.pointerType === "touch" || !window.matchMedia("(hover: hover)").matches)) return;
  if (event.type === "focus" && inspectedId === skill.id) {
    inspectedId = "";
    return;
  }
  inspectedId = "";
  if (event.type === "focus" && !button.matches(":focus-visible")) return;
  clearTimeout(closing);
  previewId.value = skill.id;
  anchor = button;
  positioned.value = false;
  void nextTick(placeTip);
}
function escapeTip(event: KeyboardEvent) {
  if (event.key !== "Escape" || !previewId.value) return;
  event.preventDefault();
  event.stopPropagation();
  hideTip();
}
function inspect(id: string) {
  inspectedId = id;
  hideTip();
  emit("inspect", id);
}
onMounted(() => {
  window.addEventListener("keydown", escapeTip, true);
  window.addEventListener("resize", hideTip);
  window.addEventListener("scroll", hideTip, true);
});
onBeforeUnmount(() => {
  clearTimeout(closing);
  window.removeEventListener("keydown", escapeTip, true);
  window.removeEventListener("resize", hideTip);
  window.removeEventListener("scroll", hideTip, true);
});
</script>

<template>
  <div class="paths" aria-label="Especializações">
    <section v-for="path in paths" :key="path.id" :aria-labelledby="`path-${path.id}`">
      <header class="path-heading">
        <h4 :id="`path-${path.id}`">{{ path.name }}</h4>
        <span :aria-label="`${path.learned} de ${path.skills.length} aprendidas`">{{ path.learned }}/{{ path.skills.length }}</span>
      </header>
      <ul class="tiles" :style="{ '--path-size': Math.min(4, path.skills.length) }">
        <li v-for="skill in path.skills" :key="skill.id">
          <button type="button" class="skill-tile" :class="{ learned: skill.rank > 0, locked: character.level < skill.requiredLevel }"
            :aria-label="`Ver habilidade: ${skill.name}`" aria-haspopup="dialog"
            :aria-description="`${kinds[skill.kind]}. ${learnedLabel(skill)}`" :aria-describedby="previewId === skill.id ? tipId : undefined"
            :data-skill-id="skill.id" :data-rank="skill.rank"
            @pointerenter="showTip(skill, $event)" @pointerleave="dismissSoon" @focus="showTip(skill, $event)" @blur="hideTip"
            @click="inspect(skill.id)">
            <span class="tile-icon"><SkillArtIcon :skill-id="skill.id" :size="24" /></span>
            <span class="tile-copy">
              <span class="tile-name">{{ skill.name }}</span>
              <span class="tile-kind" :data-skill-kind="skill.kind">{{ kinds[skill.kind] }}</span>
            </span>
            <span class="tile-rank" aria-hidden="true">
              <span v-if="skill.rank > 0">✓ </span>{{ character.level < skill.requiredLevel && !skill.rank ? `Nv. ${skill.requiredLevel}` : `${skill.rank}/${MAX_SKILL_RANK}` }}
            </span>
          </button>
        </li>
      </ul>
    </section>
  </div>
  <Teleport to="body">
    <div v-if="preview" :id="tipId" ref="tip" role="tooltip" class="skill-tooltip"
      :style="{ left: tipPosition.left + 'px', top: tipPosition.top + 'px', visibility: positioned ? 'visible' : 'hidden' }"
      @pointerenter="cancelDismiss" @pointerleave="dismissSoon">
      <strong class="tip-name">{{ preview.name }}</strong>
      <SkillFacts :skill="preview" :class-level="character.level" :equipped-modes="equippedModes(preview.id)" />
    </div>
  </Teleport>
</template>

<style scoped>
.paths { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: .75rem; }
.path-heading { display: flex; align-items: baseline; justify-content: space-between; gap: .35rem; margin-bottom: .3rem; border-bottom: 1px solid var(--color-iron-strong); }
.path-heading h4 { font-family: var(--font-display); color: var(--color-parchment); font-size: 1.125rem; line-height: 1.4; }
.path-heading > span { color: var(--color-ash); font-size: .75rem; font-variant-numeric: tabular-nums; }
.tiles { display: grid; gap: .25rem; }
.skill-tile { display: grid; width: 100%; min-height: 2.75rem; grid-template-columns: 1.9rem minmax(0,1fr) auto; align-items: center; gap: .4rem; padding: .25rem .4rem; border: 1px solid var(--color-iron); background: var(--color-crypt); color: var(--color-bone); text-align: left; }
.tile-name { font-weight: 700; font-size: .94rem; line-height: 1.05; overflow-wrap: anywhere; }
.tile-copy { display: grid; gap: 1px; }
.tile-kind { justify-self: start; font-size: .6875rem; line-height: 1.1; font-weight: 700; }
.tile-kind[data-skill-kind="active"] { color: #efa185; }
.tile-kind[data-skill-kind="passive"] { color: #9bc6e5; }
.tile-kind[data-skill-kind="ultimate"] { color: var(--color-gold-bright); }
.tile-icon { display: grid; place-items: center; min-height: 1.9rem; background: var(--color-ink); }
.tile-rank { white-space: nowrap; color: var(--color-ash); font-size: .75rem; font-variant-numeric: tabular-nums; }
.skill-tile.learned { border-color: var(--color-gold); border-inline-start-width: 3px; padding-inline-start: calc(.4rem - 2px); background: color-mix(in srgb, var(--color-crypt) 92%, var(--color-gold)); }
.learned .tile-rank { font-weight: 700; color: var(--color-gold-bright); }
.skill-tile.locked { border-style: dashed; }
.locked .tile-rank { color: var(--color-ash); }
.locked .tile-icon { opacity: .75; }
.skill-tile:focus-visible, .skill-tile:hover { border-color: var(--color-gold-bright); background: var(--color-slate); }
.skill-tooltip { position: fixed; z-index: 100; width: min(18rem,calc(100vw - 1rem)); padding: .7rem .85rem; background: var(--color-crypt); border: 1px solid var(--color-gold); box-shadow: 0 3px 0 var(--color-ink); color: var(--color-bone); font-size: .925rem; }
.tip-name { display: block; margin-bottom: .4rem; font-family: var(--font-display); font-size: 1.125rem; color: var(--color-parchment); }
@media (width < 40rem) {
  .paths { grid-template-columns: minmax(0,1fr); gap: .45rem; }
  .tiles { grid-template-columns: repeat(var(--path-size),minmax(0,1fr)); }
  .path-heading { margin-bottom: .2rem; }
  .path-heading h4 { font-size: 1rem; }
  .skill-tile { height: 100%; position: relative; align-content: start; justify-items: start; grid-template-columns: minmax(0,1fr); gap: .2rem; padding: .25rem .3rem; }
  .skill-tile.learned { padding-inline-start: calc(.3rem - 2px); }
  .tile-icon { min-height: 1.5rem; width: 1.5rem; }
  .tile-name { font-size: .8125rem; }
  .tile-rank { position: absolute; right: .18rem; top: .35rem; font-size: .6875rem; }
}
@media (max-width: 360px) {
  .paths { gap: .2rem; }
  .path-heading { margin-bottom: .125rem; }
  .path-heading h4 { line-height: 1.15; }
  .tiles { gap: 2px; }
  .skill-tile { padding: 2px 1px; gap: 2px; }
  .skill-tile.learned { padding-inline-start: 1px; border-inline-start-width: 1px; box-shadow: inset 2px 0 var(--color-gold); }
  .tile-name { font-size: .75rem; }
}
@media (min-width: 40rem) and (max-height: 43rem) {
  .skill-tile { min-height: 2.5rem; }
}
</style>
