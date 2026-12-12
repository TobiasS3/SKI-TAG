// Abstände auf der Erdkugel, für Meter-Angaben in der Liste und zum Einpassen der Karte.

export function abstandM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(s));
}

export function linieLaenge(line: [number, number, number?][]) {
  let m = 0;
  for (let i = 1; i < line.length; i++) m += abstandM({ lat: line[i - 1][0], lng: line[i - 1][1] }, { lat: line[i][0], lng: line[i][1] });
  return m;
}

/** 1234 → „1,2 km“, 87 → „87 m“ */
export function meter(m: number) {
  if (m >= 1000) return `${(m / 1000).toFixed(1).replace('.', ',')} km`;
  return `${Math.round(m)} m`;
}

export function region(punkte: { latitude: number; longitude: number }[], rand = 1.6) {
  const lats = punkte.map((p) => p.latitude);
  const lngs = punkte.map((p) => p.longitude);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max(0.004, (maxLat - minLat) * rand),
    longitudeDelta: Math.max(0.004, (maxLng - minLng) * rand),
  };
}
