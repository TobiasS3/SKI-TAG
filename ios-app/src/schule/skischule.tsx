// Tab „Skischule“ (Skilehrer): alle Gruppen live, Büro und Leitstelle anrufen.
// Tab „Ausleihe“ (Privatlehrer): geliehene Chips, Schüler eintragen, zurückgeben.
// Darunter das Konto mit Abmelden (statt eines eigenen Tabs, wie das Menü oben rechts im Browser).

import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';

import { useAngemeldet, useSitzung } from '@/data/sitzung';
import { abstand, api, dauer, heuteUm, jetzt, strecke, t } from '@/gast/kern';
import { Druck, Leer } from '@/ui/bausteine';
import { farbe, rund, schrift } from '@/theme';
import { useSchule } from './schule';

const tel = (n: string) => Linking.openURL(`tel:${n.replace(/\s/g, '')}`);

export function SkischuleTab() {
  const sch = useSchule();
  return (
    <View style={{ gap: 14 }}>
      {sch.privat ? <Ausleihe /> : <Gruppen />}
      <Konto />
    </View>
  );
}

function Gruppen() {
  const sch = useSchule();
  const s = sch.schule;
  if (!s) return <Leer symbol="hourglass" titel="…" />;
  return (
    <>
      <View style={styles.kopf}>
        <View style={[styles.logo, { backgroundColor: farbe.nacht }]}>
          <SymbolView name="graduationcap.fill" size={20} tintColor="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.titel}>{s.name}</Text>
          {s.office ? <Text style={styles.klein}>{s.office}</Text> : null}
        </View>
        <Druck style={styles.anruf} onPress={() => tel(s.phone)} accessibilityLabel={t('school.callOffice')}>
          <SymbolView name="phone.fill" size={17} tintColor="#fff" />
        </Druck>
      </View>

      <Text style={styles.h}>{t('school.groups')}</Text>
      <View style={styles.liste}>
        {Object.entries(s.groups).map(([id, g], i) => {
          const meine = id === sch.gid;
          const p = meine ? sch.lehrer : sch.andere[id];
          const d = !meine && p && sch.lehrer ? abstand([sch.lehrer.lat, sch.lehrer.lng], [p.lat, p.lng]) : null;
          const groesse = meine ? sch.kinder.length : g.kids?.length ?? g.size ?? 0;
          return (
            <View key={id} style={[styles.zeile, i > 0 && styles.trenn]}>
              <Druck
                style={styles.zeileHaupt}
                tief={0.98}
                onPress={() => {
                  if (!p) return;
                  router.navigate('/karte');
                }}
              >
                <View style={[styles.abzeichen, { backgroundColor: g.color || farbe.blau }]}>
                  <SymbolView name="graduationcap.fill" size={15} tintColor="#fff" />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.name} numberOfLines={1}>{g.name}</Text>
                    {meine ? <Text style={styles.meine}>{t('school.mine')}</Text> : null}
                  </View>
                  <Text style={styles.klein} numberOfLines={1}>
                    {p ? `${g.teacher} · ${sch.wo(p)}${d != null ? ` · ${strecke(d)}` : ''}` : g.teacher}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.groesse}>{groesse}</Text>
                  {g.level ? <Text style={styles.stufe} numberOfLines={1}>{g.level}</Text> : null}
                </View>
              </Druck>
              {!meine && g.phone ? (
                <Druck style={[styles.anruf, { backgroundColor: 'rgba(22,180,107,0.14)' }]} onPress={() => tel(g.phone!)} accessibilityLabel={t('ops.team.call', { name: g.teacher })}>
                  <SymbolView name="phone.fill" size={15} tintColor={farbe.gut} />
                </Druck>
              ) : (
                <View style={{ width: 40 }} />
              )}
            </View>
          );
        })}
      </View>

      <View style={styles.hilfe}>
        <SymbolView name="cross.case.fill" size={22} tintColor={farbe.sos} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{t('school.help.title')}</Text>
          <Text style={styles.klein}>{t('school.help.text')}</Text>
        </View>
        <Druck style={styles.notruf} haptik="mittel" onPress={() => tel('140')}>
          <SymbolView name="phone.fill" size={14} tintColor="#fff" />
          <Text style={styles.notrufText}>140</Text>
        </Druck>
      </View>
    </>
  );
}

type LeihChip = { chip: string; role?: string; student?: string; name?: string; returned?: string };
type Leihe = { id: string; since: string; place?: string; returnBy: string; status: string; chips: LeihChip[] };

function Ausleihe() {
  const s = useAngemeldet();
  const sch = useSchule();
  const [leihen, setLeihen] = useState<Leihe[] | null>(null);
  const [, setUhr] = useState(0);

  const laden = useCallback(() => {
    if (!sch.schule) return;
    api.getLoans(sch.schule.id, s.name).then((l: Leihe[]) => setLeihen(l)).catch(() => setLeihen([]));
  }, [sch.schule?.id, s.name]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(laden, [laden]);
  useEffect(() => {
    const id = setInterval(() => setUhr((n) => n + 1), 15000);
    return () => clearInterval(id);
  }, []);

  if (!leihen) return <Leer symbol="hourglass" titel="…" />;
  if (!leihen.length) return <Leer symbol="battery.100" titel={t('loan.none')} text={t('loan.none.text')} />;

  const zurueck = (l: Leihe, chips: string[]) =>
    Alert.alert(chips.length > 1 ? t('loan.return.titleMany', { n: chips.length }) : t('loan.return.title', { chip: chips[0] }), t('loan.return.text'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('loan.return.ok'),
        onPress: async () => {
          const r = await api.returnChips(sch.schule!.id, l.id, chips);
          if (!r.ok) return sch.melden(r.error || t('error.generic'), 'exclamationmark.triangle.fill');
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          sch.melden(r.status === 'returned' ? t('loan.allBack') : t('loan.return.done', { n: r.open.length }), 'checkmark');
          laden();
        },
      },
    ]);

  return (
    <>
      {leihen.map((l) => {
        const offen = l.chips.filter((c) => !c.returned);
        const fertig = offen.length === 0;
        const rest = (+heuteUm(l.returnBy) - +jetzt()) / 1000;
        return (
          <Animated.View key={l.id} layout={LinearTransition.springify()} entering={FadeInDown.springify().damping(18)} style={styles.leihe}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={[styles.logo, { backgroundColor: fertig ? farbe.gut : farbe.nacht }]}>
                <SymbolView name={fertig ? 'checkmark' : 'battery.75'} size={18} tintColor="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.klein}>{l.place ? t('loan.from', { place: l.place, time: l.since }) : t('loan.since', { time: l.since })}</Text>
                <Text style={styles.name}>{fertig ? t('loan.allBack') : t('loan.returnBy', { time: l.returnBy })}</Text>
              </View>
              {!fertig ? (
                <Text style={[styles.rest, rest > 0 && rest < 1800 && { color: '#d56a00' }, rest <= 0 && { color: farbe.text }]}>
                  {rest > 0 ? dauer(rest) : t('loan.late')}
                </Text>
              ) : null}
            </View>
            <View style={styles.zahlen}>
              <Zahl n={l.chips.length} text={t('loan.stat.total')} />
              <Zahl n={l.chips.filter((c) => c.name).length} text={t('loan.stat.students')} />
              <Zahl n={l.chips.length - offen.length} text={t('loan.stat.back')} />
            </View>
            <View style={{ gap: 6 }}>
              {l.chips.map((c) => (
                <LeihChipZeile key={c.chip} leihe={l} c={c} onZurueck={() => zurueck(l, [c.chip])} onNeu={laden} />
              ))}
            </View>
            {!fertig ? (
              <>
                <Druck haptik="mittel" style={styles.alleZurueck} onPress={() => zurueck(l, offen.map((c) => c.chip))}>
                  <SymbolView name="arrow.uturn.backward" size={16} tintColor="#fff" />
                  <Text style={styles.alleZurueckText}>{t('loan.returnAll', { n: offen.length })}</Text>
                </Druck>
                <Text style={styles.klein}>
                  {sch.schule?.returnAt ? t('loan.where', { places: sch.schule.returnAt.join(' · ') }) : t('loan.whereAny')}
                </Text>
              </>
            ) : null}
          </Animated.View>
        );
      })}
      <Text style={styles.klein}>{t('loan.foot')}</Text>
    </>
  );
}

function Zahl({ n, text }: { n: number; text: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={styles.zahl}>{n}</Text>
      <Text style={styles.klein}>{text}</Text>
    </View>
  );
}

function LeihChipZeile({ leihe, c, onZurueck, onNeu }: { leihe: Leihe; c: LeihChip; onZurueck: () => void; onNeu: () => void }) {
  const sch = useSchule();
  const [form, setForm] = useState(false);
  const frei = !c.name && c.role !== 'teacher';
  const wer = c.role === 'teacher' ? t('loan.chip.mine') : c.name || t('loan.chip.free');
  return (
    <Animated.View layout={LinearTransition.springify()} style={[styles.chipZeile, c.returned && { opacity: 0.55 }, frei && !c.returned && styles.chipFrei]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={styles.chipNr}>{c.chip.replace('CHIP-', '')}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{wer}</Text>
          <Text style={styles.klein}>{c.returned ? t('loan.chip.back', { time: c.returned }) : t('loan.chip.out')}</Text>
        </View>
        {c.returned ? (
          <SymbolView name="checkmark.circle.fill" size={20} tintColor={farbe.gut} />
        ) : frei ? (
          <Druck style={styles.klein2} onPress={() => setForm((f) => !f)}>
            <SymbolView name={form ? 'xmark' : 'plus'} size={13} tintColor={farbe.blau} />
            <Text style={[styles.klein2Text, { color: farbe.blau }]}>{form ? t('cancel') : t('loan.chip.assign')}</Text>
          </Druck>
        ) : (
          <Druck style={styles.klein2} onPress={onZurueck}>
            <Text style={styles.klein2Text}>{t('loan.chip.return')}</Text>
          </Druck>
        )}
      </View>
      {form ? (
        <SchuelerForm
          chip={c.chip}
          onFertig={async (d) => {
            const r = await api.loanAddStudent(sch.schule!.id, leihe.id, d);
            if (!r.ok) return r.error || t('error.generic');
            setForm(false);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            sch.melden(t('loan.assign.done', { name: d.name }), 'checkmark');
            onNeu();
            return null;
          }}
        />
      ) : null}
    </Animated.View>
  );
}

type SchuelerDaten = { chip: string; name: string; age?: number; level?: string; parent: { name: string; phone: string } };

function SchuelerForm({ chip, onFertig }: { chip: string; onFertig: (d: SchuelerDaten) => Promise<string | null> }) {
  const [name, setName] = useState('');
  const [alter, setAlter] = useState('');
  const [stufe, setStufe] = useState('');
  const [kontakt, setKontakt] = useState('');
  const [telefon, setTelefon] = useState('');
  const [fehler, setFehler] = useState('');
  const [laedt, setLaedt] = useState(false);
  const los = async () => {
    if (!name.trim() || !telefon.trim()) {
      setFehler(`${t('form.firstName')} · ${t('form.phone')}`);
      return;
    }
    setLaedt(true);
    const f = await onFertig({
      chip, name: name.trim(), age: alter ? Number(alter) : undefined, level: stufe.trim() || undefined,
      parent: { name: kontakt.trim() || name.trim(), phone: telefon.trim() },
    });
    setLaedt(false);
    if (f) setFehler(f);
  };
  return (
    <Animated.View entering={FadeInDown.springify().damping(18)} style={{ gap: 8, marginTop: 10 }}>
      <Text style={styles.klein}>{t('loan.assign.text')}</Text>
      <Feld wert={name} setWert={setName} titel={t('form.firstName')} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Feld wert={alter} setWert={(v) => setAlter(v.replace(/\D/g, '').slice(0, 2))} titel={t('form.age')} zahl />
        <Feld wert={stufe} setWert={setStufe} titel={t('school.level')} />
      </View>
      <Feld wert={kontakt} setWert={setKontakt} titel={t('form.contact')} />
      <Feld wert={telefon} setWert={setTelefon} titel={t('form.phone')} telefon />
      {fehler ? <Text style={{ color: farbe.sos, fontWeight: '600' }}>{fehler}</Text> : null}
      <Druck haptik="mittel" style={styles.alleZurueck} onPress={los} disabled={laedt}>
        {laedt ? <ActivityIndicator color="#fff" /> : <Text style={styles.alleZurueckText}>{t('loan.assign.ok')}</Text>}
      </Druck>
    </Animated.View>
  );
}

function Feld({ wert, setWert, titel, zahl, telefon }: { wert: string; setWert: (v: string) => void; titel: string; zahl?: boolean; telefon?: boolean }) {
  return (
    <TextInput
      value={wert}
      onChangeText={setWert}
      placeholder={titel}
      placeholderTextColor={farbe.text3}
      keyboardType={zahl ? 'number-pad' : telefon ? 'phone-pad' : 'default'}
      textContentType={telefon ? 'telephoneNumber' : zahl ? 'none' : 'givenName'}
      style={styles.feld}
      accessibilityLabel={titel}
    />
  );
}

function Konto() {
  const s = useAngemeldet();
  const sch = useSchule();
  const { abmelden } = useSitzung();
  return (
    <View style={[styles.leihe, { marginTop: 10 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={[styles.logo, { backgroundColor: farbe.orange }]}>
          <Text style={{ color: '#fff', fontFamily: schrift.titel, fontSize: 18 }}>{(s.name || '?')[0].toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{sch.gruppe ? `${s.name} · ${sch.gruppe.name}` : s.name}</Text>
          <Text style={styles.klein}>{sch.schule?.name || ''}{s.demo ? ' · Test-Code' : ''}</Text>
        </View>
      </View>
      <Druck
        style={[styles.klein2, { alignSelf: 'stretch', justifyContent: 'center', height: 46, backgroundColor: 'rgba(255,45,45,0.08)' }]}
        onPress={() =>
          Alert.alert(t('logout.title'), t('school.logout.text'), [
            { text: t('cancel'), style: 'cancel' },
            { text: t('logout.ok'), style: 'destructive', onPress: abmelden },
          ])
        }
      >
        <SymbolView name="rectangle.portrait.and.arrow.right" size={16} tintColor={farbe.sos} />
        <Text style={[styles.klein2Text, { color: farbe.sos }]}>{t('logout.ok')}</Text>
      </Druck>
    </View>
  );
}

const styles = StyleSheet.create({
  kopf: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: rund.l, borderCurve: 'continuous', backgroundColor: farbe.karte },
  logo: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  titel: { fontFamily: schrift.titel, fontSize: 19, color: farbe.text },
  klein: { fontSize: 14, color: farbe.text2, lineHeight: 19 },
  anruf: { width: 40, height: 40, borderRadius: 20, backgroundColor: farbe.gut, alignItems: 'center', justifyContent: 'center' },
  h: { fontSize: 13, fontWeight: '700', color: farbe.text3, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 6 },
  liste: { backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', overflow: 'hidden' },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 12 },
  trenn: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: farbe.linie },
  zeileHaupt: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14, paddingVertical: 12 },
  abzeichen: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 16, fontWeight: '700', color: farbe.text, flexShrink: 1 },
  meine: { fontSize: 11, fontWeight: '800', color: farbe.orange, textTransform: 'uppercase' },
  groesse: { fontFamily: schrift.titel, fontSize: 20, color: farbe.text, fontVariant: ['tabular-nums'] },
  stufe: { fontSize: 11, color: farbe.text3, maxWidth: 90 },
  hilfe: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: rund.l, borderCurve: 'continuous', backgroundColor: 'rgba(255,45,45,0.06)' },
  notruf: { flexDirection: 'row', gap: 6, alignItems: 'center', height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: farbe.sos },
  notrufText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  leihe: { backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', padding: 16, gap: 14 },
  rest: { fontFamily: schrift.titel, fontSize: 20, color: farbe.text2, fontVariant: ['tabular-nums'] },
  zahlen: { flexDirection: 'row', paddingVertical: 10, borderRadius: 16, backgroundColor: farbe.flaeche },
  zahl: { fontFamily: schrift.titel, fontSize: 24, color: farbe.text, fontVariant: ['tabular-nums'] },
  chipZeile: { padding: 12, borderRadius: 16, backgroundColor: farbe.flaeche },
  chipFrei: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(47,109,255,0.35)', backgroundColor: 'rgba(47,109,255,0.04)' },
  chipNr: { fontFamily: schrift.titel, fontSize: 17, color: farbe.text2, fontVariant: ['tabular-nums'], width: 46 },
  klein2: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: 'rgba(11,18,38,0.06)' },
  klein2Text: { fontSize: 14, fontWeight: '700', color: farbe.text },
  alleZurueck: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', height: 50, borderRadius: 25, backgroundColor: farbe.nacht },
  alleZurueckText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  feld: { flex: 1, height: 46, borderRadius: 12, backgroundColor: farbe.karte, paddingHorizontal: 14, fontSize: 16, color: farbe.text, borderWidth: 1, borderColor: farbe.linie },
});
