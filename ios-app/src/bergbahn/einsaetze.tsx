// Bergbahn, Tab „Einsätze“, wie in der Browser-App: Zahlen oben, offene SOS und Suchaufträge (meiner zuerst),
// aufgeklappt mit Ablauf, Person, Aktionen, Fakten, Werkzeugen und Protokoll. Darunter heute erledigt und
// das Protokoll des Tages zum Teilen.

import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Alert, Linking, Share, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';

import { abstand, getLang, himmelsrichtung, isoDay, jetzt, ortBei, richtung, strecke, t, uhr, zahl } from '@/gast/kern';
import { Druck } from '@/ui/bausteine';
import { farbe, rund, schattenKarte, schrift } from '@/theme';
import { istOffen, seitText, useBergbahn, type Einsatz } from './bergbahn';

const REIHE: Record<string, number> = { new: 0, accepted: 1, onsite: 2 };
const ERGEBNISSE: Record<string, string[]> = { sos: ['transport', 'treated', 'false'], search: ['found', 'handedOver', 'false'] };
const ERGEBNIS_SYMBOL: Record<string, SFSymbol> = { transport: 'heart.fill', treated: 'cross.case.fill', false: 'checkmark', found: 'person.2.fill', handedOver: 'person.2.fill' };

export function EinsaetzeBergbahn() {
  const b = useBergbahn();
  const [, setUhr] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setUhr((n) => n + 1), 5000);
    return () => clearInterval(id);
  }, []);
  const me = b.ich?.id;
  const offen = b.einsaetze.filter(istOffen).sort((a, c) => Number(c.staff === me) - Number(a.staff === me) || REIHE[a.status] - REIHE[c.status] || c.at - a.at);
  const fertig = b.einsaetze.filter((a) => !istOffen(a)).sort((a, c) => (c.doneAt || 0) - (a.doneAt || 0));
  const zahlVon = (s: string) => offen.filter((a) => a.status === s).length;

  const protokoll = () => {
    const zeit = (ms?: number | null) => (ms ? uhr(new Date(ms)) : '');
    const zeilen: (string | number)[][] = [['ID', 'Typ', 'Quelle', 'Chip', 'Ort', 'Lat', 'Lng', 'Eingang', 'Angenommen', 'Vor Ort', 'Erledigt', 'Mitarbeiter', 'Ergebnis', 'Reaktion (min)']];
    [...b.einsaetze].sort((a, c) => a.at - c.at).forEach((a) => zeilen.push([
      a.id, a.type, a.source, a.chip, b.wo(a.pos), a.pos[0].toFixed(5), a.pos[1].toFixed(5), zeit(a.at), zeit(a.acceptedAt), zeit(a.onsiteAt), zeit(a.doneAt),
      b.name(a.staff), a.outcome ? t(`ops.outcome.${a.outcome}`) : t(`ops.state.${a.status}`), a.onsiteAt ? Math.round((a.onsiteAt - a.at) / 60000) : '',
    ]));
    const csv = zeilen.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
    Share.share({ title: `skitag-einsaetze-${isoDay()}.csv`, message: csv }).catch(() => {});
  };

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.zahlen}>
        <Zahl n={zahlVon('new')} text={t('ops.stat.new')} heiss={zahlVon('new') > 0} />
        <Zahl n={zahlVon('accepted')} text={t('ops.stat.enroute')} />
        <Zahl n={zahlVon('onsite')} text={t('ops.stat.onsite')} />
        <Zahl n={fertig.filter((a) => a.outcome !== 'cancelled').length} text={t('ops.stat.done')} />
      </View>
      {offen.length ? (
        offen.map((a) => <EinsatzKarte key={a.id} a={a} />)
      ) : (
        <View style={styles.ruhig}>
          <SymbolView name="checkmark.shield.fill" size={34} tintColor={farbe.gut} />
          <Text style={styles.ruhigTitel}>{t('ops.calm.title')}</Text>
          <Text style={[styles.klein, { textAlign: 'center' }]}>{t('ops.calm.text')}</Text>
        </View>
      )}
      {fertig.length ? <Text style={styles.h}>{t('ops.doneToday')}</Text> : null}
      {fertig.length ? (
        <View style={styles.liste}>
          {fertig.map((a, i) => {
            const reaktion = a.onsiteAt ? Math.round((a.onsiteAt - a.at) / 60000) : null;
            return (
              <Druck key={a.id} tief={0.98} style={[styles.fertigZeile, i > 0 && styles.trenn]} onPress={() => { b.zeige(a.pos); router.navigate('/karte'); }}>
                <Text style={styles.fertigZeit}>{uhr(new Date(a.at))}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>{`${a.type === 'search' ? t('ops.search') : 'SOS'} · ${b.wo(a.pos)}`}</Text>
                  <Text style={styles.klein}>{`${b.name(a.staff)}${reaktion != null ? ` · ${t('ops.react', { min: reaktion })}` : ''}`}</Text>
                </View>
                <View style={styles.ergebnisMarke}>
                  <Text style={styles.ergebnisText}>{t(`ops.outcome.${a.outcome}`)}</Text>
                </View>
              </Druck>
            );
          })}
        </View>
      ) : null}
      <Druck style={styles.protokoll} onPress={protokoll}>
        <SymbolView name="square.and.arrow.up" size={17} tintColor={farbe.text} />
        <Text style={styles.protokollText}>{t('ops.export')}</Text>
      </Druck>
      <Text style={styles.klein}>{t('ops.export.hint')}</Text>
    </View>
  );
}

function Zahl({ n, text, heiss }: { n: number; text: string; heiss?: boolean }) {
  return (
    <View style={[styles.zahlBox, heiss && { backgroundColor: farbe.sos }]}>
      <Text style={[styles.zahl, heiss && { color: '#fff' }]}>{n}</Text>
      <Text style={[styles.zahlText, heiss && { color: 'rgba(255,255,255,0.9)' }]} numberOfLines={1}>{text}</Text>
    </View>
  );
}

function statusZeile(a: Einsatz, b: ReturnType<typeof useBergbahn>) {
  const name = b.name(a.staff);
  if (a.status === 'new') return a.staff ? t('ops.status.waiting', { name }) : t('ops.status.nobody');
  if (a.status === 'accepted') {
    const f = b.teamPos[a.staff || '']?.f ?? 0;
    if (f >= 1 && a.staff === b.ich?.id) return t('ops.status.arrivedMe');
    return t('ops.status.enroute', { name, min: Math.max(0, Math.ceil(((1 - f) * (a.eta || 0)) / 60)) });
  }
  if (a.status === 'onsite') {
    return +jetzt() - (a.onsiteAt || 0) < 60000 ? t('ops.status.onsiteNow', { name }) : t('ops.status.onsite', { name, since: seitText(a.onsiteAt || 0, +jetzt()) });
  }
  return t(`ops.outcome.${a.outcome}`);
}

function EinsatzKarte({ a }: { a: Einsatz }) {
  const b = useBergbahn();
  const offen = b.auswahl === a.id;
  const meiner = a.staff === b.ich?.id;
  const suche = a.type === 'search';
  const c = suche ? '#ff8a00' : farbe.sos;
  const f = a.status === 'onsite' ? 1 : b.teamPos[a.staff || '']?.f ?? 0;
  return (
    <Animated.View layout={LinearTransition.springify().damping(20)} style={[styles.karte, meiner && { borderColor: c, borderWidth: 2 }, a.status === 'new' && { backgroundColor: suche ? '#fff6ec' : '#fff1f0' }]}>
      <Druck
        tief={0.985}
        haptik="auswahl"
        style={styles.kopf}
        onPress={() => {
          if (offen) b.setAuswahl(null);
          else {
            b.setAuswahl(a.id);
            const helfer = a.staff && b.teamPos[a.staff]?.pos;
            b.zeige(a.pos, helfer || undefined);
          }
        }}
      >
        <View style={[styles.typ, { backgroundColor: c }]}>
          <SymbolView name={suche ? 'magnifyingglass' : 'light.beacon.max.fill'} size={17} tintColor="#fff" />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <Text style={[styles.art, { color: c }]}>{suche ? t('ops.search') : 'SOS'}</Text>
            <Text style={styles.klein}>{a.id}</Text>
            {meiner ? <Text style={styles.meiner}>{t('ops.mine')}</Text> : null}
          </View>
          <Text style={styles.name} numberOfLines={1}>{suche ? `${a.name} · ${b.wo(a.pos)}` : b.wo(a.pos)}</Text>
          <Text style={styles.klein} numberOfLines={1}>{statusZeile(a, b)}</Text>
        </View>
        <Text style={styles.seit}>{seitText(a.at, +jetzt())}</Text>
      </Druck>
      {a.status === 'accepted' ? (
        <View style={styles.balken}>
          <View style={[styles.balkenFuell, { width: `${Math.round(f * 100)}%`, backgroundColor: c }]} />
        </View>
      ) : null}
      {offen ? <Detail a={a} /> : null}
    </Animated.View>
  );
}

function Detail({ a }: { a: Einsatz }) {
  const b = useBergbahn();
  const [schliessen, setSchliessen] = useState(false);
  const meiner = a.staff === b.ich?.id;
  const von = b.meinePos();
  const d = abstand(von, a.pos);
  const ort = ortBei(a.pos);
  const info = b.chipInfo(a.chip);
  const koord = `${a.pos[0].toFixed(5)}, ${a.pos[1].toFixed(5)}`;
  const schritte: [string, number | null | undefined][] = [['created', a.at], ['accepted', a.acceptedAt], ['onsite', a.onsiteAt], ['done', a.doneAt]];
  const jetztSchritt = schritte.findIndex(([, x]) => !x);
  const person = a.type === 'search' ? t('ops.person.search', { name: a.name || '', by: a.by || '' })
    : info ? t(`ops.person.${info.kind}`, { rental: info.rental, point: info.point, since: info.since })
      : a.source === 'app' ? t('ops.person.app') : t('ops.person.unknown');

  const uebernehmen = () =>
    Alert.alert(t('ops.takeOver.title'), t('ops.takeOver.text', { name: b.name(a.staff) }), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('ops.takeOver'), style: 'destructive', onPress: () => b.annehmen(a) },
    ]);

  return (
    <Animated.View entering={FadeInDown.springify().damping(18)} style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 12 }}>
      <View style={styles.schritte}>
        {schritte.map(([k, at], i) => (
          <View key={k} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
            <View style={[styles.schrittPunkt, at ? { backgroundColor: farbe.gut } : i === jetztSchritt ? { backgroundColor: farbe.orange } : null]} />
            <Text style={[styles.schrittText, i === jetztSchritt && { color: farbe.orange }]} numberOfLines={1}>{t(`ops.step.${k}`)}</Text>
            <Text style={styles.schrittZeit}>{at ? uhr(new Date(at)) : '–'}</Text>
          </View>
        ))}
      </View>
      <View style={styles.person}>
        <SymbolView name={info?.kind === 'kid' || a.type === 'search' ? 'person.2.fill' : 'person.fill'} size={16} tintColor={farbe.text2} />
        <Text style={[styles.klein, { flex: 1, color: farbe.text }]}>{person}</Text>
      </View>

      {a.status !== 'done' ? (
        schliessen ? (
          <View style={{ gap: 8 }}>
            <Text style={styles.frage}>{t('ops.finish.q')}</Text>
            {ERGEBNISSE[a.type].map((o) => (
              <Druck key={o} style={styles.ergebnis} onPress={() => b.erledigt(a, o)}>
                <SymbolView name={ERGEBNIS_SYMBOL[o]} size={18} tintColor={farbe.text} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{t(`ops.outcome.${o}`)}</Text>
                  <Text style={styles.klein}>{t(`ops.outcome.${o}.hint`)}</Text>
                </View>
              </Druck>
            ))}
            <Druck style={[styles.knopf, styles.knopfLeise]} onPress={() => setSchliessen(false)}>
              <Text style={styles.knopfLeiseText}>{t('cancel')}</Text>
            </Druck>
          </View>
        ) : meiner && a.status === 'new' ? (
          <View style={{ gap: 8 }}>
            <Knopf titel={t('ops.accept')} symbol="checkmark" rot onPress={() => b.annehmen(a)} />
            <Knopf titel={t('ops.pass')} symbol="arrowshape.turn.up.right.fill" onPress={() => b.weitergeben(a)} />
          </View>
        ) : meiner && a.status === 'accepted' ? (
          <View style={{ gap: 8 }}>
            <Knopf titel={t('ops.onsite')} symbol="flag.fill" rot onPress={() => b.vorOrt(a)} />
            <Knopf titel={t('ops.showRoute')} symbol="point.topleft.down.to.point.bottomright.curvepath" onPress={() => { b.zeige(von, a.pos); router.navigate('/karte'); }} />
          </View>
        ) : meiner && a.status === 'onsite' ? (
          <Knopf titel={t('ops.finish')} symbol="checkmark.seal.fill" dunkel onPress={() => setSchliessen(true)} />
        ) : a.status === 'new' ? (
          <Knopf titel={t('ops.takeOver')} symbol="checkmark" rot onPress={uebernehmen} />
        ) : null
      ) : null}

      <View style={styles.fakten}>
        <Fakt symbol="mappin.and.ellipse" titel={t('ops.fact.where')} wert={b.wo(a.pos)} />
        <Fakt symbol="mountain.2.fill" titel={t('ops.fact.ele')} wert={ort ? `${zahl(ort.ele)} m` : '–'} />
        <Fakt symbol="point.topleft.down.to.point.bottomright.curvepath" titel={t('ops.fact.fromMe')}
          wert={d < 50 ? t('ops.here') : `${strecke(d)} ${himmelsrichtung(richtung(von, a.pos), getLang())} · ~${Math.ceil((120 + d / 5.5) / 60)} min`} />
        <Fakt symbol="battery.75" titel={t('ops.fact.battery')} wert={a.battery != null ? `${a.battery} %` : '–'} />
        <Fakt symbol="dot.radiowaves.left.and.right" titel={t('ops.fact.chip')} wert={info?.rental ? `${a.chip} · ${info.rental}` : a.chip} />
        <Fakt symbol="light.beacon.max" titel={t('ops.fact.source')} wert={t(`ops.source.${a.source}`)} />
      </View>

      <View style={styles.werkzeuge}>
        <Werkzeug symbol="iphone.radiowaves.left.and.right" titel={t('ops.signal')} onPress={() => b.anpiepsen(a.chip)} />
        <Werkzeug symbol="phone.fill" titel={t('ops.call140')} rot onPress={() => Linking.openURL('tel:140')} />
        {a.phone ? <Werkzeug symbol="phone.fill" titel={a.by || ''} onPress={() => Linking.openURL(`tel:${a.phone!.replace(/\s/g, '')}`)} /> : null}
        <Werkzeug symbol="doc.on.doc" titel={koord} onPress={() => Share.share({ message: koord }).catch(() => {})} />
      </View>

      <View style={{ gap: 4 }}>
        <Text style={styles.h}>{t('ops.log.title')}</Text>
        {[...a.log].reverse().map((e, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
            <Text style={styles.logZeit}>{uhr(new Date(e.at))}</Text>
            <Text style={[styles.klein, { flex: 1 }]}>{t(`ops.log.${e.key}`, { ...e.vars, outcome: e.vars?.outcome ? t(`ops.outcome.${e.vars.outcome}`) : '' })}</Text>
          </View>
        ))}
      </View>
    </Animated.View>
  );
}

function Knopf({ titel, symbol, onPress, rot, dunkel }: { titel: string; symbol: SFSymbol; onPress: () => void; rot?: boolean; dunkel?: boolean }) {
  const bunt = rot || dunkel;
  return (
    <Druck haptik="mittel" onPress={onPress} style={[styles.knopf, rot ? { backgroundColor: farbe.sos } : dunkel ? { backgroundColor: farbe.nacht } : styles.knopfLeise]}>
      <SymbolView name={symbol} size={17} tintColor={bunt ? '#fff' : farbe.text} />
      <Text style={[styles.knopfText, !bunt && { color: farbe.text }]}>{titel}</Text>
    </Druck>
  );
}

function Fakt({ symbol, titel, wert }: { symbol: SFSymbol; titel: string; wert: string }) {
  return (
    <View style={styles.fakt}>
      <SymbolView name={symbol} size={14} tintColor={farbe.text3} />
      <View style={{ flex: 1 }}>
        <Text style={styles.faktTitel}>{titel}</Text>
        <Text style={styles.faktWert}>{wert}</Text>
      </View>
    </View>
  );
}

function Werkzeug({ symbol, titel, onPress, rot }: { symbol: SFSymbol; titel: string; onPress: () => void; rot?: boolean }) {
  return (
    <Druck onPress={onPress} style={[styles.werkzeug, rot && { backgroundColor: 'rgba(255,45,45,0.10)' }]}>
      <SymbolView name={symbol} size={16} tintColor={rot ? farbe.sos : farbe.text} />
      <Text style={[styles.werkzeugText, rot && { color: farbe.sos }]} numberOfLines={1}>{titel}</Text>
    </Druck>
  );
}

const styles = StyleSheet.create({
  zahlen: { flexDirection: 'row', gap: 8 },
  zahlBox: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 18, borderCurve: 'continuous', backgroundColor: farbe.karte },
  zahl: { fontFamily: schrift.titel, fontSize: 24, color: farbe.text, fontVariant: ['tabular-nums'] },
  zahlText: { fontSize: 12, fontWeight: '700', color: farbe.text2 },
  ruhig: { alignItems: 'center', gap: 8, padding: 28, borderRadius: rund.l, backgroundColor: farbe.karte },
  ruhigTitel: { fontFamily: schrift.titel, fontSize: 19, color: farbe.text },
  h: { fontSize: 13, fontWeight: '700', color: farbe.text3, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 6 },
  klein: { fontSize: 14, color: farbe.text2, lineHeight: 19 },
  name: { fontSize: 16, fontWeight: '700', color: farbe.text },
  karte: { backgroundColor: farbe.karte, borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', ...schattenKarte, shadowOpacity: 0.07 },
  kopf: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  typ: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  art: { fontSize: 13, fontWeight: '900', letterSpacing: 0.4 },
  meiner: { fontSize: 11, fontWeight: '800', color: '#fff', backgroundColor: farbe.nacht, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, overflow: 'hidden' },
  seit: { fontSize: 13, fontWeight: '700', color: farbe.text3, fontVariant: ['tabular-nums'] },
  balken: { height: 4, backgroundColor: farbe.flaeche, marginHorizontal: 14, marginBottom: 10, borderRadius: 2, overflow: 'hidden' },
  balkenFuell: { height: '100%', borderRadius: 2 },
  schritte: { flexDirection: 'row', paddingVertical: 10, borderRadius: 16, backgroundColor: farbe.flaeche },
  schrittPunkt: { width: 12, height: 12, borderRadius: 6, backgroundColor: farbe.linie },
  schrittText: { fontSize: 11, fontWeight: '700', color: farbe.text2 },
  schrittZeit: { fontSize: 12, color: farbe.text3, fontVariant: ['tabular-nums'] },
  person: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  frage: { fontSize: 16, fontWeight: '800', color: farbe.text },
  ergebnis: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 12, borderRadius: 16, borderWidth: 1.5, borderColor: farbe.linie },
  knopf: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', height: 50, borderRadius: 25 },
  knopfText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  knopfLeise: { backgroundColor: 'rgba(11,18,38,0.07)' },
  knopfLeiseText: { color: farbe.text, fontSize: 15, fontWeight: '700' },
  fakten: { gap: 8 },
  fakt: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  faktTitel: { fontSize: 11, fontWeight: '700', color: farbe.text3, textTransform: 'uppercase', letterSpacing: 0.3 },
  faktWert: { fontSize: 14, fontWeight: '600', color: farbe.text },
  werkzeuge: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  werkzeug: { flexDirection: 'row', gap: 6, alignItems: 'center', height: 38, paddingHorizontal: 12, borderRadius: 19, backgroundColor: 'rgba(11,18,38,0.06)', maxWidth: '100%' },
  werkzeugText: { fontSize: 13, fontWeight: '700', color: farbe.text, flexShrink: 1 },
  logZeit: { width: 44, fontSize: 13, color: farbe.text3, fontVariant: ['tabular-nums'] },
  liste: { backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', overflow: 'hidden' },
  fertigZeile: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  trenn: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: farbe.linie },
  fertigZeit: { width: 44, fontSize: 14, fontWeight: '700', color: farbe.text2, fontVariant: ['tabular-nums'] },
  ergebnisMarke: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: farbe.flaeche, maxWidth: 110 },
  ergebnisText: { fontSize: 12, fontWeight: '700', color: farbe.text2 },
  protokoll: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', height: 50, borderRadius: 25, borderWidth: 1.5, borderColor: farbe.linie, backgroundColor: farbe.karte, marginTop: 6 },
  protokollText: { fontSize: 15, fontWeight: '700', color: farbe.text },
});
