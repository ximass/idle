<script setup lang="ts">
defineProps<{ backdrop: string }>();
</script>

<template>
  <div class="combat-frame" :style="{ '--combat-backdrop': `url('${backdrop}')` }">
    <div class="combat-content">
      <slot />
    </div>
    <div class="combat-bar">
      <slot name="bar" />
    </div>
  </div>
</template>

<style scoped>
/* Só o HUD participa do fluxo. O campo do Phaser usa a moldura inteira como referência. */
.combat-frame {
  position: absolute;
  inset: 0;
  isolation: isolate;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  grid-template-columns: minmax(0, 1fr);
  gap: .5rem;
  padding: var(--combat-top, var(--hud-top-h)) clamp(.5rem, 1.25vw, 1rem) var(--combat-bar-bottom, calc(var(--dock-h) + .25rem));
  overflow: hidden;
  background: var(--combat-backdrop) center / cover;
  image-rendering: pixelated;
}

/* Onde há mapa, o cenário pintado não aparece por baixo dele, nem enquanto ele carrega. */
.combat-frame:has(.field-host, .field-still, .field-wait) { background: #0a090b; }

.combat-frame::before {
  content: "";
  position: absolute;
  z-index: -1;
  inset: 0;
  background: linear-gradient(#0a101ab3, transparent 22% 72%, #0a101acc);
  pointer-events: none;
}

/* Em retrato, prolongar a copa acima do horizonte e o chão abaixo dos pés. */
@media (aspect-ratio < 1) {
  .combat-frame:has(.canvas-host)::after {
    content: "";
    position: absolute;
    inset: 0 0 50%;
    z-index: -3;
    background: inherit;
    background-position: center top;
    background-size: auto 320%;
  }
}

/* Sobre o mapa, só os cartões e botões recebem o ponteiro; o resto arrasta a câmera. */
.combat-frame:has(.field-host) :is(.combat-content, .combat-bar) { pointer-events: none; }
.combat-frame:has(.field-host) .combat-content :deep(.battle-hud),
.combat-frame:has(.field-host) .combat-content :deep(.replay-info > *),
.combat-frame:has(.field-host) .combat-bar > :deep(*) { pointer-events: auto; }

.combat-content {
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  align-items: start;
  image-rendering: auto;
}

.combat-bar {
  display: grid;
  justify-items: center;
  min-width: 0;
  max-height: 40dvh;
  overflow-y: auto;
  image-rendering: auto;
}

/* Com espaço para os três grupos, alinhar os comandos às pontas da dock. */
@media (width >= 80rem) {
  .combat-content { margin-bottom: 1rem; }
}
</style>
