// Wurzel der App: Schriften laden, Anmeldung merken, und ein nativer Stack.
// Ohne Anmeldung gibt es nur den Login, danach die Tabs. Blätter (Person, neue Route) kommen von unten.

import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { LiveProvider } from '@/data/live';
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
        <LiveProvider>{schriften ? <Navigation /> : null}</LiveProvider>
      </SitzungProvider>
    </GestureHandlerRootView>
  );
}

function Navigation() {
  const { sitzung, geladen } = useSitzung();
  if (!geladen) return null;
  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: farbe.flaeche } }}>
        <Stack.Protected guard={!sitzung}>
          <Stack.Screen name="login" options={{ animation: 'fade', contentStyle: { backgroundColor: farbe.nacht } }} />
        </Stack.Protected>
        <Stack.Protected guard={!!sitzung}>
          <Stack.Screen name="(app)" options={{ animation: 'fade' }} />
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
