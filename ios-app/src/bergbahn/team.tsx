// Bergbahn, Tab „Team“, wie in der Browser-App: ich selbst mit Dienst oder Pause, Zahlen, alle Kollegen
// (frei, im Einsatz, Pause) nach Entfernung. Darunter Ton, Test-Alarm (nur Test-Code) und Abmelden.

import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Alert, Linking, StyleSheet, Switch, Text, View } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';

import { useAngemeldet, useSitzung } from '@/data/sitzung';
import { abstand, strecke, t } from '@/gast/kern';
import { Druck, Leer } from '@/ui/bausteine';
import { farbe, rund, schrift } from '@/theme';
import { istOffen, useBergbahn, type Mitarbeiter } from './bergbahn';

const ZUSTAND_FARBE = { free: '#16a06a', busy: farbe.sos, break: farbe.text3 } as const;

export function TeamBergbahn() {
  const s = useAngemeldet();
  const { abmelden } = useSitzung();
  const b = useBergbahn();
  if (!b.ich) return <Leer symbol="hourglass" titel="…" />;
  const ich = b.ich;

  const zustand = (m: Mitarbeiter) => {
    const a = b.einsaetze.find((x) => x.staff === m.id && istOffen(x) && x.status !== 'new');
    if (a) return { key: 'busy' as const, a };
    if (b.dienst[m.id] === 'break') return { key: 'break' as const };
    return { key: 'free' as const };
  };
  const zustaende = b.team.map(zustand);
  const n = (k: string) => zustaende.filter((z) => z.key === k).length;
  const meiner = zustand(ich);
  const dienst = b.dienst[ich.id] === 'break' ? 'break' : 'free';
  const von = b.meinePos();
  const andere = b.team
    .filter((m) => m.id !== ich.id)
    .map((m) => ({ m, z: zustand(m), pos: b.teamPos[m.id]?.pos || ([m.lat, m.lng] as [number, number]) }))
    .map((x) => ({ ...x, d: abstand(von, x.pos) }))
    .sort((a, c) => a.d - c.d);

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.ich}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={[styles.avatar, { backgroundColor: farbe.orange, width: 46, height: 46 }]}>
            <Text style={styles.avatarText}>{ich.name[0]}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.name, { color: '#fff' }]}>{`${ich.name} · ${t('map.me')}`}</Text>
            <Text style={[styles.klein, { color: 'rgba(255,255,255,0.65)' }]}>{`${ich.role} · ${ich.station}`}</Text>
          </View>
          <Zustand k={meiner.key} hell />
        </View>
        <View style={styles.segment}>
          {(['free', 'break'] as const).map((v) => {
            const an = dienst === v;
            return (
              <Druck key={v} haptik="auswahl" disabled={meiner.key === 'busy'} onPress={() => !an && b.setDienst(v)}
                style={[styles.segmentKnopf, an && { backgroundColor: '#fff' }, meiner.key === 'busy' && { opacity: 0.5 }]}>
                <SymbolView name={v === 'free' ? 'shield.fill' : 'pause.fill'} size={14} tintColor={an ? farbe.nacht : '#fff'} />
                <Text style={[styles.segmentText, an && { color: farbe.nacht }]}>{t(`ops.duty.${v}`)}</Text>
              </Druck>
            );
          })}
        </View>
        <Text style={[styles.klein, { color: 'rgba(255,255,255,0.7)' }]}>
          {t(meiner.key === 'busy' ? 'ops.team.hintBusy' : dienst === 'break' ? 'ops.team.hintBreak' : 'ops.team.hintFree')}
        </Text>
      </View>

      <View style={styles.summen}>
        {(['free', 'busy', 'break'] as const).map((k) => (
          <View key={k} style={styles.summe}>
            <View style={[styles.summePunkt, { backgroundColor: ZUSTAND_FARBE[k] }]} />
            <Text style={styles.summeZahl}>{n(k)}</Text>
            <Text style={styles.klein}>{t(`ops.team.${k}`)}</Text>
          </View>
        ))}
      </View>

      <Animated.View layout={LinearTransition.springify()} style={styles.liste}>
        {andere.map(({ m, z, pos, d }, i) => (
          <View key={m.id} style={[styles.zeile, i > 0 && styles.trenn]}>
            <Druck
              tief={0.98}
              style={styles.zeileHaupt}
              onPress={() => {
                if (z.key === 'busy' && 'a' in z && z.a) {
                  b.setAuswahl(z.a.id);
                  router.navigate('/leute');
                } else {
                  b.zeige(pos);
                  router.navigate('/karte');
                }
              }}
            >
              <View style={[styles.avatar, { backgroundColor: ZUSTAND_FARBE[z.key] }]}>
                <Text style={styles.avatarText}>{m.name[0]}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{m.name}</Text>
                <Text style={styles.klein} numberOfLines={1}>
                  {z.key === 'busy' && 'a' in z && z.a
                    ? `${z.a.id} · ${t(z.a.status === 'onsite' ? 'ops.state.onsite' : 'ops.state.accepted')} · ${strecke(d)}`
                    : `${m.role} · ${m.station} · ${strecke(d)}`}
                </Text>
              </View>
              <Zustand k={z.key} />
            </Druck>
            <Druck style={styles.anruf} onPress={() => Linking.openURL(`tel:${m.phone.replace(/\s/g, '')}`)} accessibilityLabel={t('ops.team.call', { name: m.name })}>
              <SymbolView name="phone.fill" size={15} tintColor={farbe.gut} />
            </Druck>
          </View>
        ))}
      </Animated.View>

      <View style={styles.einstellungen}>
        <View style={styles.einstellung}>
          <SymbolView name="iphone.radiowaves.left.and.right" size={17} tintColor={farbe.text} />
          <Text style={[styles.name, { flex: 1, fontSize: 15 }]}>{t('ops.sound.off')}</Text>
          <Switch value={b.leise} onValueChange={b.setLeise} trackColor={{ true: farbe.orange }} />
        </View>
        {s.demo ? (
          <Druck style={[styles.einstellung, styles.trenn]} onPress={b.testAlarm}>
            <SymbolView name="light.beacon.max.fill" size={17} tintColor={farbe.sos} />
            <Text style={[styles.name, { flex: 1, fontSize: 15 }]}>{t('ops.test.alarm')}</Text>
            <SymbolView name="chevron.right" size={13} tintColor={farbe.text3} />
          </Druck>
        ) : null}
        <Druck
          style={[styles.einstellung, styles.trenn]}
          onPress={() =>
            Alert.alert(t('logout.title'), t('ops.logout.text'), [
              { text: t('cancel'), style: 'cancel' },
              { text: t('logout.ok'), style: 'destructive', onPress: abmelden },
            ])
          }
        >
          <SymbolView name="rectangle.portrait.and.arrow.right" size={17} tintColor={farbe.sos} />
          <Text style={[styles.name, { flex: 1, fontSize: 15, color: farbe.sos }]}>{t('logout.ok')}</Text>
        </Druck>
      </View>
    </View>
  );
}

function Zustand({ k, hell }: { k: 'free' | 'busy' | 'break'; hell?: boolean }) {
  return (
    <View style={[styles.zustand, { backgroundColor: hell ? 'rgba(255,255,255,0.14)' : `${ZUSTAND_FARBE[k]}1f` }]}>
      <Text style={[styles.zustandText, { color: hell ? '#fff' : ZUSTAND_FARBE[k] }]}>{t(`ops.team.${k}`)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  ich: { backgroundColor: farbe.nacht, borderRadius: rund.l, borderCurve: 'continuous', padding: 16, gap: 14 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontFamily: schrift.titel, fontSize: 17 },
  name: { fontSize: 16, fontWeight: '700', color: farbe.text },
  klein: { fontSize: 14, color: farbe.text2, lineHeight: 19 },
  segment: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.1)' },
  segmentKnopf: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', height: 40, borderRadius: 12 },
  segmentText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  summen: { flexDirection: 'row', gap: 8 },
  summe: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 18, backgroundColor: farbe.karte, gap: 2 },
  summePunkt: { width: 8, height: 8, borderRadius: 4 },
  summeZahl: { fontFamily: schrift.titel, fontSize: 22, color: farbe.text, fontVariant: ['tabular-nums'] },
  liste: { backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', overflow: 'hidden' },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 12 },
  zeileHaupt: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14, paddingVertical: 11 },
  trenn: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: farbe.linie },
  anruf: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(22,180,107,0.12)', alignItems: 'center', justifyContent: 'center' },
  zustand: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  zustandText: { fontSize: 12, fontWeight: '800' },
  einstellungen: { backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', overflow: 'hidden', marginTop: 8 },
  einstellung: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, minHeight: 54 },
});
