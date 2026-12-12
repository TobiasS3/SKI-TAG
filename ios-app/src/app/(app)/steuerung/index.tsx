// Tab für die Bergbahn (siehe src/bergbahn/steuerung.tsx).

import { Stack } from 'expo-router';
import { ScrollView } from 'react-native';

import { t } from '@/gast/kern';
import { SteuerungBergbahn } from '@/bergbahn/steuerung';

export default function Tab() {
  return (
    <>
      <Stack.Screen options={{ title: t('ops.tab.lifts') }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 120 }}>
        <SteuerungBergbahn />
      </ScrollView>
    </>
  );
}
