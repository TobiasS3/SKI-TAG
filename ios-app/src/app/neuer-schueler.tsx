// Blatt „Neuer Schüler“ fürs Büro, wie das Formular im Browser: Name, Alter, Können, Gruppe, Chip,
// Eltern mit Telefon (für den Notfall) und ein Hinweis wie eine Allergie.

import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useBuero, type BestandChip } from '@/buero/buero';
import { api, t } from '@/gast/kern';
import { Druck } from '@/ui/bausteine';
import { farbe, schrift } from '@/theme';

export default function NeuerSchueler() {
  const b = useBuero();
  const gruppen = Object.entries(b.schule?.groups || {});
  const [frei, setFrei] = useState<BestandChip[]>([]);
  const [name, setName] = useState('');
  const [alter, setAlter] = useState('');
  const [stufe, setStufe] = useState('');
  const [gruppe, setGruppe] = useState(gruppen[0]?.[0] || '');
  const [chip, setChip] = useState<string>('');
  const [eltern, setEltern] = useState('');
  const [telefon, setTelefon] = useState('');
  const [hinweis, setHinweis] = useState('');
  const [fehler, setFehler] = useState('');
  const [laedt, setLaedt] = useState(false);

  useEffect(() => {
    b.freieChips().then((c) => {
      setFrei(c);
      if (c[0]) setChip(c[0].chip);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const anlegen = async () => {
    if (!name.trim() || !telefon.trim() || !gruppe) {
      setFehler(`${t('form.firstName')} · ${t('form.phone')}`);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      return;
    }
    setLaedt(true);
    const r = await api.addStudent(b.schule!.id, {
      name: name.trim(), age: alter ? Number(alter) : undefined, level: stufe.trim() || undefined, group: gruppe, chip: chip || null,
      note: hinweis.trim() || undefined, parent: { name: eltern.trim() || '–', phone: telefon.trim() },
    });
    setLaedt(false);
    if (!r.ok) {
      setFehler(r.error || t('error.generic'));
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    b.melden(t('office.new.done', { name: r.student?.name || name, group: b.schule!.groups[gruppe].name }), 'checkmark');
    router.back();
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: farbe.flaeche }} contentContainerStyle={{ padding: 20, paddingTop: 28, gap: 12, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <Text style={styles.titel}>{t('office.new.title')}</Text>
      <Text style={styles.klein}>{t('office.new.text')}</Text>
      <Feld wert={name} setWert={setName} titel={t('form.firstName')} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Feld wert={alter} setWert={(v) => setAlter(v.replace(/\D/g, '').slice(0, 2))} titel={t('form.age')} tastatur="number-pad" />
        <Feld wert={stufe} setWert={setStufe} titel={t('school.level')} />
      </View>
      <Text style={styles.label}>{t('office.group')}</Text>
      <View style={styles.wahl}>
        {gruppen.map(([id, g]) => (
          <Druck key={id} haptik="auswahl" onPress={() => setGruppe(id)} style={[styles.option, gruppe === id && { backgroundColor: g.color || farbe.blau, borderColor: 'transparent' }]}>
            <Text style={[styles.optionText, gruppe === id && { color: '#fff' }]}>{`${g.name} · ${g.teacher}`}</Text>
          </Druck>
        ))}
      </View>
      <Text style={styles.label}>{t('ops.fact.chip')}</Text>
      <View style={styles.wahl}>
        {frei.slice(0, 12).map((c) => (
          <Druck key={c.chip} haptik="auswahl" onPress={() => setChip(c.chip)} style={[styles.option, chip === c.chip && styles.optionAn]}>
            <Text style={[styles.optionText, chip === c.chip && { color: '#fff' }]}>{`${c.chip.replace('CHIP-', '')} · ${c.battery ?? '–'}%`}</Text>
          </Druck>
        ))}
        <Druck haptik="auswahl" onPress={() => setChip('')} style={[styles.option, !chip && styles.optionAn]}>
          <Text style={[styles.optionText, !chip && { color: '#fff' }]}>{t('office.chip.later')}</Text>
        </Druck>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Feld wert={eltern} setWert={setEltern} titel={t('school.parent')} />
        <Feld wert={telefon} setWert={setTelefon} titel={t('form.phone')} tastatur="phone-pad" />
      </View>
      <Feld wert={hinweis} setWert={setHinweis} titel={t('office.note.ph')} />
      {fehler ? <Text style={styles.fehler}>{fehler}</Text> : null}
      <Druck haptik="mittel" onPress={anlegen} disabled={laedt} style={styles.los}>
        {laedt ? <ActivityIndicator color="#fff" /> : <Text style={styles.losText}>{t('office.new.ok')}</Text>}
      </Druck>
    </ScrollView>
  );
}

function Feld({ wert, setWert, titel, tastatur = 'default' }: { wert: string; setWert: (v: string) => void; titel: string; tastatur?: 'default' | 'number-pad' | 'phone-pad' }) {
  return (
    <TextInput value={wert} onChangeText={setWert} placeholder={titel} placeholderTextColor={farbe.text3} keyboardType={tastatur} style={styles.feld} accessibilityLabel={titel} />
  );
}

const styles = StyleSheet.create({
  titel: { fontFamily: schrift.titel, fontSize: 26, color: farbe.text },
  klein: { fontSize: 15, color: farbe.text2, lineHeight: 20 },
  label: { fontSize: 13, fontWeight: '700', color: farbe.text3, textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 4 },
  feld: { flex: 1, height: 50, borderRadius: 14, backgroundColor: farbe.karte, paddingHorizontal: 14, fontSize: 16, color: farbe.text },
  wahl: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { paddingHorizontal: 12, height: 38, borderRadius: 19, justifyContent: 'center', backgroundColor: farbe.karte, borderWidth: 1, borderColor: farbe.linie },
  optionAn: { backgroundColor: farbe.nacht, borderColor: 'transparent' },
  optionText: { fontSize: 14, fontWeight: '700', color: farbe.text },
  fehler: { color: farbe.sos, fontWeight: '600', fontSize: 15 },
  los: { height: 54, borderRadius: 27, backgroundColor: farbe.orange, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  losText: { color: '#fff', fontSize: 17, fontWeight: '700' },
});
