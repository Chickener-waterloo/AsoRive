export type ThemeColorId =
  | "amethyst"
  | "sapphire"
  | "emerald"
  | "ruby"
  | "topaz"
  | "cyan";

export type ThemeColorValue = ThemeColorId | string;

export interface CrystalFacetPalette {
  topLStart: string;
  topLEnd: string;
  topR: string;
  upperMidL: string;
  upperMidR: string;
  midL: string;
  midL2: string;
  midR: string;
  midR2: string;
  botL: string;
  botL2: string;
  botRStart: string;
  botREnd: string;
  botR2: string;
  core0: string;
  core1: string;
  core2: string;
  strokeOuter: string;
  strokeInner: string;
}

export interface BootPalette {
  bgCenter: string;
  glowA: string;
  glowB: string;
  shardShades: [string, string, string, string, string, string];
  strokeBright: string;
  strokeSoft: string;
  embers: [string, string, string, string, string];
  haloCore: string;
  haloFlash: string;
  haloMid: string;
  haloFade: string;
  seamStrokeRgb: string;
  seamShadow: string;
  slashSoftZero: string;
  slashSoftMidRgb: string;
  slashSoftTipRgb: string;
  slashCoreMidRgb: string;
  slashShadow: string;
}

export interface ThemePalette {
  id: ThemeColorId;
  name: string;
  swatch: string;
  primary: string;
  primaryRgb: string;
  bright: string;
  brightRgb: string;
  secondary: string;
  secondaryRgb: string;
  deep: string;
  deepRgb: string;
  light: string;
  btnText: string;
  facets: CrystalFacetPalette;
  boot: BootPalette;
}

export const THEME_PALETTES: ThemePalette[] = [
  {
    id: "amethyst",
    name: "Amethyst",
    swatch: "linear-gradient(135deg, #e879f9, #a855f7 55%, #6d28d9)",
    primary: "#a855f7",
    primaryRgb: "168, 85, 247",
    bright: "#e879f9",
    brightRgb: "232, 121, 249",
    secondary: "#c084fc",
    secondaryRgb: "192, 132, 252",
    deep: "#6d28d9",
    deepRgb: "109, 40, 217",
    light: "#e9d5ff",
    btnText: "#ffffff",
    facets: {
      topLStart: "#fae8ff",
      topLEnd: "#c084fc",
      topR: "#c084fc",
      upperMidL: "#d8b4fe",
      upperMidR: "#a855f7",
      midL: "#a855f7",
      midL2: "#9333ea",
      midR: "#7e22ce",
      midR2: "#6b21a8",
      botL: "#7c3aed",
      botL2: "#5b21b6",
      botRStart: "#7e22ce",
      botREnd: "#4c1d95",
      botR2: "#4c1d95",
      core0: "#e9d5ff",
      core1: "#a855f7",
      core2: "#6d28d9",
      strokeOuter: "rgba(245, 208, 254, 0.72)",
      strokeInner: "rgba(250, 232, 255, 0.42)",
    },
    boot: {
      bgCenter: "#140b24",
      glowA: "rgba(147, 51, 234, 0.28)",
      glowB: "rgba(217, 70, 239, 0.18)",
      shardShades: [
        "rgba(109, 40, 217, 0.76)",
        "rgba(126, 34, 206, 0.8)",
        "rgba(147, 51, 234, 0.76)",
        "rgba(88, 28, 135, 0.86)",
        "rgba(168, 85, 247, 0.72)",
        "rgba(76, 29, 149, 0.88)",
      ],
      strokeBright: "rgba(232, 198, 255, 0.56)",
      strokeSoft: "rgba(192, 132, 252, 0.36)",
      embers: ["#d8b4fe", "#a855f7", "#e879f9", "#fae8ff", "#7c3aed"],
      haloCore: "rgba(168, 85, 247, 0.22)",
      haloFlash: "rgba(232, 121, 249, 0.36)",
      haloMid: "rgba(124, 58, 237, 0.08)",
      haloFade: "rgba(124, 58, 237, 0)",
      seamStrokeRgb: "245, 208, 254",
      seamShadow: "#c084fc",
      slashSoftZero: "rgba(168, 85, 247, 0)",
      slashSoftMidRgb: "192, 132, 252",
      slashSoftTipRgb: "240, 171, 252",
      slashCoreMidRgb: "250, 232, 255",
      slashShadow: "#e879f9",
    },
  },
  {
    id: "sapphire",
    name: "Sapphire",
    swatch: "linear-gradient(135deg, #60a5fa, #3b82f6 55%, #1d4ed8)",
    primary: "#3b82f6",
    primaryRgb: "59, 130, 246",
    bright: "#60a5fa",
    brightRgb: "96, 165, 250",
    secondary: "#38bdf8",
    secondaryRgb: "56, 189, 248",
    deep: "#1d4ed8",
    deepRgb: "29, 78, 216",
    light: "#dbeafe",
    btnText: "#ffffff",
    facets: {
      topLStart: "#eff6ff",
      topLEnd: "#60a5fa",
      topR: "#60a5fa",
      upperMidL: "#93c5fd",
      upperMidR: "#3b82f6",
      midL: "#3b82f6",
      midL2: "#2563eb",
      midR: "#1d4ed8",
      midR2: "#1e40af",
      botL: "#2563eb",
      botL2: "#1e3a8a",
      botRStart: "#1d4ed8",
      botREnd: "#172554",
      botR2: "#172554",
      core0: "#dbeafe",
      core1: "#3b82f6",
      core2: "#1d4ed8",
      strokeOuter: "rgba(191, 219, 254, 0.74)",
      strokeInner: "rgba(219, 234, 254, 0.44)",
    },
    boot: {
      bgCenter: "#08142b",
      glowA: "rgba(37, 99, 235, 0.28)",
      glowB: "rgba(56, 189, 248, 0.18)",
      shardShades: [
        "rgba(29, 78, 216, 0.78)",
        "rgba(37, 99, 235, 0.8)",
        "rgba(59, 130, 246, 0.76)",
        "rgba(30, 58, 138, 0.86)",
        "rgba(56, 189, 248, 0.7)",
        "rgba(23, 37, 84, 0.88)",
      ],
      strokeBright: "rgba(191, 219, 254, 0.58)",
      strokeSoft: "rgba(96, 165, 250, 0.38)",
      embers: ["#93c5fd", "#3b82f6", "#38bdf8", "#dbeafe", "#1d4ed8"],
      haloCore: "rgba(59, 130, 246, 0.22)",
      haloFlash: "rgba(96, 165, 250, 0.36)",
      haloMid: "rgba(29, 78, 216, 0.09)",
      haloFade: "rgba(29, 78, 216, 0)",
      seamStrokeRgb: "219, 234, 254",
      seamShadow: "#60a5fa",
      slashSoftZero: "rgba(59, 130, 246, 0)",
      slashSoftMidRgb: "96, 165, 250",
      slashSoftTipRgb: "125, 211, 252",
      slashCoreMidRgb: "219, 234, 254",
      slashShadow: "#38bdf8",
    },
  },
  {
    id: "emerald",
    name: "Emerald",
    swatch: "linear-gradient(135deg, #34d399, #10b981 55%, #047857)",
    primary: "#10b981",
    primaryRgb: "16, 185, 129",
    bright: "#34d399",
    brightRgb: "52, 211, 153",
    secondary: "#2dd4bf",
    secondaryRgb: "45, 212, 191",
    deep: "#047857",
    deepRgb: "4, 120, 87",
    light: "#d1fae5",
    btnText: "#041612",
    facets: {
      topLStart: "#ecfdf5",
      topLEnd: "#34d399",
      topR: "#34d399",
      upperMidL: "#6ee7b7",
      upperMidR: "#10b981",
      midL: "#10b981",
      midL2: "#059669",
      midR: "#047857",
      midR2: "#065f46",
      botL: "#059669",
      botL2: "#064e3b",
      botRStart: "#047857",
      botREnd: "#022c22",
      botR2: "#022c22",
      core0: "#d1fae5",
      core1: "#10b981",
      core2: "#047857",
      strokeOuter: "rgba(167, 243, 208, 0.74)",
      strokeInner: "rgba(209, 250, 229, 0.44)",
    },
    boot: {
      bgCenter: "#061d17",
      glowA: "rgba(16, 185, 129, 0.26)",
      glowB: "rgba(45, 212, 191, 0.18)",
      shardShades: [
        "rgba(4, 120, 87, 0.78)",
        "rgba(5, 150, 105, 0.8)",
        "rgba(16, 185, 129, 0.76)",
        "rgba(6, 78, 59, 0.86)",
        "rgba(52, 211, 153, 0.72)",
        "rgba(2, 44, 34, 0.88)",
      ],
      strokeBright: "rgba(167, 243, 208, 0.56)",
      strokeSoft: "rgba(52, 211, 153, 0.36)",
      embers: ["#6ee7b7", "#10b981", "#2dd4bf", "#d1fae5", "#047857"],
      haloCore: "rgba(16, 185, 129, 0.22)",
      haloFlash: "rgba(52, 211, 153, 0.35)",
      haloMid: "rgba(4, 120, 87, 0.09)",
      haloFade: "rgba(4, 120, 87, 0)",
      seamStrokeRgb: "209, 250, 229",
      seamShadow: "#34d399",
      slashSoftZero: "rgba(16, 185, 129, 0)",
      slashSoftMidRgb: "52, 211, 153",
      slashSoftTipRgb: "110, 231, 183",
      slashCoreMidRgb: "209, 250, 229",
      slashShadow: "#2dd4bf",
    },
  },
  {
    id: "ruby",
    name: "Ruby",
    swatch: "linear-gradient(135deg, #fb7185, #f43f5e 55%, #be123c)",
    primary: "#f43f5e",
    primaryRgb: "244, 63, 94",
    bright: "#fb7185",
    brightRgb: "251, 113, 133",
    secondary: "#f472b6",
    secondaryRgb: "244, 114, 182",
    deep: "#be123c",
    deepRgb: "190, 18, 60",
    light: "#ffe4e6",
    btnText: "#ffffff",
    facets: {
      topLStart: "#fff1f2",
      topLEnd: "#fb7185",
      topR: "#fb7185",
      upperMidL: "#fda4af",
      upperMidR: "#f43f5e",
      midL: "#f43f5e",
      midL2: "#e11d48",
      midR: "#be123c",
      midR2: "#9f1239",
      botL: "#e11d48",
      botL2: "#881337",
      botRStart: "#be123c",
      botREnd: "#4c0519",
      botR2: "#4c0519",
      core0: "#ffe4e6",
      core1: "#f43f5e",
      core2: "#be123c",
      strokeOuter: "rgba(254, 205, 211, 0.74)",
      strokeInner: "rgba(255, 228, 230, 0.44)",
    },
    boot: {
      bgCenter: "#240812",
      glowA: "rgba(225, 29, 72, 0.28)",
      glowB: "rgba(244, 114, 182, 0.18)",
      shardShades: [
        "rgba(190, 18, 60, 0.78)",
        "rgba(225, 29, 72, 0.8)",
        "rgba(244, 63, 94, 0.76)",
        "rgba(136, 19, 55, 0.86)",
        "rgba(251, 113, 133, 0.72)",
        "rgba(76, 5, 25, 0.88)",
      ],
      strokeBright: "rgba(254, 205, 211, 0.56)",
      strokeSoft: "rgba(251, 113, 133, 0.36)",
      embers: ["#fda4af", "#f43f5e", "#f472b6", "#ffe4e6", "#be123c"],
      haloCore: "rgba(244, 63, 94, 0.22)",
      haloFlash: "rgba(251, 113, 133, 0.36)",
      haloMid: "rgba(190, 18, 60, 0.09)",
      haloFade: "rgba(190, 18, 60, 0)",
      seamStrokeRgb: "255, 228, 230",
      seamShadow: "#fb7185",
      slashSoftZero: "rgba(244, 63, 94, 0)",
      slashSoftMidRgb: "251, 113, 133",
      slashSoftTipRgb: "253, 164, 175",
      slashCoreMidRgb: "255, 228, 230",
      slashShadow: "#f472b6",
    },
  },
  {
    id: "topaz",
    name: "Topaz",
    swatch: "linear-gradient(135deg, #fbbf24, #f59e0b 55%, #b45309)",
    primary: "#f59e0b",
    primaryRgb: "245, 158, 11",
    bright: "#fbbf24",
    brightRgb: "251, 191, 36",
    secondary: "#fb923c",
    secondaryRgb: "251, 146, 60",
    deep: "#b45309",
    deepRgb: "180, 83, 9",
    light: "#fef3c7",
    btnText: "#1c1104",
    facets: {
      topLStart: "#fffbeb",
      topLEnd: "#fbbf24",
      topR: "#fbbf24",
      upperMidL: "#fcd34d",
      upperMidR: "#f59e0b",
      midL: "#f59e0b",
      midL2: "#d97706",
      midR: "#b45309",
      midR2: "#92400e",
      botL: "#d97706",
      botL2: "#78350f",
      botRStart: "#b45309",
      botREnd: "#451a03",
      botR2: "#451a03",
      core0: "#fef3c7",
      core1: "#f59e0b",
      core2: "#b45309",
      strokeOuter: "rgba(253, 230, 138, 0.76)",
      strokeInner: "rgba(254, 243, 199, 0.46)",
    },
    boot: {
      bgCenter: "#201305",
      glowA: "rgba(217, 119, 6, 0.27)",
      glowB: "rgba(251, 146, 60, 0.18)",
      shardShades: [
        "rgba(180, 83, 9, 0.78)",
        "rgba(217, 119, 6, 0.8)",
        "rgba(245, 158, 11, 0.76)",
        "rgba(120, 53, 15, 0.86)",
        "rgba(251, 191, 36, 0.72)",
        "rgba(69, 26, 3, 0.88)",
      ],
      strokeBright: "rgba(253, 230, 138, 0.58)",
      strokeSoft: "rgba(251, 191, 36, 0.36)",
      embers: ["#fcd34d", "#f59e0b", "#fb923c", "#fef3c7", "#b45309"],
      haloCore: "rgba(245, 158, 11, 0.22)",
      haloFlash: "rgba(251, 191, 36, 0.36)",
      haloMid: "rgba(180, 83, 9, 0.09)",
      haloFade: "rgba(180, 83, 9, 0)",
      seamStrokeRgb: "254, 243, 199",
      seamShadow: "#fbbf24",
      slashSoftZero: "rgba(245, 158, 11, 0)",
      slashSoftMidRgb: "251, 191, 36",
      slashSoftTipRgb: "253, 224, 71",
      slashCoreMidRgb: "254, 243, 199",
      slashShadow: "#fb923c",
    },
  },
  {
    id: "cyan",
    name: "Aquamarine",
    swatch: "linear-gradient(135deg, #67e8f9, #06b6d4 55%, #0e7490)",
    primary: "#06b6d4",
    primaryRgb: "6, 182, 212",
    bright: "#67e8f9",
    brightRgb: "103, 232, 249",
    secondary: "#38bdf8",
    secondaryRgb: "56, 189, 248",
    deep: "#0e7490",
    deepRgb: "14, 116, 144",
    light: "#cffafe",
    btnText: "#04151c",
    facets: {
      topLStart: "#ecfeff",
      topLEnd: "#22d3ee",
      topR: "#22d3ee",
      upperMidL: "#67e8f9",
      upperMidR: "#06b6d4",
      midL: "#06b6d4",
      midL2: "#0891b2",
      midR: "#0e7490",
      midR2: "#155e75",
      botL: "#0891b2",
      botL2: "#164e63",
      botRStart: "#0e7490",
      botREnd: "#083344",
      botR2: "#083344",
      core0: "#cffafe",
      core1: "#06b6d4",
      core2: "#0e7490",
      strokeOuter: "rgba(165, 243, 252, 0.76)",
      strokeInner: "rgba(207, 250, 254, 0.46)",
    },
    boot: {
      bgCenter: "#061a24",
      glowA: "rgba(8, 145, 178, 0.28)",
      glowB: "rgba(56, 189, 248, 0.18)",
      shardShades: [
        "rgba(14, 116, 144, 0.78)",
        "rgba(8, 145, 178, 0.8)",
        "rgba(6, 182, 212, 0.76)",
        "rgba(22, 78, 99, 0.86)",
        "rgba(34, 211, 238, 0.72)",
        "rgba(8, 51, 68, 0.88)",
      ],
      strokeBright: "rgba(165, 243, 252, 0.58)",
      strokeSoft: "rgba(34, 211, 238, 0.36)",
      embers: ["#67e8f9", "#06b6d4", "#38bdf8", "#cffafe", "#0e7490"],
      haloCore: "rgba(6, 182, 212, 0.22)",
      haloFlash: "rgba(103, 232, 249, 0.36)",
      haloMid: "rgba(14, 116, 144, 0.09)",
      haloFade: "rgba(14, 116, 144, 0)",
      seamStrokeRgb: "207, 250, 254",
      seamShadow: "#22d3ee",
      slashSoftZero: "rgba(6, 182, 212, 0)",
      slashSoftMidRgb: "34, 211, 238",
      slashSoftTipRgb: "103, 232, 249",
      slashCoreMidRgb: "207, 250, 254",
      slashShadow: "#38bdf8",
    },
  },
];

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

export function isCustomHexColor(id?: string | null): boolean {
  return HEX_COLOR_RE.test((id ?? "").trim());
}

export function normalizeThemeColor(id?: string | null): string {
  const clean = (id ?? "").toLowerCase().trim();
  if (HEX_COLOR_RE.test(clean)) return clean;
  const hit = THEME_PALETTES.find((p) => p.id === clean);
  return hit ? hit.id : "amethyst";
}

function hexToRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = Math.max(0, Math.min(1, s));
  const ln = Math.max(0, Math.min(1, l));
  if (sn === 0) {
    const v = Math.round(ln * 255);
    return [v, v, v];
  }
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const hue2rgb = (t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };
  return [
    Math.round(hue2rgb(hn + 1 / 3) * 255),
    Math.round(hue2rgb(hn) * 255),
    Math.round(hue2rgb(hn - 1 / 3) * 255),
  ];
}

function buildCustomHexPalette(hex: string): ThemePalette {
  const [r0, g0, b0] = hexToRgb(hex);
  const [h, sRaw, lRaw] = rgbToHsl(r0, g0, b0);
  const s = sRaw < 0.08 ? sRaw : Math.max(0.45, Math.min(0.95, sRaw));
  const l = Math.max(0.36, Math.min(0.62, lRaw));

  const shade = (dh: number, ds: number, dl: number): [number, number, number] =>
    hslToRgb(h + dh, Math.max(0, Math.min(1, s + ds)), Math.max(0.04, Math.min(0.96, l + dl)));

  const toStr = ([r, g, b]: [number, number, number]) => `${r}, ${g}, ${b}`;
  const toHex = ([r, g, b]: [number, number, number]) => rgbToHex(r, g, b);
  const toRgba = ([r, g, b]: [number, number, number], a: number) =>
    `rgba(${r}, ${g}, ${b}, ${a})`;

  const pRgb: [number, number, number] = [r0, g0, b0];
  const brightRgb = shade(12, 0.04, 0.16);
  const secRgb = shade(6, 0.02, 0.12);
  const deepRgb = shade(-8, 0.04, -0.18);
  const lightRgb = shade(4, -0.04, 0.34);
  const bgCenterRgb = hslToRgb(h, Math.min(0.62, s), 0.1);

  // Contrast-aware button text color
  const lum = (0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0) / 255;
  const btnText = lum > 0.54 ? "#071018" : "#ffffff";

  const fTopL0 = shade(6, -0.1, 0.4);
  const fTopL1 = shade(6, 0, 0.16);
  const fMid = shade(0, 0, 0);
  const fMid2 = shade(-4, 0.02, -0.08);
  const fMidR = shade(-6, 0.03, -0.16);
  const fMidR2 = shade(-8, 0.03, -0.22);
  const fBotL = shade(-4, 0.02, -0.12);
  const fBotL2 = shade(-8, 0.03, -0.24);
  const fBotR2 = shade(-10, 0.04, -0.32);

  return {
    id: "amethyst",
    name: hex.toUpperCase(),
    swatch: `linear-gradient(135deg, ${toHex(brightRgb)}, ${hex} 55%, ${toHex(deepRgb)})`,
    primary: hex,
    primaryRgb: toStr(pRgb),
    bright: toHex(brightRgb),
    brightRgb: toStr(brightRgb),
    secondary: toHex(secRgb),
    secondaryRgb: toStr(secRgb),
    deep: toHex(deepRgb),
    deepRgb: toStr(deepRgb),
    light: toHex(lightRgb),
    btnText,
    facets: {
      topLStart: toHex(fTopL0),
      topLEnd: toHex(fTopL1),
      topR: toHex(fTopL1),
      upperMidL: toHex(shade(4, -0.02, 0.24)),
      upperMidR: toHex(fMid),
      midL: toHex(fMid),
      midL2: toHex(fMid2),
      midR: toHex(fMidR),
      midR2: toHex(fMidR2),
      botL: toHex(fBotL),
      botL2: toHex(fBotL2),
      botRStart: toHex(fMidR),
      botREnd: toHex(fBotR2),
      botR2: toHex(fBotR2),
      core0: toHex(lightRgb),
      core1: hex,
      core2: toHex(deepRgb),
      strokeOuter: toRgba(lightRgb, 0.74),
      strokeInner: toRgba(fTopL0, 0.44),
    },
    boot: {
      bgCenter: toHex(bgCenterRgb),
      glowA: toRgba(pRgb, 0.28),
      glowB: toRgba(brightRgb, 0.18),
      shardShades: [
        toRgba(deepRgb, 0.78),
        toRgba(fMid2, 0.8),
        toRgba(pRgb, 0.76),
        toRgba(fBotL2, 0.86),
        toRgba(secRgb, 0.72),
        toRgba(fBotR2, 0.88),
      ],
      strokeBright: toRgba(lightRgb, 0.58),
      strokeSoft: toRgba(secRgb, 0.36),
      embers: [
        toHex(shade(4, 0, 0.24)),
        hex,
        toHex(brightRgb),
        toHex(lightRgb),
        toHex(deepRgb),
      ],
      haloCore: toRgba(pRgb, 0.22),
      haloFlash: toRgba(brightRgb, 0.36),
      haloMid: toRgba(deepRgb, 0.09),
      haloFade: toRgba(deepRgb, 0),
      seamStrokeRgb: toStr(lightRgb),
      seamShadow: toHex(secRgb),
      slashSoftZero: toRgba(pRgb, 0),
      slashSoftMidRgb: toStr(secRgb),
      slashSoftTipRgb: toStr(brightRgb),
      slashCoreMidRgb: toStr(lightRgb),
      slashShadow: toHex(brightRgb),
    },
  };
}

export function getThemePalette(id?: string | null): ThemePalette {
  const norm = normalizeThemeColor(id);
  if (HEX_COLOR_RE.test(norm)) {
    return buildCustomHexPalette(norm);
  }
  return THEME_PALETTES.find((p) => p.id === norm) ?? THEME_PALETTES[0];
}

export function applyAppThemeCssVars(id?: string | null): void {
  const t = getThemePalette(id);
  const root = document.documentElement.style;
  root.setProperty("--theme-primary", t.primary);
  root.setProperty("--theme-primary-rgb", t.primaryRgb);
  root.setProperty("--theme-bright", t.bright);
  root.setProperty("--theme-bright-rgb", t.brightRgb);
  root.setProperty("--theme-secondary", t.secondary);
  root.setProperty("--theme-secondary-rgb", t.secondaryRgb);
  root.setProperty("--theme-deep", t.deep);
  root.setProperty("--theme-deep-rgb", t.deepRgb);
  root.setProperty("--theme-light", t.light);
  root.setProperty("--theme-btn-text", t.btnText);
}

const STORAGE_KEY = "asorive_theme_colors";

export interface CachedThemeColors {
  app_color: string;
  boot_gem_color: string;
  icon_color: string;
}

export function loadCachedThemeColors(): CachedThemeColors {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CachedThemeColors>;
      return {
        app_color: normalizeThemeColor(parsed.app_color),
        boot_gem_color: normalizeThemeColor(parsed.boot_gem_color),
        icon_color: normalizeThemeColor(parsed.icon_color),
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    app_color: "amethyst",
    boot_gem_color: "amethyst",
    icon_color: "amethyst",
  };
}

export function saveCachedThemeColors(colors: {
  app_color?: string;
  boot_gem_color?: string;
  icon_color?: string;
}): void {
  try {
    const payload: CachedThemeColors = {
      app_color: normalizeThemeColor(colors.app_color),
      boot_gem_color: normalizeThemeColor(colors.boot_gem_color),
      icon_color: normalizeThemeColor(colors.icon_color),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

const BOOT_STORAGE_KEY = "asorive_show_boot_screen";

export function loadCachedShowBoot(): boolean {
  try {
    const raw = window.localStorage.getItem(BOOT_STORAGE_KEY);
    if (raw === "false") return false;
  } catch {
    // ignore storage errors
  }
  return true;
}

export function saveCachedShowBoot(show: boolean): void {
  try {
    window.localStorage.setItem(BOOT_STORAGE_KEY, show ? "true" : "false");
  } catch {
    // ignore storage errors
  }
}
