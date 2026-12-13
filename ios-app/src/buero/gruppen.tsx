// Büro, Tab „Gruppen“: jede Gruppe mit Lehrer, Ort, Abholung und wie viele beisammen sind. Aufgeklappt:
// Lehrer anrufen, Kinder mit Abstand und Akku, Gruppe wechseln, letzte „Route nachfahren“ mit Rangliste.

import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';

import { abstand, api, strecke, t, zahl } from '@/gast/kern';
import { Druck, Leer } from '@/ui/bausteine';
import { farbe, rund, schattenKarte, schrift } from '@/theme';
import type { Gruppe } from '@/schule/schule';
import { useBuero } from './buero';

export function GruppenBuero() {
  const b = useBuero();
  const s = b.schule;
  if (!s) return <Leer symbol="hourglass" titel="…" />;
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.kopf}>
        <View style={styles.logo}>
          <SymbolView name="graduationcap.fill" size={20} tintColor="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.titel}>{s.name}</Text>
          {s.office ? <Text style={styles.klein}>{s.office}</Text> : null}
        </View>
      </View>
      <Text style={styles.h}>{t('school.groups')}</Text>
      {Object.entries(s.groups).map(([id, g]) => (
        <GruppenKarte key={id} id={id} g={g} />
      ))}
    </View>
  );
}

function GruppenKarte({ id, g }: { id: string; g: Gruppe }) {
  const b = useBuero();
  const l = b.live[id];
  const offen = b.offen === id;
  const nah = l ? l.kids.filter((p) => abstand([p.lat, p.lng], [l.teacher.lat, l.teacher.lng]) <= (g.radius || 150)).length : 0;
  const fehlt = !!l && nah < g.kids.length;
  const alarm = b.alarme.some((a) => g.kids.some((k) => k.chip === a.chip));
  return (
    <Animated.View layout={LinearTransition.springify().damping(20)} style={[styles.karte, alarm && { borderColor: farbe.sos, borderWidth: 2 }]}>
      <Druck
        tief={0.985}
        haptik="auswahl"
        style={styles.karteKopf}
        onPress={() => {
          b.setOffen(offen ? null : id);
          if (!offen) b.zeige({ gid: id });
        }}
      >
        <View style={[styles.streifen, { backgroundColor: g.color || farbe.blau }]} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{g.name}</Text>
          <Text style={styles.klein} numberOfLines={2}>
            {`${g.teacher} · ${l ? b.wo(l.teacher) : '–'} · ${t('school.pickup.title')} ${g.pickup?.time || ''}`}
          </Text>
        </View>
        <Text style={[styles.zahl, fehlt && { color: '#d56a00' }]}>
          {nah}
          <Text style={styles.zahlKlein}>/{g.kids.length}</Text>
        </Text>
        <SymbolView name="chevron.down" size={13} tintColor={farbe.text3} style={{ transform: [{ rotate: offen ? '180deg' : '0deg' }] }} />
      </Druck>
      {offen ? (
        <Animated.View entering={FadeInDown.springify().damping(18)} style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 10 }}>
          {g.phone ? (
            <Druck style={styles.anruf} onPress={() => Linking.openURL(`tel:${g.phone!.replace(/\s/g, '')}`)}>
              <View style={styles.anrufSymbol}>
                <SymbolView name="phone.fill" size={15} tintColor="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{g.teacher}</Text>
                <Text style={styles.klein}>{`${t('office.teacher')} · ${g.phone}`}</Text>
              </View>
            </Druck>
          ) : null}
          {!g.kids.length ? <Text style={styles.klein}>{t('office.group.empty')}</Text> : null}
          {g.kids.map((k) => {
            const p = b.pos[k.chip];
            const status = !k.chip ? t('office.noChip')
              : !p || !l ? t('ops.chips.noSignal')
                : `${strecke(abstand([p.lat, p.lng], [l.teacher.lat, l.teacher.lng]))} ${t('office.fromTeacher')} · ${p.battery ?? '–'}%`;
            return (
              <View key={k.student || k.chip} style={styles.kind}>
                <View style={[styles.avatar, { backgroundColor: k.color || farbe.blau }]}>
                  <Text style={styles.avatarText}>{k.name[0]}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.kindName} numberOfLines={1}>
                    {k.name}
                    {k.age ? <Text style={styles.klein}>{`  ${t('school.age', { n: k.age })}`}</Text> : null}
                  </Text>
                  <Text style={styles.klein} numberOfLines={1}>{status}</Text>
                </View>
                <Druck style={styles.werkzeug} onPress={() => b.wechseln({ ...k, group: id })}>
                  <SymbolView name="arrow.left.arrow.right" size={13} tintColor={farbe.blau} />
                  <Text style={styles.werkzeugText}>{t('office.move')}</Text>
                </Druck>
              </View>
            );
          })}
          <RoutenRang gid={id} />
          <Druck style={[styles.werkzeug, { alignSelf: 'flex-start', marginTop: 4 }]} onPress={() => router.navigate('/karte')}>
            <SymbolView name="map.fill" size={13} tintColor={farbe.blau} />
            <Text style={styles.werkzeugText}>{t('school.show')}</Text>
          </Druck>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

type Ergebnis = { name: string; color?: string; place?: number; state: 'finished' | 'riding' | 'waiting'; corridor?: number; seconds?: number; deviation?: number; progress?: number };
type RouteInfo = { name: string; runs?: { open?: boolean; results: Ergebnis[] }[] };

/** Letzte Route der Gruppe mit Rangliste (nur ansehen, starten tut der Lehrer) */
function RoutenRang({ gid }: { gid: string }) {
  const [r, setR] = useState<RouteInfo | null | undefined>(undefined);
  useEffect(() => {
    api.listRoutes(gid).then((rs: RouteInfo[]) => setR(rs.find((x) => x.runs?.length) || rs[0] || null)).catch(() => setR(null));
  }, [gid]);
  if (r === undefined) return null;
  const lauf = r?.runs?.[r.runs.length - 1];
  return (
    <View style={styles.rang}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <SymbolView name="point.topleft.down.to.point.bottomright.curvepath" size={14} tintColor={farbe.text2} />
        <Text style={styles.kindName}>{t('office.route.title')}</Text>
        {r ? <Text style={styles.klein} numberOfLines={1}>{`· ${r.name}${lauf?.open ? ` · ${t('route.rank.live')}` : ''}`}</Text> : null}
      </View>
      {!lauf ? (
        <Text style={styles.klein}>{r ? t('route.history.none') : t('office.route.none')}</Text>
      ) : (
        lauf.results.map((x, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text style={[styles.platz, x.place && x.place <= 3 ? { color: ['#c99a00', '#8a97ad', '#b0703a'][x.place - 1] } : null]}>{x.place || ''}</Text>
            <View style={[styles.avatar, { width: 28, height: 28, backgroundColor: x.color || farbe.blau }]}>
              <Text style={[styles.avatarText, { fontSize: 13 }]}>{x.name[0]}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.kindName}>{x.name}</Text>
              <Text style={styles.klein}>
                {x.state === 'finished'
                  ? t('route.rank.sub', { corridor: x.corridor ?? 0, time: `${Math.floor((x.seconds || 0) / 60)}:${String((x.seconds || 0) % 60).padStart(2, '0')}` })
                  : x.state === 'riding' ? t('route.rank.riding', { p: Math.round((x.progress || 0) * 100) }) : t('route.rank.waiting')}
              </Text>
            </View>
            <Text style={styles.wert}>{x.state === 'finished' ? `${zahl(x.deviation || 0, 1)} m` : '–'}</Text>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  kopf: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: rund.l, borderCurve: 'continuous', backgroundColor: farbe.karte },
  logo: { width: 44, height: 44, borderRadius: 14, backgroundColor: farbe.nacht, alignItems: 'center', justifyContent: 'center' },
  titel: { fontFamily: schrift.titel, fontSize: 19, color: farbe.text },
  h: { fontSize: 13, fontWeight: '700', color: farbe.text3, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 6 },
  karte: { backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', overflow: 'hidden', ...schattenKarte, shadowOpacity: 0.06 },
  karteKopf: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, minHeight: 76 },
  streifen: { width: 6, alignSelf: 'stretch', borderRadius: 3 },
  name: { fontSize: 17, fontWeight: '700', color: farbe.text },
  klein: { fontSize: 14, color: farbe.text2, lineHeight: 19 },
  zahl: { fontFamily: schrift.titel, fontSize: 24, color: farbe.text, fontVariant: ['tabular-nums'] },
  zahlKlein: { fontSize: 14, color: farbe.text3 },
  anruf: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: 'rgba(22,180,107,0.10)' },
  anrufSymbol: { width: 34, height: 34, borderRadius: 17, backgroundColor: farbe.gut, alignItems: 'center', justifyContent: 'center' },
  kind: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontFamily: schrift.titel, fontSize: 15 },
  kindName: { fontSize: 15, fontWeight: '700', color: farbe.text },
  werkzeug: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 32, paddingHorizontal: 10, borderRadius: 16, backgroundColor: 'rgba(47,109,255,0.10)' },
  werkzeugText: { fontSize: 13, fontWeight: '700', color: farbe.blau },
  rang: { gap: 8, padding: 12, borderRadius: 16, backgroundColor: farbe.flaeche, marginTop: 4 },
  platz: { width: 18, fontFamily: schrift.titel, fontSize: 16, color: farbe.text3, textAlign: 'center' },
  wert: { fontSize: 15, fontWeight: '800', color: farbe.text, fontVariant: ['tabular-nums'] },
});
