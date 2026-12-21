<script setup lang="ts">
import { useLedgerCapacity } from "../composables/useLedgerCapacity";
import LedgerHelp from "./LedgerHelp.vue";
import { useItemPagination } from "../composables/useItemPagination";
import ItemPagination from "./ItemPagination.vue";
import { recyclingBatchLimit, recyclingRuleLimit, type EquipmentInstance, type RecyclingRule, type RecyclingSelection } from "@medieval-rpg/contracts";
import { computed, onMounted, ref } from "vue";
import { describeError } from "../api/client";
import { rarityRank, ruleSummary } from "../capital";
import { characterClassName, itemPresentation, rarityPresentation, slotPresentation } from "../content/labels";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import EnhancementTag from "./EnhancementTag.vue";
import PixelIcon from "./PixelIcon.vue";
import RecyclingDialog from "../dialogs/RecyclingDialog.vue";
import RecyclingRuleDialog from "../dialogs/RecyclingRuleDialog.vue";
import { formatDecimal, formatModifier } from "../format";
import { useCapitalStore } from "../stores/capital";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";

/**
 * Reciclagem do Ferreiro: seleção manual e regras salvas executadas só sob demanda (D-316). Equipados nunca são
 * selecionáveis; o servidor revalida tudo na confirmação.
 */
const capital = useCapitalStore();
const inventory = useInventoryStore();
const roster = useRosterStore();

const selected = ref<string[]>([]);
const recycleOpen = ref(false);
const dialogSelection = ref<RecyclingSelection | null>(null);
const dialogTitle = ref("Reciclar");

const ruleOpen = ref(false);
const editing = ref<RecyclingRule | null>(null);
const deleting = ref<RecyclingRule | null>(null);
const deleteOpen = ref(false);
const deleteBusy = ref(false);
const deleteFailure = ref<string | null>(null);
const rulesFailure = ref<string | null>(null);
const notice = ref<string | null>(null);

async function loadRules(): Promise<void> {
  rulesFailure.value = null;
  try {
    await capital.loadRules();
  } catch (error) {
    rulesFailure.value = describeError(error);
  }
}
onMounted(loadRules);

function ownerName(characterId: string): string {
  return characterClassName(roster.find(characterId)) ?? "outro personagem";
}

const rows = computed(() => (inventory.inventory?.equipment ?? []).map((item: EquipmentInstance) => ({
  item,
  name: itemPresentation(item.definitionId).name,
  rarity: rarityPresentation[item.rarity],
  slot: slotPresentation[item.slot].name,
  modifiers: item.modifiers.map(formatModifier).join(", "),
  owner: item.equipped === null ? null : ownerName(item.equipped.characterId),
})).toSorted((a, b) => Number(a.owner !== null) - Number(b.owner !== null)
  || rarityRank(a.item.rarity) - rarityRank(b.item.rarity) || a.name.localeCompare(b.name, "pt-BR")
  || a.item.enhancementLevel - b.item.enhancementLevel));
const freeCount = computed(() => rows.value.filter(({ owner }) => owner === null).length);

// Itens que sumiram do inventário (vendidos, reciclados) saem da seleção.
const validSelection = computed(() => selected.value.filter((id) => rows.value.some(({ item, owner }) => item.id === id && owner === null)));
const atLimit = computed(() => validSelection.value.length >= recyclingBatchLimit);
const selectedEnhanced = computed(() => rows.value.filter(({ item }) => validSelection.value.includes(item.id) && item.enhancementLevel > 0).length);

function toggle(id: string, checked: boolean): void {
  if (checked) {
    if (!selected.value.includes(id) && !atLimit.value) selected.value = [...validSelection.value, id];
  } else {
    selected.value = validSelection.value.filter((entry) => entry !== id);
  }
}

function onPick(id: string, event: Event): void {
  if (event.target instanceof HTMLInputElement) toggle(id, event.target.checked);
}

function openSelected(): void {
  if (validSelection.value.length === 0) return;
  dialogSelection.value = { kind: "items", equipmentIds: [...validSelection.value] };
  dialogTitle.value = "Reciclar itens escolhidos";
  recycleOpen.value = true;
}

function runRule(rule: RecyclingRule): void {
  dialogSelection.value = { kind: "saved-rule", ruleId: rule.id };
  dialogTitle.value = `Reciclar: ${rule.name}`;
  recycleOpen.value = true;
}

function onRecycled(): void {
  selected.value = [];
  notice.value = "Reciclagem concluída. O pó já está no seu inventário.";
}

function newRule(): void {
  editing.value = null;
  ruleOpen.value = true;
}

function editRule(rule: RecyclingRule): void {
  editing.value = rule;
  ruleOpen.value = true;
}

function askDelete(rule: RecyclingRule): void {
  deleting.value = rule;
  deleteFailure.value = null;
  deleteOpen.value = true;
}

async function confirmDelete(): Promise<void> {
  const rule = deleting.value;
  if (rule === null || deleteBusy.value) return;
  deleteBusy.value = true;
  deleteFailure.value = null;
  try {
    await capital.deleteRule(rule.id);
    deleteOpen.value = false;
    notice.value = `Regra "${rule.name}" excluída.`;
  } catch (error) {
    deleteFailure.value = describeError(error);
  } finally {
    deleteBusy.value = false;
  }
}

const rules = computed(() => capital.rules ?? []);
const rulesFull = computed(() => rules.value.length >= recyclingRuleLimit);
const { cardSize } = useLedgerCapacity();
const { page: rowsPage, totalPages: rowsPages, pageItems: rowsVisible } = useItemPagination(rows, cardSize);
const { page: rulePage, totalPages: rulePages, pageItems: visibleRules } = useItemPagination(rules, cardSize);
const subsection = ref<"manual" | "rules">("manual");
</script>

<template>
  <div class="grid gap-6">
    <LedgerHelp title="Como reciclar">
      <p class="max-w-[60ch] text-sm text-ash">
      Reciclar destrói equipamentos para sempre e devolve pó de aprimoramento, nunca ouro. Itens equipados não podem ser
      reciclados. Nada é reciclado sozinho: toda reciclagem mostra uma prévia e espera a sua confirmação.
    </p>
      <p class="mt-1 max-w-[60ch] text-sm text-ash">
        Marque os equipamentos livres que quer reciclar, até {{ recyclingBatchLimit }} por vez.
      </p>
      <p class="mt-1 max-w-[60ch] text-sm text-ash">
        Uma regra escolhe itens por raridade, nível e espaço. Ao executá-la você vê a prévia e confirma; ela não age sozinha.
      </p>
    </LedgerHelp>

    <p v-if="notice" role="status" class="notice text-moss">{{ notice }}</p>

    <div class="ledger-switch" role="group" aria-label="Modo de reciclagem">
      <button type="button" :aria-pressed="subsection === 'manual'" @click="subsection = 'manual'">Escolher itens</button>
      <button type="button" :aria-pressed="subsection === 'rules'" @click="subsection = 'rules'">Regras salvas</button>
    </div>
    <section v-show="subsection === 'rules'" aria-labelledby="rules-title">
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 id="rules-title" class="sr-only">Regras salvas</h3>
        <div class="min-w-0 flex-1 text-sm"><p class="text-ash" data-testid="rule-count">{{ rules.length }} de {{ recyclingRuleLimit }}</p><p v-if="rulesFull" class="text-gold">Exclua uma regra para criar outra.</p></div>
        <button type="button" class="btn btn-secondary pixel-frame" :disabled="rulesFull || capital.rules === null" @click="newRule">
          <PixelIcon name="plus" />
          Nova regra
        </button>
      </div>


      <p v-if="rulesFailure" role="alert" class="mt-2 flex flex-wrap items-center gap-3 text-ember">
        {{ rulesFailure }}
        <button type="button" class="btn btn-secondary pixel-frame" @click="loadRules">Tentar de novo</button>
      </p>
      <p v-else-if="capital.rules === null" role="status" class="mt-2 text-ash">Carregando as regras…</p>
      <ul v-else-if="rules.length" class="ledger-cards mt-2 grid gap-2" aria-label="Regras de reciclagem">
        <li v-for="rule in visibleRules" :key="rule.id" class="rule pixel-frame">
          <div class="min-w-0 flex-1 basis-48">
            <p class="font-bold text-parchment wrap-anywhere">{{ rule.name }}</p>
            <p class="text-sm text-ash">{{ ruleSummary(rule.rule) }}</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="btn btn-primary pixel-frame" :aria-label="`Executar regra: ${rule.name}`" @click="runRule(rule)">Executar</button>
            <button type="button" class="btn btn-secondary pixel-frame" :aria-label="`Editar regra: ${rule.name}`" @click="editRule(rule)">Editar</button>
            <button type="button" class="btn btn-secondary pixel-frame" :aria-label="`Excluir regra: ${rule.name}`" @click="askDelete(rule)">Excluir</button>
          </div>
        </li>
      </ul>
      <p v-else class="mt-2 text-ash">Nenhuma regra salva ainda.</p>
      <ItemPagination v-model:page="rulePage" :total-pages="rulePages" label="Regras salvas" />

    </section>

    <section v-show="subsection === 'manual'" aria-labelledby="manual-title">
      <h3 id="manual-title" class="sr-only">Escolher itens</h3>


      <div class="action-bar pixel-frame mt-3">
        <p class="min-w-0 flex-1 basis-40 text-sm" role="status" aria-live="polite">
          <strong class="text-parchment" data-testid="selected-count">{{ validSelection.length }}</strong>
          {{ validSelection.length === 1 ? "item escolhido" : "itens escolhidos" }}<template v-if="selectedEnhanced > 0">,
            {{ selectedEnhanced }} aprimorado{{ selectedEnhanced === 1 ? "" : "s" }}</template>.
          <span v-if="atLimit" class="text-gold">Limite do lote atingido.</span>
        </p>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn btn-secondary pixel-frame" :disabled="validSelection.length === 0" @click="selected = []">Limpar</button>
          <button type="button" class="btn btn-primary pixel-frame" :disabled="validSelection.length === 0" aria-haspopup="dialog" @click="openSelected">
            Ver prévia
          </button>
        </div>
      </div>

      <p v-if="inventory.inventory === null" role="status" class="mt-3 text-ash">Carregando o inventário…</p>
      <p v-else-if="rows.length === 0" class="mt-3 text-ash">Você não tem equipamentos.</p>
      <ul v-else class="ledger-cards mt-2 grid gap-2" aria-label="Equipamentos da conta">
        <li v-for="row in rowsVisible" :key="row.item.id">
          <label class="pick pixel-frame" :class="{ blocked: row.owner !== null, enhanced: row.item.enhancementLevel > 0 }">
            <input
              type="checkbox"
              class="size-5 shrink-0 accent-[var(--color-gold)]"
              :checked="validSelection.includes(row.item.id)"
              :disabled="row.owner !== null || (atLimit && !validSelection.includes(row.item.id))"
              :aria-label="`Reciclar: ${row.name}${row.item.enhancementLevel > 0 ? ` +${row.item.enhancementLevel}` : ''}, ${row.rarity.name}`"
              @change="onPick(row.item.id, $event)"
            >
            <span class="min-w-0 flex-1">
              <span class="block font-bold text-parchment wrap-anywhere">{{ row.name }} <EnhancementTag :level="row.item.enhancementLevel" /></span>
              <span class="block text-sm">
                <span class="font-bold" :class="row.rarity.className">{{ row.rarity.name }}</span>,
                <span class="text-ash">{{ row.slot.toLowerCase() }}, nível {{ row.item.minimumLevel }}+</span>
              </span>
              <span v-if="row.modifiers" class="block text-sm text-moss">{{ row.modifiers }}</span>
              <span v-if="row.owner" class="block text-sm text-gold">Equipado por {{ row.owner }}: não pode ser reciclado.</span>
              <span v-else-if="row.item.enhancementLevel > 0" class="block text-sm text-gold">Aprimorado: o aprimoramento também será destruído.</span>
            </span>
          </label>
        </li>
      </ul>
      <ItemPagination v-model:page="rowsPage" :total-pages="rowsPages" label="Equipamentos para reciclar" />
      <p v-if="inventory.inventory !== null && rows.length > 0 && freeCount === 0" class="mt-2 text-sm text-ash">
        Todos os seus equipamentos estão em uso. Remova um item de um personagem para poder reciclá-lo.
      </p>
    </section>

    <RecyclingDialog v-model:open="recycleOpen" :selection="dialogSelection" :title="dialogTitle" @recycled="onRecycled" />
    <RecyclingRuleDialog v-model:open="ruleOpen" :rule="editing" />

    <AdaptiveDialog v-model:open="deleteOpen" title="Excluir a regra?">
      <p v-if="deleting">
        A regra <strong class="text-parchment">{{ deleting.name }}</strong> será excluída. Nenhum item é afetado.
      </p>
      <p v-if="deleteFailure" role="alert" class="mt-3 text-ember">{{ deleteFailure }}</p>
      <template #footer>
        <button type="button" class="btn btn-secondary pixel-frame" @click="deleteOpen = false">Cancelar</button>
        <button type="button" class="btn btn-danger pixel-frame" :disabled="deleteBusy" @click="confirmDelete">
          {{ deleteBusy ? "Excluindo…" : "Excluir regra" }}
        </button>
      </template>
    </AdaptiveDialog>
  </div>
</template>

<style scoped>
.notice {
  padding: 0.625rem 0.75rem;
  border-left: 3px solid var(--color-moss);
  background: var(--color-slate);
}

.rule {
  --frame-fill: var(--color-slate);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: .5rem;
}

.action-bar {
  --frame-fill: var(--color-crypt);
  --frame-line: var(--color-gold);
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: 0.625rem 0.75rem;
}

@media (width >= 48rem) {
  .action-bar {
    top: 4.5rem;
  }
}

.pick {
  --frame-fill: var(--color-slate);
  display: flex;
  min-height: 3.5rem;
  align-items: flex-start;
  gap: 0.75rem;
  padding: 0.625rem 0.75rem;
  cursor: pointer;
}

.pick.enhanced {
  --frame-line: var(--color-gold);
}

.pick.blocked {
  --frame-fill: var(--color-crypt);
  cursor: not-allowed;
  opacity: 0.75;
}

.action-bar { position: static; padding: .35rem .5rem; margin-top: .125rem; gap: .25rem; }
.action-bar > p { flex-basis: 3rem; }
.action-bar button { min-height: 2rem; padding: .25rem .45rem; }
.pick input {
  margin-top: 0.125rem;
}
</style>
