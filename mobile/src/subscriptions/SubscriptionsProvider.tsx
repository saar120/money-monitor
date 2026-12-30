import { randomUUID } from 'expo-crypto';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useMoneyData } from '@/MoneyData';
import { getFixtureScenario } from '@/fixture-selection';
import { MobileRequestError } from '@/request-error';
import {
  fetchRecurringPayments,
  saveRecurringPaymentDecision,
  type RecurringPayment,
  type RecurringPayments,
} from '@/mobile-api';
import { fixtureRecurringPayments } from './fixtures.ts';
import { applyDecision, paymentKey, type Decision } from './model.ts';

type Subscriptions = {
  result: RecurringPayments | null;
  loading: boolean;
  error: boolean;
  saveError: boolean;
  canDecide: boolean;
  savingKey: string | null;
  decide(payment: RecurringPayment, decision: Decision): void;
  reload(): void;
  retrySave(): void;
};
const Context = createContext<(Subscriptions & { request(): void }) | null>(null);
export function useSubscriptions(): Subscriptions {
  const value = useContext(Context);
  const request = value?.request;
  useEffect(() => {
    request?.();
  }, [request]);
  if (!value) throw new Error('Missing SubscriptionsProvider');
  return value;
}
export function SubscriptionsProvider({ children }: { children: ReactNode }) {
  const { credential, home, revision, source, status } = useMoneyData();
  const scenario = source === 'fixture' ? getFixtureScenario() : null;
  const [wanted, setWanted] = useState(false);
  const request = useCallback(() => setWanted(true), []);
  const [result, setResult] = useState<RecurringPayments | null>(null);
  const [error, setError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const requestVersion = useRef(0);
  const busy = useRef(false);
  const pending = useRef<{
    key: string;
    decision: Decision;
    commandId: string;
    payment: RecurringPayment;
  } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const canDecide = status === 'ready' && !!home && !!(scenario || credential);

  useLayoutEffect(() => {
    setResult(null);
    setError(false);
    setSaveError(false);
    setSavingKey(null);
    busy.current = false;
    pending.current = null;
    return () => {
      requestVersion.current++;
      clearTimeout(timer.current);
    };
  }, [credential, source, scenario?.name]);

  useEffect(() => {
    if (!wanted || !canDecide || busy.current) return;
    if (scenario) {
      setResult((current) => current ?? fixtureRecurringPayments(scenario));
      return;
    }
    if (!credential) return;
    const version = ++requestVersion.current;
    const mac = credential;
    setError(false);
    async function load(failures = 0, polling = false) {
      let delay = 5000;
      try {
        const next = await fetchRecurringPayments(mac);
        if (version !== requestVersion.current) return;
        setResult(next);
        setError(false);
        if (!next.classificationPending) return;
        failures = 0;
      } catch {
        if (version !== requestVersion.current) return;
        setError(true);
        if (!polling) return;
        failures++;
        delay = Math.min(30000, 5000 * 2 ** failures);
      }
      timer.current = setTimeout(() => void load(failures, true), delay);
    }
    void load();
    return () => {
      if (version === requestVersion.current) requestVersion.current++;
      clearTimeout(timer.current);
    };
  }, [wanted, canDecide, scenario, credential, home, revision, attempt, source]);

  function reload() {
    setAttempt((n) => n + 1);
  }
  async function decide(payment: RecurringPayment, decision: Decision) {
    if (!result || !canDecide) return;
    const key = paymentKey(payment);
    if (pending.current && (pending.current.key !== key || pending.current.decision !== decision)) {
      setSaveError(true);
      return;
    }
    if (busy.current) return;
    setSaveError(false);
    if (scenario) {
      setResult((current) => current && applyDecision(current, payment, decision));
      return;
    }
    if (!credential) return;
    pending.current ??= { key, decision, commandId: randomUUID(), payment: { ...payment } };
    busy.current = true;
    const version = ++requestVersion.current;
    clearTimeout(timer.current);
    setSavingKey(key);
    setResult(applyDecision(result, payment, decision));
    try {
      const saved = await saveRecurringPaymentDecision(
        credential,
        pending.current.payment,
        decision,
        pending.current.commandId,
      );
      if (version !== requestVersion.current) return;
      pending.current = null;
      if (saved.result) setResult(saved.result);
      reload();
    } catch (cause) {
      if (version !== requestVersion.current) return;
      if (
        cause instanceof MobileRequestError &&
        cause.kind === 'api' &&
        (cause.status ?? 500) < 500
      )
        pending.current = null;
      setResult(result);
      setSaveError(true);
      if (
        result.classificationPending ||
        (cause instanceof MobileRequestError && cause.code === 'mutation_conflict')
      )
        reload();
    } finally {
      if (version === requestVersion.current) {
        busy.current = false;
        setSavingKey(null);
      }
    }
  }
  return (
    <Context.Provider
      value={{
        result,
        loading: !result && !error,
        error,
        saveError,
        canDecide,
        savingKey,
        decide,
        reload,
        retrySave() {
          const previous = pending.current;
          if (previous) void decide(previous.payment, previous.decision);
          else setSaveError(false);
        },
        request,
      }}
    >
      {children}
    </Context.Provider>
  );
}
