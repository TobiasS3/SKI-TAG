// Tab „Gruppe“ für Skilehrer, wie in der Browser-App: Durchzählen auf einen Blick (Kind für Kind abhaken),
// alle anpiepsen, jedes Kind mit Abstand, Akku, Eltern-Telefon, Hinweisen, Anpiepsen, Zeigen, Suche bei der
// Bergbahn und Gruppenwechsel.

import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, Linking, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, LinearTransition, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { strecke, t, uhr } from '@/gast/kern';
import { Druck, Leer } from '@/ui/bausteine';
import { farbe, rund, schattenKarte, schrift } from '@/theme';
import { useSchule, type Kind } from './schule';

const WENIG = 20;

export function KinderSchule() {
  const sch = useSchule();
  if (!sch.gruppe) return <Leer symbol="hourglass" titel="…" />;
  if (!sch.kinder.length) return <Leer symbol="person.2.slash" titel={t('school.kidsN', { n: 0 })} />;
  return (
    <View style={{ gap: 14 }}>
      <Durchzaehlen />
      <View style={{ gap: 10 }}>
        {sch.kinder.map((k) => (
          <KindZeile key={k.chip} k={k} />
        ))}
      </View>
    </View>
  );
}

type Haken = 'ok' | 'fehlt' | null;

function Durchzaehlen() {
  const sch = useSchule();
  const { kinder, live, istWeg, gruppe } = sch;
  const [haken, setHaken] = useState<Record<string, Haken>>({});
  const zaehlt = useRef(false);
  const [laeuft, setLaeuft] = useState(false);
  const da = kinder.filter((k) => live[k.chip] && !istWeg(k.chip)).length;
  const alle = da === kinder.length;
  const radius = gruppe?.radius || 150;
  const letzte = sch.zaehlungen[sch.zaehlungen.length - 1];

  const zaehlen = () => {
    if (zaehlt.current) return;
    zaehlt.current = true;
    setLaeuft(true);
    setHaken({});
    const fehlen: Kind[] = [];
    kinder.forEach((k, i) => {
      setTimeout(() => {
        const d = sch.abstandZu(k.chip);
        const ok = live[k.chip] != null && d != null && d <= radius;
        if (!ok) fehlen.push(k);
        setHaken((h) => ({ ...h, [k.chip]: ok ? 'ok' : 'fehlt' }));
        if (ok) Haptics.selectionAsync().catch(() => {});
        else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      }, 170 * (i + 1));
    });
    setTimeout(() => {
      zaehlt.current = false;
      setLaeuft(false);
      const n = kinder.length - fehlen.length;
      sch.gezaehlt({ at: Date.now(), present: n, total: kinder.length, missing: fehlen.map((k) => k.name) });
      sch.melden(
        fehlen.length
          ? t('school.count.missing', { names: fehlen.map((k) => `${k.name} (${strecke(sch.abstandZu(k.chip) ?? 0)})`).join(', ') })
          : t('school.count.ok', { n }),
        fehlen.length ? 'exclamationmark.triangle.fill' : 'checkmark.circle.fill',
      );
      if (!fehlen.length) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setTimeout(() => setHaken({}), 4000);
    }, 170 * (kinder.length + 2));
  };

  return (
    <View style={[styles.zaehl, !alle && { backgroundColor: '#2a1d0e' }]}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
        <Text style={styles.zaehlGross}>
          {da}
          <Text style={styles.zaehlKlein}>/{kinder.length}</Text>
        </Text>
        <View style={{ flex: 1, paddingBottom: 6 }}>
          <Text style={[styles.zaehlText, !alle && { color: '#ffb347' }]}>
            {alle ? t('school.allHere', { m: radius }) : t('school.someAway', { n: kinder.length - da, m: radius })}
          </Text>
          <Text style={styles.zaehlLetzte}>
            {letzte ? t('school.lastCount', { time: uhr(new Date(letzte.at)), n: letzte.present, total: letzte.total }) : t('school.neverCounted')}
          </Text>
        </View>
      </View>
      <View style={styles.gesichter}>
        {kinder.map((k) => (
          <Gesicht key={k.chip} k={k} haken={haken[k.chip] ?? null} weg={!laeuft && !!live[k.chip] && istWeg(k.chip)} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Druck haptik="mittel" onPress={zaehlen} style={[styles.zaehlKnopf, { backgroundColor: farbe.orange }]}>
          <SymbolView name="checklist" size={17} tintColor="#fff" />
          <Text style={styles.zaehlKnopfText}>{t('school.count')}</Text>
        </Druck>
        <Druck haptik="mittel" onPress={sch.alleSammeln} style={[styles.zaehlKnopf, { backgroundColor: 'rgba(255,255,255,0.14)' }]}>
          <SymbolView name="iphone.radiowaves.left.and.right" size={17} tintColor="#fff" />
          <Text style={styles.zaehlKnopfText}>{t('school.gather')}</Text>
        </Druck>
      </View>
    </View>
  );
}

/** Kleines Gesicht beim Durchzählen: springt beim Abhaken, grün mit Haken oder orange mit Ausrufezeichen */
function Gesicht({ k, haken, weg }: { k: Kind; haken: Haken; weg: boolean }) {
  const s = useSharedValue(1);
  useEffect(() => {
    if (haken) s.value = withSequence(withTiming(1.25, { duration: 110 }), withSpring(1, { damping: 9, stiffness: 260 }));
  }, [haken, s]);
  const stil = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  const rand = haken === 'ok' ? farbe.gut : haken === 'fehlt' || weg ? '#ff8a00' : 'rgba(255,255,255,0.25)';
  return (
    <Animated.View style={[styles.gesicht, { backgroundColor: k.color || farbe.blau, borderColor: rand }, stil]}>
      <Text style={styles.gesichtText}>{k.name[0]}</Text>
      {haken ? (
        <Animated.View entering={FadeIn.duration(120)} style={[styles.hakenPunkt, { backgroundColor: haken === 'ok' ? farbe.gut : '#ff8a00' }]}>
          <SymbolView name={haken === 'ok' ? 'checkmark' : 'exclamationmark'} size={9} tintColor="#fff" weight="black" />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

function KindZeile({ k }: { k: Kind }) {
  const sch = useSchule();
  const p = sch.live[k.chip];
  const weg = !!p && sch.istWeg(k.chip);
  const alarm = sch.alarme.find((a) => a.chip === k.chip);
  const offen = sch.offen === k.chip;
  const d = sch.abstandZu(k.chip);
  const tut = !p ? null
    : alarm ? t(`school.alarm.${alarm.type}.${alarm.status}`)
      : weg ? t('school.kid.away')
        : p.kind === 'lift' ? t('school.kid.lift')
          : (p.speed ?? 0) > 1 ? t('school.kid.skiing') : t('school.kid.standing');
  const rot = alarm?.type === 'sos';
  const akzent = rot ? farbe.sos : alarm || weg ? '#ff8a00' : null;
  const medizinisch = !!k.note && /allerg/i.test(k.note);

  return (
    <Animated.View layout={LinearTransition.springify().damping(20)} style={[styles.kind, akzent && { borderColor: akzent, borderWidth: 2 }]}>
      <Druck tief={0.985} haptik="auswahl" onPress={() => sch.setOffen(offen ? null : k.chip)} style={styles.kindKopf} accessibilityState={{ expanded: offen }}>
        <View style={[styles.avatar, { backgroundColor: k.color || farbe.blau }]}>
          <Text style={styles.avatarText}>{k.name[0]}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={styles.name} numberOfLines={1}>{k.name}</Text>
            {k.age ? <Text style={styles.alter}>{t('school.age', { n: k.age })}</Text> : null}
            {k.note ? <SymbolView name={medizinisch ? 'heart.fill' : 'exclamationmark.circle.fill'} size={14} tintColor={medizinisch ? farbe.sos : '#d56a00'} /> : null}
          </View>
          <Text style={[styles.status, akzent && { color: akzent, fontWeight: '700' }]} numberOfLines={1}>
            {p ? `${strecke(d ?? 0)} · ${tut}` : t('ops.chips.noSignal')}
          </Text>
        </View>
        {p?.battery != null ? (
          <Text style={[styles.akku, p.battery < WENIG && { color: farbe.sos, fontWeight: '800' }]}>{p.battery}%</Text>
        ) : null}
        <SymbolView name="chevron.down" size={13} tintColor={farbe.text3} style={{ transform: [{ rotate: offen ? '180deg' : '0deg' }] }} />
      </Druck>
      {offen ? <KindDetail k={k} /> : null}
    </Animated.View>
  );
}

function KindDetail({ k }: { k: Kind }) {
  const sch = useSchule();
  const p = sch.live[k.chip];
  const medizinisch = !!k.note && /allerg/i.test(k.note);

  const suche = () =>
    Alert.alert(t('school.search.title', { name: k.name }), t('school.search.text'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('school.search.ok'), onPress: () => sch.sucheAnfragen(k) },
    ]);

  const wechseln = () => {
    const ziele = Object.entries(sch.schule?.groups || {}).filter(([id]) => id !== sch.gid);
    if (!ziele.length) return;
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: t('school.move.title', { name: k.name }),
        message: t('school.move.text'),
        options: [...ziele.map(([, g]) => `${g.name} · ${g.teacher}`), t('cancel')],
        cancelButtonIndex: ziele.length,
      },
      (i) => {
        if (i < ziele.length) sch.wechseln(k, ziele[i][0]);
      },
    );
  };

  return (
    <Animated.View entering={FadeInDown.springify().damping(18)} style={styles.detail}>
      {k.note ? (
        <View style={[styles.hinweis, medizinisch && { backgroundColor: 'rgba(255,45,45,0.08)' }]}>
          <SymbolView name={medizinisch ? 'heart.fill' : 'exclamationmark.circle.fill'} size={16} tintColor={medizinisch ? farbe.sos : '#d56a00'} />
          <Text style={[styles.hinweisText, medizinisch && { color: '#b01515' }]}>{k.note}</Text>
        </View>
      ) : null}
      <View style={styles.fakten}>
        <Fakt titel={t('school.level')} wert={k.level || '–'} />
        <Fakt titel={t('ops.fact.where')} wert={sch.wo(p)} />
        <Fakt titel={t('ops.fact.chip')} wert={k.chip} />
      </View>
      <Druck style={styles.eltern} onPress={() => Linking.openURL(`tel:${k.parent.phone.replace(/\s/g, '')}`)}>
        <View style={styles.elternSymbol}>
          <SymbolView name="phone.fill" size={16} tintColor="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.elternName}>{k.parent.name}</Text>
          <Text style={styles.status}>{`${t('school.parent')} · ${k.parent.phone}`}</Text>
        </View>
      </Druck>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Werkzeug symbol="iphone.radiowaves.left.and.right" titel={t('school.beep')} onPress={() => sch.anpiepsen([k])} />
        <Werkzeug
          symbol="scope"
          titel={t('school.show')}
          onPress={() => {
            sch.zeige(k.chip);
            router.navigate('/karte');
          }}
        />
        <Werkzeug symbol="magnifyingglass" titel={t('school.search.btn')} orange onPress={suche} />
      </View>
      {!sch.privat && k.student ? (
        <Druck style={styles.wechsel} onPress={wechseln}>
          <SymbolView name="arrow.left.arrow.right" size={16} tintColor={farbe.blau} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.elternName, { color: farbe.blau }]}>{t('school.move.btn')}</Text>
            <Text style={styles.status}>{t('school.move.hint')}</Text>
          </View>
        </Druck>
      ) : null}
      <Text style={styles.fuss}>{t('school.search.hint')}</Text>
    </Animated.View>
  );
}

function Fakt({ titel, wert }: { titel: string; wert: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={styles.faktTitel}>{titel}</Text>
      <Text style={styles.faktWert} numberOfLines={2}>{wert}</Text>
    </View>
  );
}

function Werkzeug({ symbol, titel, onPress, orange }: { symbol: Parameters<typeof SymbolView>[0]['name']; titel: string; onPress: () => void; orange?: boolean }) {
  return (
    <Druck onPress={onPress} haptik="mittel" style={[styles.werkzeug, orange && { backgroundColor: 'rgba(255,138,0,0.14)' }]}>
      <SymbolView name={symbol} size={18} tintColor={orange ? '#d56a00' : farbe.text} />
      <Text style={[styles.werkzeugText, orange && { color: '#b35900' }]} numberOfLines={2}>{titel}</Text>
    </Druck>
  );
}

const styles = StyleSheet.create({
  zaehl: { backgroundColor: farbe.nacht, borderRadius: rund.l, borderCurve: 'continuous', padding: 18, gap: 16 },
  zaehlGross: { fontFamily: schrift.titel, fontSize: 56, lineHeight: 60, color: '#fff', fontVariant: ['tabular-nums'], letterSpacing: -1 },
  zaehlKlein: { fontSize: 26, color: 'rgba(255,255,255,0.55)' },
  zaehlText: { color: '#7be0a8', fontSize: 15, fontWeight: '700' },
  zaehlLetzte: { color: 'rgba(255,255,255,0.6)', fontSize: 13, marginTop: 2 },
  gesichter: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  gesicht: { width: 38, height: 38, borderRadius: 19, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  gesichtText: { color: '#fff', fontFamily: schrift.titel, fontSize: 16 },
  hakenPunkt: { position: 'absolute', right: -4, bottom: -4, width: 17, height: 17, borderRadius: 9, borderWidth: 2, borderColor: farbe.nacht, alignItems: 'center', justifyContent: 'center' },
  zaehlKnopf: { flex: 1, flexDirection: 'row', gap: 8, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  zaehlKnopfText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  kind: { backgroundColor: farbe.karte, borderRadius: 20, borderCurve: 'continuous', borderWidth: 0, borderColor: 'transparent', overflow: 'hidden', ...schattenKarte, shadowOpacity: 0.06 },
  kindKopf: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 66 },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontFamily: schrift.titel, fontSize: 18 },
  name: { fontSize: 17, fontWeight: '700', color: farbe.text, flexShrink: 1 },
  alter: { fontSize: 13, color: farbe.text3, fontWeight: '600' },
  status: { fontSize: 14, color: farbe.text2, marginTop: 1 },
  akku: { fontSize: 14, color: farbe.text3, fontVariant: ['tabular-nums'], fontWeight: '600' },
  detail: { paddingHorizontal: 14, paddingBottom: 14, gap: 12 },
  hinweis: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: 14, backgroundColor: 'rgba(255,138,0,0.10)' },
  hinweisText: { flex: 1, fontSize: 15, lineHeight: 20, color: '#7a4300', fontWeight: '600' },
  fakten: { flexDirection: 'row', gap: 10 },
  faktTitel: { fontSize: 11, fontWeight: '700', color: farbe.text3, textTransform: 'uppercase', letterSpacing: 0.3 },
  faktWert: { fontSize: 14, color: farbe.text, fontWeight: '600' },
  eltern: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: 'rgba(22,180,107,0.10)' },
  elternSymbol: { width: 36, height: 36, borderRadius: 18, backgroundColor: farbe.gut, alignItems: 'center', justifyContent: 'center' },
  elternName: { fontSize: 16, fontWeight: '700', color: farbe.text },
  werkzeug: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 11, paddingHorizontal: 4, borderRadius: 16, backgroundColor: 'rgba(11,18,38,0.06)' },
  werkzeugText: { fontSize: 12.5, fontWeight: '700', color: farbe.text, textAlign: 'center' },
  wechsel: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, borderWidth: 1.5, borderColor: 'rgba(47,109,255,0.25)' },
  fuss: { fontSize: 13, color: farbe.text3, lineHeight: 18 },
});
