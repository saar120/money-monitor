import type { RecurringPayment } from '@shared/api/recurring';
import { todayInIsrael } from '@shared/dates';
import { isLate } from '@shared/subscription-calendar';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronRight, X } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { categoryQueries } from '@/api/categories';
import { recurringQueries } from '@/api/recurring';
import { LateLabel } from '@/domain/LateLabel';
import { useFormat } from '@/i18n/format';
import { useLanguage } from '@/i18n/language';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { merchantName } from '@/lib/merchant';
import { Amount } from '@/ui/Amount';
import { IconButton } from '@/ui/IconButton';
import { Name } from '@/ui/Name';
import { ObjectCard } from '@/ui/ObjectCard';
import { PageLight } from '@/ui/PageLight';
import { Section } from '@/ui/Section';
import { Skeleton, SkeletonRow } from '@/ui/Skeleton';
import { Strip } from '@/ui/Strip';
import { paymentColor, paymentKey } from './model';
import { PaymentMark } from './PaymentMark';
import { subscriptionsTexts } from './texts';

const popEasing =
  'linear(0, 0.0407, 0.1434, 0.282, 0.4354, 0.5875, 0.7269, 0.8466, 0.9432, 1.0159, 1.0662, 1.0967, 1.1109, 1.1124, 1.1048, 1.0913, 1.0748, 1.0573, 1.0405, 1.0255, 1.0129, 1.003, 0.9958, 0.991, 0.9883, 0.9873, 0.9875, 0.9887, 0.9904, 0.9923, 0.9942, 0.9961, 1)';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

interface SubscriptionDetailsProps {
  payment: RecurringPayment;
  mode: 'rail' | 'drawer';
  onClose: () => void;
}

export function SubscriptionDetails({ payment, mode, onClose }: SubscriptionDetailsProps) {
  const text = useText(subscriptionsTexts);
  const language = useLanguage();
  const cardRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const mountedKeyRef = useRef<string | null>(null);

  const key = paymentKey(payment);
  const { data: categories = [] } = useQuery(categoryQueries.all());
  const accent = paymentColor(payment, categories);
  const frequencyLabel =
    payment.frequency === 'everyTwoMonths' ? text.everyTwoMonths : text.monthly;

  useLayoutEffect(() => {
    const previousKey = mountedKeyRef.current;
    mountedKeyRef.current = key;
    if (prefersReducedMotion()) return;

    const dir = language === 'he' ? -1 : 1;
    if (previousKey === null && mode === 'rail') {
      cardRef.current?.animate(
        [
          { opacity: 0, transform: `translateX(${14 * dir}px)` },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
      markRef.current?.animate([{ transform: 'scale(0.8)' }, { transform: 'scale(1)' }], {
        duration: 360,
        easing: popEasing,
      });
    } else if (previousKey !== null && previousKey !== key) {
      markRef.current?.animate([{ transform: 'scale(0.9)' }, { transform: 'scale(1)' }], {
        duration: 160,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      });
    }
  }, [key, mode, language]);

  const inner = (
    <div className="relative flex flex-col gap-5">
      <div className="flex items-start gap-3.5">
        <div ref={markRef} className="shrink-0">
          <PaymentMark payment={payment} size={52} sticker surface="raised" />
        </div>
        <div className="min-w-0 grow pt-0.5">
          <h2 data-detail-name="" className="truncate text-heading text-ink select-text">
            <bdi>{payment.name}</bdi>
          </h2>
          <p className="mt-0.5 flex gap-1 text-small text-muted">
            <span className="shrink-0">{frequencyLabel} ·</span>
            <Name>{payment.accountName}</Name>
          </p>
        </div>
        {mode === 'rail' && (
          <IconButton
            label={text.close}
            tooltip={false}
            onClick={onClose}
            className="-me-1.5 -mt-1 shrink-0"
          >
            <X size={16} aria-hidden />
          </IconButton>
        )}
      </div>

      <Section shows={key} loading={<DetailsSkeleton />}>
        <SubscriptionDetailsBody payment={payment} />
      </Section>
    </div>
  );

  if (mode === 'drawer') {
    return (
      <div data-subscription-details="" className="relative">
        {inner}
      </div>
    );
  }

  return (
    <section
      ref={cardRef}
      aria-label={text.details}
      data-subscription-details=""
      className="min-w-0"
    >
      <ObjectCard
        padding="md"
        className="relative max-h-[var(--cal-h,540px)] overflow-y-auto overscroll-contain"
      >
        <PageLight first={accent} className="h-[180px]" />
        <div className="relative">{inner}</div>
      </ObjectCard>
    </section>
  );
}

function SubscriptionDetailsBody({ payment }: { payment: RecurringPayment }) {
  const format = useFormat();
  const text = useText(subscriptionsTexts);
  const { data: detail } = useSuspenseQuery(
    recurringQueries.detail({
      accountId: payment.accountId,
      currencyCode: payment.currencyCode,
      merchantKey: payment.merchantKey,
    }),
  );

  /** The bank's own words, when they say more than the name above. */
  const differs = (description: string) =>
    merchantName(description) === payment.name ? undefined : description;
  const matched = detail.transactions.filter((row) => row.inPattern);
  const others = detail.transactions.filter((row) => !row.inPattern);

  return (
    <div className="grid grid-cols-1 gap-5">
      <div>
        <div className="text-small text-muted">{text.usualCharge}</div>
        <div data-detail-usual="">
          <Amount
            value={detail.payment.usualAmount}
            currency={detail.payment.currencyCode}
            size="lg"
            sign="never"
          />
        </div>
      </div>

      {detail.previousAmount !== null && detail.changedOnDate !== null && (
        <Strip tone="warning" className="min-h-10 py-1.5 text-small">
          {text.priceChanged(
            format.amount(detail.previousAmount, detail.payment.currencyCode),
            format.date(detail.changedOnDate),
          )}
        </Strip>
      )}

      <dl className="grid grid-cols-2 gap-4">
        <div>
          <dt className="text-small text-muted">{text.aYear}</dt>
          <dd data-detail-annual="" className="mt-0.5">
            <Amount
              value={detail.payment.annualCost}
              currency={detail.payment.currencyCode}
              size="sm"
              sign="never"
            />
          </dd>
        </div>
        <div>
          <dt className="text-small text-muted">{text.nextAround}</dt>
          <dd className="mt-1 text-body font-[550] text-ink">
            <span className="inline-flex items-center gap-2">
              {format.date(detail.payment.nextExpectedDate)}
              {isLate(
                { date: detail.payment.nextExpectedDate, status: 'expected' },
                todayInIsrael(),
              ) && <LateLabel />}
            </span>
          </dd>
        </div>
      </dl>

      <div className="border-t border-line pt-4">
        <h3 className="mb-1.5 text-small font-semibold text-ink">{text.chargesInPattern}</h3>
        <ul data-detail-charges="" className="grid grid-cols-1">
          {matched.map((row) => (
            <ChargeTransactionLink
              key={row.id}
              id={row.id}
              description={differs(row.description)}
              date={row.date}
              amount={row.amount}
              currencyCode={detail.payment.currencyCode}
            />
          ))}
        </ul>
      </div>

      {others.length > 0 && (
        <details className="group border-t border-line pt-3">
          <summary className="inline-flex list-none items-center gap-1.5 rounded-control px-1 py-0.5 -ms-1 text-small font-medium text-muted hover:text-ink focus-ring [&::-webkit-details-marker]:hidden">
            <ChevronRight
              size={14}
              aria-hidden
              className="transition-transform duration-160 ease-out group-open:rotate-90 rtl:rotate-180 rtl:group-open:rotate-90 motion-reduce:transition-none"
            />
            <span>{text.otherCharges(others.length)}</span>
          </summary>
          <ul className="mt-1.5 grid grid-cols-1">
            {others.map((row) => (
              <ChargeTransactionLink
                key={row.id}
                id={row.id}
                description={differs(row.description)}
                date={row.date}
                amount={row.amount}
                currencyCode={detail.payment.currencyCode}
                muted
              />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function ChargeTransactionLink({
  id,
  description,
  date,
  amount,
  currencyCode,
  muted = false,
}: {
  id: number;
  description?: string;
  date: string;
  amount: number;
  currencyCode: string;
  muted?: boolean;
}) {
  const format = useFormat();
  return (
    <li>
      <Link
        to="/transactions"
        search={{ transactionId: id }}
        data-detail-tx={id}
        className="flex min-h-11 items-center gap-3 rounded-control -mx-2 px-2 py-1.5 row-hover focus-ring-inset"
      >
        <span className="min-w-0 grow">
          <span className={cn('block text-body font-[550]', muted ? 'text-muted' : 'text-ink')}>
            {format.date(date)}
          </span>
          {description && <Name className="text-small text-muted">{description}</Name>}
        </span>
        <Amount
          value={amount}
          currency={currencyCode}
          size="body"
          sign="never"
          tone={muted ? 'muted' : 'default'}
          className="ms-auto shrink-0 ps-3"
        />
      </Link>
    </li>
  );
}

function DetailsSkeleton() {
  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <Skeleton rounded="small" className="h-3 w-20" />
        <Skeleton rounded="control" className="h-11 w-40" />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Skeleton rounded="small" className="h-9 w-24" />
        <Skeleton rounded="small" className="h-9 w-24" />
      </div>
      <div className="grid gap-1 border-t border-line pt-3">
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </div>
    </div>
  );
}
