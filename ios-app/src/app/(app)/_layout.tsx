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
    s.role === 'staff' ? t('ops.tab.alarms') : s.role === 'office' ? t('office.tab.groups') : s.role === 'guest' ? t('tab.group') : t('school.tab.kids');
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
      <NativeTabs.Trigger name="schueler" hidden={s.role !== 'office'}>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.text.rectangle', selected: 'person.text.rectangle.fill' }} />
        <NativeTabs.Trigger.Label>{t('office.tab.students')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="team" hidden={s.role !== 'staff'}>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.3', selected: 'person.3.fill' }} />
        <NativeTabs.Trigger.Label>{t('ops.tab.team')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="steuerung" hidden={s.role !== 'staff'}>
        <NativeTabs.Trigger.Icon sf={{ default: 'cablecar', selected: 'cablecar.fill' }} />
        <NativeTabs.Trigger.Label>{t('ops.tab.lifts')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="chips" hidden={s.role !== 'office' && s.role !== 'staff'}>
        <NativeTabs.Trigger.Icon sf={s.role === 'staff' ? { default: 'dot.radiowaves.left.and.right', selected: 'dot.radiowaves.left.and.right' } : { default: 'battery.75', selected: 'battery.100' }} />
        <NativeTabs.Trigger.Label>{t(s.role === 'staff' ? 'ops.tab.chips' : 'office.tab.chips')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="kurs" hidden={!skischule}>
        <NativeTabs.Trigger.Icon sf={{ default: 'clock', selected: 'clock.fill' }} />
        <NativeTabs.Trigger.Label>{t('school.tab.course')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="route" hidden={!skischule && !gast.aktiv}>
        <NativeTabs.Trigger.Icon sf={{ default: 'point.topleft.down.to.point.bottomright.curvepath', selected: 'point.topleft.down.to.point.bottomright.curvepath.fill' }} />
        <NativeTabs.Trigger.Label>{gast.aktiv ? t('tab.route') : 'Route'}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="schule" hidden={!skischule}>
        <NativeTabs.Trigger.Icon sf={s.role === 'private' ? { default: 'battery.75', selected: 'battery.100' } : { default: 'graduationcap', selected: 'graduationcap.fill' }} />
        <NativeTabs.Trigger.Label>{t(s.role === 'private' ? 'school.tab.loan' : 'school.tab.school')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="konto" hidden={skischule || s.role === 'staff'}>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} />
        <NativeTabs.Trigger.Label>Konto</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
