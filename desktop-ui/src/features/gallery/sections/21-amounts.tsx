import { useState } from 'react';
import { Amount } from '@/ui/Amount';
import { Button } from '@/ui/Button';
import { RollingAmount } from '@/ui/RollingAmount';

export const title = 'Amounts and rolling figures';

const presets = [465.9, 454.7, 3548.96, 12590.44, 0.01, 1234567.89] as const;

export default function AmountsSection() {
  const [index, setIndex] = useState(0);
  const [instant, setInstant] = useState(false);

  function pick(nextIndex: number, detail: number) {
    setInstant(detail === 0);
    setIndex(nextIndex);
  }

  return (
    <div className="grid gap-8">
      <div className="grid gap-3">
        <h3 className="text-title">Rolling hero (click vs keyboard)</h3>
        <div>
          <RollingAmount value={presets[index]!} currency="ILS" size="hero" instant={instant} />
        </div>
        <div className="flex flex-wrap gap-2">
          {presets.map((value, idx) => (
            <Button
              key={value}
              variant={idx === index ? 'primary' : 'secondary'}
              onClick={(event) => pick(idx, event.detail)}
            >
              <Amount value={value} currency="ILS" size="small" tone="inherit" />
            </Button>
          ))}
        </div>
      </div>

      <div className="grid gap-3">
        <h3 className="text-title">Scale and hero step-down</h3>
        <div className="grid gap-2">
          <Amount value={3548.96} currency="ILS" size="hero" />
          <Amount value={1234567.89} currency="ILS" size="hero" />
          <Amount value={1234567890.12} currency="ILS" size="hero" />
          <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2 pt-2">
            <Amount value={-148.5} currency="ILS" size="lg" />
            <Amount value={41200} currency="ILS" size="lg" sign="always" tone="positive" />
            <Amount value={280} currency="ILS" size="lg" sign="never" tone="critical" />
          </div>
          <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2 pt-1">
            <Amount value={8590} currency="ILS" size="md" />
            <Amount value={34700} currency="ILS" size="sm" />
            <Amount value={20} currency="USD" size="sm" />
            <Amount value={1500} currency="CHF" size="sm" />
          </div>
          <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2 pt-1">
            <Amount value={-412.6} currency="ILS" size="body" />
            <Amount value={0.01} currency="ILS" size="body" />
            <Amount value={465.9} currency="ILS" size="small" />
          </div>
        </div>
      </div>
    </div>
  );
}
