// Blatt „Neue Route“: Name eingeben, Aufnahme starten. Danach geht es direkt in die Route.

import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { api } from '@/data/api';
import { useLive } from '@/data/live';
import { Knopf } from '@/ui/bausteine';
import { farbe, rund, schrift } from '@/theme';

export default function NeueRoute() {
  const { meineGruppe } = useLive();
  const [name, setName] = useState('');
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);

  async function starten() {
    if (!meineGruppe) return;
    setLaedt(true);
    const r = await api.routeStarten(meineGruppe, name);
    setLaedt(false);
    if (!r.ok) {
      setFehler(r.error);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
    router.push({ pathname: '/route/[id]', params: { id: r.id } });
  }

  return (
    <View style={{ padding: 20, paddingTop: 28, gap: 14 }}>
      <Text style={styles.titel}>Neue Route</Text>
      <Text style={styles.text}>Ab „Aufnahme starten“ zählt die Spur Ihres Chips. Fahren Sie die Strecke ab und beenden Sie die Aufnahme im Ziel.</Text>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="Name, z. B. Kurven am Hahnenkamm"
        placeholderTextColor={farbe.text3}
        style={styles.feld}
        maxLength={40}
        autoFocus
        returnKeyType="go"
        onSubmitEditing={starten}
      />
      {fehler ? <Text style={{ color: farbe.sos }}>{fehler}</Text> : null}
      <Knopf titel="Aufnahme starten" symbol="record.circle" art="orange" laedt={laedt} onPress={starten} />
    </View>
  );
}

const styles = StyleSheet.create({
  titel: { fontFamily: schrift.titel, fontSize: 26, color: farbe.text },
  text: { color: farbe.text2, fontSize: 15, lineHeight: 22 },
  feld: { height: 52, borderRadius: rund.m, borderCurve: 'continuous', backgroundColor: farbe.karte, paddingHorizontal: 16, fontSize: 17, color: farbe.text },
});
