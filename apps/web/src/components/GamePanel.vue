<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, useId, useTemplateRef, watch } from "vue";
import { useRoute } from "vue-router";
import { scrollPanelTo } from "../panelScroll";
import GoldAmount from "./GoldAmount.vue";
import PixelIcon from "./PixelIcon.vue";

/**
 * Seção secundária sobreposta ao palco: modal grande no desktop (HUD e dock seguem clicáveis acima do fundo escuro) e
 * tela cheia própria no celular. Não usa `<dialog>` modal para que os diálogos das seções abram por cima.
 */
const props = defineProps<{ title: string; gold: string | null; expanded?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const route = useRoute();
const titleId = useId();
const heading = useTemplateRef<HTMLElement>("heading");

function onKey(event: KeyboardEvent): void {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  // Diálogos nativos tratam o próprio Esc; o painel só fecha quando nenhum está aberto.
  if (document.querySelector("dialog[open]") !== null) return;
  emit("close");
}

function focusTitle(): void {
  void nextTick().then(() => heading.value?.focus({ preventScroll: true }));
}

onMounted(() => {
  window.addEventListener("keydown", onKey);
  focusTitle();
  if (route.hash) {
    const topic = document.getElementById(route.hash.slice(1));
    if (topic) scrollPanelTo(topic);
  }
});
onUnmounted(() => window.removeEventListener("keydown", onKey));
watch(() => props.title, focusTitle);
</script>

<template>
  <div class="panel-layer" @click.self="emit('close')">
    <section class="panel pixel-frame" :class="{ 'panel-expanded': props.expanded }" :aria-labelledby="titleId">
      <header class="panel-head">
        <button type="button" class="panel-close" @click="emit('close')">
          <PixelIcon name="back" class="icon-back" />
          <PixelIcon name="close" class="icon-close" />
          <span class="close-label">Voltar ao jogo</span>
        </button>
        <h1 :id="titleId" ref="heading" tabindex="-1" class="panel-title">{{ props.title }}</h1>
        <GoldAmount class="panel-gold" :amount="props.gold" />
      </header>
      <div class="panel-scroll" data-panel-scroll>
        <slot />
      </div>
    </section>
  </div>
</template>

<style scoped>
.panel-layer {
  position: absolute;
  z-index: 50;
  inset: 0 0 var(--dock-h);
  display: flex;
  background: var(--color-ink);
}

.panel {
  --frame-fill: var(--color-ink);
  --frame-line: transparent;
  display: flex;
  min-width: 0;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  clip-path: none;
}

.panel::before {
  clip-path: none;
}

.panel-head {
  display: flex;
  min-height: 3.5rem;
  flex: none;
  align-items: center;
  gap: 0.5rem;
  padding: env(safe-area-inset-top, 0px) 0.75rem 0 0.25rem;
  border-bottom: 1px solid var(--color-iron);
  background: var(--color-crypt);
}

.panel-title {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  font-size: var(--text-heading);
  line-height: 1.1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.panel-title:focus {
  outline: none;
}

.panel-close {
  display: inline-grid;
  min-width: 2.75rem;
  min-height: 2.75rem;
  flex: none;
  place-items: center;
  color: var(--color-bone);
  cursor: pointer;
}

.panel-close:hover {
  color: var(--color-gold-bright);
}

.panel-close > * {
  grid-area: 1 / 1;
}

.icon-close,
.close-label {
  display: none;
}

.close-label {
  font-weight: 700;
}

/* O rótulo continua no nome acessível do botão no celular, só sem aparecer. */
.panel-close .close-label {
  display: block;
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.panel-scroll {
  min-height: 0;
  flex: 1;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: clamp(0.5rem, 1.9dvh, 1rem) 0.75rem;
}

@media (width >= 48rem) {
  .panel-layer {
    z-index: 30;
    inset: 0;
    align-items: center;
    justify-content: center;
    padding: var(--hud-top-h) clamp(0.75rem, 2vw, 1.5rem) var(--dock-h);
    background: rgb(8 10 12 / 0.72);
  }

  .panel {
    --frame-fill: var(--color-ink);
    --frame-line: var(--color-iron-strong);
    flex: 0 1 76rem;
    max-height: 100%;
    clip-path: var(--notch);
  }

  /* A praça e o livro usam o espaço vertical entre o HUD e a barra de navegação. */
  .panel-expanded {
    flex-basis: 96rem;
    height: 100%;
  }

  .panel::before {
    clip-path: var(--notch);
  }

  .panel-head {
    min-height: 3.5rem;
    padding: 0 0.5rem 0 1.25rem;
  }

  .panel-title {
    order: 1;
  }

  .panel-title {
    font-size: var(--text-title);
  }

  .panel-gold {
    display: none;
  }

  .panel-close {
    order: 2;
    display: inline-flex;
    gap: 0.5rem;
    padding-inline: 0.5rem;
  }

  .panel-close .icon-back {
    display: none;
  }

  .panel-close .icon-close {
    display: block;
  }

  .panel-close .close-label {
    position: static;
    width: auto;
    height: auto;
    margin: 0;
    clip-path: none;
  }

  .panel-scroll {
    padding: clamp(0.5rem, 1.9dvh, 1.5rem) clamp(0.75rem, 2vw, 1.5rem);
  }
}
</style>
