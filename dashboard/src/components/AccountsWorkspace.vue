<script setup lang="ts">
import { Switch } from '@/components/ui/switch';
import { useFormOperation } from '@/composables/useFormOperation';
import { useDrawerFocus } from '@/composables/useDrawerFocus';
import SelectField from '@/components/ui/select/SelectField.vue';
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import {
  Building2,
  CreditCard,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  X,
  KeyRound,
  Trash2,
} from 'lucide-vue-next';
import {
  deleteAccount,
  getAccounts,
  getMembers,
  updateAccount,
  type Account,
  type Member,
} from '@/api/client';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { language, t } from '@/lib/language';
import { useRoute } from 'vue-router';
import { useLiveScrape } from '@/composables/useLiveScrape';
import AccountDialogs from './AccountDialogs.vue';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog';
import OneZeroImportDialog from './OneZeroImportDialog.vue';

const route = useRoute();
const dialogs = ref<InstanceType<typeof AccountDialogs> | null>(null);
const deleting = ref(false);
const deleteOpen = ref(false);
const manualLogin = ref(false);
const stalenessDays = ref('');
const accounts = ref<Account[]>([]);
const members = ref<Member[]>([]);
const failedSaveTarget = ref<number | null>(null);
const selectedId = ref<number | null>(null);
const drawerOpen = useDrawerFocus(selectedId);
const selected = computed(
  () => accounts.value.find((account) => account.id === selectedId.value) ?? null,
);
const name = ref('');
const memberId = ref('');
const active = ref(true);
const manualOnly = ref(false);
const showBrowser = ref(false);
const loading = ref(true);
const saveOperation = useFormOperation();
const saving = saveOperation.pending;
const { isScraping, rememberAccounts, startAccountScrape, onScrapeCompleted } = useLiveScrape();
const syncing = computed(() => isScraping.value);
const error = ref('');
const message = ref('');
const importOpen = ref(false);
const sections = computed(() =>
  [
    {
      type: 'bank',
      label: t('banks'),
      icon: Building2,
      rows: accounts.value.filter((item) => item.accountType === 'bank'),
    },
    {
      type: 'credit_card',
      label: t('creditCards'),
      icon: CreditCard,
      rows: accounts.value.filter((item) => item.accountType === 'credit_card'),
    },
  ].filter((section) => section.rows.length),
);
const copy = computed(() =>
  language.value === 'he'
    ? {
        add: 'הוספת חשבון',
        count: 'חשבונות',
        choose: 'בחרו חשבון כדי לראות פרטים.',
        empty: 'עדיין אין חשבונות.',
        number: 'מספר חשבון',
        name: 'שם החשבון',
        member: 'בן בית',
        status: 'מצב',
        active: 'פעיל',
        inactive: 'מושבת',
        manual: 'סנכרון ידני בלבד',
        browser: 'הצגת דפדפן בזמן סנכרון',
        lastSync: 'סנכרון אחרון',
        never: 'עדיין לא סונכרן',
        save: 'שמירה',
        saving: 'שומר…',
        sync: 'סנכרון עכשיו',
        syncing: 'מסנכרן…',
        syncStarted: 'הסנכרון התחיל',
        loadError: 'לא ניתן לטעון חשבונות',
        saveError: 'לא ניתן לשמור את החשבון',
        syncError: 'לא ניתן להתחיל סנכרון',
        noMember: 'ללא שיוך',
        import: 'ייבוא דוח בנק',
        importHint: 'בדיקת תנועות וכפילויות לפני הייבוא',
      }
    : {
        add: 'Add account',
        count: 'accounts',
        choose: 'Select an account to see details.',
        empty: 'No accounts yet.',
        number: 'Account number',
        name: 'Account name',
        member: 'Member',
        status: 'Status',
        active: 'Active',
        inactive: 'Disabled',
        manual: 'Manual sync only',
        browser: 'Show browser during sync',
        lastSync: 'Last sync',
        never: 'Never synced',
        save: 'Save',
        saving: 'Saving…',
        sync: 'Sync now',
        syncing: 'Syncing…',
        syncStarted: 'Sync started',
        loadError: 'Could not load accounts',
        saveError: 'Could not save account',
        syncError: 'Could not start sync',
        noMember: 'Unassigned',
        import: 'Import bank statement',
        importHint: 'Review transactions and duplicates before import',
      },
);

function memberName(id: number | null) {
  return members.value.find((member) => member.id === id)?.name ?? copy.value.noMember;
}
function balance(account: Account) {
  return account.balance == null
    ? '—'
    : `${account.balance < 0 ? '−' : ''}${formatCurrency(account.balance)}`;
}
function date(value: string | null) {
  return value ? formatDateTime(value) : copy.value.never;
}
// Card rows show the card's last digits, styled apart so they never read as money.
function accountValue(account: Account) {
  if (account.accountType === 'bank') return balance(account);
  return account.accountNumber ? `•••• ${account.accountNumber.slice(-4)}` : '';
}
function select(account: Account) {
  if (saving.value || deleting.value || syncing.value) return;
  selectedId.value = account.id;
  if (failedSaveTarget.value === account.id) return;
  failedSaveTarget.value = null;
  name.value = account.displayName;
  memberId.value = account.memberId == null ? '' : String(account.memberId);
  active.value = account.isActive;
  manualOnly.value = account.manualScrapeOnly;
  showBrowser.value = account.showBrowser;
  manualLogin.value = account.manualLogin;
  stalenessDays.value = account.stalenessDays == null ? '' : String(account.stalenessDays);
  error.value = '';
  message.value = '';
}
let loadVersion = 0;
async function load(createdAccountId?: number) {
  const version = ++loadVersion;
  loading.value = true;
  if (failedSaveTarget.value == null) error.value = '';
  try {
    const [accountResult, memberResult] = await Promise.all([getAccounts(), getMembers()]);
    if (version !== loadVersion) return;
    accounts.value = accountResult.accounts;
    rememberAccounts(accountResult.accounts);
    members.value = memberResult.members.filter((member) => member.isActive);
    const created = accounts.value.find((account) => account.id === createdAccountId);
    if (created) select(created);
    else if (
      window.innerWidth > 1120 &&
      selectedId.value == null &&
      failedSaveTarget.value == null &&
      accounts.value[0]
    )
      select(accounts.value[0]);
  } catch {
    if (version === loadVersion) error.value = copy.value.loadError;
  } finally {
    if (version === loadVersion) loading.value = false;
  }
}
async function save() {
  const account = selected.value;
  if (!account || !name.value.trim() || saving.value || deleting.value) return;
  error.value = '';
  message.value = '';
  const outcome = await saveOperation.run(
    account.id,
    {
      displayName: name.value.trim(),
      memberId: memberId.value ? Number(memberId.value) : undefined,
      isActive: active.value,
      manualScrapeOnly: manualOnly.value,
      showBrowser: showBrowser.value,
      manualLogin: manualLogin.value,
      stalenessDays: stalenessDays.value ? Number(stalenessDays.value) : null,
    },
    (draft) => updateAccount(account.id, draft),
  );
  if (outcome.status === 'accepted') {
    failedSaveTarget.value = null;
    const index = accounts.value.findIndex((item) => item.id === account.id);
    if (index !== -1) accounts.value[index] = outcome.result.account;
    if (selectedId.value === account.id) select(outcome.result.account);
  } else if (outcome.status === 'failed') {
    failedSaveTarget.value = account.id;
    error.value = outcome.error instanceof Error ? outcome.error.message : copy.value.saveError;
  }
}

async function sync() {
  const account = selected.value;
  if (!account || syncing.value || saving.value || deleting.value) return;
  failedSaveTarget.value = null;
  error.value = '';
  message.value = '';
  try {
    await startAccountScrape(account);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : copy.value.syncError;
  }
}
async function removeAccount() {
  if (!selected.value || deleting.value || saving.value || syncing.value) return;
  deleting.value = true;
  failedSaveTarget.value = null;
  error.value = '';
  try {
    await deleteAccount(selected.value.id, true);
    selectedId.value = null;
    deleteOpen.value = false;
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : t('couldNotLoad');
  } finally {
    deleting.value = false;
  }
}
let unsubscribeCompleted: (() => void) | null = null;
onMounted(async () => {
  unsubscribeCompleted = onScrapeCompleted(() => {
    void load();
  });
  await load();
  if (route.query.add === '1') {
    await nextTick();
    dialogs.value?.openAdd();
  }
});
onUnmounted(() => {
  loadVersion++;
  unsubscribeCompleted?.();
  unsubscribeCompleted = null;
});
</script>

<template>
  <div class="category-workspace-page account-workspace-page" @keydown.esc="selectedId = null">
    <Teleport defer to="#toolbar-actions">
      <Button variant="filled" @click="dialogs?.openAdd()"
        ><Plus :size="16" />{{ copy.add }}</Button
      >
    </Teleport>
    <div v-if="!error || accounts.length" class="category-workspace-top">
      <span
        ><strong>{{ accounts.length }}</strong> {{ copy.count }}</span
      >
    </div>
    <p v-if="error && !selected" class="ledger-notice" role="alert">
      {{ error }}
      <button v-if="failedSaveTarget != null" @click="selectedId = failedSaveTarget">
        {{ language === 'he' ? 'המשך עריכה' : 'Resume editing' }}
      </button>
      <button v-else @click="load()">{{ t('retry') }}</button>
    </p>
    <div class="category-workspace">
      <section class="category-workspace-list" :aria-label="t('accounts')">
        <div v-for="section in sections" :key="section.type" class="account-list-section">
          <h3>{{ section.label }}</h3>
          <button
            v-for="account in section.rows"
            :key="account.id"
            type="button"
            class="category-list-row account-list-row"
            :disabled="saving || deleting || syncing"
            :class="{ selected: selectedId === account.id, muted: !account.isActive }"
            :aria-current="selectedId === account.id ? 'true' : undefined"
            @click="select(account)"
          >
            <span class="category-list-name"
              ><span class="account-list-icon"><component :is="section.icon" :size="17" /></span>
              <span
                ><strong dir="auto" :title="account.displayName">{{ account.displayName }}</strong
                ><small
                  >{{ memberName(account.memberId) }} · {{ date(account.lastScrapedAt) }}</small
                ></span
              >
            </span>
            <span
              class="account-list-value"
              :class="{ 'is-identifier': account.accountType !== 'bank' }"
              dir="ltr"
              >{{ accountValue(account) }}</span
            >
          </button>
        </div>
        <p v-if="loading" class="category-list-empty">{{ t('loadingTransactions') }}</p>
        <p v-else-if="!error && !accounts.length" class="category-list-empty">{{ copy.empty }}</p>
      </section>
      <button
        v-if="selected"
        type="button"
        class="category-inspector-backdrop"
        tabindex="-1"
        aria-hidden="true"
        :aria-label="t('cancel')"
        @click="selectedId = null"
      />
      <aside
        v-if="selected"
        ref="inspector"
        class="category-inspector"
        :role="drawerOpen ? 'dialog' : undefined"
        :aria-modal="drawerOpen ? 'true' : undefined"
        :aria-label="t('details')"
      >
        <div class="category-inspector-head">
          <h3 dir="auto">{{ selected.displayName }}</h3>
          <button type="button" :aria-label="t('cancel')" @click="selectedId = null">
            <X :size="18" />
          </button>
        </div>
        <div class="category-inspector-body" :inert="saving || deleting">
          <p v-if="error" class="ledger-notice" role="alert">{{ error }}</p>
          <p v-if="!selected.lastScrapedAt" class="text-sm text-text-secondary" role="status">
            {{
              language === 'he'
                ? 'החשבון נוסף. לחצו על סנכרון כדי לטעון את התנועות. ייתכן שהבנק יבקש קוד אימות.'
                : 'Your account is added. Choose Sync now to load your transactions. Your bank may ask for a verification code.'
            }}
          </p>
          <p v-if="selected.accountType === 'bank'" class="account-inspector-balance" dir="ltr">
            {{ balance(selected) }}
          </p>
          <label
            ><span>{{ copy.name }}</span
            ><input v-model="name" type="text"
          /></label>
          <label
            ><span>{{ copy.member }}</span
            ><SelectField
              v-model="memberId"
              :options="[
                ...(selected.memberId == null ? [{ value: '', label: copy.noMember }] : []),
                ...members.map((member) => ({ value: String(member.id), label: member.name })),
              ]"
          /></label>
          <label
            ><span>{{ copy.number }}</span
            ><input :value="selected.accountNumber ?? '—'" readonly dir="ltr"
          /></label>
          <label
            ><span>{{ copy.lastSync }}</span
            ><input :value="date(selected.lastScrapedAt)" readonly
          /></label>
          <button
            v-if="selected.companyId === 'oneZero'"
            type="button"
            class="account-import-link"
            @click="importOpen = true"
          >
            <FileSpreadsheet :size="17" />
            <span
              ><strong>{{ copy.import }}</strong
              ><small>{{ copy.importHint }}</small></span
            >
          </button>
          <label class="category-check"
            ><span>{{ copy.active }}</span
            ><Switch v-model="active" :aria-label="copy.active"
          /></label>
          <label class="category-check"
            ><span>{{ copy.manual }}</span
            ><Switch v-model="manualOnly" :aria-label="copy.manual"
          /></label>
          <label v-if="['isracard', 'amex'].includes(selected.companyId)" class="category-check"
            ><span>{{ language === 'he' ? 'כניסה ידנית לבנק' : 'Sign in manually' }}</span
            ><Switch
              v-model="manualLogin"
              :aria-label="language === 'he' ? 'כניסה ידנית לבנק' : 'Sign in manually'"
          /></label>
          <label v-if="manualOnly"
            ><span>{{
              language === 'he'
                ? 'התראה לאחר מספר ימים ללא סנכרון'
                : 'Alert after days without a sync'
            }}</span
            ><input v-model="stalenessDays" type="number" min="1"
          /></label>
          <Button variant="secondary" @click="dialogs?.openUpdateCreds(selected)"
            ><KeyRound :size="16" />{{
              language === 'he' ? 'עדכון פרטי כניסה' : 'Update sign-in details'
            }}</Button
          >
          <label class="category-check"
            ><span>{{ copy.browser }}</span
            ><Switch v-model="showBrowser" :disabled="manualLogin" :aria-label="copy.browser"
          /></label>
          <p v-if="message" class="account-inspector-message" role="status">{{ message }}</p>
        </div>
        <div class="category-inspector-actions">
          <Button
            variant="ghost"
            size="icon"
            :aria-label="language === 'he' ? 'מחיקה' : 'Delete'"
            :disabled="saving || deleting || syncing"
            @click="deleteOpen = true"
            ><Trash2 :size="16"
          /></Button>
          <button
            type="button"
            class="account-sync-button"
            :disabled="saving || deleting || syncing || !active"
            @click="sync"
          >
            <RefreshCw :size="15" />{{ syncing ? copy.syncing : copy.sync }}
          </button>
          <button
            type="button"
            class="category-save"
            :disabled="saving || deleting || !name.trim()"
            @click="save"
          >
            {{ saving ? copy.saving : copy.save }}
          </button>
        </div>
      </aside>
      <div v-else-if="accounts.length" class="category-inspector-placeholder">
        {{ copy.choose }}
      </div>
    </div>
    <AccountDialogs ref="dialogs" @changed="load" />
    <AlertDialog v-model:open="deleteOpen"
      ><AlertDialogContent
        ><AlertDialogHeader>
          <AlertDialogTitle>{{
            language === 'he' ? 'למחוק את החשבון?' : 'Delete this account?'
          }}</AlertDialogTitle>
          <AlertDialogDescription>{{
            language === 'he'
              ? 'החשבון וכל התנועות שלו יימחקו לצמיתות.'
              : 'This permanently deletes the account and all its transactions.'
          }}</AlertDialogDescription>
        </AlertDialogHeader>
        <p v-if="error" role="alert" class="text-destructive text-sm">{{ error }}</p>
        <AlertDialogFooter
          ><AlertDialogCancel :disabled="deleting">{{ t('cancel') }}</AlertDialogCancel
          ><Button variant="destructive-filled" :disabled="deleting" @click="removeAccount">{{
            language === 'he' ? 'מחיקה' : 'Delete'
          }}</Button></AlertDialogFooter
        ></AlertDialogContent
      ></AlertDialog
    >
    <OneZeroImportDialog v-model:open="importOpen" :account="selected" @imported="load" />
  </div>
</template>

<style scoped>
.account-list-row {
  min-width: 0;
}
.category-inspector-head h3,
.account-import-link span {
  min-width: 0;
  overflow-wrap: anywhere;
}
.category-inspector-actions {
  flex-wrap: wrap;
  flex-shrink: 0;
}

.account-list-section h3 {
  padding: 24px 16px 12px;
  margin: 0;
  font-size: 14px;
}
.account-list-row {
  padding: 16px;
  min-height: 80px;
}
.category-list-name strong {
  font-size: 14px;
}
.category-list-name small {
  margin-top: 6px;
  font-size: 12px;
}
.account-list-icon {
  background: var(--selection);
  border-radius: var(--control-radius);
  width: 38px;
  height: 38px;
  flex-basis: 38px;
}
.category-inspector-head {
  padding: 16px 24px;
}
.category-inspector-head h3 {
  font-size: var(--type-section);
}
.category-inspector-body {
  padding: 20px 24px;
  gap: 20px;
}
.category-inspector-actions {
  padding: 20px 24px;
}
.category-inspector-body input:not([type='checkbox']),
.category-inspector-body select {
  min-height: var(--control-height);
  font-size: 14px;
}
.category-inspector-body .category-check {
  min-height: 32px;
}
.account-import-link small {
  font-size: 12px;
  line-height: 1.5;
}
.account-import-link {
  padding: 16px 0;
  border-radius: 0;
  background: transparent;
  border-block: 1px solid var(--separator);
}
@media (max-width: 600px) {
  .category-inspector-head,
  .category-inspector-body,
  .category-inspector-actions {
    padding-inline: 20px;
  }
}
</style>
