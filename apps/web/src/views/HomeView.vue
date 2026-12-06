<script setup lang="ts">
import { characterSkillProgress } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import type { RouteLocationRaw } from "vue-router";
import { request } from "../api/client";
import { activityRoute } from "../activity";
import ActivityStatus from "../components/ActivityStatus.vue";
import ClassSigil from "../components/ClassSigil.vue";
import type { IconName } from "../components/icons";
import PixelIcon from "../components/PixelIcon.vue";
import QuestsCard from "../components/QuestsCard.vue";
import { classPresentation, isDungeon } from "../content/labels";
import { useActivitiesStore } from "../stores/activities";
import { useArenaStore } from "../stores/arena";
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

const idleCount = computed(() => characters.value.filter(({ id }) => !activities.isActive(id)).length);
</script>

<template>
  <div class="mx-auto grid max-w-3xl gap-8 lg:max-w-5xl">
    <p v-if="!ready" role="status" class="text-ash">Carregando sua conta…</p>

    <template v-else>
      <!-- Tutorial e missões lado a lado a partir de 64rem; empilhados abaixo disso. -->
      <div class="grid items-start gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section v-if="!memory.hidden && current !== null" class="guide pixel-frame" aria-labelledby="guide-title">
          <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div class="min-w-0">
              <h2 id="guide-title" class="text-heading md:text-title">Primeiros passos</h2>
              <p class="mt-1 text-sm text-ash">O progresso é marcado automaticamente pelo que a sua conta já fez.</p>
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

        <section v-else-if="current === null && !memory.hidden" class="guide pixel-frame" aria-labelledby="guide-title">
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

        <div :class="{ 'lg:col-span-2': memory.hidden }" class="min-w-0">
          <QuestsCard />
        </div>
      </div>

      <section aria-labelledby="home-team-title">
        <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="home-team-title" class="text-heading">Sua equipe agora</h2>
          <button v-if="memory.hidden" type="button" class="link-button" @click="setHidden(false)">Mostrar primeiros passos</button>
        </div>
        <p v-if="characters.length === 0" class="mt-2 text-ash">Nenhum personagem recrutado ainda.</p>
        <ul v-else class="mt-3 divide-y divide-iron border-y border-iron">
          <li v-for="character in characters" :key="character.id">
            <RouterLink :to="activityRoute(activities.byCharacter.get(character.id), character.id)" class="team-row"
              :aria-label="`${classPresentation[character.classId].name}, nível ${character.level}`">
              <ClassSigil :class-id="character.classId" size="xs" />
              <div class="min-w-0 flex-1">
                <p class="truncate font-bold text-parchment">{{ classPresentation[character.classId].name }}</p>
                <ActivityStatus :character-id="character.id" />
              </div>
              <PixelIcon name="back" class="rotate-180 text-ash" />
            </RouterLink>
          </li>
        </ul>
        <button v-if="idleCount > 1" type="button" class="link-button mt-3 inline-flex items-center gap-2" aria-haspopup="dialog"
          @click="ui.renewOpen = true">
          <PixelIcon name="party" />
          Iniciar atividades livres
        </button>
      </section>
    </template>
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

.team-row {
  display: flex;
  min-height: 3.75rem;
  align-items: center;
  gap: 0.75rem;
  padding-block: 0.625rem;
}

.team-row:hover .truncate {
  color: var(--color-gold-bright);
}
</style>
