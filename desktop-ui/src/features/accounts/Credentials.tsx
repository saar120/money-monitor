import { emptyFields, type Pair, type Key } from './credential-fields';
import { ACCOUNT_TYPE_MAP, COMPANY_IDS, type CompanyId } from '@shared/types';
import { useState } from 'react';
import { institutionColor } from '@/domain/institution-color';
import { useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Mark } from '@/ui/Mark';
import { SearchField } from '@/ui/SearchField';
import { TextField } from '@/ui/TextField';
import { providerTexts, texts } from './texts';

export function Credentials({
  company,
  pairs,
  set,
}: {
  company: string;
  pairs: Pair[];
  set: (pairs: Pair[]) => void;
}) {
  const t = useText(texts);
  const labels = useText(providerTexts).fields;
  const custom = !emptyFields(company)[0]?.key;
  function change(index: number, row: Pair) {
    set(pairs.map((p, i) => (i === index ? row : p)));
  }
  return (
    <div className="grid gap-3">
      {pairs.map((p, i) => (
        <div key={i} className="grid grid-flow-col auto-cols-fr gap-3">
          {custom && (
            <Field label={t.key}>
              <TextField
                autoComplete="off"
                value={p.key}
                onChange={(e) => change(i, { ...p, key: e.target.value })}
              />
            </Field>
          )}
          <Field label={custom ? t.value : labels[p.key as Key]}>
            <TextField
              data-credential={custom ? 'custom' : p.key}
              dir="ltr"
              type="password"
              autoComplete="new-password"
              value={p.value}
              onChange={(e) => change(i, { ...p, value: e.target.value })}
            />
          </Field>
        </div>
      ))}
      {custom && <Button onClick={() => set([...pairs, { key: '', value: '' }])}>{t.pair}</Button>}
      {company === 'oneZero' && <p className="text-small text-muted">{t.otp}</p>}
    </div>
  );
}

export function Providers({ choose }: { choose: (id: CompanyId) => void }) {
  const [query, setQuery] = useState('');
  const t = useText(texts);
  const { names } = useText(providerTexts);
  const ids = COMPANY_IDS.filter((id) =>
    [names[id], providerTexts.en.names[id], providerTexts.he.names[id]].some((name) =>
      name.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  return (
    <div className="grid gap-5" data-providers="">
      <SearchField label={t.search} value={query} onSearch={setQuery} bindFind={false} />
      {!ids.length && <p>{t.noResults}</p>}
      {(['bank', 'credit_card'] as const).map((type) => {
        const group = ids.filter((id) => ACCOUNT_TYPE_MAP[id] === type);
        return (
          group.length > 0 && (
            <section key={type}>
              <h3 className="mb-2 font-semibold">{type === 'bank' ? t.banks : t.credit}</h3>
              <div className="grid grid-cols-3 gap-1 min-[680px]:grid-cols-4">
                {group.map((id) => (
                  <button
                    key={id}
                    className="flex flex-col items-center gap-2 rounded-card py-3 text-small font-medium row-hover focus-ring"
                    onClick={() => choose(id)}
                  >
                    <Mark
                      size={38}
                      color={institutionColor(id)}
                      letter={names[id].replace(/^(Bank |בנק )/, '').slice(0, 1)}
                    />
                    {names[id]}
                  </button>
                ))}
              </div>
            </section>
          )
        );
      })}
    </div>
  );
}
