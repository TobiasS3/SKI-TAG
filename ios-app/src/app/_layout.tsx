// Wurzel der App: Schriften laden, Anmeldung merken, und ein nativer Stack.
// Ohne Anmeldung gibt es nur den Login, danach die Tabs. Blätter (Person, neue Route) kommen von unten.

import '@/kern-umgebung'; // zuerst: localStorage, fetch und EventSource für Tobis Code in src/kern/

import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { LiveProvider } from '@/data/live';
import { GastProvider, useGast } from '@/gast/gast';
import { RouteProvider } from '@/gast/route';
import { SchuleProvider } from '@/schule/schule';
import { BueroProvider } from '@/buero/buero';
import { BergbahnProvider } from '@/bergbahn/bergbahn';
import { SitzungProvider, useSitzung } from '@/data/sitzung';
import { farbe } from '@/theme';

export default function Wurzel() {
  const [schriften] = useFonts({
    'Bricolage-SemiBold': require('../../assets/fonts/Bricolage-SemiBold.ttf'),
    'Bricolage-ExtraBold': require('../../assets/fonts/Bricolage-ExtraBold.ttf'),
  });
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: farbe.nacht }}>
      <SitzungProvider>
        <LiveProvider>
          <GastProvider>
            <RouteProvider>
              <SchuleProvider>
                <BueroProvider>
                  <BergbahnProvider>{schriften ? <Navigation /> : null}</BergbahnProvider>
                </BueroProvider>
              </SchuleProvider>
            </RouteProvider>
          </GastProvider>
        </LiveProvider>
      </SitzungProvider>
    </GestureHandlerRootView>
  );
}

function Navigation() {
  const { sitzung, geladen } = useSitzung();
  const gast = useGast();
  if (!geladen) return null;
  const drin = !!sitzung && (!gast.aktiv || gast.phase === 'fertig');
  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: farbe.flaeche } }}>
        <Stack.Protected guard={!sitzung}>
          <Stack.Screen name="login" options={{ animation: 'fade', contentStyle: { backgroundColor: farbe.nacht } }} />
        </Stack.Protected>
        <Stack.Protected guard={gast.aktiv && gast.phase === 'wahl'}>
          <Stack.Screen name="modus" options={{ animation: 'fade', contentStyle: { backgroundColor: farbe.nacht } }} />
        </Stack.Protected>
        <Stack.Protected guard={gast.aktiv && gast.phase === 'chip'}>
          <Stack.Screen name="chip" options={{ animation: 'fade', contentStyle: { backgroundColor: '#05080f' } }} />
        </Stack.Protected>
        <Stack.Protected guard={drin}>
          <Stack.Screen name="(app)" options={{ animation: 'fade' }} />
          <Stack.Screen name="lifte" options={blatt([0.7, 1])} />
          <Stack.Screen name="wetter" options={blatt([0.7, 1])} />
          <Stack.Screen name="chip-menue" options={blatt([0.8, 1])} />
          <Stack.Screen name="mein-tag" options={blatt([0.85, 1])} />
          <Stack.Screen name="ort" options={blatt([0.62, 1])} />
          <Stack.Screen name="suche" options={blatt([1])} />
          <Stack.Screen name="neuer-schueler" options={blatt([1])} />
          <Stack.Screen
            name="person/[chip]"
            options={{
              presentation: 'formSheet',
              sheetAllowedDetents: [0.62, 1],
              sheetGrabberVisible: true,
              sheetCornerRadius: 28,
              contentStyle: { backgroundColor: farbe.flaeche },
            }}
          />
          <Stack.Screen
            name="neue-route"
            options={{
              presentation: 'formSheet',
              sheetAllowedDetents: 'fitToContents',
              sheetGrabberVisible: true,
              sheetCornerRadius: 28,
              contentStyle: { backgroundColor: farbe.flaeche },
            }}
          />
        </Stack.Protected>
      </Stack>
    </>
  );
}

/** Blatt von unten, wie in iOS-Apps (Karten, Wetter): mit Griff, runden Ecken, Größen zum Ziehen */
function blatt(groessen: number[] | 'fitToContents') {
  return {
    presentation: 'formSheet' as const,
    sheetAllowedDetents: groessen,
    sheetGrabberVisible: true,
    sheetCornerRadius: 28,
    contentStyle: { backgroundColor: farbe.flaeche },
  };
}
