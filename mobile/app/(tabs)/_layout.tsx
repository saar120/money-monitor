import { NativeTabs } from 'expo-router/unstable-native-tabs';
import { useAppColors } from '@/theme';
import { t } from '@/localization';

export default function TabsLayout() {
  const colors = useAppColors();

  return (
    <NativeTabs
      minimizeBehavior="onScrollDown"
      tintColor={colors.ink}
      labelStyle={{ color: colors.ink, fontSize: 10, fontWeight: '600' }}
    >
      <NativeTabs.Trigger name="home" accessibilityLabel={t('homeTab1Of4')} testID="tab-home">
        <NativeTabs.Trigger.Icon sf="house" />
        <NativeTabs.Trigger.Label>{t('home')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="activity"
        accessibilityLabel={t('activityTab2Of4')}
        testID="tab-activity"
      >
        <NativeTabs.Trigger.Icon sf="receipt" />
        <NativeTabs.Trigger.Label>{t('activity')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="explore"
        accessibilityLabel={t('exploreTab3Of4')}
        testID="tab-explore"
      >
        <NativeTabs.Trigger.Icon sf="safari" />
        <NativeTabs.Trigger.Label>{t('explore')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="advisor"
        accessibilityLabel={t('advisorTab4Of4')}
        testID="tab-advisor"
      >
        <NativeTabs.Trigger.Icon sf="bubble.left" />
        <NativeTabs.Trigger.Label>{t('advisor')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
