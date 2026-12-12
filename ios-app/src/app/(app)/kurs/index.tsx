// Tab für Skilehrer und Privatlehrer (siehe src/schule/kurs.tsx).

import { Stack } from 'expo-router';
import { ScrollView } from 'react-native';

import { t } from '@/gast/kern';
import { useSchule } from '@/schule/schule';
import { KursSchule } from '@/schule/kurs';

export default function Tab() {
  const sch = useSchule();
  return (
    <>
      <Stack.Screen options={{ title: t('school.tab.course') }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 120 }}>
        <KursSchule />
      </ScrollView>
    </>
  );
}
