<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { FileSpreadsheet, Loader2 } from 'lucide-vue-next';
import {
  commitOneZeroImport,
  previewOneZeroImport,
  type Account,
  type OneZeroImportPreview,
} from '@/api/client';
import { formatCurrency } from '@/lib/format';
import { language } from '@/lib/language';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

type BrowserFile = InstanceType<typeof globalThis.File>;
type BrowserInput = InstanceType<typeof globalThis.HTMLInputElement>;

const props = defineProps<{ open: boolean; account: Account | null }>();
const emit = defineEmits<{
  'update:open': [value: boolean];
  imported: [];
}>();

type Selection = { file: BrowserFile; accountId: number; generation: number; commandId: string };
type ImportState =
  | { kind: 'empty' }
  | { kind: 'checking'; selection: Selection }
  | {
      kind: 'preview-ready' | 'blocked' | 'importing' | 'imported';
      selection: Selection;
      preview: OneZeroImportPreview;
    }
  | { kind: 'error'; selection?: Selection; preview?: OneZeroImportPreview; message: string };
const state = ref<ImportState>({ kind: 'empty' });
let generation = 0;
const file = computed(() =>
  'selection' in state.value ? (state.value.selection?.file ?? null) : null,
);
const preview = computed(() => ('preview' in state.value ? (state.value.preview ?? null) : null));
const checking = computed(() => state.value.kind === 'checking');
const importing = computed(() => state.value.kind === 'importing');
const imported = computed(() => state.value.kind === 'imported');
const error = computed(() => (state.value.kind === 'error' ? state.value.message : ''));
const fileInput = ref<BrowserInput | null>(null);

const copy = computed(() =>
  language.value === 'he'
    ? {
        eyebrow: 'ייבוא תנועות · ONE ZERO',
        title: 'ייבוא דוח בנק',
        intro: 'בחרו קובץ Excel. נבדוק כל תנועה לפני השמירה בחשבון:',
        choose: 'בחירת קובץ',
        noFile: 'לא נבחר קובץ',
        fileHint: 'קובץ ‎.xls או ‎.xlsx של ONE ZERO',
        checking: 'בודקים את הדוח…',
        preview: 'תצוגה לפני ייבוא',
        rows: 'תנועות',
        new: 'חדשות',
        matched: 'קיימות לקישור',
        duplicate: 'כבר יובאו',
        ambiguous: 'לא חד־משמעיות',
        newHint: 'יתווספו לחשבון',
        matchedHint: 'יקושרו לתנועות מסנכרון',
        duplicateHint: 'ידולגו ללא שינוי',
        ambiguousHint: 'מחייבות בדיקה',
        rowReview: 'פירוט התנועות',
        row: 'שורה',
        blocked: 'יש תנועות שדורשות תיקון בדוח לפני הייבוא.',
        invalid: 'שורות לא תקינות',
        allDuplicate: 'כל התנועות כבר יובאו. אין צורך לייבא שוב.',
        complete: 'הייבוא הושלם. התנועות החדשות נוספו והכפילויות דולגו.',
        cancel: 'ביטול',
        done: 'סיום',
        import: 'אישור ייבוא',
        importing: 'מייבאים…',
        badFile: 'בחרו קובץ Excel מסוג ‎.xls או ‎.xlsx.',
        failed: 'לא ניתן לעבד את הדוח. בדקו את הקובץ ונסו שוב.',
      }
    : {
        eyebrow: 'TRANSACTION IMPORT · ONE ZERO',
        title: 'Import bank statement',
        intro: 'Choose an Excel statement. Every transaction is checked before saving to:',
        choose: 'Choose file',
        noFile: 'No file selected',
        fileHint: 'ONE ZERO .xls or .xlsx statement',
        checking: 'Checking the statement…',
        preview: 'Review before import',
        rows: 'transactions',
        new: 'New',
        matched: 'Link existing',
        duplicate: 'Already imported',
        ambiguous: 'Needs review',
        newHint: 'Added to this account',
        matchedHint: 'Linked to scraped transactions',
        duplicateHint: 'Skipped without changes',
        ambiguousHint: 'Must be resolved',
        rowReview: 'Transaction details',
        row: 'Row',
        blocked: 'Some rows need attention in the statement before import.',
        invalid: 'Invalid rows',
        allDuplicate: 'Every transaction was already imported. Nothing to add.',
        complete: 'Import complete. New transactions were added and duplicates were skipped.',
        cancel: 'Cancel',
        done: 'Done',
        import: 'Confirm import',
        importing: 'Importing…',
        badFile: 'Choose an Excel file ending in .xls or .xlsx.',
        failed: 'Could not process this statement. Check the file and try again.',
      },
);

const blocked = computed(
  () =>
    !!preview.value && (preview.value.ambiguousCount > 0 || preview.value.invalidRows.length > 0),
);
const canImport = computed(
  () =>
    !!file.value &&
    !!props.account &&
    !!preview.value &&
    preview.value.newCount + preview.value.matchedExistingCount > 0 &&
    !blocked.value &&
    !checking.value &&
    !importing.value &&
    !imported.value,
);
const outcomes = computed(() => {
  if (!preview.value) return [];
  return [
    {
      status: 'new',
      count: preview.value.newCount,
      label: copy.value.new,
      hint: copy.value.newHint,
    },
    {
      status: 'matched',
      count: preview.value.matchedExistingCount,
      label: copy.value.matched,
      hint: copy.value.matchedHint,
    },
    {
      status: 'duplicate',
      count: preview.value.duplicateCount,
      label: copy.value.duplicate,
      hint: copy.value.duplicateHint,
    },
    {
      status: 'ambiguous',
      count: preview.value.ambiguousCount,
      label: copy.value.ambiguous,
      hint: copy.value.ambiguousHint,
    },
  ];
});

function reset() {
  generation++;
  state.value = { kind: 'empty' };
  if (fileInput.value) fileInput.value.value = '';
}
watch(() => [props.open, props.account?.id] as const, reset);
function close(open: boolean) {
  if (!importing.value) emit('update:open', open);
}
async function chooseFile(event: Event) {
  if (importing.value) return;
  const input = event.target as BrowserInput;
  const chosen = input.files?.[0];
  const request = ++generation;
  if (!chosen || !props.account) {
    state.value = { kind: 'empty' };
    return;
  }
  if (!/\.xlsx?$/i.test(chosen.name)) {
    state.value = { kind: 'error', message: copy.value.badFile };
    input.value = '';
    return;
  }
  const selection = {
    file: chosen,
    accountId: props.account.id,
    generation: request,
    commandId: crypto.randomUUID(),
  };
  state.value = { kind: 'checking', selection };
  try {
    const value = await previewOneZeroImport(selection.accountId, chosen);
    if (request !== generation || !props.open) return;
    state.value = {
      kind: value.ambiguousCount || value.invalidRows.length ? 'blocked' : 'preview-ready',
      selection,
      preview: value,
    };
  } catch (cause) {
    if (request === generation)
      state.value = {
        kind: 'error',
        selection,
        message:
          cause instanceof Error && language.value === 'en' ? cause.message : copy.value.failed,
      };
  }
}
async function confirm() {
  const current = state.value;
  if (
    !canImport.value ||
    !('selection' in current) ||
    !current.selection ||
    !('preview' in current) ||
    !current.preview
  )
    return;
  const { selection, preview } = current;
  state.value = { kind: 'importing', selection, preview };
  try {
    await commitOneZeroImport(selection.accountId, selection.file, selection.commandId);
    if (selection.generation !== generation) return;
    state.value = { kind: 'imported', selection, preview };
    emit('imported');
  } catch (cause) {
    if (selection.generation === generation)
      state.value = {
        kind: 'error',
        selection,
        preview,
        message:
          cause instanceof Error && language.value === 'en' ? cause.message : copy.value.failed,
      };
  }
}

function amount(value: number) {
  return `${value < 0 ? '−' : '+'}${formatCurrency(value)}`;
}
function date(value: string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString(
    language.value === 'he' ? 'he-IL' : 'en-GB',
  );
}
function statusLabel(status: OneZeroImportPreview['rows'][number]['status']) {
  return status === 'new'
    ? copy.value.new
    : status === 'matched'
      ? copy.value.matched
      : status === 'duplicate'
        ? copy.value.duplicate
        : copy.value.ambiguous;
}
</script>

<template>
  <Dialog :open="open" @update:open="close">
    <DialogContent class="import-dialog">
      <div class="import-dialog-header">
        <DialogTitle class="import-title">{{ copy.title }}</DialogTitle>
        <DialogDescription>
          {{ copy.intro }}
          <strong class="import-account-name" dir="auto">{{ account?.displayName }}</strong>
        </DialogDescription>
      </div>

      <div class="import-dialog-body">
        <div class="import-file-row">
          <input
            id="one-zero-import-file"
            ref="fileInput"
            class="sr-only peer"
            type="file"
            accept=".xls,.xlsx"
            :disabled="checking || importing || imported"
            @change="chooseFile"
          />
          <label
            for="one-zero-import-file"
            :class="{ disabled: checking || importing || imported }"
          >
            <FileSpreadsheet :size="16" /> {{ copy.choose }}
          </label>
          <span class="import-file-name" dir="auto" :title="file?.name">{{
            file?.name || copy.noFile
          }}</span>
        </div>
        <p class="import-file-hint">{{ copy.fileHint }}</p>

        <p v-if="checking" class="import-progress" role="status">
          <Loader2 :size="16" class="animate-spin" />{{ copy.checking }}
        </p>
        <p v-if="error" class="import-error" role="alert">{{ error }}</p>

        <template v-if="preview">
          <div class="import-preview-head">
            <h3>{{ copy.preview }}</h3>
            <span>{{ preview.rowCount }} {{ copy.rows }}</span>
          </div>
          <div class="import-outcomes">
            <div
              v-for="item in outcomes"
              :key="item.status"
              class="import-outcome"
              :class="item.status"
            >
              <strong>{{ item.count }}</strong>
              <span>{{ item.label }}</span>
              <small>{{ item.hint }}</small>
            </div>
          </div>
          <p v-if="blocked" class="import-error" role="alert">{{ copy.blocked }}</p>
          <p v-else-if="!canImport && !imported && !checking" class="import-file-hint">
            {{ copy.allDuplicate }}
          </p>
          <div v-if="preview.invalidRows.length" class="import-invalid">
            <strong>{{ copy.invalid }} ({{ preview.invalidRows.length }})</strong>
            <p v-for="invalid in preview.invalidRows" :key="invalid.row" dir="auto">
              {{ copy.row }} {{ invalid.row }}: {{ invalid.reason }}
            </p>
          </div>
          <div v-if="preview.rows.length" class="import-rows">
            <h3>{{ copy.rowReview }}</h3>
            <div class="import-row-list">
              <div v-for="row in preview.rows" :key="row.row" class="import-row">
                <span class="import-row-number">{{ row.row }}</span>
                <span class="import-row-main"
                  ><strong dir="auto" :title="row.description">{{ row.description }}</strong
                  ><small>{{ date(row.date) }} · {{ statusLabel(row.status) }}</small></span
                >
                <span class="import-row-amount" dir="ltr">{{ amount(row.amount) }}</span>
              </div>
            </div>
          </div>
        </template>
        <p v-if="imported" class="import-success" role="status">{{ copy.complete }}</p>
      </div>

      <div class="import-dialog-footer">
        <button type="button" class="import-cancel" :disabled="importing" @click="close(false)">
          {{ imported ? copy.done : copy.cancel }}
        </button>
        <button
          v-if="!imported"
          type="button"
          class="import-confirm"
          :disabled="!canImport"
          @click="confirm"
        >
          <Loader2 v-if="importing" :size="15" class="animate-spin" />{{
            importing ? copy.importing : copy.import
          }}
        </button>
      </div>
    </DialogContent>
  </Dialog>
</template>

<style>
.import-dialog {
  display: flex;
  flex-direction: column;
  gap: 0;
  width: min(620px, calc(100vw - 24px));
  max-width: none;
  max-height: min(790px, calc(100dvh - 24px));
  overflow: hidden;
  padding: 0;
  border-radius: 12px;
}
.import-dialog-header {
  flex-shrink: 0;
  overflow-wrap: anywhere;
  padding: 24px;
  border-bottom: 1px solid var(--separator);
  padding-inline-end: 60px;
}
.import-title {
  margin: 0 0 8px;
  font-size: var(--type-section);
  font-weight: 730;
  line-height: 1.25;
}
.import-dialog-header p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 14px;
  line-height: 1.6;
}
.import-dialog-header strong {
  color: var(--text-primary);
}
.import-account-name {
  display: block;
  margin-top: 3px;
}
.import-dialog-body {
  overflow-wrap: anywhere;
  min-height: 0;
  overflow-y: auto;
  padding: 24px;
}
.import-file-row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 48px;
  border-bottom: 1px solid var(--separator);
  padding: 0 0 16px;
}
.import-file-row input:focus-visible + label {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.import-file-row label {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  flex: none;
  padding: 8px 11px;
  border-radius: 6px;
  background: var(--accent-15);
  color: var(--accent);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.import-file-row label:hover {
  background: var(--accent-30);
}
.import-file-row input:focus-visible + label {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.import-file-row label.disabled {
  opacity: 0.5;
  cursor: default;
}
.import-file-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-secondary);
  font-size: 12px;
}
.import-file-hint {
  margin: 7px 0 0;
  color: var(--text-tertiary);
  font-size: 12px;
}
.import-progress,
.import-error,
.import-success {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 16px 0 0;
  padding: 10px 12px;
  border-radius: 7px;
  font-size: 12px;
  line-height: 1.5;
}
.import-progress {
  background: var(--bg-secondary);
  color: var(--text-secondary);
}
.import-error {
  background: color-mix(in srgb, var(--destructive) 12%, var(--bg-primary));
  color: var(--destructive);
}
.import-success {
  background: color-mix(in srgb, var(--success) 12%, var(--bg-primary));
  color: var(--success);
}
.import-preview-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin: 25px 0 12px;
}
.import-preview-head h3,
.import-rows h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
}
.import-preview-head span {
  color: var(--text-tertiary);
  font-size: 12px;
}
.import-outcomes {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border-block: 1px solid var(--separator);
}
.import-outcome {
  display: grid;
  align-content: start;
  gap: 4px;
  min-width: 0;
  padding: 12px;
  border-inline-end: 1px solid var(--separator);
}
.import-outcome:last-child {
  border-inline-end: 0;
}
.import-outcome strong {
  font-size: var(--type-section);
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
}
.import-outcome span {
  font-size: 12px;
  font-weight: 700;
}
.import-outcome small {
  color: var(--text-tertiary);
  font-size: 12px;
  line-height: 1.3;
}
.import-outcome.new strong {
  color: var(--accent);
}
.import-outcome.ambiguous strong {
  color: var(--destructive);
}
.import-invalid {
  margin-top: 14px;
  color: var(--destructive);
  font-size: 12px;
}
.import-invalid p {
  margin: 4px 0 0;
}
.import-rows {
  margin-top: 24px;
}
.import-row-list {
  margin-top: 10px;
  border-top: 1px solid var(--separator);
}
.import-row {
  display: grid;
  grid-template-columns: 27px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  min-height: 64px;
  padding: 12px 0;
  border-bottom: 1px solid var(--separator);
}
.import-row-number {
  color: var(--text-tertiary);
  font-size: 12px;
}
.import-row-main {
  display: grid;
  gap: 3px;
  min-width: 0;
}
.import-row-main strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 650;
}
.import-row-main small {
  color: var(--text-secondary);
  font-size: 12px;
}
.import-row-amount {
  white-space: nowrap;
  font-size: 14px;
  font-weight: 650;
}
.import-dialog-footer {
  flex-shrink: 0;
  flex-wrap: wrap;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 20px 24px;
  border-top: 1px solid var(--separator);
}
.import-dialog-footer button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: var(--control-height);
  padding: 0 15px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 700;
}
.import-cancel {
  border: 1px solid var(--separator);
}
.import-confirm {
  background: var(--accent);
  color: var(--primary-foreground);
}
.import-confirm:disabled {
  opacity: 0.45;
}
@media (max-width: 560px) {
  .import-dialog-header {
    padding: 21px 18px 16px;
    padding-inline-end: 55px;
  }
  .import-dialog-body {
    padding: 17px 18px;
  }
  .import-dialog-footer {
    padding: 14px 18px;
  }
  .import-outcomes {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .import-outcome:nth-child(2) {
    border-inline-end: 0;
  }
  .import-outcome:nth-child(-n + 2) {
    border-bottom: 1px solid var(--separator);
  }
}
@media (prefers-reduced-motion: reduce) {
  .import-dialog .animate-spin {
    animation: none;
  }
}
</style>
