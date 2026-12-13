// Karte für Gäste, wie in der Browser-App: Kopfleiste (Restzeit, Lifte, Wetter, Chip), eigener Chip mit
// Funk-Ring und Richtung, heutige Spur, Gruppe, SOS-Knopf, „Zu mir“, und der Tipp „Tracking starten“.

import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import Animated, {
  FadeInDown,
  FadeInUp,
  FadeOutUp,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { config as appConfig } from '@/config';
import { usePunkte } from '@/data/punkte';
import { useAngemeldet } from '@/data/sitzung';
import { Druck, Punkt } from '@/ui/bausteine';
import { Glas } from '@/ui/glas';
import { KARTE_ZOOM, Pisten, insGebiet } from '@/ui/pisten';
import { farbe, schrift } from '@/theme';
import { MODUS_TABS, useGast } from './gast';
import { LAWINE_FARBE, WETTER_SYMBOL, bergStation, restzeit } from './hilfen';
import { grad, isRunning, liftList, liftState, richtung, t, zahl } from './kern';
import { Aufnahme } from './aufnahme';
import { NotrufKarte, SosKnopf, helferStand } from './sos';
import { treffpunktAlsOrt, useRoute, type Ort } from './route';
import { SchrittSymbol, schrittText } from './route-ansicht';

export function KarteGast() {
  const s = useAngemeldet();
  const g = useGast();
  const insets = useSafeAreaInsets();
  const karte = useRef<MapView>(null);
  const [folgen, setFolgen] = useState(false);
  const [, setUhr] = useState(0);
  const ersteMal = useRef(true);
  const letzte = useRef<[number, number] | null>(null);
  const [kurs, setKurs] = useState<number | null>(null);
  const { punkte } = usePunkte();
  const r = useRoute();
  const [nah, setNah] = useState(false);

  // Kopfleiste jede 10 s neu (Restzeit)
  useEffect(() => {
    const id = setInterval(() => setUhr((n) => n + 1), 10000);
    return () => clearInterval(id);
  }, []);

  const ich = g.ich;
  useEffect(() => {
    if (!ich) return;
    const pos: [number, number] = [ich.lat, ich.lng];
    if (letzte.current && Math.hypot(pos[0] - letzte.current[0], pos[1] - letzte.current[1]) > 0.00003) setKurs(richtung(letzte.current, pos));
    else if (ich.speed < 0.5) setKurs(null);
    letzte.current = pos;
    if (ersteMal.current) {
      ersteMal.current = false;
      karte.current?.animateCamera({ center: { latitude: ich.lat, longitude: ich.lng }, zoom: 14 }, { duration: 1100 });
    } else if (folgen) {
      karte.current?.animateCamera({ center: { latitude: ich.lat, longitude: ich.lng } }, { duration: 800 });
    }
  }, [ich, folgen]);

  const zuMir = () => {
    if (!ich) return;
    setFolgen(true);
    karte.current?.animateCamera({ center: { latitude: ich.lat, longitude: ich.lng }, zoom: 16 }, { duration: 800 });
  };

  // Notruf: Helfer und Gast ins Bild
  useEffect(() => {
    if (!g.notruf) return;
    const h = helferStand(g.notruf);
    karte.current?.fitToCoordinates(
      [{ latitude: g.notruf.pos[0], longitude: g.notruf.pos[1] }, { latitude: h.pos[0], longitude: h.pos[1] }],
      { edgePadding: { top: insets.top + 120, right: 70, bottom: 420, left: 70 }, animated: true },
    );
  }, [g.notruf?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Neue Route: ganze Strecke ins Bild
  const routeLinie = useMemo(
    () => (r.ziel && r.ergebnis && !r.ergebnis.unreachable ? r.ergebnis.coords.map(([la, lo]) => ({ latitude: la, longitude: lo })) : []),
    [r.ziel, r.ergebnis],
  );
  useEffect(() => {
    if (routeLinie.length < 2) return;
    setFolgen(false);
    karte.current?.fitToCoordinates(routeLinie, { edgePadding: { top: insets.top + 170, right: 50, bottom: insets.bottom + 160, left: 50 }, animated: true });
  }, [r.neu, routeLinie.length > 1]); // eslint-disable-line react-hooks/exhaustive-deps

  const oeffne = (o: Ort) => {
    r.zeigeOrt(o);
    router.push('/ort');
  };
  const treff = g.modus !== 'solo' ? r.treffpunkt : null;

  const spur = useMemo(
    () => (g.tag.status === 'running' ? g.tag.points.map((p) => ({ latitude: p.lat, longitude: p.lng })) : []),
    [g.tag.points.length, g.tag.status], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const andere = g.modus === 'solo' ? [] : punkte.filter((p) => p.chip !== s.chip);
  const zeigeTagKnopf = !MODUS_TABS[g.modus].includes('day');
  const unten = insets.bottom + 64;
  const helfer = g.notruf ? helferStand(g.notruf) : null;

  return (
    <View style={{ flex: 1 }}>
      <MapView
        ref={karte}
        style={StyleSheet.absoluteFill}
        initialRegion={{ ...appConfig.resort.center, latitudeDelta: 0.08, longitudeDelta: 0.08 }}
        showsPointsOfInterests={false}
        showsCompass={false}
        showsScale={false}
        pitchEnabled
        mapType="mutedStandard"
        userInterfaceStyle="light"
        {...KARTE_ZOOM}
        onPanDrag={() => folgen && setFolgen(false)}
        onRegionChangeComplete={(reg) => {
          setNah(reg.latitudeDelta < 0.05);
          insGebiet(karte, reg);
        }}
      >
        <Pisten />
        {routeLinie.length > 1 ? (
          <>
            <Polyline coordinates={routeLinie} strokeColor="#fff" strokeWidth={10} lineCap="round" lineJoin="round" zIndex={7} />
            <Polyline coordinates={routeLinie} strokeColor={farbe.blau} strokeWidth={6} lineCap="round" lineJoin="round" zIndex={8} />
          </>
        ) : null}
        {r.ziel ? (
          <Marker coordinate={{ latitude: r.ziel.pos[0], longitude: r.ziel.pos[1] }} anchor={{ x: 0.5, y: 1 }} zIndex={30} tracksViewChanges={false}
            onPress={() => router.navigate('/route')}>
            <Nadel symbol="flag.checkered" farbeGrund={farbe.nacht} />
          </Marker>
        ) : null}
        {treff && (!r.ziel || r.ziel.name !== treff.name) ? (
          <Marker coordinate={{ latitude: treff.pos[0], longitude: treff.pos[1] }} anchor={{ x: 0.5, y: 1 }} zIndex={29} tracksViewChanges={false}
            onPress={() => oeffne(treffpunktAlsOrt(treff, g.skimap))}>
            <Nadel symbol="flag.fill" farbeGrund={farbe.orange} text={treff.time || undefined} />
          </Marker>
        ) : null}
        {nah && g.skimap
          ? g.skimap.huts.map((h: any) => (
              <Marker key={h.osm || h.name} coordinate={{ latitude: h.pos[0], longitude: h.pos[1] }} anchor={{ x: 0.5, y: 0.5 }} zIndex={4} tracksViewChanges={false}
                onPress={() => oeffne({ type: 'hut', name: h.name, pos: h.pos, node: h.node, hut: h })}>
                <View style={styles.huette}>
                  <SymbolView name="fork.knife" size={11} tintColor="#fff" />
                </View>
              </Marker>
            ))
          : null}
        {spur.length > 1 ? (
          <>
            <Polyline coordinates={spur} strokeColor="#fff" strokeWidth={8} lineCap="round" lineJoin="round" zIndex={5} />
            <Polyline coordinates={spur} strokeColor={farbe.spur} strokeWidth={4.5} lineCap="round" lineJoin="round" zIndex={6} />
          </>
        ) : null}
        {andere.map((p) => (
          <Marker key={p.chip} coordinate={{ latitude: p.lat, longitude: p.lng }} anchor={{ x: 0.5, y: 0.5 }} zIndex={10}
            onPress={() => router.push({ pathname: '/person/[chip]', params: { chip: p.chip } })}>
            <View style={{ alignItems: 'center' }}>
              <Punkt name={p.name} color={p.farbe} groesse={30} />
              <View style={styles.schild}>
                <Text style={styles.schildText} numberOfLines={1}>{p.name}</Text>
              </View>
            </View>
          </Marker>
        ))}
        {g.notruf && helfer ? (
          <>
            <Polyline
              coordinates={[{ latitude: helfer.pos[0], longitude: helfer.pos[1] }, { latitude: g.notruf.pos[0], longitude: g.notruf.pos[1] }]}
              strokeColor={farbe.sos} strokeWidth={3} lineDashPattern={[2, 10]} zIndex={20}
            />
            <Marker coordinate={{ latitude: helfer.pos[0], longitude: helfer.pos[1] }} anchor={{ x: 0.5, y: 0.5 }} zIndex={40}>
              <View style={styles.helfer}>
                <SymbolView name="cross.case.fill" size={18} tintColor="#fff" />
              </View>
            </Marker>
          </>
        ) : null}
        {ich ? (
          <Marker coordinate={{ latitude: ich.lat, longitude: ich.lng }} anchor={{ x: 0.5, y: 0.5 }} zIndex={50} tracksViewChanges>
            <IchMarke buchstabe={(s.name || '?')[0]} kurs={kurs} takt={ich.time} sos={!!g.notruf} />
          </Marker>
        ) : null}
      </MapView>

      {/* Kopfleiste */}
      <View style={[styles.oben, { top: insets.top + 6 }]} pointerEvents="box-none">
        <Animated.View entering={FadeInUp.springify().damping(18)}>
          <Kopfleiste />
        </Animated.View>
        {r.laeuft && r.ergebnis ? <RoutenLeiste /> : !g.notruf ? <SuchPille /> : null}
        {zeigeTagKnopf ? (
          <Animated.View entering={FadeInDown.delay(200).springify()} layout={LinearTransition.springify()} style={{ alignSelf: 'flex-end' }}>
            <TagKnopf />
          </Animated.View>
        ) : null}
        {!g.coachGesehen && g.tag.status === 'idle' ? <Coach /> : null}
        {g.meldungen.map((m) => (
          <Animated.View key={m.id} entering={FadeInUp.springify().damping(16)} exiting={FadeOutUp} layout={LinearTransition}>
            <Glas style={styles.meldung}>
              <SymbolView name={(m.icon as SFSymbol) || 'checkmark'} size={18} tintColor={farbe.orange} />
              <Text style={styles.meldungText}>{m.text}</Text>
            </Glas>
          </Animated.View>
        ))}
      </View>

      {/* Zu mir */}
      {!g.notruf ? (
        <View style={[styles.links, { bottom: unten + 14 }]}>
          <Druck onPress={zuMir} accessibilityLabel="Zu mir">
            <Glas style={[styles.rund, folgen && { backgroundColor: farbe.blau }]}>
              <SymbolView name={folgen ? 'location.fill' : 'location'} size={20} tintColor={folgen ? '#fff' : farbe.text} />
            </Glas>
          </Druck>
        </View>
      ) : null}

      <SosKnopf unten={unten} />
      <NotrufKarte unten={unten} />
    </View>
  );
}

/** Unter der Kopfleiste: Suche öffnen (Hütte, Lift, Piste, Treffpunkt) */
function SuchPille() {
  const r = useRoute();
  return (
    <Animated.View entering={FadeInDown.delay(120).springify().damping(18)} exiting={FadeOutUp} layout={LinearTransition.springify()}>
      <Druck onPress={() => router.push('/suche')} tief={0.98} accessibilityRole="search">
        <Glas style={styles.suche}>
          <SymbolView name="magnifyingglass" size={16} tintColor={farbe.text2} />
          <Text style={styles.sucheText} numberOfLines={1}>{r.ziel ? r.ziel.name : t('search.placeholder')}</Text>
          {r.ziel ? (
            <Druck onPress={() => r.setZiel(null)} hitSlop={10} accessibilityLabel={t('route.back')}>
              <SymbolView name="xmark.circle.fill" size={18} tintColor={farbe.text3} />
            </Druck>
          ) : null}
        </Glas>
      </Druck>
    </Animated.View>
  );
}

/** Laufende Route: aktueller Schritt groß, der nächste klein, X beendet */
function RoutenLeiste() {
  const r = useRoute();
  const e = r.ergebnis!;
  const i = r.laeuft!.cur;
  const jetztS = e.steps[i];
  const danach = e.steps[i + 1];
  if (!jetztS) return null;
  return (
    <Animated.View entering={FadeInDown.springify().damping(17)} exiting={FadeOutUp} layout={LinearTransition.springify()}>
      <Druck onPress={() => router.navigate('/route')} tief={0.98}>
        <View style={styles.leiste}>
          <Animated.View key={i} entering={FadeInDown.springify().damping(16)}>
            <SchrittSymbol s={jetztS} gross />
          </Animated.View>
          <View style={{ flex: 1 }}>
            <Text style={styles.leisteText} numberOfLines={1}>{schrittText(jetztS)}</Text>
            <Text style={styles.leisteKlein} numberOfLines={1}>
              {danach ? `${t('route.then')}: ${schrittText(danach)}` : t('route.arrive', { name: r.ziel?.name || '' })}
            </Text>
          </View>
          <Druck onPress={() => r.beenden(false)} hitSlop={8} style={styles.leisteX} accessibilityLabel={t('route.stop')}>
            <SymbolView name="xmark" size={14} tintColor="#fff" weight="bold" />
          </Druck>
        </View>
      </Druck>
    </Animated.View>
  );
}

/** Stecknadel für Ziel und Treffpunkt */
function Nadel({ symbol, farbeGrund, text }: { symbol: SFSymbol; farbeGrund: string; text?: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={[styles.nadel, { backgroundColor: farbeGrund }]}>
        <SymbolView name={symbol} size={15} tintColor="#fff" />
        {text ? <Text style={styles.nadelText}>{text}</Text> : null}
      </View>
      <View style={[styles.nadelSpitze, { borderTopColor: farbeGrund }]} />
    </View>
  );
}

function Kopfleiste() {
  const g = useGast();
  const r = restzeit();
  const lifte = useMemo(() => (g.skimap ? [...new Map(liftList(g.skimap).map((x) => [x.lift.code || x.lift.name + x.area, x])).values()] : []), [g.skimap]);
  const laufen = g.liftStatus ? lifte.filter((x) => isRunning(liftState(g.liftStatus, x.lift.name))).length : null;
  const station = g.wetter ? bergStation(g.wetter) : null;
  const lawine = g.wetter?.avalanche?.current !== false ? g.wetter?.avalanche?.levelAbove : null;
  const akku = g.ich?.battery;
  const rec = g.tag.status === 'running';

  return (
    <Glas style={styles.kopf}>
      <View style={{ flex: 1 }}>
        <Text style={styles.kopfLabel}>{r.label}</Text>
        <Text style={[styles.kopfWert, r.zustand === 'after' && { color: farbe.text3 }]}>
          {r.wert}
          {r.einheit ? <Text style={styles.kopfEinheit}> {r.einheit}</Text> : null}
        </Text>
      </View>
      {laufen != null ? (
        <Druck onPress={() => router.push('/lifte')} style={styles.pille} accessibilityLabel={t('lifts.aria', { n: laufen, total: lifte.length })}>
          <Text style={styles.pilleLabel}>{t('tab.status')}</Text>
          <View style={styles.pilleZeile}>
            <SymbolView name="cablecar.fill" size={14} tintColor={laufen ? farbe.text : farbe.text3} />
            <Text style={styles.pilleWert}>{laufen}</Text>
            <Text style={styles.pilleKlein}>/{lifte.length}</Text>
          </View>
        </Druck>
      ) : null}
      {station ? (
        <Druck onPress={() => router.push('/wetter')} style={styles.pille} accessibilityLabel={`${t('weather.title')}: ${grad(station.temp)}`}>
          <Text style={styles.pilleLabel}>{t('tab.weather')}</Text>
          <View style={styles.pilleZeile}>
            <SymbolView name={(WETTER_SYMBOL[station.condition] || 'cloud.fill') as SFSymbol} size={14} tintColor={farbe.text} type="multicolor" />
            <Text style={styles.pilleWert}>{grad(station.temp)}</Text>
            {lawine ? (
              <View style={[styles.lawine, { backgroundColor: LAWINE_FARBE[lawine] }]}>
                <Text style={styles.lawineText}>{lawine}</Text>
              </View>
            ) : null}
          </View>
        </Druck>
      ) : null}
      <Druck onPress={() => router.push('/chip-menue')} style={[styles.pille, styles.chipPille, akku != null && akku <= 20 && { borderColor: farbe.sos }]}
        accessibilityLabel={t('top.chipAria', { bat: akku ?? '–' })}>
        <View style={styles.akku}>
          <View style={[styles.akkuFuell, { width: `${akku ?? 0}%`, backgroundColor: akku != null && akku <= 20 ? farbe.sos : farbe.gut }]} />
        </View>
        {rec ? <Aufnahme /> : null}
        <SymbolView name="ellipsis" size={14} tintColor={farbe.text} />
      </Druck>
    </Glas>
  );
}

/** „Familie & Gruppe“: Mein Tag ist ein kleiner Knopf oben statt eines Tabs */
function TagKnopf() {
  const { tag } = useGast();
  const laeuft = tag.status === 'running';
  return (
    <Druck onPress={() => router.push('/mein-tag')} style={{ marginTop: 8 }}>
      <Glas style={styles.tagKnopf}>
        <Text style={styles.pilleLabel}>{t('tab.day')}</Text>
        <View style={styles.pilleZeile}>
          {laeuft ? <Aufnahme /> : <SymbolView name="play.fill" size={12} tintColor={farbe.orange} />}
          <Text style={styles.pilleWert}>{laeuft ? `${zahl(tag.km, 1)} km` : t('daytop.start')}</Text>
        </View>
      </Glas>
    </Druck>
  );
}

/** Einmal nach dem Verbinden: „Tracking starten“ mit zwei Knöpfen */
function Coach() {
  const { tagStarten, coachWeg } = useGast();
  return (
    <Animated.View entering={FadeInDown.delay(700).springify().damping(16)} exiting={FadeOutUp}>
      <Glas style={styles.coach}>
        <View style={styles.coachSymbol}>
          <SymbolView name="play.fill" size={18} tintColor="#fff" />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.coachTitel}>{t('coach.start.title')}</Text>
          <Text style={styles.coachText}>{t('coach.start.text')}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <Druck onPress={tagStarten} haptik="mittel" style={[styles.coachKnopf, { backgroundColor: farbe.orange }]}>
              <Text style={[styles.coachKnopfText, { color: '#fff' }]}>{t('coach.start.now')}</Text>
            </Druck>
            <Druck onPress={coachWeg} style={styles.coachKnopf}>
              <Text style={styles.coachKnopfText}>{t('coach.start.later')}</Text>
            </Druck>
          </View>
        </View>
      </Glas>
    </Animated.View>
  );
}

/** Eigener Chip: Punkt mit Anfangsbuchstabe, Funk-Ring bei jedem Signal, Pfeil in Fahrtrichtung */
function IchMarke({ buchstabe, kurs, takt, sos }: { buchstabe: string; kurs: number | null; takt: number; sos: boolean }) {
  const ring = useSharedValue(0);
  useEffect(() => {
    ring.value = 0;
    ring.value = withTiming(1, { duration: 900 });
  }, [takt, ring]);
  const ringStil = useAnimatedStyle(() => ({ opacity: 0.55 * (1 - ring.value), transform: [{ scale: 1 + ring.value * 1.4 }] }));
  const pfeil = useSharedValue(kurs ?? 0);
  useEffect(() => {
    if (kurs != null) pfeil.value = withSpring(kurs, { damping: 20, stiffness: 120 });
  }, [kurs, pfeil]);
  const pfeilStil = useAnimatedStyle(() => ({ transform: [{ rotate: `${pfeil.value}deg` }] }));
  const c = sos ? farbe.sos : farbe.spur;
  return (
    <View style={{ width: 64, height: 64, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[styles.ichRing, { borderColor: c }, ringStil]} />
      {kurs != null ? (
        <Animated.View style={[StyleSheet.absoluteFill, { alignItems: 'center' }, pfeilStil]}>
          <View style={[styles.pfeil, { borderBottomColor: c }]} />
        </Animated.View>
      ) : null}
      <View style={[styles.ich, { backgroundColor: c }]}>
        <Text style={styles.ichText}>{buchstabe.toUpperCase()}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  oben: { position: 'absolute', left: 10, right: 10, gap: 8 },
  suche: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, paddingHorizontal: 16 },
  sucheText: { flex: 1, fontSize: 16, color: farbe.text2, fontWeight: '500' },
  leiste: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 22, borderCurve: 'continuous', backgroundColor: farbe.nacht },
  leisteText: { fontFamily: schrift.titel, fontSize: 18, color: '#fff' },
  leisteKlein: { fontSize: 13, color: 'rgba(255,255,255,0.65)', marginTop: 1 },
  leisteX: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  nadel: { flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 34, height: 34, paddingHorizontal: 9, borderRadius: 17, borderWidth: 2.5, borderColor: '#fff', justifyContent: 'center' },
  nadelText: { color: '#fff', fontWeight: '800', fontSize: 13, fontVariant: ['tabular-nums'] },
  nadelSpitze: { width: 0, height: 0, marginTop: -1, borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: 8, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
  huette: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#8a5a3c', borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  kopf: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 16, paddingRight: 6, paddingVertical: 6 },
  kopfLabel: { fontSize: 12, fontWeight: '600', color: farbe.text2 },
  kopfWert: { fontFamily: schrift.titel, fontSize: 24, color: farbe.text, fontVariant: ['tabular-nums'], letterSpacing: -0.4 },
  kopfEinheit: { fontSize: 14, fontFamily: schrift.halbfett, color: farbe.text2 },
  pille: { borderRadius: 16, paddingHorizontal: 9, paddingVertical: 6, backgroundColor: 'rgba(255,255,255,0.75)', alignItems: 'center', minHeight: 46, justifyContent: 'center' },
  pilleLabel: { fontSize: 10, fontWeight: '700', color: farbe.text3, textTransform: 'uppercase', letterSpacing: 0.3 },
  pilleZeile: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 },
  pilleWert: { fontSize: 16, fontWeight: '800', color: farbe.text, fontVariant: ['tabular-nums'] },
  pilleKlein: { fontSize: 12, fontWeight: '600', color: farbe.text3, fontVariant: ['tabular-nums'] },
  lawine: { minWidth: 16, height: 16, borderRadius: 4, alignItems: 'center', justifyContent: 'center', marginLeft: 2 },
  lawineText: { fontSize: 11, fontWeight: '800', color: farbe.text },
  chipPille: { flexDirection: 'row', gap: 6, borderWidth: 2, borderColor: 'transparent' },
  akku: { width: 24, height: 12, borderRadius: 3.5, borderWidth: 1.5, borderColor: farbe.text, padding: 1 },
  akkuFuell: { height: '100%', borderRadius: 1.5 },
  tagKnopf: { paddingHorizontal: 14, paddingVertical: 7, alignItems: 'center' },
  coach: { flexDirection: 'row', gap: 12, padding: 14 },
  coachSymbol: { width: 40, height: 40, borderRadius: 14, backgroundColor: farbe.orange, alignItems: 'center', justifyContent: 'center' },
  coachTitel: { fontFamily: schrift.titel, fontSize: 18, color: farbe.text },
  coachText: { fontSize: 14, lineHeight: 19, color: farbe.text2 },
  coachKnopf: { paddingHorizontal: 14, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(11,18,38,0.08)' },
  coachKnopfText: { fontSize: 15, fontWeight: '700', color: farbe.text },
  meldung: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, alignSelf: 'center' },
  meldungText: { fontSize: 15, fontWeight: '600', color: farbe.text, flexShrink: 1 },
  links: { position: 'absolute', left: 14 },
  rund: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  schild: { marginTop: 3, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 },
  schildText: { fontSize: 11, fontWeight: '600', color: farbe.text, maxWidth: 80 },
  helfer: { width: 36, height: 36, borderRadius: 18, backgroundColor: farbe.sos, borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  ichRing: { position: 'absolute', width: 34, height: 34, borderRadius: 17, borderWidth: 3 },
  ich: { width: 30, height: 30, borderRadius: 15, borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  ichText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  pfeil: { marginTop: 2, width: 0, height: 0, borderLeftWidth: 7, borderRightWidth: 7, borderBottomWidth: 11, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
});
