// Tab „Chips“: Bestand fürs Skischul-Büro, alle Miet-Chips am Berg für die Bergbahn.

import { Stack } from 'expo-router';
import { ScrollView } from 'react-native';

import { ChipsBergbahn } from '@/bergbahn/chips';
import { ChipsBuero } from '@/buero/chips';
import { useAngemeldet } from '@/data/sitzung';
import { t } from '@/gast/kern';

export default function Tab() {
  const s = useAngemeldet();
  return (
    <>
      <Stack.Screen options={{ title: t(s.role === 'staff' ? 'ops.tab.chips' : 'office.tab.chips') }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 120 }}>
        {s.role === 'staff' ? <ChipsBergbahn /> : <ChipsBuero />}
      </ScrollView>
    </>
  );
}
