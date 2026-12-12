import { Redirect } from 'expo-router';

import { useSitzung } from '@/data/sitzung';
import { useGast } from '@/gast/gast';

export default function Start() {
  const { sitzung } = useSitzung();
  const gast = useGast();
  if (!sitzung) return <Redirect href="/login" />;
  if (gast.aktiv && gast.phase === 'wahl') return <Redirect href="/modus" />;
  if (gast.aktiv && gast.phase === 'chip') return <Redirect href="/chip" />;
  return <Redirect href="/karte" />;
}
