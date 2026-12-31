<script setup lang="ts">
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import { activityCategory, activityEndLabels, activityPlace, activityRoute, battlefieldHash, dungeonRoute, isProfessionActivity } from "../activity";
import { describeError } from "../api/client";
import { useCamp } from "../composables/camp";
import { showNotice } from "../composables/hudNotice";
import { type RestartResult, useRestart } from "../composables/restart";
import { characterClassName, classPresentation } from "../content/labels";
import { formatDecimal } from "../format";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";
import ActivityStatus from "./ActivityStatus.vue";
import ClassSigil from "./ClassSigil.vue";

/** Faixa de comando do Acampamento: último resultado, ações principais e acesso a cada herói. */
const ui = useUiStore();
const { members, away, free, latest, limitReached, finishedProfession, battle } = useCamp();
const router = useRouter();
const roster = useRosterStore();
const restart = useRestart();
const restartingAll = ref(false);

// O botão fica enquanto o pedido está no ar: a lista de livres encolhe a cada herói que começa.
const canRestartAll = computed(() => {
  const ids = restart.restartable.value;
  return restartingAll.value || (ids.length >= 2 && ids.every((id) => restart.kindOf(id) !== "none"));
});
const restartBusy = computed(() => restartingAll.value
  || restart.restartable.value.every((id) => restart.pending.value.has(id)));

/** Resumo do reinício solo: quantos começaram, quem não pôde começar e reservas reduzidas. */
function announce(results: readonly RestartResult[]): void {
  const started = results.filter(({ ok }) => ok).length;
  const lead = started === 0 ? "Nenhuma atividade iniciada."
    : started === 1 ? "1 atividade reiniciada." : `${started} atividades reiniciadas.`;
  const details = results.flatMap(({ characterId, ok, message, note }) => {
    const name = characterClassName(roster.find(characterId)) ?? "Personagem";
    if (!ok) return [`${name} não começou: ${message ?? "Não foi possível reiniciar."}`];
    return note === null ? [] : [`${name}: ${note}`];
  });
  showNotice([lead, ...details].join(" "), started === results.length ? "ok" : "error");
}

/** Reinício manual (D-288) de todos os heróis livres em um clique; um trio guardado volta à dungeon. */
async function restartAll(): Promise<void> {
  if (restartBusy.value) return;
  restartingAll.value = true;
  try {
    const run = await restart.restartMany(restart.restartable.value);
    if (run.results.length === 0) return;
    if (run.trio !== undefined && run.results.every(({ ok }) => ok)) {
      // A reserva reduzida vale para o trio inteiro: um aviso só, que acompanha o jogador até a dungeon.
      const note = run.results.find((result) => result.note !== null)?.note;
      if (note) showNotice(`Trio de volta à dungeon. ${note}`);
      await router.push(dungeonRoute(run.trio.id, battlefieldHash));
      return;
    }
    announce(run.results);
  } catch (error) {
    showNotice(describeError(error), "error");
  } finally {
    restartingAll.value = false;
  }
}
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
      <div class="command-actions">
        <button v-if="!members.length" type="button" class="btn btn-primary pixel-frame" @click="ui.openRecruit()">
          Recrutar personagem
        </button>
        <RouterLink v-else-if="battle" :to="battle" class="btn btn-primary pixel-frame">Ver batalha</RouterLink>
        <button v-if="canRestartAll" type="button" class="btn pixel-frame" :class="battle ? 'btn-secondary' : 'btn-primary'"
          :disabled="restartBusy" :aria-busy="restartingAll" aria-describedby="camp-restart-hint" @click="restartAll">
          {{ restartingAll ? "Reiniciando…" : "Reiniciar todos" }}
        </button>
        <template v-if="members.length && !battle">
          <RouterLink v-if="latest?.activity" :to="activityRoute(latest.activity, latest.character.id)" class="btn pixel-frame"
            :class="canRestartAll ? 'btn-secondary' : 'btn-primary'">
            Ver resultado
          </RouterLink>
          <RouterLink v-else-if="away.length" :to="{ name: 'professions' }" class="btn btn-primary pixel-frame">Ver profissões</RouterLink>
          <RouterLink v-else :to="{ name: 'expeditions' }" class="btn btn-primary pixel-frame">Enviar em expedição</RouterLink>
        </template>
        <template v-if="!canRestartAll">
          <button v-if="free > 1" type="button" class="btn btn-secondary pixel-frame" aria-haspopup="dialog" @click="ui.renewOpen = true">
            Iniciar atividades livres
          </button>
          <RouterLink v-else-if="free === 1 && (battle || latest)" :to="{ name: 'expeditions' }" class="btn btn-secondary pixel-frame">
            Abrir mapa
          </RouterLink>
        </template>
        <RouterLink v-if="finishedProfession && (battle || latest?.character.id !== finishedProfession.character.id)"
          :to="{ name: 'professions', query: { personagem: finishedProfession.character.id } }" class="btn btn-secondary pixel-frame">
          Ver fila de profissão
        </RouterLink>
        <p v-if="canRestartAll" id="camp-restart-hint" class="basis-full text-sm text-ash">
          Repete a última atividade de cada herói livre.
        </p>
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
.command-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.camp-roster { display: grid; gap: 0 0.75rem; }
.camp-roster li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; border-top: 1px solid var(--color-iron); }
.hero-link { display: flex; min-height: 3rem; align-items: center; gap: 0.55rem; padding: 0.3rem 0; }
.hero-link:hover, .build-link:hover { color: var(--color-gold-bright); }
.build-link { display: grid; min-height: 2.75rem; place-items: center; padding-inline: 0.5rem; font-size: 0.85rem; text-decoration: underline; color: var(--color-gold); }
.command-actions .btn { padding-inline: 0.875rem; }
/* No desktop a lista dos três heróis precisa caber entre o título da cena e a dock, sem rolar. */
@media (width >= 48rem) {
  .camp-command { gap: 0.25rem; padding-block: 0.5rem; }
  .command-strip { gap: 0.4rem 0.75rem; }
  .command-strip p, .hero-link p, .hero-link :deep(p) { line-height: 1.25; }
  .command-actions { gap: 0.25rem 0.5rem; }
  .hero-link { min-height: 2.75rem; padding-block: 0.125rem; }
}
</style>
