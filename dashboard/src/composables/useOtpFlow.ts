import { computed, ref } from 'vue';
import { submitOtp, confirmManualLogin, getScrapeSessions } from '../api/client';
export interface OtpFlowOptions {
  onOtpComplete?: (accountId: number, sessionId?: number) => void;
  onManualLoginComplete?: (accountId: number, sessionId?: number) => void;
}
type Challenge = {
  kind: 'input' | 'submitting';
  error?: string;
  accountId: number;
  label: string;
  challengeId: string;
  sessionId?: number;
};
export function useOtpFlow(options: OtpFlowOptions = {}) {
  const otp = ref<Challenge | null>(null);
  const manual = ref<Challenge | null>(null);
  const otpCode = ref('');
  let generation = 0;
  function dismissOtpDialog() {
    generation++;
    otp.value = null;
    otpCode.value = '';
  }
  function dismissManualLoginDialog() {
    generation++;
    manual.value = null;
  }
  function showOtpDialog(
    accountId: number,
    label: string,
    challengeId?: string,
    sessionId?: number,
  ) {
    if (!challengeId || otp.value?.challengeId === challengeId) return;
    generation++;
    otp.value = { kind: 'input', accountId, label, challengeId, sessionId };
    otpCode.value = '';
  }
  function showManualLoginDialog(
    accountId: number,
    label: string,
    challengeId?: string,
    sessionId?: number,
  ) {
    if (!challengeId || manual.value?.challengeId === challengeId) return;
    generation++;
    manual.value = { kind: 'input', accountId, label, challengeId, sessionId };
  }
  async function handleOtpSubmit() {
    const challenge = otp.value;
    if (!challenge || challenge.kind === 'submitting' || !otpCode.value.trim()) return;
    challenge.kind = 'submitting';
    challenge.error = undefined;
    try {
      await submitOtp(challenge.accountId, otpCode.value.trim(), challenge.challengeId);
      if (otp.value !== challenge) return;
      dismissOtpDialog();
      options.onOtpComplete?.(challenge.accountId, challenge.sessionId);
    } catch (cause) {
      if (otp.value === challenge) {
        challenge.kind = 'input';
        challenge.error = cause instanceof Error ? cause.message : 'OTP failed';
      }
    }
  }
  async function handleManualLoginConfirm() {
    const challenge = manual.value;
    if (!challenge || challenge.kind === 'submitting') return;
    challenge.kind = 'submitting';
    challenge.error = undefined;
    try {
      await confirmManualLogin(challenge.accountId, challenge.challengeId);
      if (manual.value !== challenge) return;
      dismissManualLoginDialog();
      options.onManualLoginComplete?.(challenge.accountId, challenge.sessionId);
    } catch (cause) {
      if (manual.value === challenge) {
        challenge.kind = 'input';
        challenge.error = cause instanceof Error ? cause.message : 'Confirmation failed';
      }
    }
  }
  const dismissByAccountId = (id: number) => {
    if (otp.value?.accountId === id) dismissOtpDialog();
    if (manual.value?.accountId === id) dismissManualLoginDialog();
  };
  async function rehydrate(label: (id: number) => string = String) {
    const version = generation;
    try {
      const { challenges } = await getScrapeSessions({ limit: 1 });
      if (version !== generation || !challenges) return;
      if (
        otp.value &&
        !challenges.otp.some((value) => value.challengeId === otp.value?.challengeId)
      )
        dismissOtpDialog();
      if (
        manual.value &&
        !challenges.manual.some((value) => value.challengeId === manual.value?.challengeId)
      )
        dismissManualLoginDialog();
      for (const value of challenges.otp)
        showOtpDialog(value.accountId, label(value.accountId), value.challengeId, value.sessionId);
      for (const value of challenges.manual)
        showManualLoginDialog(
          value.accountId,
          label(value.accountId),
          value.challengeId,
          value.sessionId,
        );
    } catch {
      /* Keep the current draft until an authoritative challenge snapshot arrives. */
    }
  }
  return {
    rehydrate,
    otpCode,
    otpError: computed(() => otp.value?.error),
    manualLoginError: computed(() => manual.value?.error),
    otpAccountId: computed(() => otp.value?.accountId ?? null),
    otpLabel: computed(() => otp.value?.label ?? ''),
    otpSubmitting: computed(() => otp.value?.kind === 'submitting'),
    otpDialogOpen: computed({
      get: () => otp.value !== null,
      set: (value) => {
        if (!value) dismissOtpDialog();
      },
    }),
    manualLoginAccountId: computed(() => manual.value?.accountId ?? null),
    manualLoginLabel: computed(() => manual.value?.label ?? ''),
    manualLoginSubmitting: computed(() => manual.value?.kind === 'submitting'),
    manualLoginDialogOpen: computed({
      get: () => manual.value !== null,
      set: (value) => {
        if (!value) dismissManualLoginDialog();
      },
    }),
    showOtpDialog,
    showManualLoginDialog,
    dismissOtpDialog,
    dismissManualLoginDialog,
    handleOtpSubmit,
    handleManualLoginConfirm,
    dismissByAccountId,
    dismissAll: () => {
      dismissOtpDialog();
      dismissManualLoginDialog();
    },
  };
}
