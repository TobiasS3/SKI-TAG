// Eigene Karte statt Apple Maps: zeigt nur unsere Winterkarte, wie die Browser-App (Leaflet).
// Gleiche Bausteine wie react-native-maps (MapView, Marker, Polyline, Circle, animateCamera, fitToCoordinates),
// damit die Ansichten nur den Import tauschen.
//
// Aufbau, von unten nach oben:
//   Umland-Bild (assets/terrain/surround.webp) → Grund-Kacheln Zoom 12 (immer da, nie Lücken)
//   → scharfe Kacheln der aktuellen Stufe (11–15) → Linien und Kreise (eine SVG) → Marker.
// Wischen und Zoomen laufen auf dem UI-Thread (Gesture Handler + Reanimated). Kacheln und Linien werden erst
// nach der Geste neu berechnet, dazwischen nur verschoben und skaliert. Wie Leaflet: alte Kacheln bleiben
// stehen, bis die neuen da sind, darum flackert nichts.

/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  Component,
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Image, Pressable, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle as SvgCircle, Path } from 'react-native-svg';

// ---------------------------------------------------------------------------------------------------------
// Projektion (Web-Mercator, 0..1)

export type LatLng = { latitude: number; longitude: number };
export type Region = LatLng & { latitudeDelta: number; longitudeDelta: number };

const mx = (lng: number) => (lng + 180) / 360;
const my = (lat: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};
const lngVon = (x: number) => x * 360 - 180;
const latVon = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
const ERDE = 40075016.686;

// Winterkarte (Tobis GitHub Pages, tools/bake-terrain.py)
const SEITE = 'https://tobiass3.github.io/SKI-TAG/assets/terrain';
const KACHEL_MIN = 11;
const KACHEL_MAX = 15;
const GRUND_Z = 12;
const GEBIET = { s: 47.25093, w: 12.27017, n: 47.50728, e: 12.49549 };
const UMLAND = { s: 46.80006, w: 11.95312, n: 47.98992, e: 13.00781 };
// So weit lässt sich die Mitte schieben (Gebiet plus Rand, wie limitToArea im Browser)
const RAHMEN = { x0: mx(12.12), x1: mx(12.65), y0: my(47.6), y1: my(47.15) };

// ---------------------------------------------------------------------------------------------------------
// Gemeinsamer Zustand der Karte

type Kamera = { x: number; y: number; z: number };
type Form =
  | { art: 'linie'; pts: [number, number][]; farbe: string; breite: number; strich?: number[]; z: number; n: number }
  | { art: 'kreis'; x: number; y: number; r: number; rand?: string; fuell?: string; breite: number; z: number; n: number };

type Ctx = {
  x: SharedValue<number>;
  y: SharedValue<number>;
  z: SharedValue<number>;
  w: SharedValue<number>;
  h: SharedValue<number>;
  setForm: (id: number, f: Form | null) => void;
};
const KarteCtx = createContext<Ctx | null>(null);
let naechsteId = 1;

// ---------------------------------------------------------------------------------------------------------
// MapView

type Props = {
  style?: StyleProp<ViewStyle>;
  initialRegion?: Region;
  minZoomLevel?: number;
  maxZoomLevel?: number;
  onPanDrag?: () => void;
  onRegionChangeComplete?: (r: Region) => void;
  children?: ReactNode;
  [rest: string]: any; // Apple-Maps-Schalter (mapType, showsCompass …) werden ignoriert
};

type Griff = {
  animateCamera: (c: { center?: LatLng; zoom?: number; [k: string]: any }, o?: { duration?: number }) => void;
  fitToCoordinates: (pts: LatLng[], o?: { edgePadding?: { top: number; right: number; bottom: number; left: number }; animated?: boolean }) => void;
};

const KarteInnen = forwardRef<Griff, Props>(function KarteInnen(
  { style, initialRegion, minZoomLevel = 11, maxZoomLevel = 18, onPanDrag, onRegionChangeComplete, children },
  ref,
) {
  const minZ = Math.max(minZoomLevel, 10);
  const maxZ = Math.min(maxZoomLevel, 19);
  const start = useMemo(() => {
    const r = initialRegion ?? { latitude: 47.428, longitude: 12.372, latitudeDelta: 0.08, longitudeDelta: 0.08 };
    // Breite 390 pt als Schätzung, bis die echte Größe da ist
    const z = Math.log2((390 * 360) / (256 * Math.max(r.longitudeDelta, 1e-4)));
    return { x: mx(r.longitude), y: my(r.latitude), z: Math.min(maxZ, Math.max(minZ, z)) };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const x = useSharedValue(start.x);
  const y = useSharedValue(start.y);
  const z = useSharedValue(start.z);
  const w = useSharedValue(0);
  const h = useSharedValue(0);
  const [groesse, setGroesse] = useState({ w: 0, h: 0 });
  // Stand nach der letzten Geste: danach richten sich Kacheln und Linien
  const [ruhe, setRuhe] = useState<Kamera>(start);

  // Formen (Linien, Kreise) sammeln, gebündelt neu zeichnen
  const formen = useRef(new Map<number, Form>());
  const [formStand, setFormStand] = useState(0);
  const geplant = useRef(false);
  const setForm = useCallback((id: number, f: Form | null) => {
    if (f) formen.current.set(id, f);
    else formen.current.delete(id);
    if (!geplant.current) {
      geplant.current = true;
      requestAnimationFrame(() => {
        geplant.current = false;
        setFormStand((n) => n + 1);
      });
    }
  }, []);

  const melden = useCallback(
    (k: Kamera) => {
      setRuhe(k);
      if (onRegionChangeComplete && groesse.w) {
        const s = 256 * 2 ** k.z;
        const halbW = groesse.w / 2 / s;
        const halbH = groesse.h / 2 / s;
        onRegionChangeComplete({
          latitude: latVon(k.y),
          longitude: lngVon(k.x),
          longitudeDelta: halbW * 2 * 360,
          latitudeDelta: latVon(k.y - halbH) - latVon(k.y + halbH),
        });
      }
    },
    [onRegionChangeComplete, groesse.w, groesse.h],
  );
  const meldenRef = useRef(melden);
  meldenRef.current = melden;
  const meldenJS = useCallback((k: Kamera) => meldenRef.current(k), []);
  const panRef = useRef(onPanDrag);
  panRef.current = onPanDrag;
  const panJS = useCallback(() => panRef.current?.(), []);

  // Nach jeder Bewegung (Geste, Schwung, Animation) einmal melden, wenn alles stillsteht
  const bewegt = useSharedValue(0);
  const ruhig = () => {
    'worklet';
    runOnJS(meldenJS)({ x: x.value, y: y.value, z: z.value });
  };

  const klemmen = () => {
    'worklet';
    x.value = Math.min(RAHMEN.x1, Math.max(RAHMEN.x0, x.value));
    y.value = Math.min(RAHMEN.y1, Math.max(RAHMEN.y0, y.value));
  };

  // --- Gesten ---------------------------------------------------------------------------------------------
  const pan = usePanGesture({
    minDistance: 4,
    onActivate: () => {
      'worklet';
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(z);
      bewegt.value += 1;
      runOnJS(panJS)();
    },
    onUpdate: (e: any) => {
      'worklet';
      const s = 256 * 2 ** z.value;
      x.value -= e.changeX / s;
      y.value -= e.changeY / s;
      klemmen();
    },
    onDeactivate: (e: any) => {
      'worklet';
      const s = 256 * 2 ** z.value;
      let fertig = 0;
      const beide = (ok?: boolean) => {
        'worklet';
        fertig += 1;
        if (fertig === 2 && ok !== false) ruhig();
      };
      x.value = withDecay({ velocity: -e.velocityX / s, deceleration: 0.996, clamp: [RAHMEN.x0, RAHMEN.x1] }, beide);
      y.value = withDecay({ velocity: -e.velocityY / s, deceleration: 0.996, clamp: [RAHMEN.y0, RAHMEN.y1] }, beide);
    },
  });

  const pinch = usePinchGesture({
    onActivate: () => {
      'worklet';
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(z);
      runOnJS(panJS)();
    },
    onUpdate: (e: any) => {
      'worklet';
      const alt = 256 * 2 ** z.value;
      const fx = x.value + (e.focalX - w.value / 2) / alt;
      const fy = y.value + (e.focalY - h.value / 2) / alt;
      z.value = Math.min(maxZ, Math.max(minZ, z.value + Math.log2(e.scaleChange)));
      const neu = 256 * 2 ** z.value;
      x.value = fx - (e.focalX - w.value / 2) / neu;
      y.value = fy - (e.focalY - h.value / 2) / neu;
      klemmen();
    },
    onDeactivate: () => {
      'worklet';
      ruhig();
    },
  });

  const doppel = useTapGesture({
    numberOfTaps: 2,
    onDeactivate: (e: any) => {
      'worklet';
      if (e.canceled) return;
      const alt = 256 * 2 ** z.value;
      const fx = x.value + (e.x - w.value / 2) / alt;
      const fy = y.value + (e.y - h.value / 2) / alt;
      const ziel = Math.min(maxZ, z.value + 1);
      const neu = 256 * 2 ** ziel;
      const opt = { duration: 300, easing: Easing.out(Easing.cubic) };
      z.value = withTiming(ziel, opt);
      x.value = withTiming(fx - (e.x - w.value / 2) / neu, opt);
      y.value = withTiming(fy - (e.y - h.value / 2) / neu, opt, (fertig) => {
        if (fertig) ruhig();
      });
    },
  });
  const gesten = useSimultaneousGestures(pan, pinch, doppel);

  // --- Kamera von außen -----------------------------------------------------------------------------------
  const fliegen = useCallback(
    (ziel: Kamera, dauer: number) => {
      const zz = Math.min(maxZ, Math.max(minZ, ziel.z));
      const tx = Math.min(RAHMEN.x1, Math.max(RAHMEN.x0, ziel.x));
      const ty = Math.min(RAHMEN.y1, Math.max(RAHMEN.y0, ziel.y));
      const opt = { duration: dauer, easing: Easing.inOut(Easing.cubic) };
      if (dauer <= 0) {
        x.value = tx;
        y.value = ty;
        z.value = zz;
        melden({ x: tx, y: ty, z: zz });
        return;
      }
      z.value = withTiming(zz, opt);
      x.value = withTiming(tx, opt);
      y.value = withTiming(ty, opt, (fertig) => {
        'worklet';
        if (fertig) runOnJS(meldenJS)({ x: tx, y: ty, z: zz });
      });
    },
    [x, y, z, minZ, maxZ, melden, meldenJS],
  );

  useImperativeHandle(
    ref,
    () => ({
      animateCamera: (c, o) => {
        fliegen(
          { x: c.center ? mx(c.center.longitude) : x.value, y: c.center ? my(c.center.latitude) : y.value, z: c.zoom ?? z.value },
          o?.duration ?? 500,
        );
      },
      fitToCoordinates: (pts, o) => {
        if (!pts.length) return;
        const pad = o?.edgePadding ?? { top: 40, right: 40, bottom: 40, left: 40 };
        const xs = pts.map((p) => mx(p.longitude));
        const ys = pts.map((p) => my(p.latitude));
        const x0 = Math.min(...xs);
        const x1 = Math.max(...xs);
        const y0 = Math.min(...ys);
        const y1 = Math.max(...ys);
        const bw = Math.max(40, (w.value || 390) - pad.left - pad.right);
        const bh = Math.max(40, (h.value || 800) - pad.top - pad.bottom);
        const s = Math.min(bw / Math.max(x1 - x0, 1e-9), bh / Math.max(y1 - y0, 1e-9));
        const zz = Math.min(17, Math.log2(s / 256));
        const sz = 256 * 2 ** Math.min(maxZ, Math.max(minZ, zz));
        // Mitte so verschieben, dass der Rahmen ohne die Ränder zentriert ist
        const cx = (x0 + x1) / 2 + (pad.right - pad.left) / 2 / sz;
        const cy = (y0 + y1) / 2 + (pad.bottom - pad.top) / 2 / sz;
        fliegen({ x: cx, y: cy, z: zz }, o?.animated === false ? 0 : 700);
      },
    }),
    [fliegen, x, y, z, w, h, minZ, maxZ],
  );

  // Stufen der scharfen Kacheln: die aktuelle zuletzt (oben), die vorige darunter, bis die neue da ist
  const stufe = Math.min(KACHEL_MAX, Math.max(KACHEL_MIN, Math.round(ruhe.z)));
  const [stufen, setStufen] = useState<{ stufe: number; ruhe: Kamera }[]>([{ stufe, ruhe }]);
  useEffect(() => {
    setStufen((alt) => [...alt.filter((a) => a.stufe !== stufe).slice(-1), { stufe, ruhe }]);
    const id = setTimeout(() => setStufen((alt) => alt.filter((a) => a.stufe === stufe)), 1500);
    return () => clearTimeout(id);
  }, [stufe, ruhe]);

  const ctx = useMemo<Ctx>(() => ({ x, y, z, w, h, setForm }), [x, y, z, w, h, setForm]);

  const layout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    w.value = width;
    h.value = height;
    setGroesse({ w: width, h: height });
  };

  return (
    <View style={[{ overflow: 'hidden', backgroundColor: '#e9eef6' }, style]} onLayout={layout}>
      <KarteCtx.Provider value={ctx}>
        <GestureDetector gesture={gesten}>
          <View style={StyleSheet.absoluteFill}>
            {groesse.w ? (
              <>
                <Umland />
                <Kacheln stufe={GRUND_Z} ruhe={ruhe} groesse={groesse} alle />
                {/* Die vorige Stufe bleibt kurz liegen, bis die neue geladen ist (wie Leaflet) */}
                {stufen.map((st) => (
                  <Kacheln key={st.stufe} stufe={st.stufe} ruhe={st.ruhe} groesse={groesse} />
                ))}
                <Formen formen={formen.current} stand={formStand} ruhe={ruhe} groesse={groesse} />
              </>
            ) : null}
            {children}
          </View>
        </GestureDetector>
      </KarteCtx.Provider>
    </View>
  );
});

/** Als Klasse, damit `useRef<MapView>` wie bei react-native-maps als Typ funktioniert */
export default class MapView extends Component<Props> {
  private griff: Griff | null = null;
  animateCamera(c: Parameters<Griff['animateCamera']>[0], o?: Parameters<Griff['animateCamera']>[1]) {
    this.griff?.animateCamera(c, o);
  }
  fitToCoordinates(pts: LatLng[], o?: Parameters<Griff['fitToCoordinates']>[1]) {
    this.griff?.fitToCoordinates(pts, o);
  }
  render() {
    return <KarteInnen {...this.props} ref={(g) => { this.griff = g; }} />;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Ebenen: eine Fläche in Welt-Koordinaten, die per Transform an die Kamera gehängt wird

function useEbene(ox: number, oy: number, stufe: number) {
  const k = useContext(KarteCtx)!;
  return useAnimatedStyle(() => {
    const s = 256 * 2 ** k.z.value;
    return {
      transform: [
        { translateX: (ox - k.x.value) * s + k.w.value / 2 },
        { translateY: (oy - k.y.value) * s + k.h.value / 2 },
        { scale: 2 ** (k.z.value - stufe) },
      ],
    };
  });
}

/** Blasses Umland wie im Browser, damit am Rand keine leere Fläche ist */
function Umland() {
  const stufe = 12;
  const n = 2 ** stufe * 256;
  const ox = mx(UMLAND.w);
  const oy = my(UMLAND.n);
  const stil = useEbene(ox, oy, stufe);
  return (
    <Animated.View pointerEvents="none" style={[styles.ebene, stil]}>
      <Image
        source={{ uri: `${SEITE}/surround.webp`, cache: 'force-cache' }}
        style={{ width: (mx(UMLAND.e) - ox) * n, height: (my(UMLAND.s) - oy) * n, opacity: 0.9 }}
        resizeMode="stretch"
      />
    </Animated.View>
  );
}

/** Kacheln einer Stufe. `alle`: das ganze Gebiet (Grund), sonst nur was im Bild ist, mit etwas Rand. */
function Kacheln({ stufe, ruhe, groesse, alle = false }: { stufe: number; ruhe: Kamera; groesse: { w: number; h: number }; alle?: boolean }) {
  const n = 2 ** stufe;
  const gx0 = Math.floor(mx(GEBIET.w) * n);
  const gx1 = Math.floor(mx(GEBIET.e) * n);
  const gy0 = Math.floor(my(GEBIET.n) * n);
  const gy1 = Math.floor(my(GEBIET.s) * n);
  const stil = useEbene(gx0 / n, gy0 / n, stufe);

  const liste = useMemo(() => {
    let x0 = gx0;
    let x1 = gx1;
    let y0 = gy0;
    let y1 = gy1;
    if (!alle) {
      const s = 256 * 2 ** ruhe.z;
      const rx = groesse.w / s; // eine Bildschirmbreite Rand
      const ry = groesse.h / s;
      x0 = Math.max(gx0, Math.floor((ruhe.x - rx) * n));
      x1 = Math.min(gx1, Math.floor((ruhe.x + rx) * n));
      y0 = Math.max(gy0, Math.floor((ruhe.y - ry) * n));
      y1 = Math.min(gy1, Math.floor((ruhe.y + ry) * n));
    }
    const out: [number, number][] = [];
    for (let tx = x0; tx <= x1; tx += 1) for (let ty = y0; ty <= y1; ty += 1) out.push([tx, ty]);
    return out;
  }, [alle, ruhe, groesse, n, gx0, gx1, gy0, gy1]);

  return (
    <Animated.View pointerEvents="none" style={[styles.ebene, stil]}>
      {liste.map(([tx, ty]) => (
        <Kachel key={`${tx}/${ty}`} url={`${SEITE}/${stufe}/${tx}/${ty}.webp`} left={(tx - gx0) * 256} top={(ty - gy0) * 256} />
      ))}
    </Animated.View>
  );
}

/** Eine Kachel blendet weich ein, sobald sie geladen ist. Bis dahin sieht man die Grund-Kachel darunter. */
function Kachel({ url, left, top }: { url: string; left: number; top: number }) {
  const da = useSharedValue(0);
  const stil = useAnimatedStyle(() => ({ opacity: da.value }));
  return (
    <Animated.Image
      source={{ uri: url, cache: 'force-cache' }}
      onLoad={() => {
        da.value = withTiming(1, { duration: 180 });
      }}
      style={[{ position: 'absolute', left, top, width: 256, height: 256 }, stil]}
      fadeDuration={0}
    />
  );
}

/**
 * Alle Linien und Kreise in einer SVG, so groß wie das Bild plus Rand. Gezeichnet für den Stand nach der
 * letzten Geste. Während einer Geste wird sie nur verschoben und skaliert (wie Leaflet).
 */
function Formen({ formen, stand, ruhe, groesse }: { formen: Map<number, Form>; stand: number; ruhe: Kamera; groesse: { w: number; h: number } }) {
  const k = useContext(KarteCtx)!;
  const rand = 0.5;
  const W = groesse.w * (1 + 2 * rand);
  const H = groesse.h * (1 + 2 * rand);
  const stil = useAnimatedStyle(() => {
    const s = 256 * 2 ** k.z.value;
    return {
      transform: [{ translateX: (ruhe.x - k.x.value) * s }, { translateY: (ruhe.y - k.y.value) * s }, { scale: 2 ** (k.z.value - ruhe.z) }],
    };
  });

  const teile = useMemo(() => {
    const s = 256 * 2 ** ruhe.z;
    const px = (x: number) => (x - ruhe.x) * s + W / 2;
    const py = (y: number) => (y - ruhe.y) * s + H / 2;
    const sortiert = [...formen.values()].sort((a, b) => a.z - b.z || a.n - b.n);
    return sortiert.map((f) => {
      if (f.art === 'kreis') return { ...f, cx: px(f.x), cy: py(f.y), pr: f.r * s };
      let d = '';
      for (let i = 0; i < f.pts.length; i += 1) {
        d += `${i ? 'L' : 'M'}${px(f.pts[i][0]).toFixed(1)} ${py(f.pts[i][1]).toFixed(1)}`;
      }
      return { ...f, d };
    });
  }, [formen, stand, ruhe, W, H]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', left: -groesse.w * rand, top: -groesse.h * rand, width: W, height: H }, stil]}
    >
      <Svg width={W} height={H}>
        {teile.map((f: any) =>
          f.art === 'kreis' ? (
            <SvgCircle key={f.n} cx={f.cx} cy={f.cy} r={f.pr} stroke={f.rand} strokeWidth={f.breite} fill={f.fuell || 'none'} />
          ) : (
            <Path
              key={f.n}
              d={f.d}
              stroke={f.farbe}
              strokeWidth={f.breite}
              strokeDasharray={f.strich}
              strokeLinecap={f.strich ? 'butt' : 'round'}
              strokeLinejoin="round"
              fill="none"
            />
          ),
        )}
      </Svg>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Bausteine wie bei react-native-maps

export function Polyline({
  coordinates,
  strokeColor = '#000',
  strokeWidth = 1,
  lineDashPattern,
  zIndex = 0,
}: {
  coordinates: LatLng[];
  strokeColor?: string;
  strokeWidth?: number;
  lineDashPattern?: number[];
  zIndex?: number;
  [rest: string]: any;
}) {
  const k = useContext(KarteCtx);
  const id = useRef(0);
  if (!id.current) id.current = naechsteId++;
  const pts = useMemo(() => coordinates.map((c) => [mx(c.longitude), my(c.latitude)] as [number, number]), [coordinates]);
  useEffect(() => {
    k?.setForm(id.current, { art: 'linie', pts, farbe: strokeColor, breite: strokeWidth, strich: lineDashPattern, z: zIndex, n: id.current });
  }, [k, pts, strokeColor, strokeWidth, lineDashPattern?.join(','), zIndex]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => k?.setForm(id.current, null), [k]);
  return null;
}

export function Circle({
  center,
  radius,
  strokeColor,
  fillColor,
  strokeWidth = 1,
  zIndex = 0,
}: {
  center: LatLng;
  radius: number;
  strokeColor?: string;
  fillColor?: string;
  strokeWidth?: number;
  zIndex?: number;
  [rest: string]: any;
}) {
  const k = useContext(KarteCtx);
  const id = useRef(0);
  if (!id.current) id.current = naechsteId++;
  useEffect(() => {
    const r = radius / (ERDE * Math.cos((center.latitude * Math.PI) / 180));
    k?.setForm(id.current, { art: 'kreis', x: mx(center.longitude), y: my(center.latitude), r, rand: strokeColor, fuell: fillColor, breite: strokeWidth, z: zIndex, n: id.current });
  }, [k, center.latitude, center.longitude, radius, strokeColor, fillColor, strokeWidth, zIndex]);
  useEffect(() => () => k?.setForm(id.current, null), [k]);
  return null;
}

export function Marker({
  coordinate,
  anchor = { x: 0.5, y: 0.5 },
  zIndex = 0,
  onPress,
  children,
}: {
  coordinate: LatLng;
  anchor?: { x: number; y: number };
  zIndex?: number;
  onPress?: () => void;
  children?: ReactNode;
  [rest: string]: any;
}) {
  const k = useContext(KarteCtx)!;
  const px = useSharedValue(mx(coordinate.longitude));
  const py = useSharedValue(my(coordinate.latitude));
  const bw = useSharedValue(0);
  const bh = useSharedValue(0);
  useEffect(() => {
    px.value = mx(coordinate.longitude);
    py.value = my(coordinate.latitude);
  }, [coordinate.latitude, coordinate.longitude, px, py]);
  const stil = useAnimatedStyle(() => {
    const s = 256 * 2 ** k.z.value;
    return {
      opacity: bw.value ? 1 : 0,
      transform: [
        { translateX: (px.value - k.x.value) * s + k.w.value / 2 - bw.value * anchor.x },
        { translateY: (py.value - k.y.value) * s + k.h.value / 2 - bh.value * anchor.y },
      ],
    };
  });
  const inhalt = children ?? <View style={styles.stecknadel} />;
  return (
    <Animated.View
      style={[styles.marker, { zIndex: 10 + zIndex }, stil]}
      onLayout={(e) => {
        bw.value = e.nativeEvent.layout.width;
        bh.value = e.nativeEvent.layout.height;
      }}
    >
      {onPress ? <Pressable onPress={onPress} hitSlop={8}>{inhalt}</Pressable> : inhalt}
    </Animated.View>
  );
}

/** Nicht mehr nötig: die Winterkarte zeichnet die Karte selbst. Bleibt, damit alte Importe nicht brechen. */
export function UrlTile(_: any) {
  return null;
}

const styles = StyleSheet.create({
  ebene: { position: 'absolute', left: 0, top: 0, transformOrigin: 'top left' },
  marker: { position: 'absolute', left: 0, top: 0 },
  stecknadel: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#e5450d', borderWidth: 2, borderColor: '#fff' },
});
