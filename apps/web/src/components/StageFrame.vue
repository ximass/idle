<script setup lang="ts">
import { computed, ref, useId } from "vue";

/**
 * Moldura do palco: a cena ocupa a tela, o HUD (`overlay`, `bar`) a acompanha e os detalhes longos ficam numa gaveta.
 * Acima de 64rem o palco não rola: a cena é centralizada ("contain") no espaço entre as faixas do HUD, o `overlay` fica
 * sobre ela, o `bar` logo abaixo e a gaveta recolhível ao lado. Abaixo disso a cena fica fixa no topo e o restante rola
 * por dentro do palco, em retrato. A sobra ao redor da cena é preenchida com o mesmo cenário, escurecido.
 */
const props = withDefaults(defineProps<{ backdrop?: string | undefined; drawerLabel?: string }>(), { drawerLabel: "Detalhes" });
const open = ref(window.matchMedia("(min-width: 80rem)").matches);
const drawerId = useId();
const style = computed(() => ({ "--stage-backdrop": props.backdrop ? `url("${props.backdrop}")` : "none" }));
</script>

<template>
  <section class="stage-frame" :style="style">
    <div class="stage-backdrop" aria-hidden="true" />
    <div class="stage-body">
      <div class="scene-area">
        <div class="scene-stage">
          <slot name="scene" />
          <div v-if="$slots.overlay" class="scene-overlay">
            <slot name="overlay" />
          </div>
          <button v-if="$slots.drawer" type="button" class="drawer-toggle btn btn-secondary pixel-frame" :aria-expanded="open"
            :aria-controls="drawerId" @click="open = !open">
            {{ open ? "Ocultar detalhes" : drawerLabel }}
          </button>
        </div>
        <div v-if="$slots.bar" class="scene-bar">
          <slot name="bar" />
        </div>
      </div>
      <aside v-if="$slots.drawer" :id="drawerId" class="stage-drawer" :data-open="open" :aria-label="drawerLabel">
        <slot name="drawer" />
      </aside>
    </div>
  </section>
</template>

<style scoped>
.stage-frame {
  position: absolute;
  inset: 0;
  overflow: hidden;
  isolation: isolate;
  background: var(--color-ink);
}

.stage-backdrop {
  position: absolute;
  inset: 0;
  z-index: -1;
  background: linear-gradient(rgb(11 13 22 / 0.6), rgb(11 13 22 / 0.8)), var(--stage-backdrop) center / cover no-repeat;
  image-rendering: pixelated;
}

/* Retrato e telas médias: a cena fica no topo e o restante rola dentro do palco. */
.stage-body {
  position: absolute;
  inset: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--hud-top-h) 0 calc(var(--dock-h) + 0.75rem);
}

.scene-area,
.scene-stage {
  display: contents;
}

.scene-overlay,
.scene-bar,
.stage-drawer {
  display: grid;
  gap: 0.5rem;
  padding: 0.5rem 0.75rem 0;
}

.drawer-toggle {
  display: none;
}

@media (width >= 64rem) {
  .stage-body {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    overflow: hidden;
    padding-bottom: var(--dock-h);
  }

  .scene-area {
    display: grid;
    min-width: 0;
    min-height: 0;
    grid-template-rows: minmax(0, 1fr) auto;
  }

  .scene-stage {
    position: relative;
    display: grid;
    min-width: 0;
    min-height: 0;
    place-items: center;
    container-type: size;
  }

  .scene-overlay {
    position: absolute;
    z-index: 4;
    inset: 0 auto auto 0;
    width: min(22rem, 42%);
    padding: 0.75rem;
    pointer-events: none;
  }

  .scene-overlay > :deep(*) {
    pointer-events: auto;
  }

  .scene-bar {
    justify-content: center;
    padding: 0.25rem 0.75rem 0.5rem;
  }

  .drawer-toggle {
    position: absolute;
    z-index: 5;
    top: 0.75rem;
    right: 0.75rem;
    display: inline-flex;
    min-height: 2.5rem;
    padding-block: 0.25rem;
  }

  .stage-drawer {
    width: min(24rem, 40vw);
    min-height: 0;
    align-content: start;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0.75rem 0.75rem 0.75rem 0;
  }

  .stage-drawer[data-open="false"] {
    display: none;
  }
}
</style>
