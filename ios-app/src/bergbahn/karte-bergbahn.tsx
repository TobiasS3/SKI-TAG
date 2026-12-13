// Karte der Bergbahn, wie in der Browser-App: alle Miet-Chips als Punkte (Kinder lila, Akku leer orange),
// Mitarbeiter, Einsätze mit Status, gestrichelte Linie vom Helfer zum Einsatz und die eigene Route dorthin.
// Oben: Uhr, offene Einsätze und Wind. Neuer Alarm für mich: Vollbild (siehe Eingang).

import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import Animated, { FadeInUp, FadeOutUp, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { config as appConfig } from '@/config';
import { jetzt, load, save, t, uhr } from '@/gast/kern';
import { naechsterKnoten, route } from '@/gast/route';
import { Druck, Puls } from '@/ui/bausteine';
import { Glas } from '@/ui/glas';
import { KARTE_ZOOM, Pisten, insGebiet } from '@/ui/pisten';
import { farbe, schrift } from '@/theme';
import { istOffen, useBergbahn, type Einsatz } from './bergbahn';
import { Eingang } from './eingang';

const WENIG = 20;

export function KarteBergbahn() {
  const b = useBergbahn();
  const insets = useSafeAreaInsets();
  const karte = useRef<MapView>(null);
  const [flotteZeigen, setFlotteZeigen] = useState<boolean>(() => load('opsFleet', true));
  const [, setUhr] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setUhr((n) => n + 1), 15000);
    return () => clearInterval(id);
  }, []);
  const polster = { top: insets.top + 130, right: 50, bottom: insets.bottom + 130, left: 50 };

  useEffect(() => {
    if (!b.bereit) return;
    const p = b.meinePos();
    setTimeout(() => karte.current?.animateCamera({ center: { latitude: p[0], longitude: p[1] }, zoom: 13.6 }, { duration: 900 }), 250);
  }, [b.bereit]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const z = b.ziel;
    if (!z) return;
    if (z.pos2) {
      karte.current?.fitToCoordinates([z.pos, z.pos2].map(([la, lo]) => ({ latitude: la, longitude: lo })), { edgePadding: polster, animated: true });
    } else {
      karte.current?.animateCamera({ center: { latitude: z.pos[0], longitude: z.pos[1] }, zoom: 16 }, { duration: 900 });
    }
  }, [b.ziel?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const offen = b.einsaetze.filter(istOffen);
  const wartend = offen.filter((a) => a.status === 'new').length;
  const imAlarm = new Set(offen.map((a) => a.chip));
  const meiner = b.ich ? offen.find((a) => a.staff === b.ich!.id && a.status === 'accepted') : null;

  // Eigene Route zum Einsatz über Pisten und Lifte, sonst Luftlinie
  const meineRoute = useMemo(() => {
    if (!meiner) return null;
    try {
      const von = b.meinePos();
      const r = route(von, naechsterKnoten(meiner.pos), 'fast');
      const c = r?.coords?.length ? [...r.coords, meiner.pos] : [von, meiner.pos];
      return c.map(([la, lo]) => ({ latitude: la, longitude: lo }));
    } catch {
      return null;
    }
  }, [meiner?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const flotteUmschalten = () => {
    setFlotteZeigen((v) => {
      save('opsFleet', !v);
      return !v;
    });
  };

  return (
    <View style={{ flex: 1 }}>
      <MapView
        ref={karte}
        style={StyleSheet.absoluteFill}
        initialRegion={{ ...appConfig.resort.center, latitudeDelta: 0.1, longitudeDelta: 0.1 }}
        showsPointsOfInterests={false}
        showsCompass={false}
        mapType="mutedStandard"
        userInterfaceStyle="light"
        {...KARTE_ZOOM}
        onRegionChangeComplete={(reg) => insGebiet(karte, reg)}
      >
        <Pisten />
        {meineRoute ? (
          <>
            <Polyline coordinates={meineRoute} strokeColor="#fff" strokeWidth={9} lineCap="round" lineJoin="round" zIndex={6} />
            <Polyline coordinates={meineRoute} strokeColor={farbe.sos} strokeWidth={5} lineCap="round" lineJoin="round" zIndex={7} />
          </>
        ) : null}
        {b.chipAuswahl && (b.spuren[b.chipAuswahl]?.length ?? 0) > 1 ? (
          <Polyline coordinates={b.spuren[b.chipAuswahl].map(([la, lo]) => ({ latitude: la, longitude: lo }))} strokeColor={farbe.blau} strokeWidth={4} zIndex={8} />
        ) : null}
        {flotteZeigen
          ? Object.values(b.flotte).map((p) => {
              if (imAlarm.has(p.chip)) return null;
              const kind = b.chipInfo(p.chip)?.kind === 'kid';
              const leer = (p.battery ?? 100) < WENIG;
              const gewaehlt = b.chipAuswahl === p.chip;
              return (
                <Marker key={p.chip} coordinate={{ latitude: p.lat, longitude: p.lng }} anchor={{ x: 0.5, y: 0.5 }} zIndex={gewaehlt ? 15 : 9} tracksViewChanges={false}
                  onPress={() => {
                    b.setChipAuswahl(p.chip);
                    router.navigate('/chips');
                  }}>
                  <View style={[styles.punkt, { backgroundColor: leer ? '#ff8a00' : kind ? '#8a5cf6' : farbe.blau }, gewaehlt && styles.punktGross]} />
                </Marker>
              );
            })
          : null}
        {offen.map((a) =>
          a.status === 'accepted' && a.staff && b.teamPos[a.staff] ? (
            <Polyline key={`l-${a.id}`} coordinates={[b.teamPos[a.staff].pos, a.pos].map(([la, lo]) => ({ latitude: la, longitude: lo }))}
              strokeColor={a.type === 'search' ? '#ff8a00' : '#e5322d'} strokeWidth={3} lineDashPattern={[2, 10]} zIndex={10} />
          ) : null,
        )}
        {b.team.map((s) => {
          const pos = b.teamPos[s.id]?.pos || [s.lat, s.lng];
          const busy = b.einsaetze.some((a) => a.staff === s.id && (a.status === 'accepted' || a.status === 'onsite'));
          const pause = !busy && b.dienst[s.id] === 'break';
          const ich = s.id === b.ich?.id;
          return (
            <Marker key={s.id} coordinate={{ latitude: pos[0], longitude: pos[1] }} anchor={{ x: 0.5, y: 0.5 }} zIndex={ich ? 35 : 25}
              onPress={() => router.navigate('/team')}>
              <View style={{ alignItems: 'center' }}>
                <View style={[styles.helfer, { backgroundColor: busy ? farbe.sos : pause ? farbe.text3 : ich ? farbe.nacht : '#16a06a' }]}>
                  <SymbolView name="cross.case.fill" size={13} tintColor="#fff" />
                </View>
                <View style={styles.schild}>
                  <Text style={styles.schildText}>{ich ? t('map.me') : s.name}</Text>
                </View>
              </View>
            </Marker>
          );
        })}
        {offen.map((a) => (
          <Marker key={a.id} coordinate={{ latitude: a.pos[0], longitude: a.pos[1] }} anchor={{ x: 0.5, y: 0.5 }} zIndex={40}
            onPress={() => {
              b.setAuswahl(a.id);
              router.navigate('/leute');
            }}>
            <EinsatzMarke a={a} />
          </Marker>
        ))}
      </MapView>

      <View style={[styles.oben, { top: insets.top + 6 }]} pointerEvents="box-none">
        <Animated.View entering={FadeInUp.springify().damping(18)}>
          <Glas style={styles.kopf}>
            <View style={{ flex: 1 }}>
              <Text style={styles.kopfLabel}>{t('ops.live')}</Text>
              <Text style={styles.kopfWert}>{uhr(jetzt())}</Text>
            </View>
            <Druck onPress={() => router.navigate('/leute')} style={[styles.pille, offen.length > 0 && { backgroundColor: wartend ? farbe.sos : '#ffe1df' }]}
              accessibilityLabel={t('ops.aria.alarms', { n: offen.length })}>
              <View style={styles.pilleZeile}>
                {wartend ? <Puls color="#fff" groesse={8} /> : <SymbolView name="light.beacon.max.fill" size={15} tintColor={offen.length ? farbe.sos : farbe.text3} />}
                <Text style={[styles.pilleWert, wartend > 0 && { color: '#fff' }]}>{offen.length}</Text>
              </View>
            </Druck>
            {b.wind ? (
              <Druck onPress={() => router.navigate('/steuerung')} style={[styles.pille, b.wind.gusts >= 50 && { backgroundColor: 'rgba(255,138,0,0.2)' }]}
                accessibilityLabel={t('ops.aria.wind', { speed: b.wind.speed, gusts: b.wind.gusts, dir: b.wind.dir })}>
                <View style={styles.pilleZeile}>
                  <SymbolView name="wind" size={15} tintColor={b.wind.gusts >= 50 ? '#d56a00' : farbe.text} />
                  <Text style={styles.pilleWert}>{b.wind.gusts}</Text>
                  <Text style={styles.pilleKlein}>km/h</Text>
                </View>
              </Druck>
            ) : null}
          </Glas>
        </Animated.View>
        {b.meldungen.map((m) => (
          <Animated.View key={m.id} entering={FadeInUp.springify().damping(16)} exiting={FadeOutUp} layout={LinearTransition}>
            <Glas style={styles.meldung}>
              <SymbolView name={(m.icon as SFSymbol) || 'checkmark'} size={18} tintColor={farbe.orange} />
              <Text style={styles.meldungText}>{m.text}</Text>
            </Glas>
          </Animated.View>
        ))}
      </View>

      <View style={[styles.links, { bottom: insets.bottom + 78 }]}>
        <Druck onPress={flotteUmschalten}>
          <Glas style={[styles.knopf, !flotteZeigen && { backgroundColor: farbe.nacht }]}>
            <SymbolView name={flotteZeigen ? 'eye.slash' : 'eye'} size={16} tintColor={flotteZeigen ? farbe.text : '#fff'} />
            <Text style={[styles.knopfText, !flotteZeigen && { color: '#fff' }]}>{t(flotteZeigen ? 'ops.fleet.hide' : 'ops.fleet.show')}</Text>
          </Glas>
        </Druck>
        <Druck onPress={() => b.zeige(b.meinePos())} accessibilityLabel={t('ops.locateMe')}>
          <Glas style={styles.rund}>
            <SymbolView name="location" size={20} tintColor={farbe.text} />
          </Glas>
        </Druck>
      </View>

      <Eingang />
    </View>
  );
}

function EinsatzMarke({ a }: { a: Einsatz }) {
  const b = useBergbahn();
  const art = a.type === 'search' ? t('ops.search') : 'SOS';
  const minuten = Math.max(0, Math.floor((+jetzt() - a.at) / 60000));
  const text = a.status === 'new' ? `${art} · ${minuten} min` : a.status === 'onsite' ? t('ops.mk.onsite', { name: b.name(a.staff) }) : t('ops.mk.enroute', { name: b.name(a.staff) });
  const c = a.type === 'search' ? '#ff8a00' : farbe.sos;
  const gewaehlt = b.auswahl === a.id;
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={[styles.alarmPunkt, { backgroundColor: c }, gewaehlt && { transform: [{ scale: 1.2 }] }]}>
        {a.status === 'new' ? <Puls color="#fff" groesse={8} /> : <SymbolView name={a.status === 'onsite' ? 'flag.fill' : 'figure.skiing.downhill'} size={12} tintColor="#fff" />}
      </View>
      <View style={[styles.schild, { backgroundColor: c }]}>
        <Text style={[styles.schildText, { color: '#fff' }]} numberOfLines={1}>{text}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  oben: { position: 'absolute', left: 10, right: 10, gap: 8 },
  kopf: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 16, paddingRight: 6, paddingVertical: 6 },
  kopfLabel: { fontSize: 12, fontWeight: '600', color: farbe.text2 },
  kopfWert: { fontFamily: schrift.titel, fontSize: 24, color: farbe.text, fontVariant: ['tabular-nums'] },
  pille: { borderRadius: 16, paddingHorizontal: 12, backgroundColor: 'rgba(255,255,255,0.75)', alignItems: 'center', height: 46, justifyContent: 'center' },
  pilleZeile: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  pilleWert: { fontSize: 17, fontWeight: '800', color: farbe.text, fontVariant: ['tabular-nums'] },
  pilleKlein: { fontSize: 11, fontWeight: '600', color: farbe.text3 },
  meldung: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, alignSelf: 'center' },
  meldungText: { fontSize: 15, fontWeight: '600', color: farbe.text, flexShrink: 1 },
  links: { position: 'absolute', left: 14, flexDirection: 'row', gap: 8 },
  knopf: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 16, borderRadius: 24 },
  knopfText: { fontSize: 15, fontWeight: '700', color: farbe.text },
  rund: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  punkt: { width: 11, height: 11, borderRadius: 6, borderWidth: 2, borderColor: '#fff' },
  punktGross: { width: 18, height: 18, borderRadius: 9, borderWidth: 3 },
  helfer: { width: 28, height: 28, borderRadius: 9, borderWidth: 2.5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  schild: { marginTop: 2, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 },
  schildText: { fontSize: 11, fontWeight: '700', color: farbe.text, maxWidth: 150 },
  alarmPunkt: { width: 30, height: 30, borderRadius: 15, borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
});
