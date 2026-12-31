<script setup lang="ts">
import { characterSkillProgress } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import type { RouteLocationRaw } from "vue-router";
import { request } from "../api/client";
import CampCommand from "../components/CampCommand.vue";
import CampScene from "../components/CampScene.vue";
import type { IconName } from "../components/icons";
import PixelIcon from "../components/PixelIcon.vue";
import QuestsCard from "../components/QuestsCard.vue";
import { classPresentation, isDungeon } from "../content/labels";
import { useActivitiesStore } from "../stores/activities";
import { useArenaStore } from "../stores/arena";
import { useQuestsStore } from "../stores/quests";
import { useRosterStore } from "../stores/roster";
import { useSessionStore } from "../stores/session";
import { useUiStore } from "../stores/ui";
import {
  completedSteps, nextStep, parseMemory, type TutorialFacts, type TutorialMemory, type TutorialStepId, tutorialSteps,
} from "../tutorial";

const session = useSessionStore();
const roster = useRosterStore();
const activities = useActivitiesStore();
const arena = useArenaStore();
const quests = useQuestsStore();
const ui = useUiStore();

const storageKey = computed(() => `medieval-rpg.tutorial.${session.account?.id ?? "anonymous"}`);
const memory = ref<TutorialMemory>({ done: [], hidden: false });

function readMemory(): void {
  try {
    memory.value = parseMemory(localStorage.getItem(storageKey.value));
  } catch {
    memory.value = { done: [], hidden: false };
  }
}

function writeMemory(next: TutorialMemory): void {
  memory.value = next;
  try {
    localStorage.setItem(storageKey.value, JSON.stringify(next));
  } catch {
    // Sem armazenamento, o guia volta a aparecer e recalcula o progresso pelo estado da conta.
  }
}

watch(storageKey, readMemory, { immediate: true });

const characters = computed(() => roster.characters ?? []);
/** Personagens com ao menos uma habilidade aprendida, lidos pela rota pública de progresso. */
const learned = ref(new Set<string>());

const facts = computed<TutorialFacts>(() => {
  const latest = [...activities.byCharacter.values()];
  return {
    characters: characters.value.length,
    startedActivity: latest.length > 0,
    allocatedAttributes: characters.value.some(({ attributes }) => Object.values(attributes.allocated).some((value) => value > 0)),
    learnedSkill: characters.value.some(({ id }) => learned.value.has(id)),
    enteredDungeon: latest.some(({ locationId }) => isDungeon(locationId)),
    trainedInArena: (arena.history?.length ?? 0) > 0,
  };
});
const done = computed(() => completedSteps(facts.value, memory.value));
const current = computed(() => nextStep(done.value));
const ready = computed(() => roster.characters !== null && activities.loaded);

// O guia lembra o que já foi concluído; os fatos atuais podem mudar com dispensas ou novas atividades.
watch(done, (steps) => {
  if (!ready.value) return;
  const known = new Set(memory.value.done);
  if ([...steps].every((step) => known.has(step))) return;
  writeMemory({ ...memory.value, done: tutorialSteps.filter((step) => steps.has(step) || known.has(step)) });
});

// Consultas extras só enquanto os passos correspondentes estiverem pendentes.
watch(() => [characters.value.map(({ id, level }) => `${id}:${level}`).join(), done.value.has("skill")] as const, async ([, skillDone]) => {
  if (skillDone || memory.value.hidden) return;
  for (const { id } of characters.value) {
    if (learned.value.has(id)) continue;
    try {
      const progress = await request(`/characters/${id}/skills`, characterSkillProgress, { token: session.token });
      if (progress.skills.some(({ rank }) => rank > 0)) learned.value = new Set([...learned.value, id]);
    } catch {
      // O passo continua pendente até a próxima visita.
    }
  }
}, { immediate: true });

watch(() => done.value.has("trio") && !done.value.has("arena") && !memory.value.hidden, (needsArena) => {
  if (needsArena && arena.history === null) arena.load().catch(() => undefined);
}, { immediate: true });

const pointsHolder = computed(() => characters.value.find(({ attributes }) => attributes.availablePoints > 0) ?? characters.value[0]);

interface StepView {
  readonly id: TutorialStepId;
  readonly title: string;
  readonly description: string;
  readonly icon: IconName;
  readonly action: { readonly label: string; readonly to?: RouteLocationRaw; readonly run?: () => void } | null;
}

const steps = computed<StepView[]>(() => {
  const holder = pointsHolder.value;
  const characterTab = (tab: string) => holder ? { name: "character", params: { id: holder.id }, query: { aba: tab } } : undefined;
  const recruit = { label: "Recrutar personagem", run: () => ui.openRecruit() };
  return [
    {
      id: "recruit", icon: "party", title: "Recrute seu primeiro personagem",
      description: "Escolha uma classe e um nome. A conta comporta até três personagens, cada um de uma classe.",
      action: recruit,
    },
    {
      id: "expedition", icon: "sword", title: "Envie-o a uma expedição",
      description: "Abra o mapa, toque em Campos Verdes e envie o personagem. Ele luta sozinho e ganha XP, ouro e itens, também offline por até 12 horas.",
      action: { label: "Abrir o mapa", to: { name: "expeditions" } },
    },
    {
      id: "attributes", icon: "plus", title: "Distribua pontos de atributo",
      description: holder && holder.attributes.availablePoints > 0
        ? `${classPresentation[holder.classId].name} tem pontos livres. Cada nível concede cinco pontos automáticos e dois livres.`
        : "Cada nível concede dois pontos livres. Volte aqui quando um personagem subir de nível.",
      action: holder && holder.attributes.availablePoints > 0 ? { label: "Distribuir pontos", to: characterTab("atributos") ?? { name: "team" } } : null,
    },
    {
      id: "skill", icon: "spark", title: "Aprenda uma habilidade e defina a estratégia",
      description: "Gaste um ponto de habilidade, equipe-a na configuração de combate e escolha quando usá-la.",
      action: holder ? { label: "Ver habilidades", to: characterTab("habilidades") ?? { name: "team" } } : null,
    },
    {
      id: "trio", icon: "party", title: "Complete o trio",
      description: "Recrute três personagens de classes diferentes. Expedições continuam individuais; o trio enfrenta a dungeon e a arena.",
      action: characters.value.length < 3 ? recruit : null,
    },
    {
      id: "dungeon", icon: "tusk", title: "Entre na dungeon",
      description: "No mapa, toque no Covil das Presas com três personagens livres do nível exigido. A dungeon concede ouro e itens, sem XP.",
      action: { label: "Abrir o mapa", to: { name: "expeditions" } },
    },
    {
      id: "arena", icon: "target", title: "Treine na arena",
      description: "Monte a formação da arena e enfrente um trio de referência. O treino não gera recompensas nem altera o rating.",
      action: { label: "Ir à arena", to: { name: "arena" } },
    },
  ];
});

const completed = computed(() => steps.value.filter(({ id }) => done.value.has(id)).length);

function stepState(id: TutorialStepId): "done" | "current" | "pending" {
  if (done.value.has(id)) return "done";
  return id === current.value ? "current" : "pending";
}

function setHidden(hidden: boolean): void {
  writeMemory({ ...memory.value, hidden });
}

</script>

<template>
  <div class="camp-stage">
    <CampScene />
    <p v-if="!ready" role="status" class="loading hud-card pixel-frame">Carregando sua conta…</p>

    <div v-else class="camp-overlay" :class="{ fresh: characters.length === 0 }">
      <div class="camp-left">
        <CampCommand />
      </div>
      <div class="camp-right">
        <details v-if="!memory.hidden" :open="characters.length === 0" class="camp-disclosure">
          <summary>
            <PixelIcon name="book" />
            <span>Primeiros passos</span>
            <span class="text-ash">{{ completed }} de {{ steps.length }}</span>
          </summary>
          <section v-if="current !== null" class="guide pixel-frame" aria-labelledby="guide-title">
            <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div class="min-w-0">
                <h2 id="guide-title" class="text-heading md:text-title">Primeiros passos</h2>
                  <p class="mt-1 text-sm text-ash">O guia acompanha o que seus heróis já fizeram.</p>
              </div>
              <button type="button" class="link-button" @click="setHidden(true)">Ocultar guia</button>
            </div>

            <div class="mt-4 flex items-center gap-3">
              <div class="progress" role="progressbar" aria-label="Progresso do guia" :aria-valuenow="completed" aria-valuemin="0"
                :aria-valuemax="steps.length" :aria-valuetext="`${completed} de ${steps.length} passos`">
                <span v-for="step in steps" :key="step.id" :class="{ filled: done.has(step.id) }" />
              </div>
              <p class="shrink-0 text-sm font-bold text-parchment">{{ completed }} de {{ steps.length }}</p>
            </div>

            <ol class="mt-5 grid gap-2">
              <li v-for="(step, index) in steps" :key="step.id" class="step" :class="stepState(step.id)"
                :aria-current="stepState(step.id) === 'current' ? 'step' : undefined">
                <span class="marker" aria-hidden="true">
                  <PixelIcon v-if="done.has(step.id)" name="check" />
                  <PixelIcon v-else-if="stepState(step.id) === 'current'" :name="step.icon" />
                  <span v-else>{{ index + 1 }}</span>
                </span>
                <div class="min-w-0">
                  <p class="title">
                    {{ step.title }}
                    <span class="sr-only">{{ done.has(step.id) ? "(concluído)" : stepState(step.id) === "current" ? "(próximo passo)" : "(pendente)" }}</span>
                  </p>
                  <template v-if="stepState(step.id) === 'current'">
                    <p class="mt-1 text-sm text-bone">{{ step.description }}</p>
                    <template v-if="step.action">
                      <RouterLink v-if="step.action.to" :to="step.action.to" class="btn btn-primary pixel-frame mt-3">
                        {{ step.action.label }}
                      </RouterLink>
                      <button v-else type="button" class="btn btn-primary pixel-frame mt-3" @click="step.action.run?.()">
                        {{ step.action.label }}
                      </button>
                    </template>
                  </template>
                </div>
              </li>
            </ol>
          </section>

          <section v-else class="guide pixel-frame" aria-labelledby="guide-title">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex min-w-0 items-center gap-3">
                <span class="marker done" aria-hidden="true"><PixelIcon name="check" /></span>
                <div class="min-w-0">
                  <h2 id="guide-title" class="text-heading">Guia concluído</h2>
                  <p class="text-sm text-ash">Você já conhece expedições, estratégia, dungeon e arena.</p>
                </div>
              </div>
              <button type="button" class="link-button" @click="setHidden(true)">Ocultar guia</button>
            </div>
          </section>

        </details>
        <button v-else type="button" class="link-button justify-self-start" @click="setHidden(false)">Mostrar primeiros passos</button>
        <details class="camp-disclosure">
          <summary>
            <PixelIcon name="book" />
            <span>Diário de missões</span>
            <span v-if="quests.current?.state === 'claimable'" class="text-gold-bright">Recompensa pronta</span>
          </summary>
          <QuestsCard />
        </details>
      </div>
    </div>
  </div>
</template>

<style scoped>
.guide {
  --frame-fill: var(--color-crypt);
  --frame-line: var(--color-gold);
  padding: clamp(1rem, 3vw, 1.5rem);
}

.link-button {
  min-height: 2.75rem;
  color: var(--color-gold);
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 4px;
}

.link-button:hover {
  color: var(--color-gold-bright);
}

.progress {
  display: grid;
  flex: 1;
  grid-auto-columns: minmax(0, 1fr);
  grid-auto-flow: column;
  gap: 3px;
}

.progress span {
  height: 0.5rem;
  background: var(--color-iron);
}

.progress span.filled {
  background: var(--color-gold);
}

.step {
  display: grid;
  grid-template-columns: 2.25rem minmax(0, 1fr);
  align-items: start;
  gap: 0.75rem;
  padding: 0.125rem 0;
}

.step:not(.current) .marker {
  width: 2rem;
  height: 2rem;
  margin-inline: 0.125rem;
}

.step:not(.current) .title {
  padding-top: 0.25rem;
}

.step.current {
  padding: 0.75rem;
  margin-inline: -0.75rem;
  background: var(--color-slate);
  border-left: 3px solid var(--color-gold);
}

.marker {
  display: grid;
  width: 2.25rem;
  height: 2.25rem;
  place-items: center;
  border: 1px solid var(--color-iron-strong);
  color: var(--color-ash);
  font-weight: 700;
}

.step.done .marker,
.marker.done {
  border-color: var(--color-moss);
  color: var(--color-moss);
}

.step.current .marker {
  border-color: var(--color-gold);
  background: var(--color-ink);
  color: var(--color-gold);
}

.title {
  padding-top: 0.375rem;
  font-weight: 700;
  line-height: 1.25;
}

.step.done .title {
  color: var(--color-ash);
}

.step.pending .title {
  color: var(--color-bone);
}

.step.current .title {
  color: var(--color-parchment);
  font-size: 1.0625rem;
}

.camp-stage { position: absolute; inset: 0; }
.loading { position: absolute; z-index: 3; top: 50%; left: 50%; translate: -50% -50%; padding: 0.75rem 1.25rem; color: var(--color-ash); }
.camp-overlay {
  position: absolute;
  z-index: 3;
  /* Abaixo do título da cena: os cartões rolam por dentro e nunca o cobrem. */
  inset: var(--camp-label-bottom, var(--hud-top-h)) 0 var(--dock-h);
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.5rem;
  overflow-y: auto;
  overscroll-behavior: contain;
  pointer-events: none;
}
.camp-overlay > * { pointer-events: auto; }
@media (width < 48rem) {
  /* Os cartões começam abaixo dos heróis; o comando do Acampamento vem primeiro e o restante rola por dentro. */
  .camp-overlay:not(.fresh) { top: max(var(--camp-label-bottom, var(--hud-top-h)), calc(var(--hud-top-h) + 14.25rem)); }
  .camp-left { margin-top: auto; }
}
.camp-right { display: grid; gap: 0.5rem; align-items: start; }
@media (width >= 48rem) {
  /* A coluna esquerda tem largura conhecida para a cena centralizar os heróis no espaço que sobra ao lado dela. */
  .camp-stage { --camp-card-w: min(28rem, calc(50vw - 1.5rem)); --camp-card-edge: calc(1rem + var(--camp-card-w)); }
  /* A coluna direita começa abaixo do atalho de missão pendurado no HUD. */
  .camp-overlay { inset-block-start: var(--hud-top-h); display: grid; grid-template-columns: var(--camp-card-w) minmax(0, 1fr) minmax(0, 24rem); align-items: end; padding: 0.5rem 1rem; overflow: hidden; }
  .camp-left { grid-column: 1; max-height: calc(100% - (var(--camp-label-bottom, var(--hud-top-h)) - var(--hud-top-h))); overflow-y: auto; }
  .camp-right { grid-column: 3; align-self: start; max-height: 100%; overflow-y: auto; padding-top: 2.75rem; }
}
.camp-disclosure { min-width: 0; border: 1px solid var(--color-iron-strong); background: rgb(21 25 29 / 0.9); }
.camp-disclosure > summary { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.6rem; min-height: 2.75rem; padding: 0.5rem 0.7rem; cursor: pointer; color: var(--color-parchment); font-weight: 700; }
.camp-disclosure > summary > :last-child:not(:nth-child(2)) { margin-left: auto; font-size: 0.85rem; }
.camp-disclosure > summary::after { margin-left: auto; content: "+"; color: var(--color-gold); }
.camp-disclosure[open] > summary::after { content: "−"; }
</style>
