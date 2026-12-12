// Chip-Menü (oben rechts auf der Karte): Chip und Akku, Zugang bis Mitternacht, Ansicht wechseln,
// Sprache, Tracking starten oder Tag beenden, Abmelden. Wie das Menü der Browser-App.

import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAngemeldet, useSitzung } from '@/data/sitzung';
import { MODI, MODUS_FARBE, MODUS_SYMBOL, useGast } from '@/gast/gast';
import { Aufnahme } from '@/gast/karte-gast';
import { getLang, heuteUm, jetzt, setLang, t, zahl } from '@/gast/kern';
import { Druck } from '@/ui/bausteine';
import { farbe, rund, schrift } from '@/theme';

export default function ChipMenue() {
  const s = useAngemeldet();
  const { abmelden } = useSitzung();
  const g = useGast();
  const akku = g.ich?.battery;
  const links = Math.max(0, (+heuteUm('24:00') - +jetzt()) / 60000);
  const lang = getLang();

  const tagKnopf = () => {
    if (g.tag.status === 'done') return null;
    if (g.tag.status !== 'running') {
      return (
        <Druck haptik="mittel" onPress={() => { g.tagStarten(); router.back(); }} style={[styles.tag, { backgroundColor: farbe.orange }]}>
          <View style={styles.tagSymbol}>
            <SymbolView name="play.fill" size={16} tintColor={farbe.orange} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.zeileTitel, { color: '#fff' }]}>{t('menu.dayStart')}</Text>
            <Text style={[styles.leise, { color: 'rgba(255,255,255,0.85)' }]}>{t('menu.dayStartSub')}</Text>
          </View>
          <SymbolView name="chevron.right" size={14} tintColor="#fff" />
        </Druck>
      );
    }
    const seit = g.tag.startedAt ? new Date(g.tag.startedAt).toTimeString().slice(0, 5) : '–';
    return (
      <View style={[styles.tag, { backgroundColor: farbe.nacht }]}>
        <Aufnahme groesse={10} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.zeileTitel, { color: '#fff' }]}>{t('day.started')}</Text>
          <Text style={[styles.leise, { color: 'rgba(255,255,255,0.75)' }]}>{t('menu.dayRunning', { time: seit, km: zahl(g.tag.km, 1) })}</Text>
        </View>
        <Druck
          onPress={() =>
            Alert.alert(t('day.stop.title'), t('day.stop.short'), [
              { text: t('day.stop.keep'), style: 'cancel' },
              { text: t('day.stop'), style: 'destructive', onPress: () => { g.tagBeenden(); router.back(); } },
            ])
          }
          style={styles.stopp}
        >
          <SymbolView name="stop.fill" size={12} tintColor={farbe.nacht} />
          <Text style={styles.stoppText}>{t('day.stop')}</Text>
        </Druck>
      </View>
    );
  };

  return (
    <ScrollView style={{ backgroundColor: farbe.flaeche }} contentContainerStyle={{ padding: 16, paddingTop: 22, gap: 12, paddingBottom: 40 }}>
      <Text style={styles.titel}>{t('top.menuTitle')}</Text>

      <View style={[styles.karte, styles.chip]}>
        <View style={styles.chipBild}>
          <View style={styles.chipSos} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.chipId}>{s.chip}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={styles.live} />
            <Text style={styles.leise}>{t('chip.connected')}</Text>
          </View>
        </View>
        {akku != null ? (
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Text style={styles.akkuZahl}>{akku} %</Text>
            <View style={styles.akkuBalken}>
              <View style={{ width: `${akku}%`, height: '100%', borderRadius: 3, backgroundColor: akku <= 20 ? farbe.sos : farbe.gut }} />
            </View>
          </View>
        ) : null}
      </View>

      <View style={[styles.karte, styles.zeile]}>
        <SymbolView name="clock" size={20} tintColor={farbe.text2} />
        <View style={{ flex: 1 }}>
          <Text style={styles.zeileTitel}>{t('top.accessFor', { name: s.name })}</Text>
          <Text style={styles.leise}>{t('top.accessLeft', { h: Math.floor(links / 60), m: String(Math.floor(links % 60)).padStart(2, '0') })}</Text>
        </View>
      </View>

      <Text style={styles.abschnitt}>{t('mode.menuTitle')}</Text>
      <View style={[styles.karte, { padding: 6, gap: 2 }]}>
        {MODI.map((m) => {
          const an = g.modus === m;
          return (
            <Druck
              key={m}
              haptik="auswahl"
              onPress={() => {
                if (an) return;
                g.setModus(m);
                g.melden(`${t('mode.switched')}: ${t(`mode.${m}`)}`, MODUS_SYMBOL[m]);
                setTimeout(() => router.back(), 260);
              }}
              style={[styles.modus, an && { backgroundColor: farbe.flaeche }]}
            >
              <View style={[styles.modusSymbol, { backgroundColor: MODUS_FARBE[m] }]}>
                <SymbolView name={MODUS_SYMBOL[m]} size={18} tintColor="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.zeileTitel}>{t(`mode.${m}`)}</Text>
                <Text style={styles.leise}>{t(`mode.${m}.short`)}</Text>
              </View>
              {an ? <SymbolView name="checkmark" size={16} tintColor={farbe.orange} weight="bold" /> : null}
            </Druck>
          );
        })}
      </View>

      <Text style={styles.abschnitt}>{t('top.language')}</Text>
      <View style={styles.seg}>
        {(['de', 'en'] as const).map((c) => (
          <Druck key={c} haptik="auswahl" onPress={() => lang !== c && setLang(c)} style={[styles.segKnopf, lang === c && styles.segAn]}>
            <Text style={[styles.segText, lang === c && { color: farbe.text }]}>{c === 'de' ? 'Deutsch' : 'English'}</Text>
          </Druck>
        ))}
      </View>

      {tagKnopf()}

      <Druck
        onPress={() =>
          Alert.alert(t('logout.title'), t('logout.text'), [
            { text: t('cancel'), style: 'cancel' },
            { text: t('logout.ok'), style: 'destructive', onPress: () => { router.back(); abmelden(); } },
          ])
        }
        style={[styles.karte, styles.zeile]}
      >
        <SymbolView name="rectangle.portrait.and.arrow.right" size={18} tintColor={farbe.sos} />
        <Text style={[styles.zeileTitel, { color: farbe.sos }]}>{t('top.logout')}</Text>
      </Druck>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  titel: { fontFamily: schrift.titel, fontSize: 28, color: farbe.text, letterSpacing: -0.4 },
  karte: { backgroundColor: farbe.karte, borderRadius: rund.l, padding: 14 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  chipBild: { width: 46, height: 46, borderRadius: 15, backgroundColor: '#1a2340', alignItems: 'center', justifyContent: 'center' },
  chipSos: { width: 20, height: 20, borderRadius: 10, backgroundColor: farbe.sos },
  chipId: { fontSize: 17, fontWeight: '800', color: farbe.text, fontVariant: ['tabular-nums'] },
  live: { width: 7, height: 7, borderRadius: 4, backgroundColor: farbe.gut },
  akkuZahl: { fontSize: 17, fontWeight: '800', color: farbe.text, fontVariant: ['tabular-nums'] },
  akkuBalken: { width: 56, height: 6, borderRadius: 3, backgroundColor: farbe.linie, overflow: 'hidden' },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  zeileTitel: { fontSize: 16, fontWeight: '700', color: farbe.text },
  leise: { fontSize: 13, color: farbe.text3 },
  abschnitt: { fontSize: 13, fontWeight: '700', color: farbe.text2, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 6, marginLeft: 4 },
  modus: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 18 },
  modusSymbol: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  seg: { flexDirection: 'row', backgroundColor: 'rgba(11,18,38,0.07)', borderRadius: 14, padding: 3 },
  segKnopf: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 38, borderRadius: 11 },
  segAn: { backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  segText: { fontSize: 15, fontWeight: '700', color: farbe.text3 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: rund.l, padding: 14, marginTop: 6 },
  tagSymbol: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  stopp: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', borderRadius: 16, paddingHorizontal: 12, height: 36 },
  stoppText: { fontSize: 14, fontWeight: '800', color: farbe.nacht },
});
