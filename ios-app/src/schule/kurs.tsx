// Tab „Kurs“, wie in der Browser-App: Abholung mit Countdown, Tagesplan mit „Jetzt“, Nachricht an alle Eltern,
// Anwesenheitsliste (jedes Kind mit Eltern-Telefon und jedem Durchzählen von heute) zum Teilen.

import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { dauer, heuteUm, isoDay, jetzt, t, uhr } from '@/gast/kern';
import { Druck, Leer } from '@/ui/bausteine';
import { farbe, rund, schrift } from '@/theme';
import { useSchule } from './schule';

const ART_SYMBOL: Record<string, SFSymbol> = { meet: 'flag.fill', lift: 'cablecar.fill', ski: 'figure.skiing.downhill', hut: 'cup.and.saucer.fill' };
const SCHNELL = ['fun', 'onTime', 'late', 'gloves'];

export function KursSchule() {
  const sch = useSchule();
  const g = sch.gruppe;
  const [, setUhr] = useState(0);
  const [text, setText] = useState('');
  const [sendet, setSendet] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setUhr((n) => n + 1), 30000);
    return () => clearInterval(id);
  }, []);
  if (!g) return <Leer symbol="hourglass" titel="…" />;

  const nun = jetzt();
  const plan = g.plan || [];
  let aktuell = -1;
  plan.forEach((p, i) => {
    if (heuteUm(p.time) <= nun) aktuell = i;
  });
  const rest = (+heuteUm(g.pickup.time) - +nun) / 1000;
  const bald = rest > 0 && rest < 1800;

  const senden = async (n: string) => {
    if (sendet || !n.trim()) return;
    setSendet(true);
    await sch.nachricht(n.trim());
    setSendet(false);
  };

  const liste = () => {
    const z = sch.zaehlungen;
    const kopf = ['Kind', 'Alter', 'Eltern', 'Telefon', 'Chip', ...z.map((c) => `Gezählt ${uhr(new Date(c.at))}`)];
    const zeilen = sch.kinder.map((k) => [k.name, k.age ?? '', k.parent.name, k.parent.phone, k.chip, ...z.map((c) => (c.missing.includes(k.name) ? 'fehlt' : 'da'))]);
    const csv = [kopf, ...zeilen].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
    Share.share({ title: `skitag-${(sch.gid || '').toLowerCase()}-${isoDay()}.csv`, message: csv }).catch(() => {});
  };

  return (
    <View style={{ gap: 14 }}>
      <Animated.View entering={FadeInDown.springify().damping(18)} style={[styles.abholung, bald && { backgroundColor: '#3a2410' }]}>
        <View style={[styles.abholSymbol, bald && { backgroundColor: '#ff8a00' }]}>
          <SymbolView name="flag.fill" size={18} tintColor="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.abholLabel}>{t('school.pickup.title')}</Text>
          <Text style={styles.abholText}>{`${g.pickup.time} · ${g.pickup.place}`}</Text>
        </View>
        <Text style={[styles.abholRest, bald && { color: '#ffb347' }]}>{rest > 0 ? dauer(rest) : t('school.pickup.now')}</Text>
      </Animated.View>

      <Text style={styles.h}>{t('school.plan')}</Text>
      {plan.length ? (
        <View style={styles.plan}>
          {plan.map((p, i) => {
            const zustand = i < aktuell ? 'vorbei' : i === aktuell ? 'jetzt' : 'kommt';
            const in_ = (+heuteUm(p.time) - +nun) / 1000;
            return (
              <View key={i} style={styles.planZeile}>
                <Text style={[styles.planZeit, zustand === 'vorbei' && { color: farbe.text3 }]}>{p.time}</Text>
                <View style={{ alignItems: 'center', width: 30 }}>
                  {i > 0 ? <View style={[styles.planStrich, { top: -12, height: 12 }, i <= aktuell && { backgroundColor: farbe.orange }]} /> : null}
                  <View style={[styles.planPunkt, zustand === 'jetzt' && { backgroundColor: farbe.orange, transform: [{ scale: 1.12 }] }, zustand === 'vorbei' && { backgroundColor: 'rgba(229,69,13,0.22)' }]}>
                    <SymbolView name={ART_SYMBOL[p.kind] || 'clock.fill'} size={13} tintColor={zustand === 'kommt' ? farbe.text2 : '#fff'} />
                  </View>
                  {i < plan.length - 1 ? <View style={[styles.planStrich, { flex: 1 }, i < aktuell && { backgroundColor: farbe.orange }]} /> : null}
                </View>
                <View style={{ flex: 1, paddingBottom: 14 }}>
                  <Text style={[styles.planText, zustand === 'vorbei' && { color: farbe.text3 }, zustand === 'jetzt' && { fontWeight: '800' }]}>{p.text}</Text>
                  {zustand === 'jetzt' ? <Text style={styles.planJetzt}>{t('school.plan.now')}</Text> : null}
                  {i === aktuell + 1 && in_ > 0 ? <Text style={styles.planIn}>{t('school.plan.in', { time: dauer(in_) })}</Text> : null}
                </View>
              </View>
            );
          })}
        </View>
      ) : (
        <Text style={styles.leise}>{t('school.plan.none')}</Text>
      )}

      <Text style={styles.h}>{t('school.msg.title')}</Text>
      <View style={styles.nachricht}>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <SymbolView name="message.fill" size={16} tintColor={farbe.blau} />
          <Text style={[styles.leise, { flex: 1 }]}>{t('school.msg.lead', { n: sch.kinder.length })}</Text>
        </View>
        <View style={styles.schnell}>
          {SCHNELL.map((q) => (
            <Druck key={q} haptik="auswahl" style={styles.chip} onPress={() => senden(t(`school.msg.${q}`, { time: g.pickup.time, place: g.pickup.place }))}>
              <Text style={styles.chipText}>{t(`school.msg.${q}.short`)}</Text>
            </Druck>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            value={text}
            onChangeText={setText}
            maxLength={160}
            placeholder={t('school.msg.placeholder')}
            placeholderTextColor={farbe.text3}
            style={styles.feld}
            returnKeyType="send"
            onSubmitEditing={() => senden(text).then(() => setText(''))}
          />
          <Druck haptik="mittel" style={styles.senden} disabled={sendet} onPress={() => senden(text).then(() => setText(''))}>
            {sendet ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendenText}>{t('school.msg.send')}</Text>}
          </Druck>
        </View>
      </View>

      <Druck style={styles.liste} onPress={liste}>
        <SymbolView name="square.and.arrow.up" size={17} tintColor={farbe.text} />
        <Text style={styles.listeText}>{t('school.attendance')}</Text>
      </Druck>
      <Text style={styles.leise}>{t('school.attendance.hint')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  abholung: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: rund.l, borderCurve: 'continuous', backgroundColor: farbe.nacht },
  abholSymbol: { width: 40, height: 40, borderRadius: 13, backgroundColor: farbe.orange, alignItems: 'center', justifyContent: 'center' },
  abholLabel: { fontSize: 12, fontWeight: '700', color: 'rgba(255,255,255,0.6)', textTransform: 'uppercase', letterSpacing: 0.4 },
  abholText: { fontSize: 16, fontWeight: '700', color: '#fff' },
  abholRest: { fontFamily: schrift.titel, fontSize: 22, color: '#fff', fontVariant: ['tabular-nums'] },
  h: { fontSize: 13, fontWeight: '700', color: farbe.text3, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 6 },
  plan: { backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', paddingHorizontal: 14, paddingTop: 16, paddingBottom: 4 },
  planZeile: { flexDirection: 'row', gap: 10 },
  planZeit: { width: 46, fontSize: 15, fontWeight: '700', color: farbe.text, fontVariant: ['tabular-nums'], paddingTop: 5 },
  planPunkt: { width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(11,18,38,0.07)', alignItems: 'center', justifyContent: 'center' },
  planStrich: { width: 2.5, backgroundColor: farbe.linie, position: 'relative' },
  planText: { fontSize: 15, color: farbe.text, lineHeight: 20, paddingTop: 4 },
  planJetzt: { fontSize: 12, fontWeight: '800', color: farbe.orange, textTransform: 'uppercase', marginTop: 2 },
  planIn: { fontSize: 13, color: farbe.text2, marginTop: 2 },
  leise: { fontSize: 14, color: farbe.text2, lineHeight: 19 },
  nachricht: { backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', padding: 16, gap: 12 },
  schnell: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(47,109,255,0.10)' },
  chipText: { fontSize: 14, fontWeight: '700', color: farbe.blau },
  feld: { flex: 1, height: 46, borderRadius: 14, backgroundColor: 'rgba(11,18,38,0.06)', paddingHorizontal: 14, fontSize: 16, color: farbe.text },
  senden: { height: 46, paddingHorizontal: 18, borderRadius: 14, backgroundColor: farbe.nacht, alignItems: 'center', justifyContent: 'center', minWidth: 90 },
  sendenText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  liste: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', height: 50, borderRadius: 25, borderWidth: 1.5, borderColor: farbe.linie, backgroundColor: farbe.karte, marginTop: 6 },
  listeText: { fontSize: 15, fontWeight: '700', color: farbe.text },
});
