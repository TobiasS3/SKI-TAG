// Gruppe für Gäste, wie in der Browser-App: Treffpunkt mit Ankunftszeiten, Mitglieder mit „Hinfahren“
// und „Vibrieren“, ganze Gruppe rufen, Freund per 4-stelligem Code dazuholen.

import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';

import { zeigeAufKarte } from '@/data/fokus';
import { usePunkte } from '@/data/punkte';
import { useAngemeldet } from '@/data/sitzung';
import { Druck, Leer, Punkt } from '@/ui/bausteine';
import { farbe, rund, schrift } from '@/theme';
import { useGast } from './gast';
import { abstand, api, dauer, getLang, heuteUm, himmelsrichtung, jetzt, richtung, strecke, t, type Pos } from './kern';
import { naechsterKnoten, route, treffpunktAlsOrt, useRoute } from './route';

type Mitglied = { chip: string; name: string; color?: string; kid?: boolean };

export function GruppeGast() {
  const s = useAngemeldet();
  const g = useGast();
  const { punkte } = usePunkte();
  const [, setUhr] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setUhr((n) => n + 1), 15000);
    return () => clearInterval(id);
  }, []);

  if (!g.gruppe) return <Leer symbol="person.2" titel={t('tab.group')} text={t('group.none')} />;
  const mitglieder = g.gruppe.members as Mitglied[];
  const posVon = (m: Mitglied): Pos | null => {
    if (m.chip === s.chip) return g.ich ? [g.ich.lat, g.ich.lng] : null;
    const p = punkte.find((x) => x.chip === m.chip);
    return p ? [p.lat, p.lng] : null;
  };
  const andere = mitglieder.filter((m) => m.chip !== s.chip);

  return (
    <View style={{ gap: 14 }}>
      <View>
        <Text style={styles.titel}>{g.gruppe.name || t('tab.group')}</Text>
        <Text style={styles.klein}>{t('group.lead', { n: mitglieder.length })}</Text>
      </View>
      <TreffpunktKarte mitglieder={mitglieder} posVon={posVon} />
      <View style={styles.liste}>
        {mitglieder.map((m, i) => (
          <MitgliedZeile key={m.chip} m={m} ich={m.chip === s.chip} pos={posVon(m)} erste={i === 0} />
        ))}
      </View>
      {andere.length ? (
        <View style={{ gap: 6 }}>
          <Druck haptik="mittel" onPress={() => rufen(andere, g.gruppe?.name, s.group, g.melden)} style={styles.rufen}>
            <SymbolView name="iphone.radiowaves.left.and.right" size={18} tintColor={farbe.text} />
            <Text style={styles.rufenText}>{t('group.signalAll')}</Text>
          </Druck>
          <Text style={[styles.klein, { textAlign: 'center' }]}>{t('group.signalExplain')}</Text>
        </View>
      ) : null}
      <FreundDazu />
    </View>
  );
}

/** Vibrieren lassen, mit Rückfrage wie im Browser */
function rufen(ziele: Mitglied[], _gruppe: string | undefined, gid: string | null | undefined, melden: (text: string, icon?: string) => void) {
  const alle = ziele.length > 1;
  Alert.alert(alle ? t('group.signalAll.title') : t('group.signal.title', { name: ziele[0].name }), t('group.signal.text'), [
    { text: t('cancel'), style: 'cancel' },
    {
      text: t('group.signal.ok'),
      onPress: async () => {
        await Promise.all(ziele.map((m) => api.signalGroup(gid, m.chip)));
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        melden(alle ? t('group.signalAll.sent') : t('group.signal.sent', { name: ziele[0].name }), 'iphone.radiowaves.left.and.right');
      },
    },
  ]);
}

function MitgliedZeile({ m, ich, pos, erste }: { m: Mitglied; ich: boolean; pos: Pos | null; erste: boolean }) {
  const s = useAngemeldet();
  const g = useGast();
  const r = useRoute();
  const meine: Pos | null = g.ich ? [g.ich.lat, g.ich.lng] : null;
  const wo = !pos ? t('group.noSignal')
    : ich || !meine ? null
    : `${strecke(abstand(meine, pos))} ${himmelsrichtung(richtung(meine, pos), getLang())}`;
  const hinfahren = () => {
    if (!pos) return;
    r.setZiel({ type: 'person', name: m.name, pos, node: naechsterKnoten(pos), member: m });
    router.navigate('/route');
  };
  return (
    <View style={[styles.reihe, !erste && styles.trenn]}>
      <Druck
        haptik="auswahl"
        tief={0.98}
        style={styles.wer}
        onPress={() => {
          zeigeAufKarte(m.chip);
          router.navigate('/karte');
        }}
      >
        <Punkt name={m.name} color={m.color} groesse={42} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>{ich ? t('group.you') : m.name}</Text>
          {wo ? <Text style={styles.klein} numberOfLines={1}>{wo}</Text> : null}
        </View>
      </Druck>
      {!ich && pos ? (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Druck onPress={hinfahren} style={styles.mini} accessibilityLabel={t('group.routeTo')}>
            <SymbolView name="arrow.triangle.turn.up.right.diamond.fill" size={17} tintColor={farbe.blau} />
          </Druck>
          <Druck onPress={() => rufen([m], undefined, s.group, g.melden)} style={[styles.mini, { backgroundColor: 'rgba(255,184,0,0.18)' }]} accessibilityLabel={t('group.signal')}>
            <SymbolView name="iphone.radiowaves.left.and.right" size={17} tintColor="#9a6a00" />
          </Druck>
        </View>
      ) : null}
    </View>
  );
}

function TreffpunktKarte({ mitglieder, posVon }: { mitglieder: Mitglied[]; posVon: (m: Mitglied) => Pos | null }) {
  const s = useAngemeldet();
  const g = useGast();
  const r = useRoute();
  const m = r.treffpunkt;
  const erinnert = useRef('');

  const ankunft = useMemo(() => {
    if (!m || m.node == null) return [];
    return mitglieder.map((x) => {
      const pos = posVon(x);
      if (!pos) return { m: x, eta: null as number | null };
      if (abstand(pos, m.pos) < 60) return { m: x, eta: 0 };
      try {
        const e = route(pos, m.node!, 'fast');
        return { m: x, eta: e.unreachable ? null : Math.round(e.time) };
      } catch {
        return { m: x, eta: null };
      }
    });
  }, [m, mitglieder, posVon, g.ich?.time]); // eslint-disable-line react-hooks/exhaustive-deps

  const zeitBis = m?.time ? (+heuteUm(m.time) - +jetzt()) / 1000 : null;
  const meine = ankunft.find((x) => x.m.chip === s.chip);
  useEffect(() => {
    if (!m || zeitBis == null || !meine?.eta) return;
    const k = `${m.name}${m.time}`;
    if (erinnert.current !== k && zeitBis - meine.eta < 120 && zeitBis > 0) {
      erinnert.current = k;
      g.melden(t('meet.leaveNow', { name: m.name, eta: dauer(meine.eta) }), 'flag.fill');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    }
  }, [m, zeitBis, meine?.eta, g]);

  if (!m) {
    return (
      <Druck tief={0.98} style={styles.leer} onPress={() => router.push('/suche')}>
        <View style={styles.flagge}>
          <SymbolView name="flag.fill" size={18} tintColor="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{t('meet.emptyTitle')}</Text>
          <Text style={styles.klein}>{t('meet.hint')}</Text>
        </View>
        <SymbolView name="chevron.right" size={14} tintColor={farbe.text3} />
      </Druck>
    );
  }

  return (
    <Animated.View entering={FadeInDown.springify().damping(18)} layout={LinearTransition.springify()} style={styles.treff}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={styles.flagge}>
          <SymbolView name="flag.fill" size={18} tintColor="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.treffLabel}>{t('meet.title')}</Text>
          <Text style={styles.treffName} numberOfLines={2}>{m.name}</Text>
        </View>
        {m.time ? (
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.treffZeit}>{m.time}</Text>
            <Text style={styles.treffKlein}>{zeitBis != null && zeitBis > 0 ? t('meet.in', { time: dauer(zeitBis) }) : t('meet.now')}</Text>
          </View>
        ) : null}
      </View>
      <View style={{ gap: 8 }}>
        {ankunft.map(({ m: x, eta }) => {
          let zustand: 'ok' | 'tight' | 'late' | null = null;
          if (eta != null && eta > 0 && zeitBis != null) zustand = eta <= zeitBis ? 'ok' : eta <= zeitBis + 300 ? 'tight' : 'late';
          const zf = zustand === 'ok' ? '#7be0a8' : zustand === 'tight' ? '#ffcf5a' : zustand === 'late' ? '#ff8a8a' : 'rgba(255,255,255,0.6)';
          return (
            <View key={x.chip} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Punkt name={x.name} color={x.color} groesse={26} />
              <Text style={styles.treffWer} numberOfLines={1}>{x.chip === s.chip ? t('group.you') : x.name}</Text>
              <Text style={styles.treffEta}>
                {eta === 0 ? t('meet.there') : eta == null ? '–' : t('meet.eta', { time: dauer(eta) })}
              </Text>
              {zustand ? <Text style={[styles.zustand, { color: zf }]}>{t(`meet.state.${zustand}`)}</Text> : null}
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Druck
          haptik="mittel"
          style={[styles.treffKnopf, { backgroundColor: farbe.orange }]}
          onPress={() => {
            r.setZiel(treffpunktAlsOrt(m, g.skimap));
            router.navigate('/route');
          }}
        >
          <SymbolView name="arrow.triangle.turn.up.right.diamond.fill" size={16} tintColor="#fff" />
          <Text style={styles.treffKnopfText}>{t('meet.route')}</Text>
        </Druck>
        <Druck style={[styles.treffKnopf, { backgroundColor: 'rgba(255,255,255,0.14)' }]} onPress={() => r.setTreffpunkt(null)}>
          <SymbolView name="xmark" size={14} tintColor="#fff" />
          <Text style={styles.treffKnopfText}>{t('meet.clear')}</Text>
        </Druck>
      </View>
    </Animated.View>
  );
}

function FreundDazu() {
  const s = useAngemeldet();
  const g = useGast();
  const [meinCode, setMeinCode] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [fehler, setFehler] = useState('');
  const [laedt, setLaedt] = useState(false);

  useEffect(() => {
    api.getFriendCode(s.chip).then((c: string) => setMeinCode(c)).catch(() => {});
  }, [s.chip]);

  const senden = async () => {
    setFehler('');
    if (!/^\d{4}$/.test(code)) {
      setFehler(t('friend.error.format'));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      return;
    }
    setLaedt(true);
    const res = await api.addFriend(s.group, code, g.gruppe?.members || []).catch(() => ({ ok: false, error: 'unknown' }));
    setLaedt(false);
    if (!res.ok) {
      setFehler(t(`friend.error.${res.error}`));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      return;
    }
    setCode('');
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    g.melden(t('friend.added', { name: res.member.name }), 'person.badge.plus');
    g.gruppeNeu();
  };

  return (
    <View style={styles.freund}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={[styles.flagge, { backgroundColor: farbe.blau }]}>
          <SymbolView name="person.badge.plus" size={18} tintColor="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{t('friend.add')}</Text>
          <Text style={styles.klein}>{t('friend.lead')}</Text>
        </View>
      </View>
      <Text style={styles.feldLabel}>{t('friend.code')}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput
          value={code}
          onChangeText={(v) => {
            setCode(v.replace(/\D/g, '').slice(0, 4));
            setFehler('');
          }}
          keyboardType="number-pad"
          maxLength={4}
          placeholder="0000"
          placeholderTextColor={farbe.text3}
          style={styles.feld}
          returnKeyType="done"
          onSubmitEditing={senden}
          accessibilityLabel={t('friend.code')}
        />
        <Druck haptik="mittel" onPress={senden} disabled={laedt} style={styles.dazu}>
          {laedt ? <ActivityIndicator color="#fff" /> : <Text style={styles.dazuText}>{t('friend.send')}</Text>}
        </Druck>
      </View>
      {fehler ? <Text style={styles.fehler}>{fehler}</Text> : null}
      {meinCode ? (
        <View style={styles.meiner}>
          <View style={{ flex: 1 }}>
            <Text style={styles.feldLabel}>{t('friend.mine')}</Text>
            <Text style={styles.klein}>{t('friend.mineHint')}</Text>
          </View>
          <Text style={styles.meinCode}>{meinCode}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  titel: { fontFamily: schrift.titel, fontSize: 28, color: farbe.text, letterSpacing: -0.4 },
  klein: { color: farbe.text2, fontSize: 14, lineHeight: 19 },
  liste: { backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', overflow: 'hidden' },
  reihe: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10, minHeight: 66 },
  trenn: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: farbe.linie },
  wer: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 17, fontWeight: '600', color: farbe.text },
  mini: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(47,109,255,0.12)' },
  rufen: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', height: 52, borderRadius: 26, backgroundColor: '#ffc93c' },
  rufenText: { fontSize: 16, fontWeight: '700', color: farbe.text },
  leer: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: rund.l, borderCurve: 'continuous', borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(255,91,34,0.45)', backgroundColor: 'rgba(255,91,34,0.05)' },
  flagge: { width: 40, height: 40, borderRadius: 13, backgroundColor: farbe.orange, alignItems: 'center', justifyContent: 'center' },
  treff: { gap: 16, padding: 18, borderRadius: rund.l, borderCurve: 'continuous', backgroundColor: farbe.nacht },
  treffLabel: { fontSize: 12, fontWeight: '700', color: 'rgba(255,255,255,0.6)', textTransform: 'uppercase', letterSpacing: 0.4 },
  treffName: { fontFamily: schrift.titel, fontSize: 21, color: '#fff' },
  treffZeit: { fontFamily: schrift.titel, fontSize: 26, color: '#fff', fontVariant: ['tabular-nums'] },
  treffKlein: { fontSize: 13, color: 'rgba(255,255,255,0.65)' },
  treffWer: { flex: 1, fontSize: 15, fontWeight: '600', color: '#fff' },
  treffEta: { fontSize: 14, color: 'rgba(255,255,255,0.75)', fontVariant: ['tabular-nums'] },
  zustand: { fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.3 },
  treffKnopf: { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', height: 44, borderRadius: 22 },
  treffKnopfText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  freund: { gap: 10, padding: 16, borderRadius: rund.l, borderCurve: 'continuous', backgroundColor: farbe.karte },
  feldLabel: { fontSize: 13, fontWeight: '700', color: farbe.text2, marginTop: 4 },
  feld: { flex: 1, height: 52, borderRadius: 14, backgroundColor: 'rgba(11,18,38,0.06)', paddingHorizontal: 16, fontSize: 24, letterSpacing: 8, fontWeight: '700', color: farbe.text, fontVariant: ['tabular-nums'] },
  dazu: { height: 52, paddingHorizontal: 20, borderRadius: 14, backgroundColor: farbe.nacht, alignItems: 'center', justifyContent: 'center', minWidth: 110 },
  dazuText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  fehler: { color: farbe.sos, fontSize: 14, fontWeight: '600' },
  meiner: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: farbe.linie },
  meinCode: { fontFamily: schrift.titel, fontSize: 30, letterSpacing: 4, color: farbe.text, fontVariant: ['tabular-nums'] },
});
