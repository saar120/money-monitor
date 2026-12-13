<script setup lang="ts">
import { useFormOperation } from '@/composables/useFormOperation';
import { useChartTheme } from '@/composables/useChartTheme';
import { ref, computed, onMounted } from 'vue';
import {
  getAsset,
  getMovements,
  getAssetSnapshots,
  updateAssetValue,
  recordRentIncome,
  type Asset,
  type Movement,
  type AssetSnapshot,
} from '@/api/client';
import { useApi } from '@/composables/useApi';
import { formatCurrency, formatAmount } from '@/lib/format';
import { language, t } from '@/lib/language';
import EChartsLineChart from '@/components/EChartsLineChart.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from '@/components/ui/dialog';
import { TrendingUp, TrendingDown, Loader2, Plus, Home } from 'lucide-vue-next';

const { chartPrimary } = useChartTheme();

const mutationError = ref('');
const props = defineProps<{ assetId: number; initialAsset: Asset }>();
const copy = computed(() =>
  language.value === 'he'
    ? {
        type: 'נדל״ן',
        value: 'שווי נכס',
        purchase: 'מחיר רכישה',
        rent: 'סך הכנסות משכירות',
        return: 'תשואה כוללת',
        notSet: 'לא הוגדר',
        noPurchase: 'לא הוזן מחיר רכישה',
        update: 'עדכון שווי',
        recordRent: 'רישום שכירות',
        history: 'שווי לאורך זמן',
        historyHint: 'עדכנו את שווי הנכס כדי להתחיל לבנות היסטוריה',
        rentHistory: 'היסטוריית שכירות',
        noRent: 'עדיין לא נרשמו הכנסות משכירות',
      }
    : {
        type: 'Real estate',
        value: 'Property value',
        purchase: 'Purchase price',
        rent: 'Total rent earned',
        return: 'Total return',
        notSet: 'Not set',
        noPurchase: 'No purchase price recorded',
        update: 'Update value',
        recordRent: 'Record rent income',
        history: 'Value over time',
        historyHint: 'Update the property value to start building history',
        rentHistory: 'Rent income history',
        noRent: 'No rent income recorded yet',
      },
);

// ─── Data fetching ───
const assetApi = useApi<Asset>(
  () => getAsset(props.assetId),
  () => String(props.assetId),
);
const movementsApi = useApi<{ movements: Movement[]; total: number }>(
  () => getMovements(props.assetId, { limit: 50 }),
  () => String(props.assetId),
);
const snapshotsApi = useApi<{ snapshots: AssetSnapshot[] }>(
  () => getAssetSnapshots(props.assetId),
  () => String(props.assetId),
);

const asset = computed(() => assetApi.data.value ?? props.initialAsset);
const movements = computed(() => movementsApi.data.value?.movements ?? []);
const snapshots = computed(() => snapshotsApi.data.value?.snapshots ?? []);

onMounted(() => {
  movementsApi.execute();
  snapshotsApi.execute();
});

async function refreshAll() {
  await Promise.all([assetApi.execute(), movementsApi.execute(), snapshotsApi.execute()]);
}

// ─── Computed values ───
const nativeCurrency = computed(() => asset.value?.currency ?? 'ILS');
const isMultiCurrency = computed(() => nativeCurrency.value !== 'ILS');
const balanceHolding = computed(() => asset.value?.holdings.find((h) => h.type === 'balance'));
const nativeValue = computed(() => balanceHolding.value?.currentValue ?? 0);

const currentValue = computed(() => asset.value?.totalValueIls ?? 0);
const purchasePrice = computed(() => asset.value?.totalInvestedIls ?? 0);
const totalRent = computed(() => asset.value?.totalRentEarned ?? 0);

const pnl = computed(() => {
  if (purchasePrice.value === 0) return null;
  const amount = currentValue.value + totalRent.value - purchasePrice.value;
  const pct = (amount / purchasePrice.value) * 100;
  return { amount, pct };
});

const rentMovements = computed(() => movements.value.filter((m) => m.type === 'rent_income'));

function formatMovementDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

// ─── Update Value Dialog ───
const showUpdateDialog = ref(false);
const updateForm = ref({ currentValue: 0 });
const updatingSavingOperation = useFormOperation();
const updatingSaving = updatingSavingOperation.pending;

function openUpdateDialog() {
  if (updatingSaving.value || rentSaving.value) return;
  updateForm.value.currentValue = isMultiCurrency.value ? nativeValue.value : currentValue.value;
  showUpdateDialog.value = true;
}

async function saveUpdate() {
  if (updatingSaving.value || rentSaving.value) return;
  const assetId = props.assetId;

  mutationError.value = '';
  const outcome = await updatingSavingOperation.run(
    assetId,
    { ...updateForm.value },
    async (draft) => {
      await updateAssetValue(assetId, { currentValue: draft.currentValue });
    },
  );
  if (outcome.status === 'accepted') {
    showUpdateDialog.value = false;
    void refreshAll();
  } else if (outcome.status === 'failed')
    mutationError.value =
      outcome.error instanceof Error ? outcome.error.message : t('couldNotLoad');
}

// ─── Record Rent Dialog ───
const showRentDialog = ref(false);
const rentForm = ref({ amount: 0, date: new Date().toISOString().slice(0, 10), notes: '' });
const rentSavingOperation = useFormOperation();
const rentSaving = rentSavingOperation.pending;

function openRentDialog() {
  if (updatingSaving.value || rentSaving.value) return;
  rentForm.value = { amount: 0, date: new Date().toISOString().slice(0, 10), notes: '' };
  showRentDialog.value = true;
}

async function saveRent() {
  if (updatingSaving.value || rentSaving.value) return;
  const assetId = props.assetId;

  mutationError.value = '';
  const outcome = await rentSavingOperation.run(assetId, { ...rentForm.value }, async (draft) => {
    await recordRentIncome(assetId, {
      amount: draft.amount,
      date: draft.date,
      notes: draft.notes || undefined,
    });
  });
  if (outcome.status === 'accepted') {
    showRentDialog.value = false;
    void refreshAll();
  } else if (outcome.status === 'failed')
    mutationError.value =
      outcome.error instanceof Error ? outcome.error.message : t('couldNotLoad');
}

// ─── Chart ───
const chartLabels = computed(() =>
  snapshots.value.map((s) => {
    const d = new Date(s.date);
    return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
  }),
);

const chartDatasets = computed(() =>
  snapshots.value.length === 0
    ? null
    : [
        {
          label: 'Value (ILS)',
          data: snapshots.value.map((s) => s.totalValueIls),
          color: chartPrimary.value,
        },
      ],
);
</script>

<template>
  <div class="asset-view min-w-0 animate-fade-in-up">
    <p v-if="mutationError" role="alert" class="text-destructive text-[14px]">
      {{ mutationError }}
    </p>
    <div
      v-if="assetApi.error.value || movementsApi.error.value || snapshotsApi.error.value"
      role="alert"
      class="text-destructive text-[14px]"
    >
      {{ assetApi.error.value || movementsApi.error.value || snapshotsApi.error.value }}
      <Button variant="secondary" size="sm" @click="refreshAll">{{ t('retry') }}</Button>
    </div>
    <!-- Loading skeleton -->
    <div v-if="assetApi.loading.value && !asset">
      <Skeleton class="h-8 w-64 mb-2" />
      <Skeleton class="h-5 w-32" />
    </div>

    <!-- Error state -->
    <div v-else-if="assetApi.error.value && !asset" class="text-center py-12">
      <p class="text-destructive text-[14px]">{{ assetApi.error.value }}</p>
      <Button variant="secondary" size="sm" class="mt-4" @click="assetApi.execute()">{{
        t('retry')
      }}</Button>
    </div>

    <template v-else-if="asset">
      <!-- Asset header -->
      <div>
        <h1 class="text-[28px] font-semibold tracking-tight break-words">{{ asset.name }}</h1>
        <div class="flex flex-wrap items-center gap-2 mt-1">
          <span
            class="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-medium bg-bg-tertiary text-text-secondary"
          >
            <Home class="h-3 w-3" />
            {{ copy.type }}
          </span>
          <span v-if="asset.institution" class="text-[14px] text-text-secondary">{{
            asset.institution
          }}</span>
        </div>
      </div>

      <!-- Asset summary -->
      <div class="asset-metrics grid grid-cols-1 sm:grid-cols-2 gap-4">
        <section class="asset-metric">
          <header class="asset-metric-label">
            <h2 class="text-[12px] font-medium text-text-secondary">{{ copy.value }}</h2>
          </header>
          <div class="asset-metric-value">
            <div class="text-[22px] font-semibold tabular-nums">
              {{ formatCurrency(currentValue) }}
            </div>
            <div v-if="isMultiCurrency" class="text-[14px] text-text-secondary mt-0.5">
              {{ formatAmount(nativeValue, nativeCurrency) }}
            </div>
          </div>
        </section>

        <section class="asset-metric">
          <header class="asset-metric-label">
            <h2 class="text-[12px] font-medium text-text-secondary">{{ copy.purchase }}</h2>
          </header>
          <div class="asset-metric-value">
            <div v-if="purchasePrice" class="text-[22px] font-semibold tabular-nums">
              {{ formatCurrency(purchasePrice) }}
            </div>
            <div v-else class="text-[14px] text-text-secondary">{{ copy.notSet }}</div>
          </div>
        </section>

        <section class="asset-metric">
          <header class="asset-metric-label">
            <h2 class="text-[12px] font-medium text-text-secondary">{{ copy.rent }}</h2>
          </header>
          <div class="asset-metric-value">
            <div class="text-[22px] font-semibold tabular-nums">
              {{ formatCurrency(totalRent) }}
            </div>
          </div>
        </section>

        <section class="asset-metric">
          <header class="asset-metric-label">
            <h2 class="text-[12px] font-medium text-text-secondary">{{ copy.return }}</h2>
          </header>
          <div class="asset-metric-value">
            <template v-if="pnl">
              <div
                :class="pnl.amount >= 0 ? 'text-success' : 'text-destructive'"
                class="text-[22px] font-semibold tabular-nums"
                dir="ltr"
              >
                {{ pnl.amount >= 0 ? '+' : '−' }}{{ formatCurrency(pnl.amount) }}
              </div>
              <div class="flex items-center gap-1 mt-0.5">
                <component
                  :is="pnl.amount >= 0 ? TrendingUp : TrendingDown"
                  class="h-3.5 w-3.5"
                  :class="pnl.amount >= 0 ? 'text-success' : 'text-destructive'"
                />
                <span
                  :class="pnl.amount >= 0 ? 'text-success' : 'text-destructive'"
                  class="text-[14px]"
                >
                  {{ pnl.pct >= 0 ? '+' : '' }}{{ pnl.pct.toFixed(1) }}%
                </span>
              </div>
            </template>
            <div v-else class="text-[14px] text-text-secondary">{{ copy.noPurchase }}</div>
          </div>
        </section>
      </div>

      <!-- Action buttons -->
      <div class="flex flex-wrap gap-3">
        <Button @click="openUpdateDialog">{{ copy.update }}</Button>
        <Button variant="secondary" @click="openRentDialog">
          <Plus class="h-4 w-4 mr-1" />
          {{ copy.recordRent }}
        </Button>
      </div>

      <!-- Value Over Time chart -->
      <section class="finance-section">
        <header class="finance-section-heading">
          <h2 class="text-[20px]">{{ copy.history }}</h2>
        </header>
        <div class="finance-section-content">
          <div v-if="snapshotsApi.loading.value && !chartDatasets">
            <Skeleton class="h-48 w-full rounded-md" />
          </div>
          <div v-else-if="chartDatasets" class="h-48">
            <EChartsLineChart :labels="chartLabels" :datasets="chartDatasets" />
          </div>
          <div v-else class="text-[14px] text-text-secondary text-center py-12">
            {{ copy.historyHint }}
          </div>
        </div>
      </section>

      <!-- Rent Income History -->
      <section class="finance-section">
        <header class="finance-section-heading">
          <h2 class="text-[20px]">{{ copy.rentHistory }}</h2>
        </header>
        <div class="finance-section-content">
          <div v-if="movementsApi.loading.value && rentMovements.length === 0" class="space-y-3">
            <Skeleton class="h-12 w-full" />
            <Skeleton class="h-12 w-full" />
          </div>
          <div v-else-if="rentMovements.length === 0" class="text-center py-8">
            <p class="text-text-secondary text-[14px]">{{ copy.noRent }}</p>
          </div>
          <div v-else class="finance-ledger divide-y divide-separator">
            <div
              v-for="m in rentMovements"
              :key="m.id"
              class="finance-ledger-row flex flex-wrap items-center justify-between gap-3"
            >
              <div>
                <div class="text-[14px] font-medium tabular-nums">
                  {{
                    isMultiCurrency
                      ? formatAmount(Math.abs(m.quantity), nativeCurrency)
                      : formatCurrency(Math.abs(m.quantity))
                  }}
                  <span
                    v-if="isMultiCurrency && m.sourceAmount"
                    class="text-text-secondary text-[12px] ml-1"
                  >
                    ({{ formatCurrency(Math.abs(m.sourceAmount)) }})
                  </span>
                </div>
                <p v-if="m.notes" class="text-[12px] text-text-secondary mt-0.5 italic">
                  {{ m.notes }}
                </p>
              </div>
              <span class="text-[12px] text-text-secondary">{{ formatMovementDate(m.date) }}</span>
            </div>
          </div>
        </div>
      </section>
    </template>

    <!-- Update Value Dialog -->
    <Dialog v-model:open="showUpdateDialog">
      <DialogContent
        :aria-describedby="undefined"
        class="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle>Update Property Value</DialogTitle>
        </DialogHeader>
        <div class="space-y-4">
          <div>
            <label for="real-estate-detail-field-1" class="text-[14px] font-medium"
              >Property Value ({{ nativeCurrency }})</label
            >
            <Input
              id="real-estate-detail-field-1"
              v-model.number="updateForm.currentValue"
              type="number"
            />
          </div>
        </div>
        <DialogFooter>
          <DialogClose as-child>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
          <Button
            variant="filled"
            :disabled="updatingSaving || !updateForm.currentValue"
            @click="saveUpdate"
          >
            <Loader2 v-if="updatingSaving" class="h-4 w-4 mr-1 animate-spin" />
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <!-- Record Rent Dialog -->
    <Dialog v-model:open="showRentDialog">
      <DialogContent
        :aria-describedby="undefined"
        class="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle>Record Rent Income</DialogTitle>
        </DialogHeader>
        <div class="space-y-4">
          <div>
            <label for="real-estate-detail-field-2" class="text-[14px] font-medium"
              >Amount ({{ nativeCurrency }})</label
            >
            <Input id="real-estate-detail-field-2" v-model.number="rentForm.amount" type="number" />
          </div>
          <div>
            <label for="real-estate-detail-field-3" class="text-[14px] font-medium">Date</label>
            <Input id="real-estate-detail-field-3" v-model="rentForm.date" type="date" />
          </div>
          <div>
            <label for="real-estate-detail-field-4" class="text-[14px] font-medium"
              >Notes (optional)</label
            >
            <Input
              id="real-estate-detail-field-4"
              v-model="rentForm.notes"
              placeholder="e.g. January rent"
            />
          </div>
        </div>
        <DialogFooter>
          <DialogClose as-child>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
          <Button variant="filled" :disabled="rentSaving || !rentForm.amount" @click="saveRent">
            <Loader2 v-if="rentSaving" class="h-4 w-4 mr-1 animate-spin" />
            Record
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
