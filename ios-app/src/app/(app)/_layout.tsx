// Echte iOS-Tableiste (UITabBar, auf iOS 26 im Glas-Look). Welche Tabs es gibt, hängt an der Rolle.

import { NativeTabs } from 'expo-router/native-tabs';

import { useAngemeldet } from '@/data/sitzung';
import { MODUS_TABS, useGast } from '@/gast/gast';
import { t } from '@/gast/kern';
import { farbe } from '@/theme';

export default function Tabs() {
  const s = useAngemeldet();
  const gast = useGast();
  const gastTabs = gast.aktiv ? MODUS_TABS[gast.modus] : [];
  const skischule = s.role === 'teacher' || s.role === 'private';
  const leute =
    s.role === 'staff' ? 'Einsätze' : s.role === 'office' ? 'Gruppen' : s.role === 'guest' ? 'Gruppe' : 'Kinder';
  const leuteSymbol = s.role === 'staff' ? 'bell.badge' : s.role === 'office' ? 'square.grid.2x2' : 'person.2';

  return (
    <NativeTabs tintColor={farbe.orange} minimizeBehavior="onScrollDown">
      <NativeTabs.Trigger name="karte">
        <NativeTabs.Trigger.Icon sf={{ default: 'map', selected: 'map.fill' }} />
        <NativeTabs.Trigger.Label>Karte</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="tag" hidden={!gastTabs.includes('day')}>
        <NativeTabs.Trigger.Icon sf={{ default: 'chart.line.uptrend.xyaxis', selected: 'chart.line.uptrend.xyaxis' }} />
        <NativeTabs.Trigger.Label>{gast.aktiv ? t('tab.day') : 'Mein Tag'}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="leute" hidden={gast.aktiv && !gastTabs.includes('group')}>
        <NativeTabs.Trigger.Icon sf={{ default: leuteSymbol, selected: `${leuteSymbol}.fill` as never }} />
        <NativeTabs.Trigger.Label>{leute}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="route" hidden={!skischule && !gast.aktiv}>
        <NativeTabs.Trigger.Icon sf={{ default: 'point.topleft.down.to.point.bottomright.curvepath', selected: 'point.topleft.down.to.point.bottomright.curvepath.fill' }} />
        <NativeTabs.Trigger.Label>{gast.aktiv ? t('tab.route') : 'Route'}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="konto">
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} />
        <NativeTabs.Trigger.Label>Konto</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
