// Vollbild „Neuer Notruf für Sie“, wie in der Browser-App: Ort, wer den Chip trägt, Entfernung, Höhe, Akku,
// 60-Sekunden-Ring zum Annehmen, sonst geht der Alarm an den Nächsten. Statt Sirene vibriert das iPhone im Takt.

import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, ZoomIn, useAnimatedProps, useSharedValue, withTiming, Easing } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { abstand, getLang, himmelsrichtung, ortBei, richtung, strecke, t, uhr, zahl } from '@/gast/kern';
import { Druck } from '@/ui/bausteine';
import { farbe, schrift } from '@/theme';
import { useBergbahn, type Einsatz } from './bergbahn';

const ANGEBOT_S = 60;
const R = 46;
const UMFANG = 2 * Math.PI * R;
const AnimCircle = Animated.createAnimatedComponent(Circle);

export function Eingang() {
  const b = useBergbahn();
  const erledigt = useRef(new Set<string>());
  const [aktuell, setAktuell] = useState<Einsatz | null>(null);

  useEffect(() => {
    if (!b.ich) return;
    const a = b.einsaetze.find((x) => x.status === 'new' && x.staff === b.ich!.id && !erledigt.current.has(`${x.id}:${x.offeredAt}`));
    if (aktuell && (!a || a.id !== aktuell.id)) setAktuell(null);
    if (a && !aktuell) {
      setAktuell(a);
      b.zeige(a.pos);
    }
  }, [b.einsaetze]); // eslint-disable-line react-hooks/exhaustive-deps

  const antwort = (annehmen: boolean) => {
    const a = aktuell;
    if (!a) return;
    erledigt.current.add(`${a.id}:${a.offeredAt}`);
    setAktuell(null);
    if (annehmen) b.annehmen(a);
    else b.weitergeben(a);
  };

  return (
    <Modal visible={!!aktuell} animationType="fade" transparent statusBarTranslucent onRequestClose={() => {}}>
      {aktuell ? <Karte a={aktuell} antwort={antwort} /> : null}
    </Modal>
  );
}

function Karte({ a, antwort }: { a: Einsatz; antwort: (annehmen: boolean) => void }) {
  const b = useBergbahn();
  const insets = useSafeAreaInsets();
  const [rest, setRest] = useState(ANGEBOT_S);
  const fortschritt = useSharedValue(0);
  const suche = a.type === 'search';
  const c = suche ? '#ff8a00' : farbe.sos;

  useEffect(() => {
    fortschritt.value = withTiming(1, { duration: ANGEBOT_S * 1000, easing: Easing.linear });
    const start = Date.now();
    const id = setInterval(() => setRest(Math.max(0, Math.ceil(ANGEBOT_S - (Date.now() - start) / 1000))), 250);
    return () => clearInterval(id);
  }, [fortschritt]);

  // Im Takt vibrieren, solange niemand antwortet (statt der Sirene im Browser)
  useEffect(() => {
    if (b.leise) return;
    const summen = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    summen();
    const id = setInterval(summen, 1500);
    return () => clearInterval(id);
  }, [b.leise]);

  const ring = useAnimatedProps(() => ({ strokeDashoffset: UMFANG * fortschritt.value }));
  const von = b.meinePos();
  const d = abstand(von, a.pos);
  const ri = himmelsrichtung(richtung(von, a.pos), getLang());
  const min = Math.ceil((120 + d / 5.5) / 60);
  const ort = ortBei(a.pos);
  const info = b.chipInfo(a.chip);
  const person = suche ? t('ops.person.search', { name: a.name || '', by: a.by || '' })
    : info ? t(`ops.person.${info.kind}`, { rental: info.rental, point: info.point, since: info.since })
      : a.source === 'app' ? t('ops.person.app') : t('ops.person.unknown');

  return (
    <View style={[styles.grund, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
      <Animated.View entering={ZoomIn.springify().damping(16)} style={styles.karte}>
        <View style={styles.zeile}>
          <View style={[styles.marke, { backgroundColor: c }]}>
            <View style={styles.markePunkt} />
            <Text style={styles.markeText}>{t(suche ? 'ops.inc.searchKicker' : 'ops.inc.kicker')}</Text>
          </View>
          <Druck onPress={() => b.setLeise(!b.leise)} style={styles.leise} accessibilityLabel={t(b.leise ? 'ops.sound.on' : 'ops.sound.off')}>
            <SymbolView name={b.leise ? 'speaker.slash.fill' : 'iphone.radiowaves.left.and.right'} size={17} tintColor="#fff" />
          </Druck>
        </View>
        <Text style={styles.id}>{`${a.id} · ${uhr(new Date(a.at))}`}</Text>
        <Text style={styles.titel}>{b.wo(a.pos)}</Text>
        <Text style={styles.person}>{person}</Text>
        <View style={styles.fakten}>
          <Fakt wert={strecke(d)} text={t('ops.inc.away', { dir: ri })} />
          <Fakt wert={`~${min}`} text={t('ops.inc.minutes')} />
          <Fakt wert={ort ? zahl(ort.ele) : '–'} text={t('ops.inc.ele')} />
          <Fakt wert={a.battery != null ? `${a.battery}%` : '–'} text={t('ops.fact.battery')} />
        </View>
        <View style={styles.uhr}>
          <View style={{ width: 92, height: 92, alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={92} height={92} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
              <Circle cx={50} cy={50} r={R} stroke="rgba(255,255,255,0.15)" strokeWidth={7} fill="none" />
              <AnimCircle cx={50} cy={50} r={R} stroke={rest < 15 ? '#ffcf5a' : '#fff'} strokeWidth={7} fill="none" strokeLinecap="round"
                strokeDasharray={UMFANG} animatedProps={ring} transform="rotate(-90 50 50)" />
            </Svg>
            <Text style={styles.zahl}>{rest}</Text>
          </View>
          <Text style={styles.uhrText}>{t('ops.inc.timer')}</Text>
        </View>
        <Animated.View entering={FadeIn.delay(250)} style={{ gap: 10 }}>
          <Druck haptik="mittel" onPress={() => antwort(true)} style={[styles.knopf, { backgroundColor: '#fff' }]}>
            <SymbolView name="checkmark" size={20} tintColor={c} weight="bold" />
            <Text style={[styles.knopfText, { color: c }]}>{t('ops.accept')}</Text>
          </Druck>
          <Druck onPress={() => antwort(false)} style={[styles.knopf, { backgroundColor: 'rgba(255,255,255,0.14)' }]}>
            <SymbolView name="arrowshape.turn.up.right.fill" size={18} tintColor="#fff" />
            <Text style={[styles.knopfText, { color: '#fff' }]}>{t('ops.pass')}</Text>
          </Druck>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

function Fakt({ wert, text }: { wert: string; text: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <Text style={styles.faktWert}>{wert}</Text>
      <Text style={styles.faktText} numberOfLines={2}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grund: { flex: 1, backgroundColor: 'rgba(5,8,15,0.82)', paddingHorizontal: 14, justifyContent: 'center' },
  karte: { backgroundColor: '#1a0b0d', borderRadius: 32, borderCurve: 'continuous', padding: 20, gap: 12, borderWidth: 1, borderColor: 'rgba(255,45,45,0.35)' },
  zeile: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  marke: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 30, borderRadius: 15 },
  markePunkt: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff' },
  markeText: { color: '#fff', fontWeight: '800', fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.5 },
  leise: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  id: { color: 'rgba(255,255,255,0.55)', fontSize: 13, fontVariant: ['tabular-nums'] },
  titel: { fontFamily: schrift.titel, fontSize: 30, lineHeight: 34, color: '#fff' },
  person: { color: 'rgba(255,255,255,0.8)', fontSize: 15, lineHeight: 20 },
  fakten: { flexDirection: 'row', paddingVertical: 12, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.06)' },
  faktWert: { fontFamily: schrift.titel, fontSize: 20, color: '#fff', fontVariant: ['tabular-nums'] },
  faktText: { fontSize: 11, color: 'rgba(255,255,255,0.6)', textAlign: 'center' },
  uhr: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 4 },
  zahl: { fontFamily: schrift.titel, fontSize: 28, color: '#fff', fontVariant: ['tabular-nums'] },
  uhrText: { flex: 1, color: 'rgba(255,255,255,0.75)', fontSize: 14, lineHeight: 19 },
  knopf: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', height: 58, borderRadius: 29 },
  knopfText: { fontSize: 18, fontWeight: '800' },
});
