export type AuthGateState =
  'checking' | 'authenticating' | 'locked' | 'setup-required' | 'unlocked';

export type LaunchCover = 'splash' | 'lock' | 'none';

/**
 * Initial gate state on mount. Physical devices always check biometrics before unlocking;
 * the simulator skips biometric hardware queries unless previewing the locked state or
 * launching in the background.
 */
export function initialAuthGateState({
  isDevice,
  previewLocked,
  inBackground,
}: {
  isDevice: boolean;
  previewLocked: boolean;
  inBackground: boolean;
}): AuthGateState {
  if (previewLocked || inBackground) return 'locked';
  if (!isDevice) return 'unlocked';
  return 'checking';
}

/**
 * Decides which full-screen cover stays visible across launch, authentication, and first layout:
 * - `'splash'`: keep the native launch splash up (never mount FullWindowOverlay over it).
 * - `'lock'`: hide the native splash and show the AuthGate lock card (kept after unlock until
 *   the first real screen lays out).
 * - `'none'`: reveal the unlocked app.
 */
export function nextLaunchCover({
  current,
  state,
  firstScreenReady,
}: {
  current: LaunchCover;
  state: AuthGateState;
  firstScreenReady: boolean;
}): LaunchCover {
  if (state === 'authenticating' || state === 'locked' || state === 'setup-required') {
    return 'lock';
  }
  if (state === 'checking') {
    return current === 'splash' ? 'splash' : 'lock';
  }
  if (firstScreenReady) return 'none';
  return current;
}

/**
 * Whether AuthGate has committed a safe visual state (either its lock card or an unlocked first
 * screen) and may ask the native privacy cover window to hide after returning from background.
 */
export function shouldReleasePrivacyCover({
  effectiveCover,
  needsAuthenticationAfterBackground,
}: {
  effectiveCover: LaunchCover;
  needsAuthenticationAfterBackground: boolean;
}): boolean {
  if (effectiveCover === 'splash') return false;
  if (needsAuthenticationAfterBackground && effectiveCover === 'none') return false;
  return true;
}
