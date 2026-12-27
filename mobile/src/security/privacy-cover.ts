import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';

type BackgroundGenerationEvent = { generation: number };

type PrivacyCoverNative = {
  setAuthGateAttached(attached: boolean): void;
  release(): void;
  addListener(
    eventName: 'onDidEnterBackground' | 'onReturnFromBackground',
    listener: (event: BackgroundGenerationEvent) => void,
  ): EventSubscription;
};

const nativeModule = requireOptionalNativeModule<PrivacyCoverNative>('PrivacyCover');

export function hasNativePrivacyCover(): boolean {
  return nativeModule !== null;
}

export function attachPrivacyCoverGate(handlers: {
  onDidEnterBackground: (generation: number) => void;
  onReturnFromBackground: (generation: number) => void;
}): () => void {
  if (!nativeModule) return () => {};
  nativeModule.setAuthGateAttached(true);
  const bgSub = nativeModule.addListener('onDidEnterBackground', ({ generation }) => {
    handlers.onDidEnterBackground(generation);
  });
  const fgSub = nativeModule.addListener('onReturnFromBackground', ({ generation }) => {
    handlers.onReturnFromBackground(generation);
  });
  return () => {
    bgSub.remove();
    fgSub.remove();
    nativeModule.setAuthGateAttached(false);
  };
}

export function releasePrivacyCover(): void {
  nativeModule?.release();
}
