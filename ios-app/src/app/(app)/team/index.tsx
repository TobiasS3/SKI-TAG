// Tab für die Bergbahn (siehe src/bergbahn/team.tsx).

import { Stack } from 'expo-router';
import { ScrollView } from 'react-native';

import { t } from '@/gast/kern';
import { TeamBergbahn } from '@/bergbahn/team';

export default function Tab() {
  return (
    <>
      <Stack.Screen options={{ title: t('ops.tab.team') }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 120 }}>
        <TeamBergbahn />
      </ScrollView>
    </>
  );
}
