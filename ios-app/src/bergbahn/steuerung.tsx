// Bergbahn, Tab „Lifte“, wie in der Browser-App: Wind oben, Zahlen (läuft, Wind-Stopp, zu), jeder Lift nach
// Gebiet mit drei Knöpfen. „Zu“ fragt nach dem Grund. Gäste sehen das sofort, ihre Routen weichen aus.

import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';

import { api, isRunning, jetzt, liftList, liftState, pistennetz, t } from '@/gast/kern';
import { Druck, Leer } from '@/ui/bausteine';
import { farbe, rund, schrift } from '@/theme';
import { useBergbahn } from './bergbahn';

const TYP_REIHE = ['cable_car', 'gondola', 'mixed_lift', 'chair_lift', 't-bar', 'j-bar', 'platter', 'rope_tow', 'magic_carpet'];
const GRUENDE = ['wind', 'snow', 'revision'];
const BOEEN_WARNUNG = 50;
const MODUS_FARBE = { open: farbe.gut, hold: '#ff8a00', closed: farbe.text } as const;

export function SteuerungBergbahn() {
  const b = useBergbahn();
  const [status, setStatus] = useState<any>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const [suche, setSuche] = useState('');
  const [frage, setFrage] = useState<string | null>(null);

  const lifte = useMemo(() => {
    if (!b.bereit) return [];
    return liftList(pistennetz()).sort((a, c) => TYP_REIHE.indexOf(a.lift.type) - TYP_REIHE.indexOf(c.lift.type) || a.lift.name.localeCompare(c.lift.name, 'de'));
  }, [b.bereit]);

  const laden = useCallback(() => {
    api.getLiftStatus().then(setStatus).catch(() => setStatus(null));
  }, []);
  useEffect(laden, [laden]);

  if (!b.bereit || !status) return <Leer symbol="hourglass" titel={status === null && b.bereit ? t('ops.lifts.none') : '…'} />;
  const nun = jetzt();
  const zustaende = lifte.map((x) => liftState(status, x.lift.name, nun));
  const laufen = zustaende.filter(isRunning).length;
  const halt = zustaende.filter((s) => s.state === 'hold').length;
  const zu = zustaende.filter((s) => s.state === 'closed').length;
  const w = b.wind;
  const q = suche.trim().toLowerCase();
  const gebiete: string[] = pistennetz().areas;

  const setzen = async (name: string, modus: 'open' | 'hold' | 'closed', grund?: string) => {
    setFrage(null);
    await api.setLiftStatus(name, modus === 'open' ? null : { status: modus, reason: grund || 'wind' });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    b.melden(t(`ops.lifts.toast.${modus}`, { name }), modus === 'open' ? 'checkmark' : modus === 'hold' ? 'wind' : 'xmark');
    laden();
  };

  return (
    <View style={{ gap: 12 }}>
      {w ? (
        <View style={[styles.wind, w.gusts >= BOEEN_WARNUNG && { backgroundColor: 'rgba(255,138,0,0.14)' }]}>
          <SymbolView name="wind" size={22} tintColor={w.gusts >= BOEEN_WARNUNG ? '#d56a00' : farbe.blau} />
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{t('ops.wind.line', { speed: w.speed, gusts: w.gusts, dir: w.dir })}</Text>
            <Text style={styles.klein}>{t(w.gusts >= BOEEN_WARNUNG ? 'ops.wind.warn' : 'ops.wind.ok')}</Text>
          </View>
        </View>
      ) : null}
      <View style={styles.zahlen}>
        <Zahl n={laufen} text={t('ops.lifts.running')} farbeZahl={farbe.gut} />
        <Zahl n={halt} text={t('ops.lifts.hold')} farbeZahl={halt ? '#d56a00' : farbe.text} />
        <Zahl n={zu} text={t('ops.lifts.closed')} farbeZahl={farbe.text} />
      </View>
      <Text style={styles.klein}>{t('ops.lifts.hint')}</Text>
      <View style={styles.suche}>
        <SymbolView name="magnifyingglass" size={16} tintColor={farbe.text3} />
        <TextInput value={suche} onChangeText={setSuche} placeholder={t('ops.lifts.filter')} placeholderTextColor={farbe.text3} style={styles.sucheFeld} clearButtonMode="while-editing" autoCorrect={false} />
      </View>
      {gebiete.map((gebiet, gi) => {
        const zeilen = lifte.filter((x) => x.area === gi && (!q || x.lift.name.toLowerCase().includes(q)));
        if (!zeilen.length) return null;
        return (
          <View key={gebiet} style={{ gap: 8 }}>
            <Text style={styles.h}>{gebiet}</Text>
            <Animated.View layout={LinearTransition.springify()} style={styles.liste}>
              {zeilen.map((x, i) => {
                const s = liftState(status, x.lift.name, nun);
                const modus = s.state === 'hold' ? 'hold' : s.state === 'closed' ? 'closed' : 'open';
                const vonMir = status.lifts?.[x.lift.name]?.by === 'staff';
                const zeile = s.state === 'hold' ? t(`lifts.reason.${s.reason || 'wind'}`)
                  : s.state === 'closed' ? `${t('lifts.state.closed')}${s.reason ? ` · ${t(`lifts.reason.${s.reason}`)}` : ''}`
                    : `${t(isRunning(s) ? 'lifts.state.open' : s.state === 'later' ? 'ops.lifts.notYet' : 'lifts.state.done')} · ${s.open}–${s.close}`;
                return (
                  <View key={x.lift.name} style={[styles.zeile, i > 0 && styles.trenn]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <View style={[styles.punkt, { backgroundColor: MODUS_FARBE[modus] }]} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.name} numberOfLines={1}>{x.lift.name}</Text>
                        <Text style={styles.klein} numberOfLines={1}>
                          {zeile}
                          {vonMir ? <Text style={{ fontStyle: 'italic' }}>{` · ${t('ops.lifts.byYou')}`}</Text> : null}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.segment}>
                      {(['open', 'hold', 'closed'] as const).map((m) => {
                        const an = modus === m;
                        return (
                          <Druck key={m} haptik="auswahl" style={[styles.segmentKnopf, an && { backgroundColor: MODUS_FARBE[m] }]}
                            onPress={() => (m === 'closed' && modus !== 'closed' ? setFrage(x.lift.name) : !an && setzen(x.lift.name, m))}>
                            <Text style={[styles.segmentText, an && { color: '#fff' }]}>{t(`ops.lifts.set.${m}`)}</Text>
                          </Druck>
                        );
                      })}
                    </View>
                    {frage === x.lift.name ? (
                      <Animated.View entering={FadeInDown.springify().damping(18)} style={styles.gruende}>
                        <Text style={styles.klein}>{t('ops.lifts.why')}</Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                          {GRUENDE.map((g) => (
                            <Druck key={g} style={styles.grund} onPress={() => setzen(x.lift.name, 'closed', g)}>
                              <Text style={styles.grundText}>{t(`lifts.reason.${g}`)}</Text>
                            </Druck>
                          ))}
                          <Druck style={[styles.grund, { backgroundColor: 'transparent' }]} onPress={() => setFrage(null)}>
                            <Text style={[styles.grundText, { color: farbe.text2 }]}>{t('cancel')}</Text>
                          </Druck>
                        </View>
                      </Animated.View>
                    ) : null}
                  </View>
                );
              })}
            </Animated.View>
          </View>
        );
      })}
    </View>
  );
}

function Zahl({ n, text, farbeZahl }: { n: number; text: string; farbeZahl: string }) {
  return (
    <View style={styles.zahlBox}>
      <Text style={[styles.zahl, { color: farbeZahl }]}>{n}</Text>
      <Text style={styles.zahlText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wind: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: rund.l, borderCurve: 'continuous', backgroundColor: 'rgba(47,109,255,0.08)' },
  name: { fontSize: 15, fontWeight: '700', color: farbe.text },
  klein: { fontSize: 13.5, color: farbe.text2, lineHeight: 18 },
  zahlen: { flexDirection: 'row', gap: 8 },
  zahlBox: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 18, backgroundColor: farbe.karte },
  zahl: { fontFamily: schrift.titel, fontSize: 24, fontVariant: ['tabular-nums'] },
  zahlText: { fontSize: 12, fontWeight: '700', color: farbe.text2 },
  suche: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, borderRadius: 14, paddingHorizontal: 12, backgroundColor: farbe.karte },
  sucheFeld: { flex: 1, fontSize: 16, color: farbe.text },
  h: { fontSize: 13, fontWeight: '700', color: farbe.text3, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 6 },
  liste: { backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', overflow: 'hidden' },
  zeile: { padding: 12, gap: 10 },
  trenn: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: farbe.linie },
  punkt: { width: 10, height: 10, borderRadius: 5 },
  segment: { flexDirection: 'row', gap: 4, padding: 3, borderRadius: 14, backgroundColor: farbe.flaeche },
  segmentKnopf: { flex: 1, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  segmentText: { fontSize: 13.5, fontWeight: '700', color: farbe.text2 },
  gruende: { gap: 8 },
  grund: { paddingHorizontal: 14, height: 36, borderRadius: 18, justifyContent: 'center', backgroundColor: 'rgba(11,18,38,0.07)' },
  grundText: { fontSize: 14, fontWeight: '700', color: farbe.text },
});
