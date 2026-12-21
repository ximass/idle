<script setup lang="ts">
import { onMounted, ref, useId, watch } from "vue";
import PixelIcon from "./PixelIcon.vue";

/**
 * Diálogo adaptativo: bottom sheet abaixo de 48rem, centralizado no desktop por padrão.
 * Usa `<dialog>` nativo com `showModal()`, que já fornece camada superior, foco preso,
 * fundo inerte e fechamento por Esc.
 */
const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ title: string; description?: string; desktop?: "side-panel"; width?: "wide" }>();

const dialog = ref<HTMLDialogElement | null>(null);
const titleId = useId();
const descriptionId = useId();

function sync(value: boolean): void {
  const element = dialog.value;
  if (element === null) return;
  if (value && !element.open) element.showModal();
  if (!value && element.open) element.close();
}

watch(open, sync, { flush: "post" });
onMounted(() => sync(open.value));

function onClose(): void {
  // O evento nativo de fechamento pode chegar depois de reabrir o diálogo.
  if (dialog.value?.open) return;
  open.value = false;
}

// Cliques no ::backdrop chegam ao próprio <dialog>; o conteúdo ocupa toda a caixa interna.
function onClick(event: MouseEvent): void {
  if (event.target === dialog.value) open.value = false;
}
</script>

<template>
  <dialog
    ref="dialog"
    class="adaptive-dialog"
    :class="[props.desktop, { 'dialog-wide': props.width === 'wide' }]"
    :aria-labelledby="titleId"
    :aria-describedby="props.description ? descriptionId : undefined"
    @cancel.prevent="open = false"
    @close="onClose"
    @click="onClick"
  >
    <div class="sheet pixel-frame">
      <div class="handle" aria-hidden="true" />
      <header class="dialog-head">
        <h2 :id="titleId" class="min-w-0 flex-1 text-heading break-words">{{ props.title }}</h2>
        <button
          type="button"
          class="-mr-2 -mt-1 grid size-11 shrink-0 place-items-center text-ash hover:text-bone"
          aria-label="Fechar"
          @click="open = false"
        >
          <PixelIcon name="close" />
        </button>
      </header>
      <p v-if="props.description" :id="descriptionId" class="dialog-description text-ash">{{ props.description }}</p>
      <div class="body" data-dialog-body>
        <slot />
      </div>
      <footer v-if="$slots.footer" class="actions">
        <slot name="footer" />
      </footer>
    </div>
  </dialog>
</template>

<style scoped>
.adaptive-dialog {
  --dialog-gutter: clamp(0.75rem, 3vw, 1.25rem);
  --dialog-space: clamp(0.5rem, 1.75dvh, 1rem);
  max-width: 100%;
  max-height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  overflow: visible;
}

.adaptive-dialog::backdrop {
  background: rgb(8 10 12 / 0.72);
}

.sheet {
  --frame-fill: var(--color-crypt);
  --frame-line: var(--color-iron-strong);
  display: flex;
  flex-direction: column;
}

.dialog-head {
  display: flex;
  flex: none;
  align-items: flex-start;
  gap: 0.5rem;
  padding: var(--dialog-space) var(--dialog-gutter) 0;
}

.dialog-description {
  padding: 0 var(--dialog-gutter);
}

.body {
  min-height: 0;
  flex: 1 1 auto;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--dialog-space) var(--dialog-gutter);
}

.actions {
  display: flex;
  flex-wrap: wrap-reverse;
  gap: var(--dialog-space);
  padding: var(--dialog-space) var(--dialog-gutter) calc(var(--dialog-space) + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--color-iron);
}

.actions > :deep(*) {
  flex: 1 1 7rem;
}

/* Bottom sheet */
@media (width < 48rem) {
  .adaptive-dialog {
    width: 100%;
    margin: auto 0 0;
  }

  .sheet {
    max-height: calc(100dvh - max(0.625rem, env(safe-area-inset-top, 0px)));
  }

  .handle {
    width: 3rem;
    height: 4px;
    margin: var(--dialog-space) auto 0;
    background: var(--color-iron-strong);
  }

  .adaptive-dialog[open] .sheet {
    animation: sheet-in 220ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }
}

/* Modal */
@media (width >= 48rem) {
  .adaptive-dialog {
    width: min(34rem, 100vw - 3rem);
    margin: auto;
  }

  .sheet {
    max-height: calc(100dvh - clamp(1.5rem, 5dvh, 3rem));
  }

  .dialog-wide {
    width: min(52rem, 100vw - 2rem);
  }

  .handle {
    display: none;
  }

  .actions {
    justify-content: flex-end;
  }

  .actions > :deep(*) {
    flex: 0 0 auto;
  }

  .adaptive-dialog[open] .sheet {
    animation: modal-in 160ms ease-out;
  }

  .side-panel {
    width: min(25rem, 100vw - 3rem);
    margin: 0 0 0 auto;
  }

  .side-panel .sheet {
    --notch: none;
    height: 100dvh;
    max-height: 100dvh;
  }

  .side-panel[open] .sheet {
    animation: panel-in 180ms ease-out;
  }
}

@media (prefers-reduced-motion: reduce) {
  .adaptive-dialog[open] .sheet { animation: none; }
}

@keyframes sheet-in {
  from {
    transform: translateY(100%);
  }
}

@keyframes modal-in {
  from {
    opacity: 0;
    transform: translateY(0.5rem);
  }
}

@keyframes panel-in {
  from {
    transform: translateX(100%);
  }
}
</style>
