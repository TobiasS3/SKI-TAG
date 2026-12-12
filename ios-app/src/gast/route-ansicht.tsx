// Tab „Route“ für Gäste: „Wohin möchten Sie?“ mit den direkten Zielen und Erlebnissen, dann die Route
// mit Fahrzeit, Streifen aus Pisten und Liften, Einstellung, Schildern zum Folgen und „Route starten“.

import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeInRight, LinearTransition } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';

import { useAngemeldet } from '@/data/sitzung';
import { Druck } from '@/ui/bausteine';
import { farbe, rund, schattenKarte, schrift } from '@/theme';
import { useGast } from './gast';
import { config, dauer, heuteUm, isRunning, jetzt, liftState, strecke, t, uhr } from './kern';
import { pisteName } from './mein-tag';
import { ROUTEN_MODI, useRoute, type Ergebnis, type Ort, type Schritt } from './route';
import { destinations } from '../kern/gast/search.js';

export const DIFF_FARBE: Record<string, string> = { easy: '#1f66d1', intermediate: '#d7263d', advanced: '#15191e', expert: '#15191e', freeride: '#f08a24' };
const ZIEL_SYMBOL: Record<string, SFSymbol> = {
  home: 'house.fill', arrowDown: 'arrow.down', flag: 'flag.checkered', gondola: 'cablecar.fill',
};
const ERLEBNIS_FARBE: Record<string, [string, string]> = {
  streif: ['#0b1226', '#ff5b22'], starthaus: ['#1a2a5a', '#d7263d'], flying: ['#2f6dff', '#7fb0ff'],
  panorama: ['#16b46b', '#2f6dff'], horn: ['#5b78b8', '#0b1226'],
};

export function RouteGast() {
  const r = useRoute();
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingBottom: 140, gap: 14 }}>
      {r.laeuft && r.ziel && r.ergebnis ? <Laeuft /> : r.ziel ? <Ziel /> : <Wohin />}
    </ScrollView>
  );
}

function Wohin() {
  const s = useAngemeldet();
  const g = useGast();
  const r = useRoute();
  const rental = (s as any).rental || (config.fakeData ? 'Hahnenkammbahn' : null);
  const pos = g.ich ? ([g.ich.lat, g.ich.lng] as [number, number]) : null;
  // Fahrzeiten alle 20 s oder nach 100 m neu (macht destinations() selbst)
  const liste: any[] = useMemo(
    () => (g.skimap ? destinations({ getPos: () => pos, rental }) : []),
    [g.skimap, pos && Math.round(pos[0] * 1000), pos && Math.round(pos[1] * 1000)], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const haupt = liste.filter((d) => d.primary);
  const spass = liste.filter((d) => !d.primary);

  return (
    <>
      <Text style={styles.titel}>{t('route.title')}</Text>
      {!haupt.some((d) => d.id === 'start') ? <TagHinweis /> : null}
      {haupt.length ? (
        <View style={styles.liste}>
          {haupt.map((d, i) => (
            <Druck key={d.id} tief={0.98} haptik="auswahl" disabled={d.inValley} onPress={() => d.item && r.setZiel(d.item)} style={[styles.ziel, i > 0 && styles.trenn]}>
              <View style={[styles.zielSymbol, { backgroundColor: d.id === 'start' ? farbe.orange : farbe.blau }]}>
                <SymbolView name={ZIEL_SYMBOL[d.icon] || 'mappin'} size={18} tintColor="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.zielName}>{t(`dest.${d.id}`)}</Text>
                <Text style={styles.leise} numberOfLines={1}>{d.lead || d.sub}</Text>
              </View>
              {d.inValley ? (
                <SymbolView name="checkmark" size={16} tintColor={farbe.gut} />
              ) : d.eta != null ? (
                <Text style={styles.eta}>{dauer(d.eta)}</Text>
              ) : (
                <SymbolView name="chevron.right" size={14} tintColor={farbe.text3} />
              )}
            </Druck>
          ))}
        </View>
      ) : null}
      {spass.length ? <Text style={styles.abschnitt}>{t('route.highlights')}</Text> : null}
      <View style={styles.kacheln}>
        {spass.map((d, i) => (
          <Animated.View key={d.id} entering={FadeInDown.delay(i * 50).springify().damping(18)} style={styles.kachelHuelle}>
            <Druck tief={0.97} haptik="auswahl" onPress={() => r.setZiel(d.item)} style={styles.kachel}>
              <LinearGradient colors={ERLEBNIS_FARBE[d.id] || ['#1a2a5a', '#2f6dff']} style={StyleSheet.absoluteFill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} />
              <SymbolView name={ZIEL_SYMBOL[d.icon] || 'mountain.2.fill'} size={30} tintColor="rgba(255,255,255,0.9)" />
              <View style={{ flex: 1 }} />
              <Text style={styles.kachelName}>{t(`dest.${d.id}`)}</Text>
              <Text style={styles.kachelSub} numberOfLines={2}>{d.lead || d.sub}</Text>
              {d.eta != null ? (
                <View style={styles.kachelEta}>
                  <SymbolView name="point.topleft.down.to.point.bottomright.curvepath" size={11} tintColor={farbe.text} />
                  <Text style={styles.kachelEtaText}>{dauer(d.eta)}</Text>
                </View>
              ) : d.otherArea ? (
                <View style={styles.kachelEta}>
                  <SymbolView name="mountain.2.fill" size={11} tintColor={farbe.text} />
                  <Text style={styles.kachelEtaText}>{t('route.ownArea')}</Text>
                </View>
              ) : null}
            </Druck>
          </Animated.View>
        ))}
      </View>
      <Druck tief={0.98} onPress={() => router.push('/suche')} style={[styles.karte, styles.suche]}>
        <SymbolView name="magnifyingglass" size={18} tintColor={farbe.text2} />
        <View style={{ flex: 1 }}>
          <Text style={styles.zielName}>{t('route.searchBtn')}</Text>
          <Text style={styles.leise}>{t('route.searchSub')}</Text>
        </View>
        <SymbolView name="chevron.right" size={14} tintColor={farbe.text3} />
      </Druck>
    </>
  );
}

/** Vor dem Start des Tages: warum „Zurück zum Start“ fehlt, und gleich der Knopf dazu */
function TagHinweis() {
  const g = useGast();
  if (g.tag.status === 'done') return null;
  const idle = g.tag.status === 'idle';
  return (
    <View style={[styles.karte, styles.hinweis]}>
      <View style={[styles.zielSymbol, { backgroundColor: idle ? farbe.orange : farbe.gut }]}>
        <SymbolView name={idle ? 'play.fill' : 'house.fill'} size={16} tintColor="#fff" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.zielName}>{t(idle ? 'route.dayFirst' : 'route.atStart')}</Text>
        <Text style={styles.leise}>{t(idle ? 'route.dayFirstText' : 'route.atStartText')}</Text>
      </View>
      {idle ? (
        <Druck haptik="mittel" onPress={g.tagStarten} style={styles.klein}>
          <Text style={styles.kleinText}>{t('day.start')}</Text>
        </Druck>
      ) : null}
    </View>
  );
}

function Ziel() {
  const g = useGast();
  const r = useRoute();
  const z = r.ziel!;
  const e = r.ergebnis;
  const ok = !!e && !e.unreachable && e.steps.length > 0;
  return (
    <Animated.View key={`${z.name}-${r.neu}`} entering={FadeInRight.springify().damping(20)} style={{ gap: 14 }}>
      <Druck onPress={() => r.setZiel(null)} style={styles.zurueck} haptik="auswahl">
        <SymbolView name="chevron.left" size={15} tintColor={farbe.orange} weight="semibold" />
        <Text style={styles.zurueckText}>{t('route.back')}</Text>
      </Druck>
      <Text style={styles.titel}>{z.name}</Text>
      {ok ? <Held e={e!} /> : null}
      {ok ? (
        <Druck haptik="mittel" onPress={() => { r.starten(); router.navigate('/karte'); }} style={styles.start}>
          <SymbolView name="location.north.line.fill" size={18} tintColor="#fff" />
          <Text style={styles.startText}>{t('route.start')}</Text>
        </Druck>
      ) : null}
      {z.viaEdges ? (
        <Text style={styles.leise}>{t('route.streifModes')}</Text>
      ) : e?.unreachable ? null : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {ROUTEN_MODI.map((m) => (
            <Druck key={m} haptik="auswahl" onPress={() => m !== r.modus && r.setModus(m)} style={[styles.chip, m === r.modus && styles.chipAn]}>
              {m === 'easyOnly' ? <View style={[styles.punkt, { backgroundColor: DIFF_FARBE.easy }]} /> : null}
              {m === 'avoidBlack' || m === 'preferBlack' ? <View style={[styles.punkt, { backgroundColor: DIFF_FARBE.advanced, borderColor: '#fff', borderWidth: m === r.modus ? 1 : 0 }]} /> : null}
              <Text style={[styles.chipText, m === r.modus && { color: '#fff' }]}>{t(`route.mode.${m}`)}</Text>
            </Druck>
          ))}
        </ScrollView>
      )}
      {e?.unreachable ? (
        <View style={[styles.karte, { flexDirection: 'row', gap: 12 }]}>
          <SymbolView name="bus.fill" size={22} tintColor={farbe.blau} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.zielName}>{t('route.otherAreaTitle')}</Text>
            <Text style={styles.leise}>{t('route.otherArea', { area: e.area || '' })}</Text>
          </View>
        </View>
      ) : !g.ich ? (
        <Text style={styles.leise}>{t('group.waitingSignal')}</Text>
      ) : !ok ? (
        <Text style={[styles.warn]}>{t('route.none')}</Text>
      ) : (
        <Warnungen e={e!} />
      )}
      {ok ? (
        <>
          <Text style={styles.abschnitt}>{t('route.follow')}</Text>
          {g.liftStatus ? (
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <SymbolView name="checkmark" size={12} tintColor={farbe.gut} />
              <Text style={styles.leise}>{t('route.statusIncluded')}</Text>
            </View>
          ) : null}
          <Schritte e={e!} ziel={z} />
        </>
      ) : null}
    </Animated.View>
  );
}

function Laeuft() {
  const r = useRoute();
  return (
    <Animated.View entering={FadeIn} style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={styles.liveDot} />
        <Text style={styles.live}>{t('route.running')}</Text>
      </View>
      <Text style={styles.titel}>{r.ziel!.name}</Text>
      <Text style={styles.abschnitt}>{t('route.follow')}</Text>
      <Schritte e={r.ergebnis!} ziel={r.ziel!} aktuell={r.laeuft!.cur} />
      <Druck onPress={() => r.beenden()} style={[styles.karte, { flexDirection: 'row', gap: 8, justifyContent: 'center', alignItems: 'center' }]}>
        <SymbolView name="xmark" size={14} tintColor={farbe.text} />
        <Text style={styles.zielName}>{t('route.stop')}</Text>
      </Druck>
    </Animated.View>
  );
}

function Held({ e }: { e: Ergebnis }) {
  const ankunft = new Date(jetzt().getTime() + e.time * 1000);
  return (
    <View style={[styles.karte, styles.held]}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Text style={styles.heldZeit}>{dauer(e.time)}</Text>
        <Text style={styles.heldAnkunft}>{t('route.arrival', { time: uhr(ankunft) })}</Text>
      </View>
      <View style={styles.streifen}>
        {e.steps.map((s, i) => (
          <View key={i} style={{ flex: Math.max(1, s.time), backgroundColor: s.kind === 'lift' ? '#fff' : DIFF_FARBE[s.item.diff] || farbe.blau, opacity: s.kind === 'lift' ? 0.5 : 1 }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row' }}>
        <Zahl label={t('route.distance')} wert={strecke(e.dist)} />
        <Zahl label={t('route.pistes')} wert={String(e.pistes)} />
        <Zahl label={t('route.lifts')} wert={String(e.lifts)} />
        <Zahl label={t('route.down')} wert={`${Math.round(e.down)} m`} />
      </View>
    </View>
  );
}

function Zahl({ label, wert }: { label: string; wert: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.heldWert}>{wert}</Text>
      <Text style={styles.heldLabel}>{label}</Text>
    </View>
  );
}

function Warnungen({ e }: { e: Ergebnis }) {
  const r = useRoute();
  const ankunft = new Date(jetzt().getTime() + e.time * 1000);
  const spaet = ankunft > heuteUm(config.resort.liftsClose) && e.lifts > 0;
  return (
    <>
      {spaet ? <Text style={styles.warn}>{t('route.afterClose')}</Text> : null}
      {e.blacks && r.modus !== 'preferBlack' && !r.ziel?.viaEdges ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={[styles.punkt, { backgroundColor: DIFF_FARBE.advanced }]} />
          <Text style={styles.leise}>{t('route.blackWarn')}</Text>
        </View>
      ) : null}
    </>
  );
}

export function SchrittSymbol({ s, gross = false }: { s: Schritt; gross?: boolean }) {
  const g = gross ? 40 : 32;
  if (s.kind === 'lift') {
    return (
      <View style={[styles.liftSymbol, { width: g, height: g, borderRadius: g / 3 }]}>
        <SymbolView name="cablecar.fill" size={gross ? 18 : 15} tintColor="#fff" />
      </View>
    );
  }
  return (
    <View style={[styles.scheibe, { width: g, height: g, borderRadius: g / 2, backgroundColor: DIFF_FARBE[s.item.diff] || farbe.blau }]}>
      <Text style={styles.scheibeText}>{s.item.ref || ''}</Text>
    </View>
  );
}

export function schrittText(s: Schritt) {
  return s.kind === 'lift' ? t('route.stepLift', { name: s.item.name }) : t('route.stepPiste', { name: pisteName(s.item) });
}

function Schritte({ e, ziel, aktuell = -1 }: { e: Ergebnis; ziel: Ort; aktuell?: number }) {
  const g = useGast();
  const liftZeile = (s: Schritt) => {
    if (s.kind !== 'lift' || !g.liftStatus) return '';
    const st = liftState(g.liftStatus, s.item.name);
    if (st.state === 'open') return ` · ${t('route.liftUntil', { time: st.close })}`;
    if (st.state === 'closing') return ` · ${t('lifts.state.closing', { time: dauer((+heuteUm(st.close) - +jetzt()) / 1000) })}`;
    if (st.state === 'hold') return ` · ${st.reason ? t(`lifts.reason.${st.reason}`) : t('lifts.state.hold')}`;
    return isRunning(st) ? '' : ` · ${t(`lifts.state.${st.state}`)}`;
  };
  return (
    <View style={styles.liste}>
      {e.steps.map((s, i) => {
        const fertig = aktuell >= 0 && i < aktuell;
        const jetztHier = i === aktuell;
        return (
          <Animated.View key={i} layout={LinearTransition.springify()} style={[styles.schritt, i > 0 && styles.trenn, jetztHier && styles.schrittJetzt, fertig && { opacity: 0.45 }]}>
            <SchrittSymbol s={s} />
            <View style={{ flex: 1 }}>
              <Text style={styles.zielName} numberOfLines={1}>{s.kind === 'lift' ? s.item.name : pisteName(s.item)}</Text>
              <Text style={styles.leise}>
                {`${t(s.kind === 'lift' ? 'route.verbUp' : 'route.verbDown')} · ${strecke(s.len)} · ${dauer(s.time)}`}
                {liftZeile(s)}
              </Text>
              {s.key === 'via' && ziel.sections?.length ? (
                <View style={{ marginTop: 6, gap: 2 }}>
                  {ziel.sections.map((x) => (
                    <Text key={x.name} style={styles.leise}>{`${x.name} · ${strecke(x.at)}`}</Text>
                  ))}
                </View>
              ) : null}
            </View>
            {fertig ? <SymbolView name="checkmark" size={14} tintColor={farbe.gut} /> : null}
          </Animated.View>
        );
      })}
      <View style={[styles.schritt, styles.trenn]}>
        <View style={[styles.liftSymbol, { backgroundColor: farbe.orange }]}>
          <SymbolView name="flag.checkered" size={15} tintColor="#fff" />
        </View>
        <Text style={[styles.zielName, { flex: 1 }]}>{t('route.arrive', { name: ziel.name })}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  titel: { fontFamily: schrift.titel, fontSize: 28, color: farbe.text, letterSpacing: -0.4 },
  abschnitt: { fontSize: 13, fontWeight: '700', color: farbe.text2, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 4 },
  leise: { fontSize: 13, color: farbe.text3, lineHeight: 18 },
  karte: { backgroundColor: farbe.karte, borderRadius: rund.l, padding: 14, ...schattenKarte },
  liste: { backgroundColor: farbe.karte, borderRadius: rund.l, overflow: 'hidden', ...schattenKarte },
  ziel: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: farbe.karte },
  trenn: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: farbe.linie },
  zielSymbol: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  zielName: { fontSize: 16, fontWeight: '700', color: farbe.text },
  eta: { fontSize: 16, fontWeight: '800', color: farbe.text, fontVariant: ['tabular-nums'] },
  kacheln: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kachelHuelle: { width: '48.4%' },
  kachel: { height: 168, borderRadius: 22, padding: 14, overflow: 'hidden' },
  kachelName: { color: '#fff', fontFamily: schrift.titel, fontSize: 20 },
  kachelSub: { color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 2 },
  kachelEta: { position: 'absolute', top: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 3 },
  kachelEtaText: { fontSize: 12, fontWeight: '800', color: farbe.text },
  suche: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  hinweis: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  klein: { backgroundColor: farbe.orange, borderRadius: 16, paddingHorizontal: 12, height: 34, alignItems: 'center', justifyContent: 'center' },
  kleinText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  zurueck: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  zurueckText: { color: farbe.orange, fontSize: 16, fontWeight: '600' },
  held: { backgroundColor: farbe.nacht, gap: 12 },
  heldZeit: { color: '#fff', fontFamily: schrift.titel, fontSize: 40, letterSpacing: -1 },
  heldAnkunft: { color: 'rgba(255,255,255,0.75)', fontSize: 15, fontWeight: '600' },
  streifen: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2 },
  heldWert: { color: '#fff', fontSize: 17, fontWeight: '800', fontVariant: ['tabular-nums'] },
  heldLabel: { color: 'rgba(255,255,255,0.65)', fontSize: 12 },
  start: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', height: 56, borderRadius: 18, backgroundColor: farbe.orange },
  startText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: '#fff' },
  chipAn: { backgroundColor: farbe.nacht },
  chipText: { fontSize: 14, fontWeight: '700', color: farbe.text },
  punkt: { width: 10, height: 10, borderRadius: 5 },
  warn: { fontSize: 14, fontWeight: '600', color: '#b7791f' },
  schritt: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: farbe.karte },
  schrittJetzt: { backgroundColor: '#fff4ee' },
  liftSymbol: { width: 32, height: 32, borderRadius: 11, backgroundColor: farbe.nacht, alignItems: 'center', justifyContent: 'center' },
  scheibe: { alignItems: 'center', justifyContent: 'center' },
  scheibeText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  liveDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: farbe.orange },
  live: { fontSize: 13, fontWeight: '800', color: farbe.orange, textTransform: 'uppercase', letterSpacing: 0.6 },
});
