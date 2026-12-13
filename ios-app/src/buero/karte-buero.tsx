// Karte fürs Büro, wie in der Browser-App: jeder Lehrer als Gruppen-Abzeichen, Kinder als kleine Punkte
// in der Gruppenfarbe, SOS und Suchaufträge von Schülern als Banner. Oben: wie viele Kinder am Berg sind.

import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import Animated, { FadeInDown, FadeInUp, FadeOutUp, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { config as appConfig } from '@/config';
import { t } from '@/gast/kern';
import { Druck, Puls } from '@/ui/bausteine';
import { Glas } from '@/ui/glas';
import { KARTE_ZOOM, Pisten, insGebiet } from '@/ui/pisten';
import { farbe, schrift } from '@/theme';
import { useBuero } from './buero';

export function KarteBuero() {
  const b = useBuero();
  const insets = useSafeAreaInsets();
  const karte = useRef<MapView>(null);
  const eingepasst = useRef(false);
  const polster = { top: insets.top + 150, right: 60, bottom: insets.bottom + 140, left: 60 };

  function alleZeigen() {
    const pts = Object.values(b.live).flatMap((g) => [g.teacher, ...g.kids]).map((p) => ({ latitude: p.lat, longitude: p.lng }));
    if (pts.length) karte.current?.fitToCoordinates(pts, { edgePadding: polster, animated: true });
  }

  useEffect(() => {
    if (!eingepasst.current && Object.keys(b.live).length) {
      eingepasst.current = true;
      setTimeout(alleZeigen, 300);
    }
  }, [b.live]); // eslint-disable-line react-hooks/exhaustive-deps

  // „Zeigen“ aus den Listen
  useEffect(() => {
    const z = b.ziel;
    if (!z) return;
    if (z.gid && b.live[z.gid]) {
      const g = b.live[z.gid];
      karte.current?.fitToCoordinates([g.teacher, ...g.kids].map((p) => ({ latitude: p.lat, longitude: p.lng })), { edgePadding: polster, animated: true });
    } else {
      const p = z.pos ? { lat: z.pos[0], lng: z.pos[1] } : z.chip ? b.pos[z.chip] : null;
      if (p) karte.current?.animateCamera({ center: { latitude: p.lat, longitude: p.lng }, zoom: 17 }, { duration: 900 });
    }
  }, [b.ziel?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const gruppen = b.schule?.groups || {};
  const amBerg = b.schueler.filter((k) => b.pos[k.chip]).length;
  const alarm = b.alarme.find((x) => x.type === 'sos') || b.alarme[0];
  const alarmKind = alarm ? b.schueler.find((k) => k.chip === alarm.chip) : null;

  return (
    <View style={{ flex: 1 }}>
      <MapView
        ref={karte}
        style={StyleSheet.absoluteFill}
        initialRegion={{ ...appConfig.resort.center, latitudeDelta: 0.08, longitudeDelta: 0.08 }}
        showsPointsOfInterests={false}
        showsCompass={false}
        mapType="mutedStandard"
        userInterfaceStyle="light"
        {...KARTE_ZOOM}
        onRegionChangeComplete={(reg) => insGebiet(karte, reg)}
      >
        <Pisten />
        {Object.entries(b.live).flatMap(([gid, g]) =>
          g.kids.map((p) => (
            <Marker key={p.chip} coordinate={{ latitude: p.lat, longitude: p.lng }} anchor={{ x: 0.5, y: 0.5 }} zIndex={10} tracksViewChanges={false}>
              <View style={[styles.punkt, { backgroundColor: gruppen[gid]?.color || farbe.blau }]} />
            </Marker>
          )),
        )}
        {Object.entries(b.live).map(([gid, g]) => {
          const gr = gruppen[gid];
          if (!gr) return null;
          return (
            <Marker key={`t-${gid}`} coordinate={{ latitude: g.teacher.lat, longitude: g.teacher.lng }} anchor={{ x: 0.5, y: 0.5 }} zIndex={20}
              onPress={() => {
                b.setOffen(gid);
                b.zeige({ gid });
                router.navigate('/leute');
              }}>
              <View style={{ alignItems: 'center' }}>
                <View style={[styles.abzeichen, { backgroundColor: gr.color || farbe.nacht }]}>
                  <SymbolView name="graduationcap.fill" size={14} tintColor="#fff" />
                </View>
                <View style={styles.schild}>
                  <Text style={styles.schildText} numberOfLines={1}>{`${gr.name} · ${gr.teacher}`}</Text>
                </View>
              </View>
            </Marker>
          );
        })}
        {b.alarme.map((a) =>
          a.pos ? (
            <Marker key={a.id} coordinate={{ latitude: a.pos[0], longitude: a.pos[1] }} anchor={{ x: 0.5, y: 0.5 }} zIndex={40}>
              <View style={[styles.alarm, { backgroundColor: a.type === 'sos' ? farbe.sos : '#ff8a00' }]}>
                <Text style={styles.alarmText}>{a.type === 'sos' ? 'SOS' : t('ops.search')}</Text>
              </View>
            </Marker>
          ) : null,
        )}
      </MapView>

      <View style={[styles.oben, { top: insets.top + 6 }]} pointerEvents="box-none">
        <Animated.View entering={FadeInUp.springify().damping(18)}>
          <Glas style={styles.kopf}>
            <Druck style={{ flex: 1 }} onPress={() => router.navigate('/leute')} accessibilityLabel={t('office.aria.count', { n: amBerg, groups: Object.keys(gruppen).length })}>
              <Text style={styles.kopfLabel}>{t('office.title')}</Text>
              <Text style={styles.kopfWert}>
                {amBerg}
                <Text style={styles.kopfKlein}> {t('office.onHill', { n: Object.keys(gruppen).length })}</Text>
              </Text>
            </Druck>
          </Glas>
        </Animated.View>
        {alarm && alarmKind ? (
          <Animated.View entering={FadeInDown.springify().damping(16)} exiting={FadeOutUp} layout={LinearTransition.springify()}
            style={[styles.banner, { backgroundColor: alarm.type === 'sos' ? farbe.sos : '#ff8a00' }]}>
            <Puls color="#fff" groesse={10} />
            <View style={{ flex: 1 }}>
              <Text style={styles.bannerTitel} numberOfLines={1}>{`${alarm.type === 'sos' ? 'SOS' : t('ops.search')} · ${alarmKind.name} · ${gruppen[alarmKind.group]?.name || ''}`}</Text>
              <Text style={styles.bannerText} numberOfLines={1}>{t(`school.alarm.${alarm.type}.${alarm.status}`)}</Text>
            </View>
            {alarm.pos ? (
              <Druck style={styles.bannerKnopf} onPress={() => b.zeige({ pos: alarm.pos })}>
                <SymbolView name="scope" size={15} tintColor={alarm.type === 'sos' ? farbe.sos : '#d56a00'} />
                <Text style={[styles.bannerKnopfText, { color: alarm.type === 'sos' ? farbe.sos : '#d56a00' }]}>{t('school.show')}</Text>
              </Druck>
            ) : null}
          </Animated.View>
        ) : null}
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
        <Druck onPress={alleZeigen} accessibilityLabel={t('office.showAll')}>
          <Glas style={styles.knopf}>
            <SymbolView name="person.3.fill" size={17} tintColor={farbe.text} />
            <Text style={styles.knopfText}>{t('office.showAll')}</Text>
          </Glas>
        </Druck>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  oben: { position: 'absolute', left: 10, right: 10, gap: 8 },
  kopf: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  kopfLabel: { fontSize: 12, fontWeight: '600', color: farbe.text2 },
  kopfWert: { fontFamily: schrift.titel, fontSize: 26, color: farbe.text, fontVariant: ['tabular-nums'] },
  kopfKlein: { fontSize: 15, fontFamily: schrift.halbfett, color: farbe.text3 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingRight: 8, paddingVertical: 9, borderRadius: 20, borderCurve: 'continuous' },
  bannerTitel: { color: '#fff', fontSize: 15, fontWeight: '800' },
  bannerText: { color: 'rgba(255,255,255,0.88)', fontSize: 13 },
  bannerKnopf: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 36, paddingHorizontal: 11, borderRadius: 18, backgroundColor: '#fff' },
  bannerKnopfText: { fontSize: 14, fontWeight: '700' },
  meldung: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, alignSelf: 'center' },
  meldungText: { fontSize: 15, fontWeight: '600', color: farbe.text, flexShrink: 1 },
  links: { position: 'absolute', left: 14 },
  knopf: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 16, borderRadius: 24 },
  knopfText: { fontSize: 15, fontWeight: '700', color: farbe.text },
  punkt: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: '#fff' },
  abzeichen: { width: 30, height: 30, borderRadius: 9, borderWidth: 2.5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  schild: { marginTop: 2, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 },
  schildText: { fontSize: 11, fontWeight: '700', color: farbe.text, maxWidth: 140 },
  alarm: { paddingHorizontal: 8, height: 26, borderRadius: 13, borderWidth: 2.5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  alarmText: { color: '#fff', fontWeight: '800', fontSize: 12 },
});
