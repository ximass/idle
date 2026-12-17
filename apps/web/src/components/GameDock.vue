<script setup lang="ts">
import { computed } from "vue";
import { useNavBadges } from "../composables/navBadges";
import { moreItems, navItems } from "../navigation";
import PixelIcon from "./PixelIcon.vue";

/** Dock de navegação na base do jogo: todas as seções no desktop; cinco itens e "Mais" no celular. */
defineProps<{ section: string | symbol | undefined; moreActive: boolean; moreOpen: boolean }>();
const emit = defineEmits<{ more: [] }>();
const badges = useNavBadges();
/** Há aviso em alguma seção que só aparece no menu "Mais" (celular). */
const moreBadge = computed(() => moreItems.some(({ name }) => badges.value[name] !== undefined));

/** Mercado mantém os identificadores de teste originais. */
function badgeId(name: string): string {
  return name === "market" ? "market-expired-badge" : `nav-badge-${name}`;
}
</script>

<template>
  <nav aria-label="Principal" class="dock">
    <RouterLink
      v-for="item in navItems"
      :key="item.name"
      :to="{ name: item.name }"
      class="dock-item"
      :class="{ secondary: !item.tab, divider: item.name === 'professions' }"
      :aria-current="section === item.name ? 'page' : undefined"
    >
      <PixelIcon :name="item.icon" />
      <span class="dock-label">{{ item.label }}</span>
      <span v-if="badges[item.name]" class="nav-badge" :data-testid="badgeId(item.name)">
        {{ badges[item.name]?.count }}<span class="sr-only">{{ badges[item.name]?.label }}</span>
      </span>
    </RouterLink>
    <button type="button" class="dock-item more-toggle" :class="{ current: moreActive }" aria-label="Mais" aria-haspopup="dialog"
      :aria-expanded="moreOpen" @click="emit('more')">
      <PixelIcon name="more" />
      <span class="dock-label" aria-hidden="true">Mais</span>
      <span v-if="moreBadge" class="tab-dot" :data-testid="badges.market ? 'market-expired-dot' : 'more-badge-dot'" aria-hidden="true" />
    </button>
  </nav>
</template>

<style scoped>
/* Celular: barra de seis colunas encostada na base. */
.dock {
  position: absolute;
  z-index: 45;
  inset: auto 0 0;
  display: flex;
  justify-content: space-between;
  padding-bottom: env(safe-area-inset-bottom, 0px);
  border-top: 1px solid var(--color-iron);
  background: var(--color-crypt);
}

.dock-item {
  position: relative;
  display: flex;
  min-width: 2.75rem;
  min-height: 3.5rem;
  flex: 1 1 auto;
  padding-inline: 0.125rem;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.125rem;
  border-top: 3px solid transparent;
  color: var(--color-ash);
  font-size: 0.75rem;
  font-weight: 700;
  cursor: pointer;
}

.dock-item.secondary {
  display: none;
}

.dock-label {
  white-space: nowrap;
}

@media (width < 26rem) {
  .dock-item {
    font-size: 0.6875rem;
    letter-spacing: -0.01em;
  }
}

.dock-item:hover {
  color: var(--color-bone);
}

.dock-item[aria-current="page"],
.dock-item.current {
  border-top-color: var(--color-gold);
  color: var(--color-parchment);
}

.dock-item[aria-current="page"] svg,
.dock-item.current svg {
  color: var(--color-gold);
}

.nav-badge {
  position: absolute;
  top: 0.25rem;
  right: 0.25rem;
  min-width: 1.25rem;
  padding: 0 0.25rem;
  background: var(--color-gold);
  color: var(--color-ink);
  font-size: 0.75rem;
  line-height: 1.25rem;
  text-align: center;
}

.tab-dot {
  position: absolute;
  top: 0.5rem;
  left: calc(50% + 0.5rem);
  width: 0.625rem;
  height: 0.625rem;
  background: var(--color-gold-bright);
}

/* Desktop: dock flutuante centralizada, com todas as seções; "Mais" some. */
@media (width >= 48rem) {
  .dock {
    inset: auto auto 0.75rem 50%;
    display: flex;
    max-width: calc(100vw - 1rem);
    padding: 0.25rem;
    translate: -50% 0;
    border: 1px solid var(--color-iron-strong);
    background: rgb(21 25 29 / 0.92);
    gap: 0.125rem;
  }

  .dock-item {
    min-width: 4.25rem;
    min-height: 3.5rem;
    padding-inline: 0.5rem;
    border-top-width: 0;
    border-bottom: 3px solid transparent;
  }

  .dock-item.secondary {
    display: flex;
  }

  .dock-item.divider {
    margin-left: 0.5rem;
    border-left: 1px solid var(--color-iron);
  }

  .dock-item[aria-current="page"],
  .dock-item.current {
    border-top-color: transparent;
    border-bottom-color: var(--color-gold);
    background: var(--color-slate);
  }

  .more-toggle {
    display: none;
  }
}
</style>
