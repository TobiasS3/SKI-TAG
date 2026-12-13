// Karte: Apple-Karte mit allen Chips. Antippen öffnet das Blatt der Person, „Alle zeigen“ holt alle ins Bild.

import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import Animated, { FadeInUp, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { config } from '@/config';
import { aufFokus } from '@/data/fokus';
import { useLive } from '@/data/live';
import { useAngemeldet } from '@/data/sitzung';
import { KarteGast } from '@/gast/karte-gast';
import { KarteSchule } from '@/schule/karte-schule';
import { KarteBuero } from '@/buero/karte-buero';
import { KarteBergbahn } from '@/bergbahn/karte-bergbahn';
import { usePunkte, type KartenPunkt } from '@/data/punkte';
import { Druck, Puls, Punkt } from '@/ui/bausteine';
import { Glas } from '@/ui/glas';
import { KARTE_ZOOM, Pisten, insGebiet } from '@/ui/pisten';
import { farbe, schrift } from '@/theme';

export default function Karte() {
  const s = useAngemeldet();
  if (s.role === 'guest') return <KarteGast />;
  if (s.role === 'teacher' || s.role === 'private') return <KarteSchule />;
  if (s.role === 'office') return <KarteBuero />;
  if (s.role === 'staff') return <KarteBergbahn />;
  return <KarteTeam />;
}

function KarteTeam() {
  const insets = useSafeAreaInsets();
  const karte = useRef<MapView>(null);
  const { punkte, titel, status, warnung } = usePunkte();
  const { verbunden } = useLive();
  const eingepasst = useRef(false);
  const punkteRef = useRef(punkte);
  punkteRef.current = punkte;

  function alleZeigen(animiert = true) {
    const p = punkteRef.current;
    if (!p.length) return;
    karte.current?.fitToCoordinates(
      p.map((x) => ({ latitude: x.lat, longitude: x.lng })),
      { edgePadding: { top: insets.top + 140, right: 60, bottom: 160, left: 60 }, animated: animiert },
    );
  }

  // Beim ersten Mal, wenn Punkte da sind, alle ins Bild holen
  useEffect(() => {
    if (!eingepasst.current && punkte.length) {
      eingepasst.current = true;
      setTimeout(() => alleZeigen(true), 250);
    }
  }, [punkte.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // „Auf der Karte zeigen“ aus Liste oder Blatt
  useEffect(
    () =>
      aufFokus((chip) => {
        const p = punkteRef.current.find((x) => x.chip === chip);
        if (!p) return;
        eingepasst.current = true;
        karte.current?.animateCamera({ center: { latitude: p.lat, longitude: p.lng }, zoom: 16.5, pitch: 35 }, { duration: 900 });
      }),
    [],
  );

  return (
    <View style={{ flex: 1 }}>
      <MapView
        ref={karte}
        style={StyleSheet.absoluteFill}
        initialRegion={{ ...config.resort.center, latitudeDelta: 0.08, longitudeDelta: 0.08 }}
        showsPointsOfInterests={false}
        showsCompass={false}
        showsScale={false}
        pitchEnabled
        mapType="mutedStandard"
        userInterfaceStyle="light"
        {...KARTE_ZOOM}
        onRegionChangeComplete={(reg) => insGebiet(karte, reg)}
      >
        <Pisten />
        {punkte.map((p) => (
          <Marker
            key={p.chip}
            coordinate={{ latitude: p.lat, longitude: p.lng }}
            anchor={{ x: 0.5, y: 0.5 }}
            zIndex={p.einsatz ? 30 : p.lehrer ? 20 : p.zuWeit ? 15 : 10}
            onPress={() => !p.einsatz && router.push({ pathname: '/person/[chip]', params: { chip: p.chip } })}
          >
            <KartenMarke p={p} />
          </Marker>
        ))}
      </MapView>

      <View style={[styles.oben, { top: insets.top + 8 }]} pointerEvents="box-none">
        <Animated.View entering={FadeInUp.springify().damping(18)} layout={LinearTransition.springify()}>
          <Glas style={styles.kopf}>
            <View style={{ flex: 1 }}>
              <Text style={styles.titel} numberOfLines={1}>
                {titel}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                {verbunden ? <Puls color={warnung ? farbe.orange : farbe.gut} groesse={7} /> : null}
                <Text style={[styles.status, warnung && { color: farbe.orange }]} numberOfLines={1}>
                  {verbunden ? status : 'Verbinde …'}
                </Text>
              </View>
            </View>
            <Druck onPress={() => alleZeigen()} style={styles.rund} accessibilityLabel="Alle zeigen">
              <SymbolView name="scope" size={20} tintColor={farbe.text} />
            </Druck>
          </Glas>
        </Animated.View>
      </View>
    </View>
  );
}

function KartenMarke({ p }: { p: KartenPunkt }) {
  if (p.einsatz) {
    return (
      <View style={{ alignItems: 'center', justifyContent: 'center', width: 44, height: 44 }}>
        <View style={{ position: 'absolute' }}>
          <Puls color={p.farbe} groesse={30} />
        </View>
        <SymbolView name="exclamationmark" size={16} tintColor="#fff" weight="bold" />
      </View>
    );
  }
  return (
    <View style={{ alignItems: 'center' }}>
      {p.zuWeit ? (
        <View style={{ position: 'absolute', top: 4, left: 4 }}>
          <Puls color={farbe.orange} groesse={28} />
        </View>
      ) : null}
      <Punkt name={p.name} color={p.farbe} groesse={p.lehrer ? 36 : 30} lehrer={p.lehrer} />
      <View style={styles.schild}>
        <Text style={styles.schildText} numberOfLines={1}>
          {p.name}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  oben: { position: 'absolute', left: 12, right: 12 },
  kopf: { flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 8, paddingVertical: 10, gap: 10 },
  titel: { fontFamily: schrift.titel, fontSize: 20, color: farbe.text, letterSpacing: -0.3 },
  status: { color: farbe.text2, fontSize: 14 },
  rund: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.7)' },
  schild: { marginTop: 3, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 },
  schildText: { fontSize: 11, fontWeight: '600', color: farbe.text, maxWidth: 80 },
});
