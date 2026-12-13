// Startseite wie in der Browser-App (views/login/login-view.js): Flug über das Skigebiet, Vorname und
// sechsstelliger Code wie auf dem Mietbeleg. Test-Codes (SKUL38 …) laufen mit Beispieldaten im Handy,
// alle anderen Codes fragt die App beim Server. Nach dem Erfolg: Felder werden grün, die Karte fährt weg,
// ein Skifahrer carvt durchs Bild und ein schwarzer Kreis wächst vom Knopf aus.

import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  LinearTransition,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, SvgXml } from 'react-native-svg';

import { api, type LoginFehler } from '@/data/api';
import { useSitzung } from '@/data/sitzung';
import { api as kernApi, config, getLang, grad, on, setLang, t } from '@/gast/kern';
import { Skifahrer, glatteSpur } from '@/gast/skifahrer';
import { HeroFilm } from '@/login/hero-film';
import { Druck } from '@/ui/bausteine';
import { farbe, rund, schrift } from '@/theme';

const LAENGE = 6;
const AnimPath = Animated.createAnimatedComponent(Path);

const TEST: [string, string][] = [
  ['K7M2X9', 'role.guest'],
  ['BERG27', 'role.staff'],
  ['SKUL38', 'role.school'],
  ['BURO42', 'role.office'],
  ['PRIV55', 'role.private'],
];

const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <circle cx="32" cy="32" r="30" fill="#2f9be0"/>
  <path d="M8 46 L24 22 L32 32 L40 18 L56 46 Z" fill="#ffffff"/>
  <path d="M24 22 L28.5 28.5 L24 27 L20 29 Z M40 18 L45 25.5 L40 24 L36 26 Z" fill="#dbeefb"/>
  <circle cx="48" cy="16" r="7" fill="#e5322d" stroke="#ffffff" stroke-width="2"/>
</svg>`;

/** Fehler der Anmeldung → Text aus Tobis Übersetzungen. „gesperrt“ gibt es dort nicht. */
function fehlerText(f: LoginFehler | 'noName' | 'format') {
  if (f === 'gesperrt') return getLang() === 'en' ? 'Too many attempts. Please wait a few minutes.' : 'Zu viele Versuche. Bitte warten Sie ein paar Minuten.';
  const key = { unbekannt: 'unknown', name: 'name', offline: 'offline', noName: 'noName', format: 'format' }[f];
  return t(`login.error.${key}`);
}

const sauber = (s: string) => s.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, LAENGE);

type Wetter = { stations?: { temp: number }[]; snow?: { mountain?: number } } | null;

export default function Login() {
  const { anmelden } = useSitzung();
  const insets = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();
  const ruhig = useReducedMotion();
  const [, setSprache] = useState(0);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [codeFokus, setCodeFokus] = useState(false);
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<{ text: string; feld: 'name' | 'code' } | null>(null);
  const [erfolg, setErfolg] = useState(false);
  const [weg, setWeg] = useState(false);
  const [fahrer, setFahrer] = useState(false);
  const [demoAuf, setDemoAuf] = useState(false);
  const [wetter, setWetter] = useState<Wetter>(null);
  const [tastatur, setTastatur] = useState(false);
  const [iris, setIris] = useState({ x: W / 2, y: H * 0.8 });
  const nameFeld = useRef<ComponentRef<typeof TextInput>>(null);
  const codeFeld = useRef<ComponentRef<typeof TextInput>>(null);
  const knopf = useRef<ComponentRef<typeof View>>(null);
  const beschaeftigt = useRef(false);

  useEffect(() => on('lang', () => setSprache((n) => n + 1)), []);
  useEffect(() => {
    const a = Keyboard.addListener('keyboardWillShow', () => setTastatur(true));
    const b = Keyboard.addListener('keyboardDidHide', () => setTastatur(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  useEffect(() => {
    let aus = false;
    kernApi
      .getWeather()
      .then((w: Wetter) => !aus && setWetter(w))
      .catch(() => {});
    return () => {
      aus = true;
    };
  }, []);

  // Wackeln: Name oder Code-Felder, je nachdem wo der Fehler liegt
  const wackelName = useSharedValue(0);
  const wackelCode = useSharedValue(0);
  const nameStil = useAnimatedStyle(() => ({ transform: [{ translateX: wackelName.value }] }));
  const codeStil = useAnimatedStyle(() => ({ transform: [{ translateX: wackelCode.value }] }));
  function schuetteln(feld: 'name' | 'code') {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    const v = feld === 'name' ? wackelName : wackelCode;
    v.value = withSequence(
      withTiming(-8, { duration: 84 }),
      withTiming(8, { duration: 84 }),
      withTiming(-8, { duration: 84 }),
      withTiming(8, { duration: 84 }),
      withTiming(0, { duration: 84 }),
    );
  }

  function codeAendern(roh: string) {
    const c = sauber(roh);
    if (c.length > code.length) Haptics.selectionAsync();
    setCode(c);
    setFehler(null);
    // Code fertig → gleich einloggen, fehlt noch der Name, erst dorthin
    if (c.length === LAENGE && c !== code) {
      if (name.trim()) senden(c);
      else nameFeld.current?.focus();
    }
  }

  async function senden(c = code) {
    if (beschaeftigt.current) return;
    if (!name.trim()) {
      setFehler({ text: fehlerText('noName'), feld: 'name' });
      schuetteln('name');
      nameFeld.current?.focus();
      return;
    }
    if (c.length !== LAENGE) {
      setFehler({ text: fehlerText('format'), feld: 'code' });
      schuetteln('code');
      codeFeld.current?.focus();
      return;
    }
    beschaeftigt.current = true;
    setLaedt(true);
    setFehler(null);
    const r = await api.login(c, name);
    if (typeof r === 'string') {
      beschaeftigt.current = false;
      setLaedt(false);
      const feld = r === 'name' ? 'name' : 'code';
      setFehler({ text: fehlerText(r), feld });
      schuetteln(feld);
      (feld === 'name' ? nameFeld : codeFeld).current?.focus();
      return;
    }
    feiern(() => anmelden(r), r.role === 'guest');
  }

  /** Erfolg wie im Browser. Gäste sehen danach „Wie fahren Sie heute?“ mit eigenem Skifahrer. */
  function feiern(weiter: () => void, gast: boolean) {
    Keyboard.dismiss();
    setLaedt(false);
    setErfolg(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (ruhig) {
      setTimeout(weiter, 300);
      return;
    }
    knopf.current?.measureInWindow((x: number, y: number, w: number, h: number) => setIris({ x: x + w / 2, y: y + h / 2 }));
    if (!gast) setTimeout(() => setFahrer(true), 250);
    setTimeout(() => setWeg(true), gast ? 450 : 900);
    setTimeout(weiter, gast ? 1350 : 2400);
  }

  const oben = wetter?.stations?.[wetter.stations.length - 1];
  const tafel: [string, string][] = [['login.board.lifts', `${config.resort.liftsOpen}–${config.resort.liftsClose}`]];
  if (oben) tafel.push(['login.board.temp', grad(oben.temp)]);
  if (wetter?.snow?.mountain != null) tafel.push(['login.board.snow', `${wetter.snow.mountain} cm`]);

  // Abgang: Karte nach unten, Text nach oben, Film zoomt und wird dunkel
  const abgang = useSharedValue(0);
  useEffect(() => {
    if (weg) abgang.value = withTiming(1, { duration: 640, easing: Easing.bezier(0.7, 0, 0.84, 0) });
  }, [weg, abgang]);
  const kartenStil = useAnimatedStyle(() => ({ transform: [{ translateY: abgang.value * H * 0.9 }], opacity: 1 - abgang.value * 0.8 }));
  const textStil = useAnimatedStyle(() => ({ opacity: 1 - abgang.value, transform: [{ translateY: -24 * abgang.value }] }));
  const filmStil = useAnimatedStyle(() => ({ transform: [{ scale: 1 + abgang.value * 0.4 }], opacity: 1 - abgang.value * 0.65 }));

  return (
    <View style={{ flex: 1, backgroundColor: '#1a1a1e' }}>
      <Animated.View style={[StyleSheet.absoluteFill, filmStil]}>
        <HeroFilm breite={W} hoehe={H} pause={tastatur && !erfolg} />
      </Animated.View>
      <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0)']} locations={[0, 0.22]} style={StyleSheet.absoluteFill} />
      <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.35)', 'rgba(0,0,0,0.82)']} locations={[0.4, 0.62, 1]} style={StyleSheet.absoluteFill} />

      <Animated.View style={[styles.kopf, { top: insets.top + 12 }, textStil]}>
        <SvgXml xml={LOGO} width={34} height={34} />
        <Text style={styles.marke}>Ski Tag</Text>
        <View style={{ flex: 1 }} />
        <Druck haptik="auswahl" onPress={() => setLang(getLang() === 'de' ? 'en' : 'de')} style={styles.sprache} accessibilityRole="button">
          <SymbolView name="globe" size={17} tintColor="#fff" />
          <Text style={styles.spracheText}>{t('lang.switch')}</Text>
        </Druck>
      </Animated.View>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end' }} keyboardShouldPersistTaps="handled" scrollEnabled={!erfolg}>
          <Animated.View style={[styles.intro, { minHeight: H * 0.5, paddingTop: insets.top + 90 }, textStil]}>
            <Animated.View entering={FadeIn.duration(600)} style={styles.gebiet}>
              <View style={styles.gebietPunkt} />
              <Text style={styles.gebietText}>{config.resort.name}, Tirol</Text>
            </Animated.View>
            <Animated.Text entering={FadeInDown.delay(80).duration(600)} style={styles.titel}>
              {t('login.title')}
            </Animated.Text>
            <Animated.Text entering={FadeInDown.delay(160).duration(600)} style={styles.lead}>
              {t('login.lead')}
            </Animated.Text>
            <Text onPress={() => Linking.openURL('https://www.openstreetmap.org/copyright')} numberOfLines={1} style={styles.credit}>
              {t('login.filmCredit')}
            </Text>
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(220).springify().damping(20)}>
            <Animated.View style={[styles.karte, { paddingBottom: insets.bottom + 28 }, kartenStil]}>
              <Text style={styles.label}>{t('login.name')}</Text>
              <Animated.View style={nameStil}>
                <TextInput
                  ref={nameFeld}
                  value={name}
                  onChangeText={(v) => {
                    setName(v);
                    setFehler(null);
                  }}
                  style={[styles.name, fehler?.feld === 'name' && styles.feldFehler]}
                  autoCapitalize="words"
                  autoComplete="given-name"
                  textContentType="givenName"
                  autoCorrect={false}
                  maxLength={40}
                  returnKeyType="next"
                  editable={!erfolg}
                  onSubmitEditing={() => (code.length === LAENGE ? senden() : codeFeld.current?.focus())}
                />
              </Animated.View>

              <Text style={[styles.label, { marginTop: 14 }]}>{t('login.label')}</Text>
              <Animated.View style={codeStil}>
                <Pressable onPress={() => codeFeld.current?.focus()} style={styles.felder} accessible={false}>
                  {Array.from({ length: LAENGE }, (_, i) => (
                    <View key={i} style={{ flexDirection: 'row', flex: 1, alignItems: 'center' }}>
                      {i === 3 ? <View style={styles.strich} /> : null}
                      <Feld
                        zeichen={code[i]}
                        aktiv={codeFokus && i === Math.min(code.length, LAENGE - 1)}
                        fehler={fehler?.feld === 'code'}
                        erfolg={erfolg}
                        index={i}
                      />
                    </View>
                  ))}
                </Pressable>
                <TextInput
                  ref={codeFeld}
                  value={code}
                  onChangeText={codeAendern}
                  onFocus={() => setCodeFokus(true)}
                  onBlur={() => setCodeFokus(false)}
                  autoCapitalize="characters"
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  autoCorrect={false}
                  spellCheck={false}
                  maxLength={LAENGE + 2}
                  caretHidden
                  editable={!erfolg}
                  returnKeyType="go"
                  onSubmitEditing={() => senden()}
                  accessibilityLabel={t('login.label')}
                  style={styles.versteckt}
                />
              </Animated.View>

              {fehler ? (
                <Animated.Text entering={FadeIn.duration(180)} style={styles.fehler} accessibilityRole="alert">
                  {fehler.text}
                </Animated.Text>
              ) : null}

              <View ref={knopf} collapsable={false}>
                <Druck
                  haptik="mittel"
                  onPress={() => senden()}
                  disabled={laedt || erfolg}
                  accessibilityRole="button"
                  style={[styles.knopf, erfolg && { backgroundColor: farbe.gut }]}
                >
                  <Text style={styles.knopfText}>{erfolg ? t('login.welcome') : laedt ? t('login.loading') : t('login.button')}</Text>
                  <SymbolView name={erfolg ? 'checkmark' : 'chevron.right'} size={20} weight="semibold" tintColor="#fff" />
                </Druck>
              </View>

              <Text style={styles.hinweis}>{t('login.hint')}</Text>

              <Animated.View layout={LinearTransition} style={styles.tafel}>
                {tafel.map(([k, v], i) => (
                  <Animated.View key={k} entering={FadeIn.duration(300)} style={[styles.tafelZelle, i > 0 && styles.tafelTrenner]}>
                    <Text style={styles.tafelKopf} numberOfLines={1}>
                      {t(k)}
                    </Text>
                    <Text style={styles.tafelWert} numberOfLines={1} adjustsFontSizeToFit>
                      {v}
                    </Text>
                  </Animated.View>
                ))}
              </Animated.View>

              <Druck haptik="auswahl" tief={1} onPress={() => setDemoAuf((a) => !a)} style={styles.demoKopf} accessibilityRole="button">
                <SymbolView name={demoAuf ? 'chevron.down' : 'chevron.right'} size={12} weight="bold" tintColor={farbe.text2} />
                <Text style={styles.demoTitel}>{t('login.demo')}</Text>
              </Druck>
              {demoAuf ? (
                <Animated.View entering={FadeInDown.duration(220)} style={styles.demoListe}>
                  {TEST.map(([c, rolle]) => (
                    <Druck key={c} haptik="auswahl" onPress={() => codeAendern(c)} style={[styles.demoCode, code === c && styles.demoAn]}>
                      <Text style={styles.demoNummer}>{c}</Text>
                      <Text style={styles.demoRolle}>{t(rolle)}</Text>
                    </Druck>
                  ))}
                </Animated.View>
              ) : null}
            </Animated.View>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>

      {erfolg && !ruhig ? <Iris x={iris.x} y={iris.y} los={weg} /> : null}
      {fahrer ? <SkiFahrt breite={W} hoehe={H} /> : null}
    </View>
  );
}

/** Ein Code-Feld: füllt sich orange, bei Fehler rot, bei Erfolg der Reihe nach grün */
function Feld({ zeichen, aktiv, fehler, erfolg, index }: { zeichen?: string; aktiv: boolean; fehler: boolean; erfolg: boolean; index: number }) {
  const pop = useSharedValue(1);
  const hoch = useSharedValue(0);
  const blink = useSharedValue(1);
  useEffect(() => {
    if (zeichen) pop.value = withSequence(withTiming(1.08, { duration: 110 }), withSpring(1, { damping: 12, stiffness: 300 }));
  }, [zeichen, pop]);
  useEffect(() => {
    if (erfolg) hoch.value = withDelay(index * 55, withSpring(1, { damping: 14, stiffness: 220 }));
  }, [erfolg, index, hoch]);
  useEffect(() => {
    if (!aktiv || zeichen) return;
    let an = true;
    const id = setInterval(() => {
      an = !an;
      blink.value = an ? 1 : 0;
    }, 500);
    blink.value = 1;
    return () => clearInterval(id);
  }, [aktiv, zeichen, blink]);
  const stil = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }, { translateY: -4 * hoch.value }] }));
  const strichStil = useAnimatedStyle(() => ({ opacity: blink.value }));
  const grund = erfolg ? farbe.gut : zeichen ? (fehler ? farbe.sos : farbe.orange) : aktiv ? '#fff' : farbe.flaeche;
  return (
    <Animated.View
      style={[
        styles.feld,
        { backgroundColor: grund },
        aktiv && !zeichen && !erfolg ? styles.feldAktiv : null,
        zeichen || erfolg ? styles.feldVoll : styles.feldLeer,
        stil,
      ]}
    >
      {zeichen ? (
        <Text style={styles.feldText}>{zeichen}</Text>
      ) : aktiv ? (
        <Animated.View style={[styles.cursor, strichStil]} />
      ) : null}
    </Animated.View>
  );
}

/** Schwarzer Kreis, der vom Knopf aus über den ganzen Bildschirm wächst */
function Iris({ x, y, los }: { x: number; y: number; los: boolean }) {
  const { width: W, height: H } = useWindowDimensions();
  const r = Math.hypot(Math.max(x, W - x), Math.max(y, H - y)) + 20;
  const s = useSharedValue(0);
  useEffect(() => {
    if (los) s.value = withDelay(180, withTiming(1, { duration: 700, easing: Easing.bezier(0.65, 0, 0.35, 1) }));
  }, [los, s]);
  const stil = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: r, backgroundColor: farbe.nacht }, stil]}
    />
  );
}

/** Skifahrer carvt in einer S-Kurve von oben rechts nach unten links und zieht eine Spur */
function SkiFahrt({ breite: w, hoehe: h }: { breite: number; hoehe: number }) {
  const spur = useMemo(
    () =>
      glatteSpur(
        [
          [w + 60, h * 0.1],
          [w * 0.62, h * 0.3],
          [w * 0.5, h * 0.58],
          [w * 0.22, h * 0.76],
          [-80, h * 0.95],
        ],
        40,
      ),
    [w, h],
  );
  const f = useSharedValue(0);
  useEffect(() => {
    f.value = withTiming(1, { duration: 1750, easing: Easing.bezier(0.45, 0.05, 0.4, 1) });
  }, [f]);
  const spurProps = useAnimatedProps(() => ({ strokeDashoffset: spur.total * (1 - f.value) }));
  const fahrerStil = useAnimatedStyle(() => {
    const len = f.value * spur.total;
    const L = spur.len;
    let i = 1;
    while (i < L.length - 1 && L[i] < len) i += 1;
    // Schwünge wie im Browser: erst nach rechts gekippt, dann links
    const k = f.value;
    const dreh = k < 0.35 ? -8 + (22 * k) / 0.35 : k < 0.65 ? 14 - (24 * (k - 0.35)) / 0.3 : -10 + (16 * (k - 0.65)) / 0.35;
    return { transform: [{ translateX: spur.xs[i] - 32 }, { translateY: spur.ys[i] - 54 }, { rotate: `${dreh}deg` }] };
  });
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
        <AnimPath d={spur.d} stroke="#fff" strokeWidth={18} strokeOpacity={0.22} fill="none" strokeLinecap="round" strokeDasharray={[spur.total, spur.total]} animatedProps={spurProps} />
        <AnimPath d={spur.d} stroke="#fff" strokeWidth={5} fill="none" strokeLinecap="round" strokeDasharray={[spur.total, spur.total]} animatedProps={spurProps} />
      </Svg>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0 }, styles.fahrerSchatten, fahrerStil]}>
        <Skifahrer groesse={64} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  kopf: { position: 'absolute', left: 20, right: 20, zIndex: 4, flexDirection: 'row', alignItems: 'center', gap: 10 },
  marke: { fontFamily: schrift.titel, fontSize: 19, color: '#fff', letterSpacing: -0.4, textShadowColor: 'rgba(0,0,0,0.4)', textShadowRadius: 8 },
  sprache: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  spracheText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  intro: { justifyContent: 'flex-end', paddingHorizontal: 20, paddingBottom: 28 },
  gebiet: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    marginBottom: 12,
    paddingVertical: 6,
    paddingLeft: 10,
    paddingRight: 12,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.38)',
  },
  gebietPunkt: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#ff6a13', boxShadow: '0 0 0 3px rgba(255,106,19,0.3)' },
  gebietText: { color: '#fff', fontSize: 12, fontWeight: '700', letterSpacing: 0.3 },
  titel: { fontFamily: schrift.titel, fontSize: 56, lineHeight: 56, color: '#fff', letterSpacing: -2.4, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 24 },
  lead: { marginTop: 12, maxWidth: 330, fontSize: 18, lineHeight: 25, fontWeight: '500', color: 'rgba(255,255,255,0.88)' },
  credit: { marginTop: 22, fontSize: 11, color: 'rgba(255,255,255,0.6)' },
  karte: {
    backgroundColor: '#fff',
    borderTopLeftRadius: rund.xl,
    borderTopRightRadius: rund.xl,
    borderCurve: 'continuous',
    paddingHorizontal: 20,
    paddingTop: 24,
    boxShadow: '0 -10px 40px rgba(0,0,0,0.25)',
  },
  label: { fontWeight: '700', fontSize: 14, color: farbe.text2, marginBottom: 8 },
  name: {
    height: 56,
    borderRadius: 14,
    borderCurve: 'continuous',
    backgroundColor: farbe.flaeche,
    borderWidth: 1.5,
    borderColor: farbe.linie,
    paddingHorizontal: 16,
    fontSize: 18,
    fontWeight: '600',
    color: farbe.text,
  },
  feldFehler: { borderColor: farbe.sos, borderWidth: 2 },
  felder: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  strich: { width: 14, height: 3, borderRadius: 2, backgroundColor: farbe.linie, marginRight: 7 },
  feld: { flex: 1, height: 64, borderRadius: 14, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  feldLeer: { borderWidth: 1.5, borderColor: farbe.linie },
  feldAktiv: { borderWidth: 2, borderColor: farbe.text, boxShadow: '0 6px 16px rgba(0,0,0,0.1)' },
  feldVoll: { boxShadow: '0 6px 14px rgba(0,0,0,0.2)' },
  feldText: { fontFamily: schrift.titel, fontSize: 32, color: '#fff' },
  cursor: { width: 2, height: 28, backgroundColor: farbe.orange },
  versteckt: { position: 'absolute', left: 0, top: 0, width: 1, height: 1, opacity: 0.01 },
  fehler: { marginTop: 12, fontSize: 14, lineHeight: 19, fontWeight: '600', color: farbe.sos },
  knopf: {
    marginTop: 18,
    height: 58,
    borderRadius: 18,
    borderCurve: 'continuous',
    backgroundColor: farbe.nacht,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 26,
    paddingRight: 22,
  },
  knopfText: { color: '#fff', fontSize: 18, fontFamily: schrift.halbfett },
  hinweis: { marginTop: 12, fontSize: 14, lineHeight: 19, color: farbe.text3 },
  tafel: { flexDirection: 'row', marginTop: 24, paddingTop: 14, borderTopWidth: 1, borderTopColor: farbe.linie },
  tafelZelle: { flexGrow: 1, flexShrink: 1 },
  tafelTrenner: { paddingLeft: 12, marginLeft: 12, borderLeftWidth: 1, borderLeftColor: farbe.linie },
  tafelKopf: { fontSize: 11, fontWeight: '600', color: farbe.text3 },
  tafelWert: { marginTop: 4, fontSize: 22, fontFamily: schrift.halbfett, color: farbe.text, fontVariant: ['tabular-nums'] },
  demoKopf: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 18, paddingVertical: 4, alignSelf: 'flex-start' },
  demoTitel: { fontSize: 14, fontWeight: '600', color: farbe.text2 },
  demoListe: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  demoCode: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: rund.s,
    borderCurve: 'continuous',
    backgroundColor: farbe.flaeche,
    borderWidth: 1,
    borderColor: farbe.linie,
  },
  demoAn: { borderColor: farbe.orange, backgroundColor: '#fff1ea' },
  demoNummer: { fontSize: 15, fontFamily: schrift.halbfett, color: farbe.text, letterSpacing: 1 },
  demoRolle: { fontSize: 13, color: farbe.text2 },
  fahrerSchatten: { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 6, shadowOffset: { width: 0, height: 4 } },
});
