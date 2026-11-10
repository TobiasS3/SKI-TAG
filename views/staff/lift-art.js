// Gezeichnete Lift-Bilder für die Liste „Lifte“: Gondel, Sessellift, Schlepplift, Seilbahn, Förderband.
// Eigene SVGs (kein Foto, keine fremde Marke): Seil, Gehänge, Kabine bzw. Sessel – wie man sie am Berg sieht.
// Alle Lifte haben dieselbe weiße Kabine wie auf der Karte; Glas leicht blau, Rahmen grau.
//
//   liftArt('gondola') → SVG-String (viewBox 0 0 64 48)

const ROPE = '<path d="M-2 9 66 3" stroke="#3a3f47" stroke-width="1.6" stroke-linecap="round"/>';

const ART = {
  // 8er-Gondel: Klemme am Seil, Gehänge, Kabine mit Fensterband und Tür
  gondola: `${ROPE}
    <rect x="29" y="4.2" width="7" height="3.2" rx="1" fill="#5a616b"/>
    <path d="M32.5 7.4v7.2" stroke="#5a616b" stroke-width="2" stroke-linecap="round"/>
    <path d="M24 14.6h17" stroke="#5a616b" stroke-width="2" stroke-linecap="round"/>
    <rect x="17" y="15.5" width="31" height="27" rx="7" fill="#ffffff" stroke="#9aa1ab" stroke-width="1.4"/>
    <rect x="20" y="18.5" width="25" height="10.5" rx="3.5" fill="#bcd3f2"/>
    <path d="M23 19.5l5 8.5M31 19.5l4 7" stroke="#e8f0fb" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M32.5 18.5v24" stroke="#9aa1ab" stroke-width="1.1"/>
    <rect x="17" y="35" width="31" height="2.2" fill="#e5322d"/>
    <path d="M21 42.5h23" stroke="#c9ced5" stroke-width="1.2"/>`,
  // Großkabinen-Seilbahn (3S / Pendelbahn): breiter, zwei Gehänge
  cable_car: `<path d="M-2 8 66 2M-2 11 66 5" stroke="#3a3f47" stroke-width="1.4" stroke-linecap="round"/>
    <rect x="21" y="3.6" width="22" height="4.6" rx="1.4" fill="#5a616b"/>
    <path d="M26 8v7M38 8v7" stroke="#5a616b" stroke-width="2" stroke-linecap="round"/>
    <rect x="10" y="15" width="44" height="27" rx="6" fill="#ffffff" stroke="#9aa1ab" stroke-width="1.4"/>
    <rect x="13" y="18" width="38" height="11" rx="3" fill="#bcd3f2"/>
    <path d="M22.5 18v11M32 18v11M41.5 18v11" stroke="#ffffff" stroke-width="1.4"/>
    <path d="M15 19l4 8M34 19l4 8" stroke="#e8f0fb" stroke-width="1.4" stroke-linecap="round"/>
    <rect x="10" y="34" width="44" height="2.2" fill="#e5322d"/>
    <path d="M14 42.5h36" stroke="#c9ced5" stroke-width="1.2"/>`,
  // 6er-Sessel: Gehänge, Rückenlehne, Sitz, Bügel, Fußraste
  chair_lift: `${ROPE}
    <rect x="29.5" y="4.2" width="6" height="3" rx="1" fill="#5a616b"/>
    <path d="M32.5 7v12" stroke="#5a616b" stroke-width="2" stroke-linecap="round"/>
    <path d="M32.5 19c-9 0-15 1-15 4.5" stroke="#5a616b" stroke-width="2" fill="none" stroke-linecap="round"/>
    <rect x="13" y="21" width="34" height="11" rx="3" fill="#2f6dff"/>
    <path d="M16 23.5h28" stroke="#5d8cff" stroke-width="1.2" stroke-linecap="round"/>
    <path d="M11 33.5h38" stroke="#2a2e35" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M47 21.5c6 0 9 3 9 7v6.5" stroke="#5a616b" stroke-width="1.8" fill="none" stroke-linecap="round"/>
    <path d="M50 41h11" stroke="#5a616b" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M56 35v6" stroke="#5a616b" stroke-width="1.8" stroke-linecap="round"/>`,
  // Schlepplift: Seil, Federtrommel, Stange, T-Bügel
  't-bar': `${ROPE}
    <rect x="28" y="4.6" width="9" height="7" rx="2" fill="#5a616b"/>
    <circle cx="32.5" cy="8.1" r="1.6" fill="#9aa1ab"/>
    <path d="M32.5 11.6v24" stroke="#8a919b" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M20 37.5h25" stroke="#f08a24" stroke-width="4" stroke-linecap="round"/>
    <path d="M32.5 34.5v4" stroke="#5a616b" stroke-width="2.4" stroke-linecap="round"/>`,
  // Tellerlift: Stange mit Teller
  platter: `${ROPE}
    <rect x="28" y="4.6" width="9" height="7" rx="2" fill="#5a616b"/>
    <path d="M32.5 11.6v24" stroke="#8a919b" stroke-width="2.2" stroke-linecap="round"/>
    <ellipse cx="32.5" cy="38" rx="7" ry="3" fill="#f08a24"/>`,
  // Förderband: Band mit Rollen und Seitenwand
  magic_carpet: `<path d="M4 36 60 24" stroke="#9aa1ab" stroke-width="1.2"/>
    <path d="M4 40 60 28" stroke="#2a2e35" stroke-width="5" stroke-linecap="round"/>
    <circle cx="10" cy="38.7" r="1.6" fill="#9aa1ab"/><circle cx="25" cy="35.5" r="1.6" fill="#9aa1ab"/>
    <circle cx="40" cy="32.3" r="1.6" fill="#9aa1ab"/><circle cx="55" cy="29.1" r="1.6" fill="#9aa1ab"/>
    <path d="M4 32 60 20" stroke="#bcd3f2" stroke-width="5" stroke-linecap="round" opacity=".7"/>`,
};
ART.mixed_lift = ART.gondola;
ART['j-bar'] = ART['t-bar'];
ART.rope_tow = ART.platter;

export function liftArt(type) {
  return `<svg viewBox="0 0 64 48" fill="none" aria-hidden="true">${ART[type] || ART.chair_lift}</svg>`;
}
