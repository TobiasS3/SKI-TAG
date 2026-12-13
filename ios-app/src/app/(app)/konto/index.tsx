// Konto: wer ist angemeldet, woher kommen die Daten, abmelden.

import { Stack } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { config } from '@/config';
import { useLive } from '@/data/live';
import { useAngemeldet, useSitzung } from '@/data/sitzung';
import { Karte, Knopf, Punkt, Ueberschrift } from '@/ui/bausteine';
import { farbe, schrift } from '@/theme';

const ROLLE = { guest: 'Gast', staff: 'Bergbahn', office: 'Skischul-Büro', teacher: 'Skilehrer', private: 'Privatlehrer' } as const;

export default function Konto() {
  const s = useAngemeldet();
  const { abmelden } = useSitzung();
  const { schule, verbunden } = useLive();
  const bis = new Date(s.expiresAt);

  return (
    <>
      <Stack.Screen options={{ title: 'Konto' }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 12 }}>
        <Karte style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Punkt name={s.name} color={farbe.nacht} groesse={54} />
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{s.name}</Text>
            <Text style={styles.klein}>
              {ROLLE[s.role]}
              {schule?.name ? ` · ${schule.name}` : ''}
            </Text>
          </View>
        </Karte>

        <Ueberschrift>Verbindung</Ueberschrift>
        <Karte style={{ gap: 12 }}>
          <Zeile titel="Daten" wert={s.demo ? 'Beispieldaten im Handy (Test-Code)' : 'SkiTag-Server'} />
          {!s.demo ? <Zeile titel="Server" wert={config.serverUrl.replace('https://', '')} /> : null}
          <Zeile titel="Live" wert={verbunden ? 'verbunden' : 'keine Daten'} farbeWert={verbunden ? farbe.gut : farbe.text3} />
          {s.chip ? <Zeile titel="Chip" wert={s.chip} /> : null}
          <Zeile titel="Zugang bis" wert={`${bis.toLocaleDateString('de-AT')} ${bis.toTimeString().slice(0, 5)}`} />
        </Karte>

        <Knopf
          titel="Abmelden"
          art="gefahr"
          style={{ marginTop: 12 }}
          onPress={() =>
            Alert.alert('Abmelden?', 'Danach brauchen Sie Vorname und Code wieder.', [
              { text: 'Abbrechen', style: 'cancel' },
              { text: 'Abmelden', style: 'destructive', onPress: abmelden },
            ])
          }
        />
      </ScrollView>
    </>
  );
}

function Zeile({ titel, wert, farbeWert }: { titel: string; wert: string; farbeWert?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Text style={styles.klein}>{titel}</Text>
      <Text style={[styles.wert, farbeWert ? { color: farbeWert } : null]} numberOfLines={1}>
        {wert}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  name: { fontFamily: schrift.titel, fontSize: 24, color: farbe.text },
  klein: { color: farbe.text2, fontSize: 15 },
  wert: { color: farbe.text, fontSize: 15, fontWeight: '500', flexShrink: 1, textAlign: 'right' },
});
