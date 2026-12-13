// Tab „Mein Tag“ für Gäste (Solo-Fahrt und Alles im Blick).

import { Stack } from 'expo-router';

import { t } from '@/gast/kern';
import { MeinTag } from '@/gast/mein-tag';

export default function TagTab() {
  return (
    <>
      <Stack.Screen options={{ title: t('tab.day') }} />
      <MeinTag />
    </>
  );
}
