// Karte für Skilehrer, wie in der Browser-App: Kreis um den Lehrer (blau, orange sobald jemand hinten hängt),
// Kinder mit Farbe, gestrichelte Linie zu jedem, der draußen ist, andere Gruppen der Skischule, SOS und Suchaufträge.
// Oben: Gruppe mit „n/gesamt“, Abholung mit Countdown, alle anpiepsen. Darunter Banner für „hängt hinten“ und SOS.

import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Circle, Marker, Polyline } from 'react-native-maps';
import Animated, { FadeInDown, FadeInUp, FadeOutUp, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { config as appConfig } from '@/config';
import { useAngemeldet } from '@/data/sitzung';
import { getLang, heuteUm, himmelsrichtung, jetzt, richtung, strecke, t } from '@/gast/kern';
import { Druck, Puls, Punkt } from '@/ui/bausteine';
import { Glas } from '@/ui/glas';
import { KARTE_ZOOM, Pisten, insGebiet } from '@/ui/pisten';
import { farbe, schrift } from '@/theme';
import { useSchule, type Kind } from './schule';

export function KarteSchule() {
  const s = useAngemeldet();
  const sch = useSchule();
  const insets = useSafeAreaInsets();
  const karte = useRef<MapView>(null);
  const [folgen, setFolgen] = useState(true);
  const [, setUhr] = useState(0);
  const eingepasst = useRef(false);

  useEffect(() => {
    const id = setInterval(() => setUhr((n) => n + 1), 30000);
    return () => clearInterval(id);
  }, []);

  const { gruppe, kinder, live, lehrer, andere, alarme, istWeg } = sch;
  const wegKinder = kinder.filter((k) => live[k.chip] && istWeg(k.chip));
  const sos = alarme.find((a) => a.type === 'sos');

  function gruppeZeigen(animiert = true) {
    const pts = kinder.map((k) => live[k.chip]).filter(Boolean).map((p) => ({ latitude: p.lat, longitude: p.lng }));
    if (lehrer) pts.push({ latitude: lehrer.lat, longitude: lehrer.lng });
    if (!pts.length) return;
    karte.current?.fitToCoordinates(pts, { edgePadding: { top: insets.top + 150, right: 60, bottom: insets.bottom + 150, left: 60 }, animated: animiert });
  }

  // Erste Daten: ganze Gruppe ins Bild. Danach beim Mitfahren den Lehrer in der Mitte halten.
  useEffect(() => {
    if (!lehrer) return;
    if (!eingepasst.current) {
      eingepasst.current = true;
      setTimeout(() => gruppeZeigen(true), 300);
    } else if (folgen) {
      karte.current?.animateCamera({ center: { latitude: lehrer.lat, longitude: lehrer.lng } }, { duration: 800 });
    }
  }, [lehrer?.time]); // eslint-disable-line react-hooks/exhaustive-deps

  // „Zeigen“ aus der Liste
  useEffect(() => {
    if (!sch.ziel) return;
    const p = live[sch.ziel.chip];
    if (!p) return;
    setFolgen(false);
    karte.current?.animateCamera({ center: { latitude: p.lat, longitude: p.lng }, zoom: 17 }, { duration: 900 });
  }, [sch.ziel?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const kindAntippen = (k: Kind) => {
    sch.setOffen(k.chip);
    router.navigate('/leute');
  };

  const radius = gruppe?.radius || 150;
  const mitte = lehrer ? { latitude: lehrer.lat, longitude: lehrer.lng } : gruppe?.start ? { latitude: gruppe.start[0], longitude: gruppe.start[1] } : null;
  const ringFarbe = wegKinder.length ? '#ff8a00' : farbe.blau;

  return (
    <View style={{ flex: 1 }}>
      <MapView
        ref={karte}
        style={StyleSheet.absoluteFill}
        initialRegion={{ ...appConfig.resort.center, latitudeDelta: 0.08, longitudeDelta: 0.08 }}
        showsPointsOfInterests={false}
        showsCompass={false}
        showsScale={false}
        mapType="mutedStandard"
        userInterfaceStyle="light"
        {...KARTE_ZOOM}
        onRegionChangeComplete={(reg) => insGebiet(karte, reg)}
        onPanDrag={() => folgen && setFolgen(false)}
      >
        <Pisten />
        {mitte ? (
          <Circle center={mitte} radius={radius} strokeColor={ringFarbe} strokeWidth={2} lineDashPattern={[6, 8]}
            fillColor={wegKinder.length ? 'rgba(255,138,0,0.10)' : 'rgba(47,109,255,0.07)'} zIndex={3} />
        ) : null}
        {lehrer
          ? wegKinder.map((k) => (
              <Polyline key={`l-${k.chip}`} coordinates={[{ latitude: lehrer.lat, longitude: lehrer.lng }, { latitude: live[k.chip].lat, longitude: live[k.chip].lng }]}
                strokeColor="#ff8a00" strokeWidth={3} lineDashPattern={[2, 9]} lineCap="round" zIndex={4} />
            ))
          : null}
        {Object.entries(andere).map(([id, p]) => {
          const g = sch.schule?.groups[id];
          if (!g) return null;
          return (
            <Marker key={`g-${id}`} coordinate={{ latitude: p.lat, longitude: p.lng }} anchor={{ x: 0.5, y: 0.5 }} zIndex={8}
              onPress={() => router.navigate('/schule')}>
              <View style={{ alignItems: 'center' }}>
                <View style={[styles.andere, { backgroundColor: g.color || farbe.nacht }]}>
                  <SymbolView name="graduationcap.fill" size={14} tintColor="#fff" />
                </View>
                <View style={styles.schild}>
                  <Text style={styles.schildText} numberOfLines={1}>{`${g.name} · ${g.teacher}`}</Text>
                </View>
              </View>
            </Marker>
          );
        })}
        {kinder.map((k) => {
          const p = live[k.chip];
          if (!p) return null;
          const weg = istWeg(k.chip);
          const alarm = alarme.find((a) => a.chip === k.chip);
          return (
            <Marker key={k.chip} coordinate={{ latitude: p.lat, longitude: p.lng }} anchor={{ x: 0.5, y: 0.5 }} zIndex={weg || alarm ? 30 : 20}
              onPress={() => kindAntippen(k)}>
              <View style={{ alignItems: 'center' }}>
                <View style={[styles.kindRand, weg && { borderColor: '#ff8a00' }, alarm && { borderColor: alarm.type === 'sos' ? farbe.sos : '#ff8a00' }]}>
                  <Punkt name={k.name} color={k.color} groesse={30} />
                </View>
                <View style={[styles.schild, weg && { backgroundColor: '#ff8a00' }]}>
                  <Text style={[styles.schildText, weg && { color: '#fff' }]} numberOfLines={1}>{k.name}</Text>
                </View>
              </View>
            </Marker>
          );
        })}
        {alarme.map((a) =>
          a.pos ? (
            <Marker key={a.id} coordinate={{ latitude: a.pos[0], longitude: a.pos[1] }} anchor={{ x: 0.5, y: 0.5 }} zIndex={45}>
              <View style={[styles.alarm, { backgroundColor: a.type === 'sos' ? farbe.sos : '#ff8a00' }]}>
                <Text style={styles.alarmText}>{a.type === 'sos' ? 'SOS' : t('ops.search')}</Text>
              </View>
            </Marker>
          ) : null,
        )}
        {lehrer ? (
          <Marker coordinate={{ latitude: lehrer.lat, longitude: lehrer.lng }} anchor={{ x: 0.5, y: 0.5 }} zIndex={50}>
            <View style={styles.ich}>
              <Text style={styles.ichText}>{(s.name || '?')[0].toUpperCase()}</Text>
            </View>
          </Marker>
        ) : null}
      </MapView>

      <View style={[styles.oben, { top: insets.top + 6 }]} pointerEvents="box-none">
        <Animated.View entering={FadeInUp.springify().damping(18)}>
          <Kopf />
        </Animated.View>
        {sos ? <SosBanner /> : null}
        {wegKinder.length ? <WegBanner wegKinder={wegKinder} /> : null}
        {sch.meldungen.map((m) => (
          <Animated.View key={m.id} entering={FadeInUp.springify().damping(16)} exiting={FadeOutUp} layout={LinearTransition}>
            <Glas style={styles.meldung}>
              <SymbolView name={(m.icon as SFSymbol) || 'checkmark'} size={18} tintColor={farbe.orange} />
              <Text style={styles.meldungText}>{m.text}</Text>
            </Glas>
          </Animated.View>
        ))}
      </View>

      <View style={[styles.links, { bottom: insets.bottom + 78 }]}>
        <Druck onPress={() => gruppeZeigen()} accessibilityLabel={t('school.showGroup')}>
          <Glas style={styles.gruppeKnopf}>
            <SymbolView name="person.3.fill" size={17} tintColor={farbe.text} />
            <Text style={styles.gruppeKnopfText}>{t('school.showGroup')}</Text>
          </Glas>
        </Druck>
        <Druck
          onPress={() => {
            setFolgen(true);
            gruppeZeigen();
          }}
          accessibilityLabel={t('map.locate')}
        >
          <Glas style={[styles.rund, folgen && { backgroundColor: farbe.blau }]}>
            <SymbolView name={folgen ? 'location.fill' : 'location'} size={20} tintColor={folgen ? '#fff' : farbe.text} />
          </Glas>
        </Druck>
      </View>
    </View>
  );
}

function Kopf() {
  const sch = useSchule();
  const { gruppe, kinder, live, istWeg } = sch;
  const da = kinder.filter((k) => live[k.chip] && !istWeg(k.chip)).length;
  const alle = da === kinder.length && kinder.length > 0;
  const rest = gruppe ? (+heuteUm(gruppe.pickup.time) - +jetzt()) / 60000 : null;
  const bald = rest != null && rest > 0 && rest < 30;
  return (
    <Glas style={styles.kopf}>
      <Druck style={{ flex: 1 }} onPress={() => router.navigate('/leute')} accessibilityLabel={t('school.aria.count', { n: da, total: kinder.length })}>
        <Text style={styles.kopfLabel} numberOfLines={1}>{gruppe?.name || '…'}</Text>
        <Text style={[styles.kopfWert, { color: alle ? farbe.text : '#d56a00' }]}>
          {da}
          <Text style={styles.kopfKlein}>/{kinder.length}</Text>
        </Text>
      </Druck>
      {gruppe ? (
        <Druck onPress={() => router.navigate('/kurs')} style={[styles.pille, bald && { backgroundColor: 'rgba(255,138,0,0.18)' }]}
          accessibilityLabel={t('school.pickup.aria', { time: gruppe.pickup.time, place: gruppe.pickup.place })}>
          <Text style={styles.pilleLabel}>{t('school.pickup.title')}</Text>
          <View style={styles.pilleZeile}>
            <SymbolView name="clock.fill" size={13} tintColor={bald ? '#d56a00' : farbe.text} />
            <Text style={styles.pilleWert}>
              {rest == null ? '–' : rest <= 0 ? t('school.pickup.now') : rest >= 60 ? `${Math.floor(rest / 60)}:${String(Math.floor(rest % 60)).padStart(2, '0')}` : `${Math.ceil(rest)}′`}
            </Text>
          </View>
        </Druck>
      ) : null}
      <Druck onPress={sch.alleSammeln} haptik="mittel" style={[styles.pille, { backgroundColor: '#ffc93c' }]} accessibilityLabel={t('school.gather')}>
        <SymbolView name="iphone.radiowaves.left.and.right" size={20} tintColor={farbe.text} />
      </Druck>
    </Glas>
  );
}

function WegBanner({ wegKinder }: { wegKinder: Kind[] }) {
  const sch = useSchule();
  const { lehrer, live } = sch;
  const weit = wegKinder
    .map((k) => ({ k, d: sch.abstandZu(k.chip) ?? 0 }))
    .sort((a, b) => b.d - a.d)[0];
  const p = live[weit.k.chip];
  const dir = lehrer && p ? himmelsrichtung(richtung([lehrer.lat, lehrer.lng], [p.lat, p.lng]), getLang()) : '';
  return (
    <Animated.View entering={FadeInDown.springify().damping(16)} exiting={FadeOutUp} layout={LinearTransition.springify()} style={styles.weg}>
      <SymbolView name="exclamationmark.triangle.fill" size={20} tintColor="#fff" />
      <View style={{ flex: 1 }}>
        <Text style={styles.wegTitel} numberOfLines={1}>
          {wegKinder.length > 1 ? t('school.away.many', { name: weit.k.name, n: wegKinder.length - 1 }) : t('school.away.one', { name: weit.k.name })}
        </Text>
        <Text style={styles.wegText} numberOfLines={1}>{t('school.away.where', { dist: strecke(weit.d), dir, place: sch.wo(p) })}</Text>
      </View>
      <Druck onPress={() => sch.anpiepsen(wegKinder)} haptik="mittel" style={styles.wegKnopf}>
        <SymbolView name="iphone.radiowaves.left.and.right" size={15} tintColor="#d56a00" />
        <Text style={styles.wegKnopfText}>{t('school.beep')}</Text>
      </Druck>
      <Druck onPress={() => sch.zeige(weit.k.chip)} style={styles.wegRund} accessibilityLabel={t('school.show')}>
        <SymbolView name="scope" size={16} tintColor="#fff" />
      </Druck>
    </Animated.View>
  );
}

function SosBanner() {
  const sch = useSchule();
  const a = sch.alarme.find((x) => x.type === 'sos')!;
  const k = sch.kinder.find((x) => x.chip === a.chip);
  return (
    <Animated.View entering={FadeInDown.springify().damping(16)} exiting={FadeOutUp} layout={LinearTransition.springify()} style={[styles.weg, { backgroundColor: farbe.sos }]}>
      <Puls color="#fff" groesse={10} />
      <View style={{ flex: 1 }}>
        <Text style={styles.wegTitel} numberOfLines={1}>{t('school.sos.title', { name: k?.name || a.chip })}</Text>
        <Text style={styles.wegText} numberOfLines={1}>{a.status === 'new' ? t('school.sos.new') : t('school.sos.coming')}</Text>
      </View>
      <Druck onPress={() => sch.zeige(a.chip)} style={styles.wegKnopf}>
        <SymbolView name="scope" size={15} tintColor={farbe.sos} />
        <Text style={[styles.wegKnopfText, { color: farbe.sos }]}>{t('school.show')}</Text>
      </Druck>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  oben: { position: 'absolute', left: 10, right: 10, gap: 8 },
  kopf: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 16, paddingRight: 6, paddingVertical: 6 },
  kopfLabel: { fontSize: 12, fontWeight: '600', color: farbe.text2 },
  kopfWert: { fontFamily: schrift.titel, fontSize: 26, fontVariant: ['tabular-nums'], letterSpacing: -0.4 },
  kopfKlein: { fontSize: 15, fontFamily: schrift.halbfett, color: farbe.text3 },
  pille: { borderRadius: 16, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: 'rgba(255,255,255,0.75)', alignItems: 'center', minHeight: 46, minWidth: 46, justifyContent: 'center' },
  pilleLabel: { fontSize: 10, fontWeight: '700', color: farbe.text3, textTransform: 'uppercase', letterSpacing: 0.3 },
  pilleZeile: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 },
  pilleWert: { fontSize: 16, fontWeight: '800', color: farbe.text, fontVariant: ['tabular-nums'] },
  weg: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingRight: 8, paddingVertical: 9, borderRadius: 20, borderCurve: 'continuous', backgroundColor: '#ff8a00' },
  wegTitel: { color: '#fff', fontSize: 15, fontWeight: '800' },
  wegText: { color: 'rgba(255,255,255,0.88)', fontSize: 13 },
  wegKnopf: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 36, paddingHorizontal: 11, borderRadius: 18, backgroundColor: '#fff' },
  wegKnopfText: { fontSize: 14, fontWeight: '700', color: '#d56a00' },
  wegRund: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.22)' },
  meldung: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, alignSelf: 'center' },
  meldungText: { fontSize: 15, fontWeight: '600', color: farbe.text, flexShrink: 1 },
  links: { position: 'absolute', left: 14, flexDirection: 'row', gap: 8 },
  rund: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  gruppeKnopf: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 16, borderRadius: 24 },
  gruppeKnopfText: { fontSize: 15, fontWeight: '700', color: farbe.text },
  kindRand: { borderRadius: 20, borderWidth: 3, borderColor: 'transparent', padding: 1 },
  schild: { marginTop: 2, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 },
  schildText: { fontSize: 11, fontWeight: '700', color: farbe.text, maxWidth: 120 },
  andere: { width: 30, height: 30, borderRadius: 9, borderWidth: 2.5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  alarm: { paddingHorizontal: 8, height: 26, borderRadius: 13, borderWidth: 2.5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  alarmText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  ich: { width: 34, height: 34, borderRadius: 11, backgroundColor: farbe.nacht, borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  ichText: { color: '#fff', fontWeight: '800', fontSize: 14 },
});
