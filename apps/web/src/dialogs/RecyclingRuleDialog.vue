<script setup lang="ts">
import { equipmentSlot, type EquipmentRarity, type EquipmentSlot, type RecyclingRule } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { describeError } from "../api/client";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import { rarityOrder } from "../capital";
import { rarityPresentation, slotPresentation } from "../content/labels";
import { createIntentKeys, outcomeUnknown } from "../equipment";
import { useCapitalStore } from "../stores/capital";

/**
 * Cria ou edita uma regra salva de reciclagem (D-316). A regra só descreve quais itens casam; ela nunca recicla sozinha:
 * a execução pede prévia e confirmação.
 */
const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ rule: RecyclingRule | null }>();

const capital = useCapitalStore();
const intents = createIntentKeys();

const nameMax = 40;
const levelMax = 10_000;
const name = ref("");
const maxRarity = ref<EquipmentRarity>("uncommon");
const maxMinimumLevel = ref("5");
const slot = ref<EquipmentSlot | "any">("any");
const includeEnhanced = ref(false);
const saving = ref(false);
const failure = ref<string | null>(null);

watch(open, (value) => {
  if (!value) return;
  failure.value = null;
  const rule = props.rule;
  name.value = rule?.name ?? "";
  maxRarity.value = rule?.rule.maxRarity ?? "uncommon";
  maxMinimumLevel.value = String(rule?.rule.maxMinimumLevel ?? 5);
  slot.value = rule?.rule.slot ?? "any";
  includeEnhanced.value = rule?.rule.includeEnhanced ?? false;
}, { immediate: true });

const level = computed(() => (/^[1-9][0-9]{0,4}$/.test(maxMinimumLevel.value) ? Number(maxMinimumLevel.value) : null));
const trimmed = computed(() => name.value.trim());
const nameError = computed(() => (trimmed.value.length === 0 ? "Informe um nome." : trimmed.value.length > nameMax ? `Use até ${nameMax} caracteres.` : null));
const levelError = computed(() => (level.value === null || level.value > levelMax ? `Informe um nível de 1 a ${levelMax}.` : null));
const valid = computed(() => nameError.value === null && levelError.value === null);
const touched = ref(false);

function onLevelInput(event: Event): void {
  if (event.target instanceof HTMLInputElement) maxMinimumLevel.value = event.target.value.replace(/\D/g, "").slice(0, 5);
}

async function save(): Promise<void> {
  touched.value = true;
  if (!valid.value || saving.value || level.value === null) return;
  const body = {
    name: trimmed.value,
    rule: {
      maxRarity: maxRarity.value, maxMinimumLevel: level.value, includeEnhanced: includeEnhanced.value,
      ...(slot.value === "any" ? {} : { slot: slot.value }),
    },
  };
  const intent = `rule:${JSON.stringify(body)}`;
  saving.value = true;
  failure.value = null;
  try {
    if (props.rule === null) {
      await capital.createRule(body, intents.get(intent));
      intents.settle(intent);
    } else {
      await capital.updateRule(props.rule.id, body);
    }
    open.value = false;
  } catch (error) {
    failure.value = describeError(error);
    if (!outcomeUnknown(error)) intents.settle(intent);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <AdaptiveDialog width="wide"
    v-model:open="open"
    :title="rule ? 'Editar regra de reciclagem' : 'Nova regra de reciclagem'"
    description="A regra seleciona os itens; só a confirmação os recicla."
  >
    <form id="recycling-rule-form" class="rule-layout grid gap-2" novalidate @submit.prevent="save">
      <label class="grid gap-1">
        <span class="font-bold">Nome da regra</span>
        <input
          v-model="name"
          class="field"
          type="text"
          :maxlength="nameMax"
          autocomplete="off"
          :aria-invalid="touched && nameError !== null"
          :aria-describedby="touched && nameError ? 'rule-name-error' : undefined"
        >
        <span v-if="touched && nameError" id="rule-name-error" class="text-sm text-ember">{{ nameError }}</span>
      </label>

      <label class="grid gap-1">
        <span class="font-bold">Raridade máxima</span>
        <select v-model="maxRarity" class="field">
          <option v-for="rarity in rarityOrder" :key="rarity" :value="rarity">{{ rarityPresentation[rarity].name }}</option>
        </select>
        <span class="text-sm text-ash">Casa com essa raridade e com as mais comuns.</span>
      </label>

      <label class="grid gap-1">
        <span class="font-bold">Nível mínimo do item, até</span>
        <input
          class="field"
          type="text"
          inputmode="numeric"
          autocomplete="off"
          :value="maxMinimumLevel"
          :aria-invalid="touched && levelError !== null"
          :aria-describedby="touched && levelError ? 'rule-level-error' : undefined"
          @input="onLevelInput"
        >
        <span v-if="touched && levelError" id="rule-level-error" class="text-sm text-ember">{{ levelError }}</span>
        <span v-else class="text-sm text-ash">Itens que exigem esse nível ou menos.</span>
      </label>

      <label class="grid gap-1">
        <span class="font-bold">Espaço do equipamento</span>
        <select v-model="slot" class="field">
          <option value="any">Qualquer espaço</option>
          <option v-for="option in equipmentSlot.options" :key="option" :value="option">{{ slotPresentation[option].name }}</option>
        </select>
      </label>

      <label class="flex items-start gap-3 py-1">
        <input v-model="includeEnhanced" type="checkbox" class="mt-1 size-5 shrink-0 accent-[var(--color-gold)]">
        <span>
          <span class="block font-bold">Incluir itens aprimorados</span>
          <span class="block text-sm text-ash">Desligado, exclui aprimorados. Equipados nunca entram.</span>
        </span>
      </label>

      <p v-if="failure" role="alert" class="text-ember">{{ failure }}</p>
    </form>

    <template #footer>
      <button type="button" class="btn btn-secondary pixel-frame" @click="open = false">Cancelar</button>
      <button type="submit" form="recycling-rule-form" class="btn btn-primary pixel-frame" :disabled="saving">
        {{ saving ? "Salvando…" : rule ? "Salvar alterações" : "Salvar regra" }}
      </button>
    </template>
  </AdaptiveDialog>
</template>

<style scoped>
.rule-layout { grid-template-columns: repeat(2,minmax(0,1fr)); align-items:start; }
.rule-layout > :first-child, .rule-layout > :nth-child(n+4) { grid-column:1/-1; }
@media (min-width:48rem) { .rule-layout > :nth-child(4), .rule-layout > :nth-child(5) { grid-column:auto; } }
</style>
