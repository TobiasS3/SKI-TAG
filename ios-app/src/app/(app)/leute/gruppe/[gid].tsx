// Büro: eine Gruppe im Detail (kommt mit der nativen Schiebe-Animation, Wischen vom Rand führt zurück).

import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView } from 'react-native';

import { useLive } from '@/data/live';
import { KinderListe } from '@/ui/kinder';

export default function GruppeDetail() {
  const { gid } = useLocalSearchParams<{ gid: string }>();
  const { schule } = useLive();
  return (
    <>
      <Stack.Screen options={{ title: schule?.groups[gid]?.name || 'Gruppe', headerLargeTitle: false }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingBottom: 120 }}>
        <KinderListe gid={gid} />
      </ScrollView>
    </>
  );
}
