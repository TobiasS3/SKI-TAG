// Suche als Blatt: Hütte, Lift oder Piste (auch nach Nummer, z. B. „21“). Leeres Feld zeigt die Gruppen
// wie im Browser (Talabfahrten, Pisten nach Farbe, Lifte, Parkplätze, Hütten), jede mit ihren Filtern.

import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { useAngemeldet } from '@/data/sitzung';
import { useGast } from '@/gast/gast';
import { config, dauer, t } from '@/gast/kern';
import { DIFF_FARBE } from '@/gast/route-ansicht';
import { useRoute, type Ort } from '@/gast/route';
import { Druck } from '@/ui/bausteine';
import { farbe, rund, schrift } from '@/theme';
import { findPlaces, routeTarget, suggestionGroups } from '@/kern/gast/search.js';

const GRUPPEN_SYMBOL: Record<string, SFSymbol> = {
  valley: 'arrow.down.right', pistes: 'figure.skiing.downhill', lifts: 'cablecar.fill', parking: 'parkingsign', huts: 'house.fill',
};

export default function Suche() {
  const s = useAngemeldet();
  const g = useGast();
  const r = useRoute();
  const [text, setText] = useState('');
  const [gruppe, setGruppe] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');
  const rental = (s as any).rental || (config.fakeData ? 'Hahnenkammbahn' : null);
  const pos = g.ich ? ([g.ich.lat, g.ich.lng] as [number, number]) : null;

  const gruppen: any[] = useMemo(() => (g.skimap ? suggestionGroups({ getPos: () => pos, rental }) : []), [g.skimap]); // eslint-disable-line react-hooks/exhaustive-deps
  const treffer: any[] = useMemo(() => (g.skimap && text.trim() ? findPlaces(text) : []), [text, g.skimap]);
  const offen = gruppen.find((x) => x.id === gruppe);

  const oeffne = (o: Ort) => {
    r.zeigeOrt(o);
    router.push('/ort');
  };

  const liste = offen ? offen.items.filter(offen.filters?.find((f: any) => f.id === filter)?.test || (() => true)) : treffer;
  const vorschlaege = !text.trim() && !offen;

  // Suchfeld, Zurück und Filter stehen als festes Kopfstück IN der Liste. Als eigene View über der Liste
  // hat das Blatt (formSheet) die Liste darübergelegt und das Suchfeld verdeckt.
  const kopf = (
    <View style={styles.kopf}>
      <View style={styles.feld}>
        <SymbolView name="magnifyingglass" size={17} tintColor={farbe.text3} />
        <TextInput
          value={text}
          onChangeText={(v) => {
            setText(v);
            setGruppe(null);
          }}
          placeholder={t('search.placeholder')}
          placeholderTextColor={farbe.text3}
          style={styles.eingabe}
          autoFocus
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
      </View>

      {offen ? (
        <View style={{ paddingHorizontal: 14, gap: 10, paddingBottom: 4 }}>
          <Druck onPress={() => setGruppe(null)} style={styles.zurueck} haptik="auswahl">
            <SymbolView name="chevron.left" size={14} tintColor={farbe.orange} weight="semibold" />
            <Text style={styles.zurueckText}>{t(`search.sg.${offen.id}`)}</Text>
          </Druck>
          {offen.filters ? (
            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={offen.filters}
              keyExtractor={(f: any) => f.id}
              contentContainerStyle={{ gap: 8 }}
              renderItem={({ item: f }: { item: any }) => {
                const n = offen.items.filter(f.test).length;
                return (
                  <Druck haptik="auswahl" onPress={() => setFilter(f.id)} style={[styles.chip, filter === f.id && styles.chipAn]}>
                    {DIFF_FARBE[f.id] ? <View style={[styles.punkt, { backgroundColor: DIFF_FARBE[f.id] }]} /> : null}
                    <Text style={[styles.chipText, filter === f.id && { color: '#fff' }]}>{f.label || t(`search.f.${f.id}`)}</Text>
                    <Text style={[styles.chipZahl, filter === f.id && { color: 'rgba(255,255,255,0.7)' }]}>{n}</Text>
                  </Druck>
                );
              }}
            />
          ) : null}
        </View>
      ) : null}
      {vorschlaege ? <Text style={styles.abschnitt}>{t('search.suggest')}</Text> : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: farbe.flaeche }}>
      {/* Eine Liste für alles: wechselt nicht beim ersten Buchstaben, sonst ginge der Fokus im Suchfeld verloren */}
      <FlatList
        data={vorschlaege ? gruppen : liste}
        keyExtractor={(x: any, i) => (vorschlaege ? `sg-${x.id}` : `${x.type}-${x.name}-${i}`)}
        ListHeaderComponent={kopf}
        stickyHeaderIndices={[0]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: 60 }}
        ItemSeparatorComponent={() => <View style={{ height: vorschlaege ? 10 : 8 }} />}
        ListEmptyComponent={
          vorschlaege ? undefined : (
            <Animated.View entering={FadeIn} style={{ padding: 30, alignItems: 'center', gap: 8 }}>
              <SymbolView name="magnifyingglass" size={30} tintColor={farbe.text3} />
              <Text style={[styles.leise, { textAlign: 'center' }]}>{offen ? t('search.f.none') : t('search.empty')}</Text>
            </Animated.View>
          )
        }
        renderItem={({ item, index }: { item: any; index: number }) =>
          vorschlaege ? (
            <Vorschlag sg={item} index={index} onPress={() => { setGruppe(item.id); setFilter('all'); }} />
          ) : (
            <View style={{ paddingHorizontal: 14 }}>
              <Treffer item={item} index={index} offen={!!offen} filter={filter} oeffne={oeffne} ziel={() => {
                r.setZiel(routeTarget(item, filter));
                router.dismissAll();
                setTimeout(() => router.navigate('/route'), 50);
              }} />
            </View>
          )
        }
      />
    </View>
  );
}

function Vorschlag({ sg, index, onPress }: { sg: any; index: number; onPress: () => void }) {
  return (
    <Animated.View entering={FadeInDown.delay(index * 40).springify().damping(18)} style={{ paddingHorizontal: 14 }}>
      <Druck tief={0.98} haptik="auswahl" onPress={onPress} style={styles.zeile}>
        <View style={[styles.symbol, { backgroundColor: sg.id === 'valley' ? farbe.blau : sg.id === 'huts' ? '#8a4b1f' : farbe.nacht }]}>
          <SymbolView name={GRUPPEN_SYMBOL[sg.id] || 'mappin'} size={17} tintColor="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{t(`search.sg.${sg.id}`)}</Text>
          <Text style={styles.leise}>{t('search.sg.count', { n: sg.items.length })}</Text>
        </View>
        <SymbolView name="chevron.right" size={14} tintColor={farbe.text3} />
      </Druck>
    </Animated.View>
  );
}

type TrefferProps = { item: any; index: number; offen: boolean; filter: string; oeffne: (o: Ort) => void; ziel: () => void };

function Treffer({ item, index, offen, filter, oeffne, ziel }: TrefferProps) {
  return (
    <Druck tief={0.98} haptik="auswahl" onPress={() => oeffne(offen ? routeTargetFuerAnsicht(item) : item)} style={styles.zeile}>
      <Kennung item={item} />
      <View style={{ flex: 1 }}>
        <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
        <Text style={[styles.leise, index === 0 && item.eta != null && { color: farbe.gut, fontWeight: '700' }]} numberOfLines={1}>
          {unterzeile(item, index, filter)}
        </Text>
      </View>
      {offen ? (
        <Druck
          onPress={ziel}
          style={styles.los}
          accessibilityLabel={t('route.show')}
        >
          <SymbolView name="point.topleft.down.to.point.bottomright.curvepath" size={15} tintColor="#fff" />
        </Druck>
      ) : (
        <SymbolView name="chevron.right" size={14} tintColor={farbe.text3} />
      )}
    </Druck>
  );
}

/** Aus der Gruppe ins Ortsblatt: Lift und Piste wie gefunden zeigen, nicht die Talstation */
const routeTargetFuerAnsicht = (item: any) => item;

function unterzeile(item: any, i: number, filter: string) {
  if (item.type === 'parking') {
    const p = item.parking;
    return [String(p.station || '').replace(/ Kitzbüheler Alpen I+$/, ''), p.fee === false ? t('park.free') : p.fee ? t('park.fee') : null].filter(Boolean).join(' · ');
  }
  if (item.eta != null) {
    if (filter === 'park' && item.park) return `${dauer(item.eta)} · ${item.park.name.replace(/Parkplatz /, '')}`;
    return i === 0 ? `${t('search.fastest')} · ${dauer(item.eta)}` : dauer(item.eta);
  }
  if (item.type === 'lift') return item.sub;
  if (item.type === 'piste' && item.hi) return `${t(`diff.${item.diff}`)} · ${Math.round(item.hi - item.lo)} hm`;
  return t(`search.${item.type}`);
}

function Kennung({ item }: { item: any }) {
  if (item.type === 'piste') {
    return (
      <View style={[styles.symbol, { borderRadius: 19, backgroundColor: DIFF_FARBE[item.diff] || farbe.blau }]}>
        <Text style={styles.ref}>{item.ref || ''}</Text>
      </View>
    );
  }
  if (item.type === 'lift' && item.lift?.code) {
    return (
      <View style={[styles.symbol, { backgroundColor: farbe.nacht }]}>
        <Text style={styles.ref}>{item.lift.code}</Text>
      </View>
    );
  }
  const sym: SFSymbol = item.type === 'hut' ? 'house.fill' : item.type === 'parking' ? 'parkingsign' : 'cablecar.fill';
  return (
    <View style={[styles.symbol, { backgroundColor: item.type === 'hut' ? '#8a4b1f' : item.type === 'parking' ? farbe.blau : farbe.nacht }]}>
      <SymbolView name={sym} size={16} tintColor="#fff" />
    </View>
  );
}

const styles = StyleSheet.create({
  kopf: { backgroundColor: farbe.flaeche, paddingTop: 22, paddingBottom: 10 },
  feld: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 14, marginBottom: 10, height: 46, borderRadius: 14, backgroundColor: farbe.karte, paddingHorizontal: 12 },
  eingabe: { flex: 1, fontSize: 17, color: farbe.text, height: '100%' },
  abschnitt: { fontSize: 13, fontWeight: '700', color: farbe.text2, textTransform: 'uppercase', letterSpacing: 0.6, marginHorizontal: 14, marginTop: 4 },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: farbe.karte, borderRadius: rund.m, padding: 12 },
  symbol: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  ref: { color: '#fff', fontWeight: '800', fontSize: 12 },
  name: { fontSize: 16, fontWeight: '700', color: farbe.text },
  leise: { fontSize: 13, color: farbe.text3 },
  zurueck: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  zurueckText: { color: farbe.orange, fontSize: 17, fontFamily: schrift.halbfett },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 34, borderRadius: 17, backgroundColor: '#fff' },
  chipAn: { backgroundColor: farbe.nacht },
  chipText: { fontSize: 14, fontWeight: '700', color: farbe.text },
  chipZahl: { fontSize: 12, fontWeight: '700', color: farbe.text3 },
  punkt: { width: 10, height: 10, borderRadius: 5 },
  los: { width: 36, height: 36, borderRadius: 18, backgroundColor: farbe.orange, alignItems: 'center', justifyContent: 'center' },
});
