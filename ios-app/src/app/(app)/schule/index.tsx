// Tab für Skilehrer und Privatlehrer (siehe src/schule/skischule.tsx).

import { Stack } from 'expo-router';
import { ScrollView } from 'react-native';

import { t } from '@/gast/kern';
import { useSchule } from '@/schule/schule';
import { SkischuleTab } from '@/schule/skischule';

export default function Tab() {
  const sch = useSchule();
  return (
    <>
      <Stack.Screen options={{ title: t(sch.privat ? 'school.tab.loan' : 'school.tab.school') }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 120 }}>
        <SkischuleTab />
      </ScrollView>
    </>
  );
}
