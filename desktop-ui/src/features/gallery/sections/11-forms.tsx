import { Tag } from 'lucide-react';
import { useState } from 'react';
import { defineText, useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { DateField } from '@/ui/DateField';
import { DraftInput, DraftTextarea } from '@/ui/DraftInput';
import { Field } from '@/ui/Field';
import { MoneyInput } from '@/ui/MoneyInput';
import { MonthMenu } from '@/ui/MonthMenu';
import { MonthStepper } from '@/ui/MonthStepper';
import { NumberField } from '@/ui/NumberField';
import { Radio, RadioGroup } from '@/ui/Radio';
import { SavedMark } from '@/ui/SavedMark';
import { SearchField } from '@/ui/SearchField';
import { Switch } from '@/ui/Switch';
import { TextField } from '@/ui/TextField';

export const title = 'Forms and pickers';

const texts = defineText({
  en: {
    merchant: 'Merchant label',
    withError: 'Budget name',
    errorText: 'Enter a name to save this budget.',
    disabled: 'Read-only label',
    draftLabel: 'Draft input (Enter / Esc)',
    noteLabel: 'Draft note (⌘↵ to commit)',
    committed: (val: string) => `Committed: ${val || '—'}`,
    triggerSave: 'Trigger save check',
    monthlyLimit: 'Monthly limit',
    largeAmount: 'Large amount',
    tinyAmount: 'Smallest amount',
    usdAmount: 'USD amount',
    dayOfMonth: 'Billing day',
    effectiveDate: 'Effective date',
    monthMenu: 'Month menu',
    monthStepper: 'Month stepper',
    search: 'Search transactions',
    toggles: 'Switch, checkbox and radio',
    includeInReports: 'Include in reports',
    selectAll: 'All categories',
    groceries: 'Groceries',
    dining: 'Dining',
    scope: 'Ownership',
    together: 'Together',
    personal: 'Personal',
  },
  he: {
    merchant: 'שם בית עסק',
    withError: 'שם תקציב',
    errorText: 'יש להזין שם כדי לשמור את התקציב.',
    disabled: 'שדה מושבת',
    draftLabel: 'שדה טיוטה (Enter / Esc)',
    noteLabel: 'הערה (⌘↵ לשמירה)',
    committed: (val: string) => `נשמר: ${val || '—'}`,
    triggerSave: 'הצגת סימן שמירה',
    monthlyLimit: 'תקרה חודשית',
    largeAmount: 'סכום גדול',
    tinyAmount: 'סכום קטן',
    usdAmount: 'סכום בדולרים',
    dayOfMonth: 'יום חיוב',
    effectiveDate: 'תאריך דיווח',
    monthMenu: 'תפריט חודש',
    monthStepper: 'בורר חודש',
    search: 'חיפוש עסקאות',
    toggles: 'מתגים, תיבות סימון ובחירה',
    includeInReports: 'לכלול בדוחות',
    selectAll: 'כל הקטגוריות',
    groceries: 'מצרכים',
    dining: 'מסעדות',
    scope: 'שיוך הוצאה',
    together: 'משותף',
    personal: 'אישי',
  },
});

export default function FormsSection() {
  const text = useText(texts);
  const [name, setName] = useState('Wolt Market Tel Aviv');
  const [savedVersion, setSavedVersion] = useState(1);
  const [draftVal, setDraftVal] = useState('שופרסל דיל');
  const [noteVal, setNoteVal] = useState('Weekly groceries');
  const [budget, setBudget] = useState<number | null>(2500);
  const [largeMoney, setLargeMoney] = useState<number | null>(1234567.89);
  const [tinyMoney, setTinyMoney] = useState<number | null>(0.01);
  const [usdMoney, setUsdMoney] = useState<number | null>(61.4);
  const [billingDay, setBillingDay] = useState<number | null>(10);
  const [date, setDate] = useState('2026-12-16');
  const [month, setMonth] = useState('2026-12');
  const [search, setSearch] = useState('');
  const [included, setIncluded] = useState(true);
  const [checkedItems, setCheckedItems] = useState({ groceries: true, dining: false });
  const [scope, setScope] = useState<'together' | 'personal'>('together');

  const allChecked = checkedItems.groceries && checkedItems.dining;
  const mixed = (checkedItems.groceries || checkedItems.dining) && !allChecked;

  return (
    <div className="grid gap-8">
      <div className="grid gap-4 md:grid-cols-3">
        <Field
          label={text.merchant}
          trailing={<SavedMark shown={savedVersion > 0} version={savedVersion} />}
        >
          <TextField
            value={name}
            leading={<Tag size={14} aria-hidden />}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label={text.withError} error={text.errorText}>
          <TextField defaultValue="" placeholder={text.withError} invalid />
        </Field>
        <Field label={text.disabled}>
          <TextField value="Isracard •••• 4580" disabled readOnly />
        </Field>
      </div>

      <div className="flex items-center gap-3">
        <Button variant="secondary" onClick={() => setSavedVersion((v) => v + 1)}>
          {text.triggerSave}
        </Button>
        <SearchField
          label={text.search}
          value={search}
          onSearch={setSearch}
          bindFind={false}
          className="w-72"
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-1.5">
          <Field label={text.draftLabel}>
            <DraftInput value={draftVal} onCommit={setDraftVal} />
          </Field>
          <span className="text-small text-faint">{text.committed(draftVal)}</span>
        </div>
        <Field label={text.noteLabel}>
          <DraftTextarea rows={2} value={noteVal} onCommit={setNoteVal} />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Field label={text.monthlyLimit}>
          <MoneyInput label={text.monthlyLimit} value={budget} onChange={setBudget} />
        </Field>
        <Field label={text.largeAmount}>
          <MoneyInput label={text.largeAmount} value={largeMoney} onChange={setLargeMoney} />
        </Field>
        <Field label={text.tinyAmount}>
          <MoneyInput label={text.tinyAmount} value={tinyMoney} onChange={setTinyMoney} />
        </Field>
        <Field label={text.usdAmount}>
          <MoneyInput
            label={text.usdAmount}
            currency="USD"
            value={usdMoney}
            onChange={setUsdMoney}
          />
        </Field>
        <Field label={text.dayOfMonth}>
          <NumberField
            label={text.dayOfMonth}
            value={billingDay}
            min={1}
            max={31}
            onChange={setBillingDay}
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={text.effectiveDate}>
          <DateField label={text.effectiveDate} value={date} onChange={setDate} />
        </Field>
        <Field label={text.monthMenu}>
          <div className="flex items-center gap-2">
            <MonthMenu month={month} onChange={setMonth} className="grow" />
            <MonthMenu month={month} onChange={setMonth} look="quiet" />
          </div>
        </Field>
        <Field label={text.monthStepper}>
          <MonthStepper month={month} onChange={setMonth} />
        </Field>
      </div>

      <div className="grid gap-3">
        <h3 className="text-small font-medium text-muted">{text.toggles}</h3>
        <div className="flex flex-wrap items-start gap-10">
          <div className="grid gap-2.5">
            <label className="inline-flex items-center gap-2.5 text-body text-ink">
              <Switch label={text.includeInReports} checked={included} onChange={setIncluded} />
              <span>{text.includeInReports}</span>
            </label>
            <label className="inline-flex items-center gap-2.5 text-body text-muted">
              <Switch label={text.disabled} checked={false} disabled onChange={() => {}} />
              <span>{text.disabled}</span>
            </label>
          </div>

          <div className="grid gap-2">
            <Checkbox
              label={text.selectAll}
              checked={allChecked}
              indeterminate={mixed}
              onChange={(next) => setCheckedItems({ groceries: next, dining: next })}
            />
            <div className="ms-5 grid gap-1.5">
              <Checkbox
                label={text.groceries}
                checked={checkedItems.groceries}
                onChange={(next) => setCheckedItems((prev) => ({ ...prev, groceries: next }))}
              />
              <Checkbox
                label={text.dining}
                checked={checkedItems.dining}
                onChange={(next) => setCheckedItems((prev) => ({ ...prev, dining: next }))}
              />
            </div>
          </div>

          <RadioGroup label={text.scope} value={scope} onChange={setScope}>
            <Radio value="together" label={text.together} />
            <Radio value="personal" label={text.personal} />
          </RadioGroup>
        </div>
      </div>
    </div>
  );
}
