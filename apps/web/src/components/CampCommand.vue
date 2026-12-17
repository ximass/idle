<script setup lang="ts">
import { activityCategory, activityEndLabels, activityPlace, activityRoute, isProfessionActivity } from "../activity";
import { useCamp } from "../composables/camp";
import { classPresentation } from "../content/labels";
import { formatDecimal } from "../format";
import { useUiStore } from "../stores/ui";
import ActivityStatus from "./ActivityStatus.vue";
import ClassSigil from "./ClassSigil.vue";

/** Faixa de comando do Acampamento: último resultado, ações principais e acesso a cada herói. */
const ui = useUiStore();
const { members, away, free, latest, limitReached, finishedProfession, battle } = useCamp();
</script>

<template>
  <section class="camp-command hud-card pixel-frame" aria-labelledby="home-team-title">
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
.camp-command { display: grid; gap: 0.5rem; padding: 0.75rem 0.875rem; }
.eyebrow { color: var(--color-gold-bright); letter-spacing: 0.1em; text-transform: uppercase; font-size: 0.74rem; font-weight: 800; }
.command-strip { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.75rem; }
.camp-roster { display: grid; gap: 0 0.75rem; }
.camp-roster li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; border-top: 1px solid var(--color-iron); }
.hero-link { display: flex; min-height: 3rem; align-items: center; gap: 0.55rem; padding: 0.3rem 0; }
.hero-link:hover, .build-link:hover { color: var(--color-gold-bright); }
.build-link { display: grid; min-height: 2.75rem; place-items: center; padding-inline: 0.5rem; font-size: 0.85rem; text-decoration: underline; color: var(--color-gold); }
</style>
