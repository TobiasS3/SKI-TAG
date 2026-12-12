// Tab fürs Skischul-Büro (siehe src/buero/chips.tsx).

import { Stack } from 'expo-router';
import { ScrollView } from 'react-native';

import { t } from '@/gast/kern';
import { ChipsBuero } from '@/buero/chips';

export default function Tab() {
  return (
    <>
      <Stack.Screen options={{ title: t('office.tab.chips') }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 120 }}>
        <ChipsBuero />
      </ScrollView>
    </>
  );
}
