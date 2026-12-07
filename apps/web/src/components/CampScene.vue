<script setup lang="ts">
import { computed } from "vue";
import {
  activityCategory, activityEndLabels, activityPlace, activityRoute, battlefieldHash, isProfessionActivity, runningLabel,
} from "../activity";
import campBackground from "../assets/combat/battlefield-hollow-oak-clearing.png";
import { classPresentation } from "../content/labels";
import { equippedBy } from "../equipment";
import { formatDecimal } from "../format";
import { battlefieldFor, battlefieldTextures } from "../replay/sprites";
import { useActivitiesStore } from "../stores/activities";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";
import ActivityStatus from "./ActivityStatus.vue";
import CharacterSprite from "./CharacterSprite.vue";
import ClassSigil from "./ClassSigil.vue";
import PixelIcon from "./PixelIcon.vue";

const activities = useActivitiesStore();
const roster = useRosterStore();
const inventory = useInventoryStore();
const ui = useUiStore();

const members = computed(() => (roster.characters ?? []).map((character) => ({
  character,
  activity: activities.byCharacter.get(character.id),
})));
const away = computed(() => members.value.filter(({ activity }) => activity?.finishedAt === null));
const free = computed(() => members.value.length - away.value.length);
const focus = computed(() => away.value.find(({ activity }) => activity?.party !== undefined)
  ?? away.value.find(({ activity }) => !isProfessionActivity(activity)));
const foreground = computed(() => {
  const activity = focus.value?.activity;
  return activity
    ? away.value.filter((member) => member.activity?.id === activity.id)
    : members.value.filter((member) => member.activity?.finishedAt !== null);
});
const latest = computed(() => members.value
  .filter(({ activity }) => Boolean(activity?.finishedAt))
  .sort((a, b) => (b.activity?.finishedAt ?? "").localeCompare(a.activity?.finishedAt ?? ""))[0]);
const limitReached = computed(() => members.value.filter(({ activity }) =>
  activity?.endReason === "offline-limit" || activity?.endReason === "time-limit").length);
const finishedProfession = computed(() => members.value.find(({ activity }) =>
  activity?.finishedAt && isProfessionActivity(activity)));
const battle = computed(() => {
  const member = focus.value;
  return member?.activity
    ? { ...activityRoute(member.activity, member.character.id), hash: battlefieldHash }
    : null;
});
const background = computed(() => focus.value?.activity
  ? battlefieldTextures[battlefieldFor(focus.value.activity.locationId)]
  : campBackground);
const sceneTitle = computed(() => focus.value?.activity ? activityPlace(focus.value.activity) : "À beira da fogueira");
</script>

<template>
  <section class="camp" aria-labelledby="home-team-title">
    <h2 id="home-team-title" class="sr-only">Sua equipe agora</h2>
    <div class="stage pixel-frame" :class="{ field: focus }" :style="{ '--camp-background': 'url(' + background + ')' }">
      <div class="stage-label">
        <p class="eyebrow">{{ focus?.activity ? runningLabel(focus.activity) : "Acampamento" }}</p>
        <h3 class="stage-name">{{ sceneTitle }}</h3>
        <p v-if="members.length" class="text-sm text-bone">
          {{ away.length }} em atividade · {{ free }} {{ free === 1 ? "livre" : "livres" }}
        </p>
        <p v-else class="text-sm text-bone">Recrute seu primeiro herói para partir em aventura.</p>
      </div>
      <div class="scene-actors" aria-hidden="true">
        <div v-for="{ character } in foreground" :key="character.id" class="actor">
          <CharacterSprite :class-id="character.classId"
            :equipment="[...equippedBy(inventory.inventory, character.id).values()]" label="" />
        </div>
      </div>
      <div v-if="!focus" class="campfire" aria-hidden="true">
        <i /><b />
        <span v-for="ember in 5" :key="ember" class="camp-ember" :style="{ '--ember': ember }" />
      </div>
    </div>

    <div class="command-strip">
      <div class="min-w-0">
        <template v-if="latest?.activity">
          <p class="eyebrow">Último resultado</p>
          <p class="font-bold text-parchment">{{ activityPlace(latest.activity) }}</p>
          <p class="text-sm text-ash">
            {{ latest.activity.endReason ? activityEndLabels[latest.activity.endReason] : "Atividade encerrada" }}
            <template v-if="limitReached > 1"> · {{ limitReached }} heróis no limite</template>
          </p>
          <p v-if="!isProfessionActivity(latest.activity) && (latest.activity.result.gold !== '0' || latest.activity.result.experience !== '0')" class="text-sm text-gold">
            {{ classPresentation[latest.character.classId].name }}:
            {{ formatDecimal(latest.activity.result.gold) }} ouro
            <template v-if="activityCategory(latest.activity) === 'expedition'"> · {{ formatDecimal(latest.activity.result.experience) }} XP</template>
          </p>
        </template>
        <template v-else>
          <p class="eyebrow">{{ away.length ? "Agora" : "Próxima partida" }}</p>
          <p class="font-bold text-parchment">{{ away.length ? "Sua equipe está em atividade" : "O caminho está aberto" }}</p>
        </template>
      </div>
      <div class="flex flex-wrap gap-2">
        <button v-if="!members.length" type="button" class="btn btn-primary pixel-frame" @click="ui.openRecruit()">
          Recrutar personagem
        </button>
        <RouterLink v-else-if="battle" :to="battle" class="btn btn-primary pixel-frame">Ver batalha</RouterLink>
        <RouterLink v-else-if="latest?.activity" :to="activityRoute(latest.activity, latest.character.id)" class="btn btn-primary pixel-frame">
          Ver resultado
        </RouterLink>
        <RouterLink v-else-if="away.length" :to="{ name: 'professions' }" class="btn btn-primary pixel-frame">Ver profissões</RouterLink>
        <RouterLink v-else :to="{ name: 'expeditions' }" class="btn btn-primary pixel-frame">Enviar em expedição</RouterLink>
        <button v-if="free > 1" type="button" class="btn btn-secondary pixel-frame" aria-haspopup="dialog" @click="ui.renewOpen = true">
          Iniciar atividades livres
        </button>
        <RouterLink v-else-if="free === 1 && (battle || latest)" :to="{ name: 'expeditions' }" class="btn btn-secondary pixel-frame">
          Abrir mapa
        </RouterLink>
        <RouterLink v-if="finishedProfession && (battle || latest?.character.id !== finishedProfession.character.id)"
          :to="{ name: 'professions', query: { personagem: finishedProfession.character.id } }" class="btn btn-secondary pixel-frame">
          Ver fila de profissão
        </RouterLink>
      </div>
    </div>

    <ul v-if="members.length" class="camp-roster">
      <li v-for="{ character, activity } in members" :key="character.id" class="min-w-0">
        <RouterLink :to="activityRoute(activity, character.id)" class="hero-link"
          :aria-label="`${classPresentation[character.classId].name}, nível ${character.level}`">
          <ClassSigil :class-id="character.classId" size="xs" />
          <div class="min-w-0">
            <p class="font-bold text-parchment">{{ classPresentation[character.classId].name }} <span class="text-xs text-ash">Nv. {{ character.level }}</span></p>
            <ActivityStatus :character-id="character.id" />
          </div>
        </RouterLink>
        <RouterLink :to="{ name: 'character', params: { id: character.id }, query: { aba: 'equipamento' } }" class="build-link">
          Ficha <span class="sr-only">de {{ classPresentation[character.classId].name }}</span>
        </RouterLink>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.camp { display: grid; gap: 0.75rem; }
.stage {
  position: relative;
  display: grid;
  align-content: space-between;
  min-height: clamp(12rem, 30vw, 21rem);
  overflow: hidden;
  isolation: isolate;
  --frame-line: color-mix(in oklab, var(--color-gold) 65%, var(--color-iron));
  --frame-fill: linear-gradient(145deg, #0b0d16de 0%, #0b0d1660 48%, #0b0d162e 75%), var(--camp-background) center 64% / cover;
  image-rendering: pixelated;
}
.stage.field::before { background-position: center, center 62%; }
.stage-label { position: relative; z-index: 2; padding: clamp(0.9rem, 3vw, 1.75rem); width: fit-content; max-width: 100%; text-shadow: 1px 2px 4px #101217; }
.eyebrow { color: var(--color-gold-bright); letter-spacing: 0.1em; text-transform: uppercase; font-size: 0.74rem; font-weight: 800; }
.stage-name { font-size: clamp(1.65rem, 5vw, 3.1rem); line-height: 1; margin-block: 0.15rem 0.3rem; overflow-wrap: anywhere; }
.scene-actors { position: relative; z-index: 1; display: flex; justify-content: center; align-items: end; padding: 0 0.75rem 0.65rem; }
.actor { position: relative; width: clamp(4.25rem, 15vw, 10rem); height: clamp(3.5rem, 12vw, 8rem); }
.actor :deep(.sprite) { position: absolute; bottom: 0; left: 50%; translate: -50% 0; transform-origin: bottom center; scale: 0.52; filter: drop-shadow(0 4px 4px #0d0c0bdd); }
.campfire { position: absolute; inset: auto auto 0.55rem calc(50% + clamp(2.1rem, 6.5vw, 4.25rem)); z-index: 2; width: 2.25rem; height: 2rem; translate: -50% 0; background: radial-gradient(ellipse, #e0a34158 0%, transparent 70%); }
.campfire i, .campfire b { position: absolute; inset: auto 25% 12%; display: block; height: 1.55rem; background: #ed9c42; clip-path: polygon(0 60%, 23% 60%, 23% 28%, 46% 28%, 46% 0, 68% 0, 68% 42%, 100% 42%, 100% 84%, 77% 84%, 77% 100%, 23% 100%, 23% 84%, 0 84%); }
.campfire b { height: 0.9rem; inset-inline: 34%; background: #ffe5a0; }
.campfire i { animation: flame-breathe 1.7s steps(4, end) infinite alternate; transform-origin: bottom; }
.campfire b { animation: flame-breathe 1.05s steps(3, end) infinite alternate-reverse; transform-origin: bottom; }
.camp-ember {
  position: absolute;
  left: calc(30% + var(--ember) * 8%);
  bottom: 0.75rem;
  width: 2px;
  height: 2px;
  background: #ffca76;
  animation: ember-rise calc(1.7s + var(--ember) * 0.21s) steps(13, end) infinite;
  animation-delay: calc(var(--ember) * -0.48s);
}
@keyframes flame-breathe { from { transform: scaleY(0.86); } to { transform: scaleY(1.12); } }
@keyframes ember-rise {
  from { opacity: 0; transform: translate(0, 0); }
  18% { opacity: 0.78; }
  to { opacity: 0; transform: translate(calc((var(--ember) - 2) * 5px), -2.3rem); }
}
@media (prefers-reduced-motion: reduce) {
  .campfire i, .campfire b { animation: none; }
  .camp-ember { display: none; }
}
.command-strip { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.75rem; border-bottom: 1px solid var(--color-iron); padding: 0.25rem 0 0.75rem; }
.camp-roster { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr)); gap: 0.375rem 0.75rem; }
.camp-roster li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; border-bottom: 1px solid var(--color-iron); }
.hero-link { display: flex; min-height: 3rem; align-items: center; gap: 0.55rem; padding: 0.3rem 0; }
.hero-link:hover, .build-link:hover { color: var(--color-gold-bright); }
.build-link { display: grid; min-height: 2.75rem; place-items: center; padding-inline: 0.5rem; font-size: 0.85rem; text-decoration: underline; color: var(--color-gold); }
@media (width >= 48rem) {
  .actor :deep(.sprite) { scale: 0.9; }
  .campfire { scale: 1.4; bottom: 0.95rem; }
}
</style>
