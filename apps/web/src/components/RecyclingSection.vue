<script setup lang="ts">
import { useFittingRows } from "../composables/useFittingRows";
import { useGearSelection } from "../composables/useGearSelection";
import LedgerHelp from "./LedgerHelp.vue";
import { useItemPagination } from "../composables/useItemPagination";
import ItemPagination from "./ItemPagination.vue";
import { recyclingBatchLimit, recyclingRuleLimit, type EquipmentInstance, type RecyclingRule, type RecyclingSelection } from "@medieval-rpg/contracts";
import { computed, onMounted, ref, watch } from "vue";
import { describeError } from "../api/client";
import { rarityRank, ruleSummary, searchable } from "../capital";
import { characterClassName, itemPresentation, rarityPresentation, slotPresentation } from "../content/labels";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import GearBulkTools from "./GearBulkTools.vue";
import ItemRowText from "./ItemRowText.vue";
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

const rows = computed(() => (inventory.inventory?.equipment ?? []).map((item: EquipmentInstance) => {
  const name = itemPresentation(item.definitionId).name;
  const owner = item.equipped === null ? null : ownerName(item.equipped.characterId);
  return {
    item, name, owner, id: item.id, searchName: searchable(name), rarityId: item.rarity, enhancementLevel: item.enhancementLevel,
    locked: owner !== null, rarity: rarityPresentation[item.rarity], slot: slotPresentation[item.slot].name,
    modifiers: item.modifiers.map(formatModifier).join(", "),
  };
}).toSorted((a, b) => Number(a.owner !== null) - Number(b.owner !== null)
  || rarityRank(a.item.rarity) - rarityRank(b.item.rarity) || a.name.localeCompare(b.name, "pt-BR")
  || a.item.enhancementLevel - b.item.enhancementLevel));
const freeCount = computed(() => rows.value.filter(({ owner }) => owner === null).length);

const selection = useGearSelection(rows, recyclingBatchLimit);
const { query, rarity, filtered, ids, chosen, enhancedCount, atLimit, bulkIds, skipsEnhanced } = selection;

function onPick(id: string, event: Event): void {
  if (event.target instanceof HTMLInputElement) selection.toggle(id, event.target.checked);
}

function openSelected(): void {
  if (ids.value.length === 0) return;
  dialogSelection.value = { kind: "items", equipmentIds: [...ids.value] };
  dialogTitle.value = "Reciclar itens escolhidos";
  recycleOpen.value = true;
}

function runRule(rule: RecyclingRule): void {
  dialogSelection.value = { kind: "saved-rule", ruleId: rule.id };
  dialogTitle.value = `Reciclar: ${rule.name}`;
  recycleOpen.value = true;
}

function onRecycled(): void {
  selection.clear();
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
const list = ref<HTMLElement | null>(null);
const ruleList = ref<HTMLElement | null>(null);
const { page: rowsPage, totalPages: rowsPages, pageItems: rowsVisible, resetPage: resetRowsPage } = useItemPagination(filtered, useFittingRows(list));
const { page: rulePage, totalPages: rulePages, pageItems: visibleRules } = useItemPagination(rules, useFittingRows(ruleList));
watch([query, rarity], resetRowsPage);
const subsection = ref<"manual" | "rules">("manual");
</script>

<template>
  <div class="grid gap-6">
    <div class="head-row">
      <div class="ledger-switch" role="group" aria-label="Modo de reciclagem">
        <button type="button" :aria-pressed="subsection === 'manual'" @click="subsection = 'manual'">Escolher itens</button>
        <button type="button" :aria-pressed="subsection === 'rules'" @click="subsection = 'rules'">Regras salvas</button>
      </div>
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
    </div>

    <p v-if="notice" role="status" class="notice text-moss">{{ notice }}</p>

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
      <ul v-else-if="rules.length" ref="ruleList" class="ledger-cards mt-1 grid gap-1" aria-label="Regras de reciclagem">
        <li v-for="rule in visibleRules" :key="rule.id" class="rule pixel-frame">
          <p class="clip font-bold text-parchment" :title="rule.name">{{ rule.name }}</p>
          <p class="summary text-ash">{{ ruleSummary(rule.rule) }}</p>
          <div class="rule-actions">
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

      <GearBulkTools
        v-model:query="query"
        v-model:rarity="rarity"
        :bulk-count="bulkIds.length"
        :can-clear="chosen.size > 0"
        :skips-enhanced="skipsEnhanced"
        @bulk="selection.selectBulk"
        @clear="selection.clear"
      >
        <strong class="text-parchment" data-testid="selected-count">{{ chosen.size }}</strong>
        {{ chosen.size === 1 ? "item escolhido" : "itens escolhidos" }}<template v-if="enhancedCount > 0">,
          {{ enhancedCount }} aprimorado{{ enhancedCount === 1 ? "" : "s" }}</template>.
        <span v-if="atLimit" class="text-gold">Limite do lote atingido.</span>
        <template #action>
          <button type="button" class="btn btn-primary pixel-frame" :disabled="chosen.size === 0" aria-haspopup="dialog" @click="openSelected">
            Ver prévia
          </button>
        </template>
      </GearBulkTools>

      <p v-if="inventory.inventory === null" role="status" class="mt-2 text-ash">Carregando o inventário…</p>
      <p v-else-if="rows.length === 0" class="mt-2 text-ash">Você não tem equipamentos.</p>
      <p v-else-if="filtered.length === 0" class="mt-2 text-ash">Nenhum equipamento corresponde ao filtro.</p>
      <ul v-else ref="list" class="ledger-cards mt-1 grid gap-1" aria-label="Equipamentos da conta">
        <li v-for="row in rowsVisible" :key="row.id">
          <label class="pick pixel-frame" :class="{ blocked: row.locked, enhanced: row.enhancementLevel > 0 }">
            <input
              type="checkbox"
              class="size-5 shrink-0 accent-[var(--color-gold)]"
              :checked="chosen.has(row.id)"
              :disabled="row.locked || (atLimit && !chosen.has(row.id))"
              :aria-label="`Reciclar: ${row.name}${row.enhancementLevel > 0 ? ` +${row.enhancementLevel}` : ''}, ${row.rarity.name}`"
              @change="onPick(row.id, $event)"
            >
            <ItemRowText
              :name="row.name"
              :level="row.enhancementLevel"
              :rarity="row.rarity"
              :meta="`${row.slot.toLowerCase()}, nível ${row.item.minimumLevel}+`"
              :extra="row.owner ? `Equipado por ${row.owner}: bloqueado.` : row.enhancementLevel > 0 ? 'Aprimorado: o bônus é destruído.' : row.modifiers"
              :tone="row.owner || row.enhancementLevel > 0 ? 'gold' : 'moss'"
            />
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
  padding: 0.4rem 0.75rem;
  border-left: 3px solid var(--color-moss);
  background: var(--color-slate);
  font-size: .875rem;
}

.head-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 .5rem; }
:deep(.item-pagination) { flex-wrap: nowrap; gap: .35rem; }
:deep(nav.item-pagination button) { min-height: 2.5rem; }
/* Sem isto, um nome longo alargaria a coluna da grade além do painel. */
li { min-width: 0; }

.clip { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.rule {
  --frame-fill: var(--color-slate);
  display: flex;
  height: 7rem;
  flex-direction: column;
  justify-content: center;
  gap: .25rem;
  padding: .25rem .5rem;
}
.summary { display: -webkit-box; height: 2.2rem; overflow: hidden; font-size: .8125rem; line-height: 1.1rem; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.rule-actions { display: flex; gap: .3rem; }
.rule-actions .btn { min-height: 2.5rem; padding: .2rem .5rem; font-size: .875rem; }

.pick {
  --frame-fill: var(--color-slate);
  display: flex;
  height: 3.25rem;
  align-items: center;
  gap: 0.5rem;
  padding: 0 0.5rem;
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
</style>
