// Zweiter Tab, je nach Rolle: Kinder der eigenen Gruppe (Skilehrer), alle Gruppen (Büro), die eigene Gruppe (Gast)
// oder Einsätze (Bergbahn).

import { Stack } from 'expo-router';
import { ScrollView } from 'react-native';

import { EinsaetzeBergbahn } from '@/bergbahn/einsaetze';
import { GruppenBuero } from '@/buero/gruppen';
import { useAngemeldet } from '@/data/sitzung';
import { GruppeGast } from '@/gast/gruppe';
import { t } from '@/gast/kern';
import { KinderSchule } from '@/schule/kinder';

export default function Leute() {
  const s = useAngemeldet();
  const titel = s.role === 'staff' ? t('ops.tab.alarms') : s.role === 'office' ? t('office.tab.groups') : s.role === 'guest' ? t('tab.group') : t('school.tab.kids');
  return (
    <>
      <Stack.Screen options={{ title: titel }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 120 }}>
        {s.role === 'teacher' || s.role === 'private' ? <KinderSchule /> : null}
        {s.role === 'office' ? <GruppenBuero /> : null}
        {s.role === 'guest' ? <GruppeGast /> : null}
        {s.role === 'staff' ? <EinsaetzeBergbahn /> : null}
      </ScrollView>
    </>
  );
}
