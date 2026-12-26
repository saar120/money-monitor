import 'react-native-gesture-handler';
import * as ScreenCapture from 'expo-screen-capture';
import * as SecureStore from 'expo-secure-store';
import {
  DarkTheme,
  DefaultTheme,
  SplashScreen,
  Stack,
  ThemeProvider,
  useGlobalSearchParams,
  usePathname,
} from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Settings, useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AuthGate, useMarkFirstScreenReady } from '@/security/AuthGate';
import { selectFixtureScenario } from '@/fixture-selection';
import { SubscriptionsProvider } from '@/subscriptions/SubscriptionsProvider';
import { MoneyDataProvider } from '@/MoneyData';
import { SavedViewStrip } from '@/SavedViewStrip';
import { isRootTabIndexPath, LAST_ROOT_TAB_KEY, rootTabFromPath } from '@/navigation-state';
import { useAppColors } from '@/theme';
import { LanguageProvider, t, useLanguage } from '@/localization';

// Keep the launch canvas up until AuthGate either shows the lock card or the first screen lays out.
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <LanguageProvider>
      <AppLayout />
    </LanguageProvider>
  );
}

function AppLayout() {
  const colors = useAppColors();
  const { language } = useLanguage();
  const baseNavigationTheme = useColorScheme() === 'dark' ? DarkTheme : DefaultTheme;
  const params = useGlobalSearchParams<{ fixture?: string; auth?: string }>();
  const previewLocked =
    (__DEV__ && params.auth === 'preview') || Settings.get('MM_AUTH_PREVIEW') === 'locked';
  selectFixtureScenario(__DEV__ ? params.fixture : undefined);
  const sheet = {
    headerShown: false,
    presentation: 'formSheet' as const,
    sheetAllowedDetents: [0.5, 1],
    sheetInitialDetentIndex: 1,
    sheetGrabberVisible: true,
    sheetCornerRadius: 40,
    contentStyle: { backgroundColor: colors.raised },
  };

  // Never `fullScreenModal`: iOS then takes the app below out of the window, and with it the
  // privacy lock, so the page stays readable while locked.
  const fullScreen = {
    headerShown: false,
    presentation: 'transparentModal' as const,
    animation: 'slide_from_bottom' as const,
  };

  useEffect(() => {
    void ScreenCapture.enableAppSwitcherProtectionAsync(1);
    return () => {
      void ScreenCapture.disableAppSwitcherProtectionAsync();
    };
  }, []);

  return (
    <GestureHandlerRootView
      style={{
        flex: 1,
        backgroundColor: colors.background,
        direction: language === 'he' ? 'rtl' : 'ltr',
      }}
    >
      <StatusBar style="auto" />
      <ThemeProvider
        value={{
          ...baseNavigationTheme,
          colors: {
            ...baseNavigationTheme.colors,
            background: colors.background,
            border: colors.separator,
            card: colors.background,
            notification: colors.danger,
            primary: colors.ink,
            text: colors.text,
          },
        }}
      >
        <AuthGate previewLocked={previewLocked}>
          <MoneyDataProvider>
            <SubscriptionsProvider>
              <NavigationPersistence />
              <Stack
                screenOptions={{
                  contentStyle: { backgroundColor: colors.background },
                  headerBackButtonDisplayMode: 'minimal',
                  headerStyle: { backgroundColor: colors.background },
                  title: '',
                  headerTintColor: colors.ink,
                  headerShadowVisible: false,
                }}
              >
                <Stack.Screen name="index" options={{ headerShown: false }} />
                {/* The launch redirect replaces index with the tabs; without this they slide in sideways. */}
                <Stack.Screen name="(tabs)" options={{ animation: 'none', headerShown: false }} />
                <Stack.Screen name="scanner" options={fullScreen} />
                <Stack.Screen name="foundation" options={{ headerShown: false }} />
                <Stack.Screen name="review" options={fullScreen} />
                <Stack.Screen name="category/[name]" options={{ headerShown: false }} />
                <Stack.Screen name="merchant/[name]" options={{ headerShown: false }} />
                <Stack.Screen name="monthly-activity" options={{ title: t('transactions') }} />
                <Stack.Screen name="transaction/[id]" options={sheet} />
                <Stack.Screen name="subscription" options={sheet} />
                <Stack.Screen name="net-worth" options={{ headerShown: false }} />
                <Stack.Screen name="budgets" options={{ headerShown: false }} />
                <Stack.Screen name="settings" options={{ headerShown: false }} />
                <Stack.Screen name="accounts-attention" options={{ headerShown: false }} />
              </Stack>
              {/* After the stack: it floats over the pages without moving them. */}
              <SavedViewStrip />
            </SubscriptionsProvider>
          </MoneyDataProvider>
        </AuthGate>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

function NavigationPersistence() {
  const pathname = usePathname();
  const markFirstScreenReady = useMarkFirstScreenReady();

  useEffect(() => {
    const tab = rootTabFromPath(pathname);
    if (tab) void SecureStore.setItemAsync(LAST_ROOT_TAB_KEY, tab).catch(() => undefined);
  }, [pathname]);

  // Deep-linked or unmatched routes never pass through a root tab screen; release the cover once painted.
  useEffect(() => {
    if (!pathname || pathname === '/' || isRootTabIndexPath(pathname)) return;
    const frame = requestAnimationFrame(markFirstScreenReady);
    return () => cancelAnimationFrame(frame);
  }, [markFirstScreenReady, pathname]);

  return null;
}
