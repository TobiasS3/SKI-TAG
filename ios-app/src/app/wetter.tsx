// Wetter am Berg als Blatt: großer Kopf mit Temperatur und Bergkette, Stunden, nächste Tage,
// Wind, Schnee, Nullgradgrenze, Sonne und der Lawinenbericht. Inhalt wie in der Browser-App.

import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useMemo } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { ClipPath, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { LinearGradient as Verlauf } from 'expo-linear-gradient';

import { useGast } from '@/gast/gast';
import { LAWINE_FARBE, WETTER_SYMBOL, bergStation } from '@/gast/hilfen';
import { getLang, grad, strecke, t, zahl } from '@/gast/kern';
import { Druck } from '@/ui/bausteine';
import { farbe, rund, schattenKarte, schrift } from '@/theme';

const sym = (c: string) => (WETTER_SYMBOL[c] || 'cloud.fill') as SFSymbol;
const HIMMEL: Record<string, [string, string]> = {
  sun: ['#2f6dff', '#7fb0ff'], partly: ['#3c64b8', '#8fb3e8'], cloud: ['#56657f', '#9aa6ba'], snow: ['#3d4b6a', '#8e9bb5'],
  fog: ['#6b7486', '#b5bcc8'], rain: ['#3c4a63', '#7d8aa3'], storm: ['#1f2738', '#4d5870'],
};

export default function Wetter() {
  const { wetter: w } = useGast();
  if (!w) {
    return (
      <View style={styles.leer}>
        <SymbolView name="cloud" size={40} tintColor={farbe.text3} />
        <Text style={styles.leise}>{t('weather.unavailable')}</Text>
      </View>
    );
  }
  const oben = bergStation(w);
  const tal = w.stations.find((s: any) => s.id === 'valley') || w.stations[0];
  const locale = getLang() === 'de' ? 'de-AT' : 'en-GB';
  const a = w.avalanche;

  return (
    <ScrollView style={{ backgroundColor: farbe.flaeche }} contentContainerStyle={{ padding: 14, paddingTop: 22, gap: 14, paddingBottom: 60 }}>
      <View style={styles.held}>
        <Verlauf colors={HIMMEL[oben.condition] || HIMMEL.cloud} style={StyleSheet.absoluteFill} />
        {oben.condition === 'snow' ? <Flocken /> : null}
        <View style={{ flexDirection: 'row', padding: 18 }}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <SymbolView name="mountain.2.fill" size={14} tintColor="rgba(255,255,255,0.85)" />
              <Text style={styles.wo}>{`${oben.name}, ${oben.ele} m`}</Text>
            </View>
            <Text style={styles.temp}>{grad(oben.temp)}</Text>
            <Text style={styles.zustand}>{t(`cond.${oben.condition}`)}</Text>
            <Text style={styles.gefuehlt}>
              {t('weather.feels', { t: grad(oben.feels ?? oben.temp) })}  ·  {t('weather.valleyTemp', { t: grad(tal.temp) })}
            </Text>
          </View>
          <SymbolView name={sym(oben.condition)} size={64} type="multicolor" />
        </View>
        <Bergkette stationen={w.stations} />
        {w.hourly?.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stunden}>
            {w.hourly.map((h: any) => (
              <View key={h.time} style={styles.stunde}>
                <Text style={styles.stundeZeit}>{h.time}</Text>
                <SymbolView name={sym(h.condition)} size={22} type="multicolor" />
                <Text style={styles.stundeTemp}>{grad(h.temp)}</Text>
                {h.precip != null ? <Text style={[styles.nass, h.precip >= 40 && { color: '#bfe0ff' }]}>{h.precip}%</Text> : null}
              </View>
            ))}
          </ScrollView>
        ) : null}
        {w.hourly?.length ? <Text style={styles.hinweis}>{t('weather.precipHint')}</Text> : null}
      </View>

      {w.days?.length ? (
        <View style={styles.karte}>
          <Text style={styles.karteTitel}>{t('weather.days')}</Text>
          {w.days.map((d: any, i: number) => (
            <Tag key={d.date} d={d} alle={w.days} name={i === 0 ? t('weather.today') : new Date(`${d.date}T12:00`).toLocaleDateString(locale, { weekday: 'short' })} />
          ))}
        </View>
      ) : null}

      <View style={styles.fakten}>
        <Fakt symbol="wind" titel={t('weather.wind')} wert={`${w.wind.speed} km/h`} unter={`${t('weather.gusts', { speed: w.wind.gusts })} · ${t('weather.windFrom', { dir: w.wind.dir })}`} />
        <Fakt symbol="snowflake" titel={t('weather.snowAt', { name: oben.name })} wert={`${w.snow.mountain} cm`}
          unter={t('weather.snowWhere', { m: oben.ele.toLocaleString(locale), valley: tal.name, cm: w.snow.valley })} />
        <Fakt symbol="cloud.snow" titel={t('weather.fresh')} wert={`${w.snow.fresh} cm`} unter={t('weather.last24h')} />
        <Fakt symbol="thermometer.snowflake" titel={t('weather.freezing')} wert={`${w.freezingLevel} m`} unter={t('weather.freezingHint')} />
        {typeof w.visibility === 'number' ? (
          <Fakt symbol="eye" titel={t('weather.visibility')} wert={w.visibility >= 10000 ? '> 10 km' : strecke(w.visibility)} unter="" />
        ) : null}
        <Fakt symbol="sunrise.fill" titel={t('weather.sun')} wert={t('weather.sunTimes', { rise: w.sunrise, set: w.sunset })}
          unter={w.uv != null ? t('weather.uv', { n: Math.round(w.uv) }) : ''} />
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
        <SymbolView name="mountain.2.fill" size={14} tintColor={farbe.text2} />
        <Text style={styles.abschnitt}>{t('aval.section')}</Text>
      </View>
      <View style={styles.karte}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={styles.karteTitel}>{t('aval.title')}</Text>
          <Druck onPress={() => Linking.openURL(a?.source || 'https://lawinen.report')} style={styles.link}>
            <SymbolView name="link" size={12} tintColor={farbe.blau} />
            <Text style={styles.linkText}>{t('aval.link')}</Text>
          </Druck>
        </View>
        {!a || a.current === false ? (
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Stufe n={0} />
            <View style={{ flex: 1 }}>
              <Text style={styles.faktWert}>{t('aval.noReport')}</Text>
              <Text style={styles.leise}>
                {a?.publishedAt
                  ? t('aval.lastReport', { date: new Date(a.publishedAt).toLocaleDateString(locale, { day: 'numeric', month: 'long' }) })
                  : t('aval.unreachable')}
              </Text>
            </View>
          </View>
        ) : (
          <>
            <View style={{ gap: 10 }}>
              <StufeZeile n={a.levelAbove} wo={a.treeline ? t('aval.above', { m: a.treeline }) : t('aval.all')} />
              {a.treeline ? <StufeZeile n={a.level} wo={t('aval.below', { m: a.treeline })} /> : null}
            </View>
            <View style={styles.skala}>
              {[1, 2, 3, 4, 5].map((n) => (
                <View key={n} style={[styles.skalaTeil, { backgroundColor: LAWINE_FARBE[n] }, n === a.levelAbove && styles.skalaAn]} />
              ))}
            </View>
            {a.problems?.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {a.problems.map((p: string) => (
                  <Text key={p} style={styles.problem}>{t(`aval.problem.${p}`)}</Text>
                ))}
              </View>
            ) : null}
          </>
        )}
        <Text style={styles.leise}>{`${a?.region ? `${a.region}. ` : ''}${t('aval.note')}`}</Text>
      </View>

      <Text style={[styles.leise, { textAlign: 'center' }]}>
        {w.fallback
          ? t('weather.fallback')
          : t('weather.source', { source: w.source, time: new Date(w.updatedAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) })}
      </Text>
    </ScrollView>
  );
}

function Tag({ d, alle, name }: { d: any; alle: any[]; name: string }) {
  const lo = Math.min(...alle.map((x) => x.min));
  const hi = Math.max(...alle.map((x) => x.max));
  const span = Math.max(1, hi - lo);
  return (
    <View style={styles.tag}>
      <Text style={styles.tagName}>{name}</Text>
      <SymbolView name={sym(d.condition)} size={20} type="multicolor" />
      <Text style={styles.tagSchnee}>{d.snow > 0 ? `${d.snow} cm` : ''}</Text>
      <Text style={styles.tagMin}>{grad(d.min)}</Text>
      <View style={styles.spanne}>
        <Verlauf colors={['#5b8cff', '#ff9a1f']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
          style={{ position: 'absolute', top: 0, bottom: 0, borderRadius: 3, left: `${((d.min - lo) / span) * 100}%`, right: `${((hi - d.max) / span) * 100}%` }} />
      </View>
      <Text style={styles.tagMax}>{grad(d.max)}</Text>
    </View>
  );
}

function Fakt({ symbol, titel, wert, unter }: { symbol: SFSymbol; titel: string; wert: string; unter: string }) {
  return (
    <View style={styles.fakt}>
      <SymbolView name={symbol} size={18} tintColor={farbe.blau} />
      <Text style={styles.faktTitel}>{titel}</Text>
      <Text style={styles.faktWert}>{wert}</Text>
      {unter ? <Text style={styles.leise}>{unter}</Text> : null}
    </View>
  );
}

function Stufe({ n }: { n: number }) {
  return (
    <View style={[styles.stufe, { backgroundColor: LAWINE_FARBE[n] }]}>
      <Text style={styles.stufeText}>{n || '–'}</Text>
    </View>
  );
}

function StufeZeile({ n, wo }: { n: number; wo: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Stufe n={n} />
      <View>
        <Text style={styles.faktWert}>{t(`aval.level.${n}`)}</Text>
        <Text style={styles.leise}>{wo}</Text>
      </View>
    </View>
  );
}

/** Schnee fällt langsam durch den Kopf */
function Flocken() {
  const liste = useMemo(() => Array.from({ length: 22 }, (_, i) => ({ i, x: Math.random(), s: 3 + Math.random() * 4, d: 5000 + Math.random() * 5000, v: Math.random() })), []);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {liste.map((f) => (
        <Flocke key={f.i} {...f} />
      ))}
    </View>
  );
}

function Flocke({ x, s, d, v }: { x: number; s: number; d: number; v: number }) {
  const { width } = useWindowDimensions();
  const p = useSharedValue(v);
  useEffect(() => {
    p.value = withDelay(0, withRepeat(withTiming(v + 1, { duration: d, easing: Easing.linear }), -1, false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const st = useAnimatedStyle(() => {
    const q = p.value % 1;
    return { transform: [{ translateX: x * (width - 28) + Math.sin(q * 6.28) * 12 }, { translateY: -10 + q * 420 }], opacity: 0.85 };
  });
  return <Animated.View style={[{ position: 'absolute', width: s, height: s, borderRadius: s / 2, backgroundColor: '#fff' }, st]} />;
}

const REIHE = ['pengelstein', 'hahnenkamm', 'resterhoehe', 'valley', 'horn'];
const KURZ: Record<string, string> = { 'Kitzbüheler Horn': 'Horn' };

/** Bergkette: jeder Berg eine Spitze in passender Höhe, oben seine Temperatur (wie im Browser) */
function Bergkette({ stationen }: { stationen: any[] }) {
  const { width } = useWindowDimensions();
  const W = 360;
  const H = 230;
  const b = useMemo(() => {
    const rang = (s: any) => (REIHE.includes(s.id) ? REIHE.indexOf(s.id) : 99);
    const ort = stationen.find((s) => s.id === 'valley');
    const liste = stationen.filter((s) => s !== ort).sort((x, y) => rang(x) - rang(y));
    if (!liste.length) return null;
    const n = liste.length;
    const lo = Math.min(...liste.map((s) => s.ele)) - 700;
    const hi = Math.max(...liste.map((s) => s.ele));
    const yAus = (e: number) => 196 - ((e - lo) / Math.max(1, hi - lo)) * 124;
    const spitzen = liste.map((s, i) => ({ s, x: (W * (i + 0.5)) / n, y: yAus(s.ele) }));
    const zack = [0.6, -0.8, 0.9, -0.5, 0.7, -0.9, 0.4];
    const pts: [number, number][] = [[0, spitzen[0].y + 58]];
    spitzen.forEach((p, i) => {
      if (!spitzen[i - 1]) pts.push([p.x * 0.5, p.y + 30 + zack[2] * 4]);
      pts.push([p.x, p.y]);
      const nx = spitzen[i + 1];
      if (!nx) return;
      const tief = Math.max(p.y, nx.y) + 40;
      const mx = (p.x + nx.x) / 2;
      pts.push([p.x + (mx - p.x) * 0.42, p.y + (tief - p.y) * 0.5 + zack[i % 7] * 4]);
      pts.push([mx, tief]);
      pts.push([mx + (nx.x - mx) * 0.58, nx.y + (tief - nx.y) * 0.5 + zack[(i + 3) % 7] * 4]);
    });
    const last = spitzen[n - 1];
    pts.push([last.x + (W - last.x) * 0.5, last.y + 32]);
    pts.push([W, last.y + 60]);
    const pfad = (l: [number, number][]) => l.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L');
    const grat = `M0 ${H} L${pfad(pts)} L${W} ${H}Z`;
    const hinten: [number, number][] = [[0, spitzen[0].y + 20]];
    spitzen.forEach((p, i) => {
      const nx = spitzen[i + 1];
      hinten.push([p.x, p.y + 30]);
      if (nx) hinten.push([(p.x + nx.x) / 2, (p.y + nx.y) / 2 + 6]);
    });
    hinten.push([W, last.y + 18]);
    const kappen = spitzen
      .map((p) => {
        const d = 24;
        return `M${p.x - 44} 0 L${p.x + 44} 0 L${p.x + 44} ${p.y + d - 6} L${p.x + 24} ${p.y + d} L${p.x + 11} ${p.y + d - 8} L${p.x} ${p.y + d + 2} L${p.x - 12} ${p.y + d - 7} L${p.x - 26} ${p.y + d + 1} L${p.x - 44} ${p.y + d - 6}Z`;
      })
      .join(' ');
    return { spitzen, grat, hinten: `M0 ${H} L${pfad(hinten)} L${W} ${H}Z`, kappen, linie: `M${pfad(pts)}`, ort };
  }, [stationen]);
  if (!b) return null;
  const breite = width - 28;
  const hoehe = 200;
  return (
    <View style={{ height: hoehe, marginTop: 4 }}>
      <Svg width={breite} height={hoehe} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="wxm" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#1a2a5a" />
            <Stop offset="1" stopColor="#0b1226" />
          </LinearGradient>
          <ClipPath id="wxc">
            <Path d={b.grat} />
          </ClipPath>
        </Defs>
        <Path d={b.hinten} fill="#4a68ad" opacity={0.75} />
        <Path d={b.grat} fill="url(#wxm)" />
        <Path d={b.kappen} fill="#fff" clipPath="url(#wxc)" />
        <Path d={b.linie} fill="none" stroke="#fff" strokeWidth={1.4} strokeLinejoin="round" opacity={0.85} />
      </Svg>
      {b.spitzen.map((p) => (
        <View key={p.s.id || p.s.name} style={[styles.spitze, { left: (Math.min(88, Math.max(12, (p.x / W) * 100)) / 100) * breite - 50, top: (p.y / H) * hoehe - 58 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <SymbolView name={sym(p.s.condition || 'sun')} size={13} type="multicolor" />
            <Text style={styles.spitzeTemp}>{grad(p.s.temp)}</Text>
          </View>
          <Text style={styles.spitzeName} numberOfLines={1}>{KURZ[p.s.name] || p.s.name}</Text>
          <Text style={styles.spitzeHoehe}>{zahl(p.s.ele)} m</Text>
        </View>
      ))}
      {b.ort ? (
        <View style={styles.ort}>
          <SymbolView name={sym(b.ort.condition || 'sun')} size={13} type="multicolor" />
          <Text style={styles.ortText}>{`${b.ort.name} `}<Text style={{ opacity: 0.7 }}>{zahl(b.ort.ele)} m</Text></Text>
          <Text style={styles.spitzeTemp}>{grad(b.ort.temp)}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  leer: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 40 },
  leise: { fontSize: 13, color: farbe.text3, lineHeight: 18 },
  held: { borderRadius: rund.l, overflow: 'hidden', ...schattenKarte },
  wo: { color: 'rgba(255,255,255,0.9)', fontSize: 14, fontWeight: '600' },
  temp: { color: '#fff', fontFamily: schrift.titel, fontSize: 72, letterSpacing: -2, marginTop: -2 },
  zustand: { color: '#fff', fontSize: 18, fontWeight: '700', marginTop: -6 },
  gefuehlt: { color: 'rgba(255,255,255,0.85)', fontSize: 14, marginTop: 4 },
  stunden: { gap: 6, paddingHorizontal: 12, paddingVertical: 12, backgroundColor: 'rgba(11,18,38,0.55)' },
  stunde: { alignItems: 'center', gap: 4, minWidth: 54, paddingVertical: 6, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.08)' },
  stundeZeit: { color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: '600' },
  stundeTemp: { color: '#fff', fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  nass: { color: 'rgba(255,255,255,0.6)', fontSize: 11, fontWeight: '700' },
  hinweis: { color: 'rgba(255,255,255,0.65)', fontSize: 12, paddingHorizontal: 14, paddingBottom: 12, backgroundColor: 'rgba(11,18,38,0.55)' },
  karte: { backgroundColor: farbe.karte, borderRadius: rund.l, padding: 16, gap: 10, ...schattenKarte },
  karteTitel: { fontFamily: schrift.halbfett, fontSize: 17, color: farbe.text },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 34 },
  tagName: { width: 50, fontSize: 15, fontWeight: '600', color: farbe.text },
  tagSchnee: { width: 44, fontSize: 12, color: farbe.blau, fontWeight: '700' },
  tagMin: { width: 36, textAlign: 'right', fontSize: 14, color: farbe.text3, fontVariant: ['tabular-nums'] },
  tagMax: { width: 36, fontSize: 14, fontWeight: '800', color: farbe.text, fontVariant: ['tabular-nums'] },
  spanne: { flex: 1, height: 6, borderRadius: 3, backgroundColor: farbe.linie },
  fakten: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  fakt: { width: '48.5%', flexGrow: 1, backgroundColor: farbe.karte, borderRadius: 20, padding: 14, gap: 4, ...schattenKarte },
  faktTitel: { fontSize: 13, color: farbe.text2, fontWeight: '600', marginTop: 4 },
  faktWert: { fontSize: 19, fontWeight: '800', color: farbe.text },
  abschnitt: { fontSize: 13, fontWeight: '700', color: farbe.text2, textTransform: 'uppercase', letterSpacing: 0.6 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: '#eaf0ff' },
  linkText: { color: farbe.blau, fontSize: 13, fontWeight: '700' },
  stufe: { width: 42, height: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '45deg' }] },
  stufeText: { fontSize: 18, fontWeight: '900', color: farbe.text, transform: [{ rotate: '-45deg' }] },
  skala: { flexDirection: 'row', gap: 4, height: 8 },
  skalaTeil: { flex: 1, borderRadius: 4, opacity: 0.45 },
  skalaAn: { opacity: 1, transform: [{ scaleY: 1.5 }] },
  problem: { fontSize: 13, fontWeight: '700', color: farbe.text, backgroundColor: farbe.flaeche, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, overflow: 'hidden' },
  spitze: { position: 'absolute', width: 100, alignItems: 'center' },
  spitzeTemp: { color: '#fff', fontWeight: '800', fontSize: 14, fontVariant: ['tabular-nums'] },
  spitzeName: { color: '#fff', fontSize: 12, fontWeight: '700' },
  spitzeHoehe: { color: 'rgba(255,255,255,0.75)', fontSize: 11 },
  ort: { position: 'absolute', bottom: 10, left: 14, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(11,18,38,0.6)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  ortText: { color: '#fff', fontSize: 13, fontWeight: '700' },
});
