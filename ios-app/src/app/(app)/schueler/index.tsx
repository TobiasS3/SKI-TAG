// Tab fürs Skischul-Büro (siehe src/buero/schueler.tsx).

import { Stack } from 'expo-router';
import { ScrollView } from 'react-native';

import { t } from '@/gast/kern';
import { SchuelerBuero } from '@/buero/schueler';

export default function Tab() {
  return (
    <>
      <Stack.Screen options={{ title: t('office.tab.students') }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 120 }}>
        <SchuelerBuero />
      </ScrollView>
    </>
  );
}
