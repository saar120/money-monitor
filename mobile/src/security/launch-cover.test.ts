import assert from 'node:assert/strict';
import test from 'node:test';
import {
  initialAuthGateState,
  nextLaunchCover,
  shouldReleasePrivacyCover,
} from './launch-cover.ts';

test('keeps native splash up when no auth is needed until first screen lays out', () => {
  const state = initialAuthGateState({
    isDevice: false,
    previewLocked: false,
    inBackground: false,
  });
  assert.equal(state, 'unlocked');
  assert.equal(nextLaunchCover({ current: 'splash', state, firstScreenReady: false }), 'splash');
  assert.equal(nextLaunchCover({ current: 'splash', state, firstScreenReady: true }), 'none');
});

test('real phone holds native splash while checking, swaps to lock card for Face ID, and keeps lock card until first layout', () => {
  const checking = initialAuthGateState({
    isDevice: true,
    previewLocked: false,
    inBackground: false,
  });
  assert.equal(checking, 'checking');

  const whileChecking = nextLaunchCover({
    current: 'splash',
    state: checking,
    firstScreenReady: false,
  });
  assert.equal(whileChecking, 'splash');

  const whilePrompting = nextLaunchCover({
    current: whileChecking,
    state: 'authenticating',
    firstScreenReady: false,
  });
  assert.equal(whilePrompting, 'lock');

  const afterUnlockBeforeLayout = nextLaunchCover({
    current: whilePrompting,
    state: 'unlocked',
    firstScreenReady: false,
  });
  assert.equal(afterUnlockBeforeLayout, 'lock');

  const afterFirstLayout = nextLaunchCover({
    current: afterUnlockBeforeLayout,
    state: 'unlocked',
    firstScreenReady: true,
  });
  assert.equal(afterFirstLayout, 'none');
});

test('previewLocked and background relock always cover with the lock card', () => {
  const preview = initialAuthGateState({
    isDevice: false,
    previewLocked: true,
    inBackground: false,
  });
  assert.equal(preview, 'locked');
  assert.equal(
    nextLaunchCover({ current: 'splash', state: preview, firstScreenReady: false }),
    'lock',
  );

  // Locking on background after launch covers immediately, and unlocking restores content.
  const relocked = nextLaunchCover({
    current: 'none',
    state: 'locked',
    firstScreenReady: true,
  });
  assert.equal(relocked, 'lock');
  assert.equal(
    nextLaunchCover({ current: relocked, state: 'unlocked', firstScreenReady: true }),
    'none',
  );
});

test('remount after splash is gone does not flash lock card on simulator but keeps lock card on real phone', () => {
  assert.equal(
    nextLaunchCover({ current: 'none', state: 'unlocked', firstScreenReady: false }),
    'none',
  );
  assert.equal(
    nextLaunchCover({ current: 'none', state: 'checking', firstScreenReady: false }),
    'lock',
  );
});

test('native privacy cover only releases once AuthGate is locked or safely unlocked', () => {
  assert.equal(
    shouldReleasePrivacyCover({
      effectiveCover: 'splash',
      needsAuthenticationAfterBackground: false,
    }),
    false,
  );
  // Real phone returning from background must not drop native cover while AuthGate still shows content.
  assert.equal(
    shouldReleasePrivacyCover({
      effectiveCover: 'none',
      needsAuthenticationAfterBackground: true,
    }),
    false,
  );
  // Once AuthGate has mounted its lock card (real phone / previewLocked), native cover can drop cleanly.
  assert.equal(
    shouldReleasePrivacyCover({
      effectiveCover: 'lock',
      needsAuthenticationAfterBackground: true,
    }),
    true,
  );
  // After simulator unlock or normal post-launch state, native cover releases cleanly.
  assert.equal(
    shouldReleasePrivacyCover({
      effectiveCover: 'none',
      needsAuthenticationAfterBackground: false,
    }),
    true,
  );
});
