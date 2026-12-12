// Büro, Tab „Schüler“: alle Schüler suchen, neu anlegen (Blatt /neuer-schueler), Gruppe wechseln, Chip tauschen.

import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useMemo, useState } from 'react';
import { Linking, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';

import { t } from '@/gast/kern';
import { Druck, Leer } from '@/ui/bausteine';
import { farbe, schattenKarte, schrift } from '@/theme';
import { useBuero, type Schueler } from './buero';

export function SchuelerBuero() {
  const b = useBuero();
  const [suche, setSuche] = useState('');
  const [offen, setOffen] = useState<string | null>(null);
  const liste = useMemo(() => {
    const q = suche.trim().toLowerCase();
    return b.schueler
      .filter((k) => !q || `${k.name} ${k.parent?.name} ${k.chip} ${b.schule?.groups[k.group]?.name}`.toLowerCase().includes(q))
      .sort((a, c) => a.name.localeCompare(c.name, 'de'));
  }, [b.schueler, suche, b.schule]);
  if (!b.schule) return <Leer symbol="hourglass" titel="…" />;

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={styles.suche}>
          <SymbolView name="magnifyingglass" size={16} tintColor={farbe.text3} />
          <TextInput value={suche} onChangeText={setSuche} placeholder={t('office.search')} placeholderTextColor={farbe.text3} style={styles.sucheFeld} clearButtonMode="while-editing" autoCorrect={false} />
        </View>
        <Druck haptik="mittel" style={styles.neu} onPress={() => router.push('/neuer-schueler')}>
          <SymbolView name="plus" size={15} tintColor="#fff" weight="bold" />
          <Text style={styles.neuText}>{t('office.new')}</Text>
        </Druck>
      </View>
      {!liste.length ? <Text style={styles.klein}>{t('office.search.none')}</Text> : null}
      {liste.map((k) => (
        <Zeile key={k.student || k.chip} k={k} offen={offen === (k.student || k.chip)} umschalten={() => setOffen((o) => (o === (k.student || k.chip) ? null : k.student || k.chip))} />
      ))}
    </View>
  );
}

function Zeile({ k, offen, umschalten }: { k: Schueler; offen: boolean; umschalten: () => void }) {
  const b = useBuero();
  const g = b.schule!.groups[k.group];
  const p = k.chip ? b.pos[k.chip] : null;
  const medizinisch = !!k.note && /allerg/i.test(k.note);
  return (
    <Animated.View layout={LinearTransition.springify().damping(20)} style={styles.karte}>
      <Druck tief={0.985} haptik="auswahl" style={styles.kopf} onPress={umschalten}>
        <View style={[styles.avatar, { backgroundColor: k.color || farbe.blau }]}>
          <Text style={styles.avatarText}>{k.name[0]}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={styles.name} numberOfLines={1}>{k.name}</Text>
            {k.age ? <Text style={styles.alter}>{t('school.age', { n: k.age })}</Text> : null}
            {k.note ? <SymbolView name={medizinisch ? 'heart.fill' : 'exclamationmark.circle.fill'} size={13} tintColor={medizinisch ? farbe.sos : '#d56a00'} /> : null}
          </View>
          <Text style={styles.klein} numberOfLines={1}>{`${g?.name} · ${k.chip ? (p ? b.wo(p) : t('ops.chips.noSignal')) : t('office.noChip')}`}</Text>
        </View>
        <View style={[styles.marke, { backgroundColor: `${g?.color || farbe.blau}22` }]}>
          <Text style={[styles.markeText, { color: g?.color || farbe.blau }]} numberOfLines={1}>{g?.name}</Text>
        </View>
      </Druck>
      {offen ? (
        <Animated.View entering={FadeInDown.springify().damping(18)} style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 10 }}>
          {k.note ? (
            <View style={[styles.hinweis, medizinisch && { backgroundColor: 'rgba(255,45,45,0.08)' }]}>
              <SymbolView name={medizinisch ? 'heart.fill' : 'exclamationmark.circle.fill'} size={15} tintColor={medizinisch ? farbe.sos : '#d56a00'} />
              <Text style={[styles.hinweisText, medizinisch && { color: '#b01515' }]}>{k.note}</Text>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Fakt titel={t('school.level')} wert={k.level || '–'} />
            <Fakt titel={t('office.teacher')} wert={g?.teacher || '–'} />
            <Fakt titel={t('ops.fact.chip')} wert={k.chip || '–'} />
          </View>
          {k.parent ? (
            <Druck style={styles.eltern} onPress={() => Linking.openURL(`tel:${k.parent.phone.replace(/\s/g, '')}`)}>
              <View style={styles.elternSymbol}>
                <SymbolView name="phone.fill" size={15} tintColor="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{k.parent.name}</Text>
                <Text style={styles.klein}>{`${t('school.parent')} · ${k.parent.phone}`}</Text>
              </View>
            </Druck>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Werkzeug symbol="arrow.left.arrow.right" titel={t('office.move')} onPress={() => b.wechseln(k)} />
            <Werkzeug symbol="battery.75" titel={k.chip ? t('office.chip.swap') : t('office.chip.give')} onPress={() => b.chipTauschen(k)} />
            {k.chip ? (
              <Werkzeug
                symbol="scope"
                titel={t('school.show')}
                onPress={() => {
                  b.zeige({ chip: k.chip });
                  router.navigate('/karte');
                }}
              />
            ) : null}
          </View>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

function Fakt({ titel, wert }: { titel: string; wert: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={styles.faktTitel}>{titel}</Text>
      <Text style={styles.faktWert} numberOfLines={2}>{wert}</Text>
    </View>
  );
}

function Werkzeug({ symbol, titel, onPress }: { symbol: Parameters<typeof SymbolView>[0]['name']; titel: string; onPress: () => void }) {
  return (
    <Druck onPress={onPress} haptik="mittel" style={styles.werkzeug}>
      <SymbolView name={symbol} size={17} tintColor={farbe.text} />
      <Text style={styles.werkzeugText} numberOfLines={2}>{titel}</Text>
    </Druck>
  );
}

const styles = StyleSheet.create({
  suche: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, borderRadius: 14, paddingHorizontal: 12, backgroundColor: farbe.karte },
  sucheFeld: { flex: 1, fontSize: 16, color: farbe.text },
  neu: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 46, paddingHorizontal: 14, borderRadius: 14, backgroundColor: farbe.orange },
  neuText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  klein: { fontSize: 14, color: farbe.text2 },
  karte: { backgroundColor: farbe.karte, borderRadius: 20, borderCurve: 'continuous', overflow: 'hidden', ...schattenKarte, shadowOpacity: 0.05 },
  kopf: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, minHeight: 64 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontFamily: schrift.titel, fontSize: 17 },
  name: { fontSize: 16, fontWeight: '700', color: farbe.text, flexShrink: 1 },
  alter: { fontSize: 13, color: farbe.text3, fontWeight: '600' },
  marke: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, maxWidth: 110 },
  markeText: { fontSize: 12, fontWeight: '800' },
  hinweis: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: 14, backgroundColor: 'rgba(255,138,0,0.10)' },
  hinweisText: { flex: 1, fontSize: 15, lineHeight: 20, color: '#7a4300', fontWeight: '600' },
  faktTitel: { fontSize: 11, fontWeight: '700', color: farbe.text3, textTransform: 'uppercase', letterSpacing: 0.3 },
  faktWert: { fontSize: 14, color: farbe.text, fontWeight: '600' },
  eltern: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: 'rgba(22,180,107,0.10)' },
  elternSymbol: { width: 34, height: 34, borderRadius: 17, backgroundColor: farbe.gut, alignItems: 'center', justifyContent: 'center' },
  werkzeug: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 11, paddingHorizontal: 4, borderRadius: 16, backgroundColor: 'rgba(11,18,38,0.06)' },
  werkzeugText: { fontSize: 12.5, fontWeight: '700', color: farbe.text, textAlign: 'center' },
});
