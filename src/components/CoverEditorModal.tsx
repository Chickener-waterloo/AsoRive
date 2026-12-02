import {
  Check,
  ExternalLink,
  FlipHorizontal2,
  Globe,
  ImagePlus,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Move,
  Palette,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Type,
  Upload,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../api";
import type {
  AppSettings,
  FloatingTitleConfig,
  FloatingTitleMode,
  GameInfo,
  GamePhotoAssets,
  GamePhotoCandidate,
  RemoteArtItem,
  SteamGridDbAssetsResponse,
} from "../types";
import { type AnyI18nKey, useI18n } from "../utils/i18n";
import { getThemePalette, type ThemePalette } from "../utils/themes";

const EXPORT_W = 600;
const EXPORT_H = 846;

export type BuiltinBackdropId =
  | "theme_prism"
  | "cosmic_nebula"
  | "cyber_horizon"
  | "volcanic_ember"
  | "arctic_aurora"
  | "golden_noir"
  | "ocean_abyss"
  | "obsidian_carbon"
  | "tokyo_rain"
  | "emerald_forest"
  | "desert_dusk"
  | "crimson_moon"
  | "hologram_glass"
  | "solar_flare"
  | "arcade_vapor"
  | "custom_gradient";

export type TextLogoStyleId =
  | "cinematic"
  | "neon"
  | "arcade3d"
  | "glass_crest"
  | "epic_serif"
  | "cyber_slash"
  | "tactical_stencil"
  | "retro_chrome"
  | "minimal_art"
  | "comic_pop";

export type FontChoiceId =
  | "auto"
  | "modern"
  | "impact"
  | "serif"
  | "mono"
  | "wide";

export type FrameOverlayId =
  | "none"
  | "thin_glass"
  | "hud_corners"
  | "collector_gold"
  | "neon_border"
  | "cinema_bars";

export type TintOverlayId =
  | "none"
  | "theme"
  | "purple"
  | "cyber"
  | "crimson"
  | "emerald"
  | "golden";

export type TitleBackingId = "none" | "soft_glow" | "dark_bar" | "glass_pill";

export type LogoMode =
  | { kind: "none" }
  | { kind: "image"; id: string; label: string; dataUri: string }
  | { kind: "text"; style: TextLogoStyleId };

type PhotoSource =
  | { kind: "image"; id: string; label: string; dataUri: string }
  | { kind: "builtin"; id: BuiltinBackdropId; label: string };

interface BuiltinBackdropDef {
  id: BuiltinBackdropId;
  label: string;
}

const BUILTIN_BACKDROPS: BuiltinBackdropDef[] = [
  { id: "theme_prism", label: "Theme Prism" },
  { id: "cosmic_nebula", label: "Cosmic Nebula" },
  { id: "cyber_horizon", label: "Cyber Horizon" },
  { id: "tokyo_rain", label: "Tokyo Rain" },
  { id: "volcanic_ember", label: "Volcanic Ember" },
  { id: "arctic_aurora", label: "Arctic Aurora" },
  { id: "crimson_moon", label: "Crimson Moon" },
  { id: "emerald_forest", label: "Emerald Forest" },
  { id: "golden_noir", label: "Golden Noir" },
  { id: "ocean_abyss", label: "Ocean Abyss" },
  { id: "desert_dusk", label: "Desert Dusk" },
  { id: "solar_flare", label: "Solar Flare" },
  { id: "hologram_glass", label: "Hologram Glass" },
  { id: "arcade_vapor", label: "Arcade Vapor" },
  { id: "obsidian_carbon", label: "Obsidian Steel" },
  { id: "custom_gradient", label: "Custom Colors" },
];

interface TextStyleDef {
  id: TextLogoStyleId;
  label: string;
  sample: string;
}

const TEXT_LOGO_STYLES: TextStyleDef[] = [
  { id: "cinematic", label: "Cinematic", sample: "CHROME" },
  { id: "neon", label: "Neon Glow", sample: "NEON" },
  { id: "arcade3d", label: "Arcade 3D", sample: "ARCADE" },
  { id: "glass_crest", label: "Glass Crest", sample: "CREST" },
  { id: "epic_serif", label: "Epic Serif", sample: "LEGEND" },
  { id: "cyber_slash", label: "Cyber Split", sample: "CYBER" },
  { id: "tactical_stencil", label: "Tactical", sample: "OPS" },
  { id: "retro_chrome", label: "80s Synth", sample: "SYNTH" },
  { id: "minimal_art", label: "Minimal", sample: "CLEAN" },
  { id: "comic_pop", label: "Comic Pop", sample: "BOOM!" },
];

const FONT_CHOICES: { id: FontChoiceId; label: string }[] = [
  { id: "auto", label: "Style Default" },
  { id: "modern", label: "Modern Bold" },
  { id: "impact", label: "Heavy Impact" },
  { id: "serif", label: "Classic Serif" },
  { id: "mono", label: "Tech Mono" },
  { id: "wide", label: "Clean Display" },
];

const FILTER_PRESETS: {
  id: string;
  label: string;
  brightness: number;
  contrast: number;
  saturation: number;
  blur: number;
  vignette: number;
  tint: TintOverlayId;
}[] = [
  {
    id: "original",
    label: "Original",
    brightness: 100,
    contrast: 100,
    saturation: 100,
    blur: 0,
    vignette: 0.25,
    tint: "none",
  },
  {
    id: "vivid",
    label: "Vivid",
    brightness: 105,
    contrast: 118,
    saturation: 138,
    blur: 0,
    vignette: 0.3,
    tint: "none",
  },
  {
    id: "cinematic",
    label: "Cinematic",
    brightness: 95,
    contrast: 122,
    saturation: 92,
    blur: 0,
    vignette: 0.52,
    tint: "cyber",
  },
  {
    id: "moody",
    label: "Moody Dark",
    brightness: 78,
    contrast: 125,
    saturation: 85,
    blur: 1,
    vignette: 0.68,
    tint: "theme",
  },
  {
    id: "soft_focus",
    label: "Soft Title BG",
    brightness: 88,
    contrast: 108,
    saturation: 112,
    blur: 6,
    vignette: 0.5,
    tint: "theme",
  },
  {
    id: "noir",
    label: "Noir B&W",
    brightness: 98,
    contrast: 132,
    saturation: 0,
    blur: 0,
    vignette: 0.62,
    tint: "none",
  },
  {
    id: "sunset",
    label: "Warm Gold",
    brightness: 104,
    contrast: 114,
    saturation: 120,
    blur: 0,
    vignette: 0.42,
    tint: "golden",
  },
  {
    id: "crimson",
    label: "Crimson",
    brightness: 92,
    contrast: 124,
    saturation: 115,
    blur: 0,
    vignette: 0.56,
    tint: "crimson",
  },
];

const FRAME_OVERLAYS: { id: FrameOverlayId; label: string }[] = [
  { id: "none", label: "None" },
  { id: "thin_glass", label: "Glass Rim" },
  { id: "hud_corners", label: "HUD Corners" },
  { id: "collector_gold", label: "Collector Gold" },
  { id: "neon_border", label: "Neon Glow" },
  { id: "cinema_bars", label: "Cinema Bars" },
];

const TINT_OVERLAYS: { id: TintOverlayId; label: string; dot: string }[] = [
  { id: "none", label: "None", dot: "transparent" },
  { id: "theme", label: "App Theme", dot: "var(--theme-primary)" },
  { id: "purple", label: "Violet", dot: "#a855f7" },
  { id: "cyber", label: "Cyber Blue", dot: "#38bdf8" },
  { id: "crimson", label: "Crimson", dot: "#f43f5e" },
  { id: "emerald", label: "Emerald", dot: "#10b981" },
  { id: "golden", label: "Golden", dot: "#f59e0b" },
];

const SUBTITLE_CHIPS = [
  "DEFINITIVE EDITION",
  "DIRECTOR'S CUT",
  "REMASTERED",
  "PC EDITION",
  "GOTY EDITION",
];

const POSITION_PRESETS: { label: string; x: number; y: number }[] = [
  { label: "TL", x: 0.28, y: 0.18 },
  { label: "T", x: 0.5, y: 0.18 },
  { label: "TR", x: 0.72, y: 0.18 },
  { label: "L", x: 0.28, y: 0.5 },
  { label: "C", x: 0.5, y: 0.5 },
  { label: "R", x: 0.72, y: 0.5 },
  { label: "BL", x: 0.28, y: 0.78 },
  { label: "B", x: 0.5, y: 0.78 },
  { label: "BR", x: 0.72, y: 0.78 },
];

function normalizeFloatingTextStyle(raw?: string | null): TextLogoStyleId {
  switch (raw) {
    case "cinematic":
    case "neon":
    case "arcade3d":
    case "glass_crest":
    case "epic_serif":
    case "cyber_slash":
    case "tactical_stencil":
    case "retro_chrome":
    case "minimal_art":
    case "comic_pop":
      return raw;
    case "gold_serif":
      return "epic_serif";
    case "cyber":
      return "cyber_slash";
    case "glass_pill":
      return "glass_crest";
    case "minimal":
      return "minimal_art";
    default:
      return "cinematic";
  }
}

const FLOATING_MODES: {
  id: FloatingTitleMode;
  labelKey: AnyI18nKey;
  hintKey: AnyI18nKey;
}[] = [
  { id: "auto", labelKey: "float_mode_auto", hintKey: "ce_mode_auto_hint" },
  { id: "official", labelKey: "float_mode_official", hintKey: "ce_mode_official_hint" },
  { id: "custom_png", labelKey: "float_mode_custom", hintKey: "ce_mode_custom_hint" },
  { id: "text", labelKey: "float_mode_text", hintKey: "ce_mode_text_hint" },
  { id: "none", labelKey: "float_mode_hidden", hintKey: "ce_mode_hidden_hint" },
];

export interface CoverEditorSaveResult {
  coverDataUri: string | null;
  floatingConfig: FloatingTitleConfig;
  customFloatingLogoUri?: string | null;
  removeCustomFloatingLogo?: boolean;
}

interface CoverEditorModalProps {
  game: GameInfo;
  currentArtwork: string | null | undefined;
  separatedHeroUri?: string | null;
  separatedLogoUri?: string | null;
  appColor: string;
  floatingTitleMode?: boolean;
  initialFloatingConfig?: FloatingTitleConfig | null;
  initialCustomFloatingLogo?: string | null;
  hasSteamGridDbKey: boolean;
  onSaveSteamGridDbKey: (apiKey: string) => Promise<AppSettings>;
  onOpenSettings?: () => void;
  onClose: () => void;
  onSaved: (result: CoverEditorSaveResult) => Promise<void> | void;
  onResetDefault: () => Promise<void>;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function drawBuiltinBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  id: BuiltinBackdropId,
  palette: ThemePalette,
  customGrad: { c1: string; c2: string; angle: number }
) {
  ctx.save();
  if (id === "custom_gradient") {
    const rad = (customGrad.angle * Math.PI) / 180;
    const dx = Math.cos(rad) * w * 0.65;
    const dy = Math.sin(rad) * h * 0.65;
    const g = ctx.createLinearGradient(
      w * 0.5 - dx,
      h * 0.5 - dy,
      w * 0.5 + dx,
      h * 0.5 + dy
    );
    g.addColorStop(0, customGrad.c1);
    g.addColorStop(1, customGrad.c2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Subtle soft atmospheric highlight
    const sheen = ctx.createRadialGradient(
      w * 0.3,
      h * 0.22,
      5,
      w * 0.3,
      h * 0.22,
      w * 0.9
    );
    sheen.addColorStop(0, "rgba(255,255,255,0.2)");
    sheen.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);
  } else if (id === "theme_prism") {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, palette.boot.bgCenter);
    bg.addColorStop(0.5, "#0a0d18");
    bg.addColorStop(1, "#05070e");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const g1 = ctx.createRadialGradient(
      w * 0.25,
      h * 0.22,
      10,
      w * 0.25,
      h * 0.22,
      w * 0.85
    );
    g1.addColorStop(0, `rgba(${palette.primaryRgb}, 0.58)`);
    g1.addColorStop(0.5, `rgba(${palette.deepRgb}, 0.22)`);
    g1.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    const g2 = ctx.createRadialGradient(
      w * 0.82,
      h * 0.78,
      10,
      w * 0.82,
      h * 0.78,
      w * 0.78
    );
    g2.addColorStop(0, `rgba(${palette.brightRgb}, 0.44)`);
    g2.addColorStop(0.55, `rgba(${palette.secondaryRgb}, 0.14)`);
    g2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (let i = 0; i < 6; i++) {
      const x0 = -w * 0.2 + i * w * 0.24;
      const beam = ctx.createLinearGradient(x0, 0, x0 + w * 0.5, h);
      beam.addColorStop(0, "rgba(255,255,255,0)");
      beam.addColorStop(
        0.45,
        `rgba(${palette.brightRgb}, ${0.07 + (i % 2) * 0.06})`
      );
      beam.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(x0, 0);
      ctx.lineTo(x0 + w * 0.14, 0);
      ctx.lineTo(x0 + w * 0.56, h);
      ctx.lineTo(x0 + w * 0.36, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = `rgba(${palette.brightRgb}, 0.22)`;
    ctx.lineWidth = Math.max(1, w * 0.0025);
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.12);
    ctx.lineTo(w * 0.86, h * 0.46);
    ctx.lineTo(w * 0.5, h * 0.84);
    ctx.lineTo(w * 0.14, h * 0.46);
    ctx.closePath();
    ctx.stroke();

    const rnd = seededRand(101);
    for (let i = 0; i < 42; i++) {
      const sx = rnd() * w;
      const sy = rnd() * h;
      const sr = (0.7 + rnd() * 2.2) * (w / 600);
      ctx.fillStyle = i % 3 === 0 ? palette.light : "#ffffff";
      ctx.globalAlpha = 0.25 + rnd() * 0.65;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (id === "cosmic_nebula") {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#09061b");
    bg.addColorStop(0.52, "#170c38");
    bg.addColorStop(1, "#070917");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const clouds: [number, number, number, string][] = [
      [0.24, 0.3, 0.72, "rgba(168, 85, 247, 0.42)"],
      [0.78, 0.38, 0.68, "rgba(56, 189, 248, 0.34)"],
      [0.54, 0.68, 0.76, "rgba(236, 72, 153, 0.28)"],
    ];
    for (const [cx, cy, rad, col] of clouds) {
      const gr = ctx.createRadialGradient(
        w * cx,
        h * cy,
        4,
        w * cx,
        h * cy,
        w * rad
      );
      gr.addColorStop(0, col);
      gr.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, w, h);
    }

    const planetY = h * 1.07;
    const planetR = w * 0.74;
    const halo = ctx.createRadialGradient(
      w * 0.5,
      planetY,
      planetR * 0.88,
      w * 0.5,
      planetY,
      planetR * 1.18
    );
    halo.addColorStop(0, "rgba(125, 211, 252, 0.55)");
    halo.addColorStop(0.45, "rgba(168, 85, 247, 0.22)");
    halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(w * 0.5, planetY, planetR * 1.18, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#080716";
    ctx.beginPath();
    ctx.arc(w * 0.5, planetY, planetR, 0, Math.PI * 2);
    ctx.fill();

    const rnd = seededRand(202);
    for (let i = 0; i < 95; i++) {
      const sx = rnd() * w;
      const sy = rnd() * h * 0.85;
      const r = (0.6 + rnd() * 2.1) * (w / 600);
      ctx.fillStyle =
        i % 5 === 0 ? "#bae6fd" : i % 7 === 0 ? "#f5d0fe" : "#ffffff";
      ctx.globalAlpha = 0.25 + rnd() * 0.75;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (id === "cyber_horizon") {
    const horizon = h * 0.58;
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, "#0b041f");
    sky.addColorStop(0.55, "#260b47");
    sky.addColorStop(1, "#6b1566");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, horizon);

    const sunR = w * 0.28;
    const sunY = horizon - sunR * 0.32;
    const sunGlow = ctx.createRadialGradient(
      w * 0.5,
      sunY,
      sunR * 0.2,
      w * 0.5,
      sunY,
      sunR * 2.1
    );
    sunGlow.addColorStop(0, "rgba(251, 113, 133, 0.5)");
    sunGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, w, horizon);

    ctx.save();
    ctx.beginPath();
    ctx.arc(w * 0.5, sunY, sunR, 0, Math.PI * 2);
    ctx.clip();
    const sunGrad = ctx.createLinearGradient(0, sunY - sunR, 0, sunY + sunR);
    sunGrad.addColorStop(0, "#fde047");
    sunGrad.addColorStop(0.5, "#fb7185");
    sunGrad.addColorStop(1, "#c026d3");
    ctx.fillStyle = sunGrad;
    ctx.fillRect(w * 0.5 - sunR, sunY - sunR, sunR * 2, sunR * 2);
    ctx.fillStyle = "#260b47";
    for (let i = 0; i < 6; i++) {
      const sy = sunY + sunR * (0.1 + i * 0.14);
      ctx.fillRect(0, sy, w, sunR * (0.025 + i * 0.014));
    }
    ctx.restore();

    const ground = ctx.createLinearGradient(0, horizon, 0, h);
    ground.addColorStop(0, "#190730");
    ground.addColorStop(1, "#060412");
    ctx.fillStyle = ground;
    ctx.fillRect(0, horizon, w, h - horizon);

    ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
    ctx.lineWidth = Math.max(1, w * 0.0022);
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(w * 0.5 + i * w * 0.06, horizon);
      ctx.lineTo(w * 0.5 + i * w * 0.32, h);
      ctx.stroke();
    }
    for (let j = 0; j < 10; j++) {
      const t = Math.pow(j / 9, 1.85);
      const y = horizon + t * (h - horizon);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.fillStyle = "#f472b6";
    ctx.fillRect(0, horizon - 1.5, w, 3);
  } else if (id === "tokyo_rain") {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#080c1c");
    bg.addColorStop(0.52, "#151133");
    bg.addColorStop(1, "#090612");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Neon skyscraper silhouettes
    const rnd = seededRand(808);
    ctx.fillStyle = "#060812";
    for (let i = 0; i < 11; i++) {
      const bw = w * (0.08 + rnd() * 0.1);
      const bh = h * (0.28 + rnd() * 0.38);
      const bx = (i / 10) * w - bw * 0.3;
      ctx.fillRect(bx, h - bh, bw, bh);
    }

    // Glowing wet street neon bokeh
    const colors = [
      "rgba(236, 72, 153, 0.48)",
      "rgba(56, 189, 248, 0.45)",
      "rgba(168, 85, 247, 0.42)",
      "rgba(251, 191, 36, 0.36)",
    ];
    for (let i = 0; i < 34; i++) {
      const bx = rnd() * w;
      const by = h * 0.25 + rnd() * h * 0.72;
      const br = (10 + rnd() * 38) * (w / 600);
      const bk = ctx.createRadialGradient(bx, by, 0, bx, by, br);
      bk.addColorStop(0, colors[i % colors.length]);
      bk.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = bk;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }

    // Diagonal rain streaks
    ctx.strokeStyle = "rgba(186, 230, 253, 0.22)";
    ctx.lineWidth = Math.max(1, w * 0.002);
    for (let i = 0; i < 70; i++) {
      const rx = rnd() * w;
      const ry = rnd() * h;
      const len = (18 + rnd() * 34) * (w / 600);
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - len * 0.18, ry + len);
      ctx.stroke();
    }
  } else if (id === "volcanic_ember") {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#120709");
    bg.addColorStop(0.55, "#230b0d");
    bg.addColorStop(1, "#3b0f0a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const molten = ctx.createRadialGradient(
      w * 0.5,
      h * 0.92,
      10,
      w * 0.5,
      h * 0.9,
      w * 0.92
    );
    molten.addColorStop(0, "rgba(251, 146, 60, 0.65)");
    molten.addColorStop(0.42, "rgba(220, 38, 38, 0.34)");
    molten.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = molten;
    ctx.fillRect(0, 0, w, h);

    const rnd = seededRand(404);
    for (let i = 0; i < 65; i++) {
      const ex = rnd() * w;
      const ey = h * 0.12 + rnd() * h * 0.86;
      const r = (1 + rnd() * 3.2) * (w / 600);
      ctx.fillStyle =
        i % 3 === 0 ? "#fef08a" : i % 2 === 0 ? "#fb923c" : "#ef4444";
      ctx.globalAlpha = 0.25 + rnd() * 0.7;
      ctx.beginPath();
      ctx.ellipse(
        ex,
        ey,
        r * 0.75,
        r * 1.4,
        (rnd() - 0.5) * 0.6,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (id === "arctic_aurora") {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#040d1a");
    sky.addColorStop(0.55, "#072030");
    sky.addColorStop(1, "#050a14");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    const bands: [number, string, string][] = [
      [0.24, "rgba(16, 185, 129, 0.48)", "rgba(56, 189, 248, 0.08)"],
      [0.36, "rgba(45, 212, 191, 0.42)", "rgba(139, 92, 246, 0.14)"],
      [0.48, "rgba(56, 189, 248, 0.34)", "rgba(16, 185, 129, 0.05)"],
    ];
    for (let b = 0; b < bands.length; b++) {
      const [yFrac, c1, c2] = bands[b];
      const g = ctx.createLinearGradient(
        0,
        h * (yFrac - 0.15),
        w,
        h * (yFrac + 0.15)
      );
      g.addColorStop(0, c2);
      g.addColorStop(0.5, c1);
      g.addColorStop(1, c2);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, h * (yFrac + 0.08));
      ctx.bezierCurveTo(
        w * 0.3,
        h * (yFrac - 0.14 + b * 0.02),
        w * 0.65,
        h * (yFrac + 0.16),
        w,
        h * (yFrac - 0.06)
      );
      ctx.lineTo(w, h * (yFrac + 0.14));
      ctx.bezierCurveTo(
        w * 0.65,
        h * (yFrac + 0.3),
        w * 0.32,
        h * (yFrac + 0.02),
        0,
        h * (yFrac + 0.22)
      );
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = "#081423";
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.74);
    ctx.lineTo(w * 0.22, h * 0.63);
    ctx.lineTo(w * 0.46, h * 0.74);
    ctx.lineTo(w * 0.72, h * 0.59);
    ctx.lineTo(w, h * 0.72);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#040912";
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.82);
    ctx.lineTo(w * 0.3, h * 0.72);
    ctx.lineTo(w * 0.62, h * 0.84);
    ctx.lineTo(w * 0.88, h * 0.75);
    ctx.lineTo(w, h * 0.81);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  } else if (id === "crimson_moon") {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#120409");
    bg.addColorStop(0.55, "#2b0912");
    bg.addColorStop(1, "#090408");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Blood moon glow & disc
    const my = h * 0.34;
    const mr = w * 0.24;
    const mg = ctx.createRadialGradient(w * 0.5, my, mr * 0.4, w * 0.5, my, mr * 2.5);
    mg.addColorStop(0, "rgba(244, 63, 94, 0.65)");
    mg.addColorStop(0.45, "rgba(190, 18, 60, 0.26)");
    mg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = mg;
    ctx.fillRect(0, 0, w, h);

    const disc = ctx.createRadialGradient(w * 0.46, my - mr * 0.15, 4, w * 0.5, my, mr);
    disc.addColorStop(0, "#fda4af");
    disc.addColorStop(0.55, "#e11d48");
    disc.addColorStop(1, "#881337");
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(w * 0.5, my, mr, 0, Math.PI * 2);
    ctx.fill();

    // Gothic spire silhouettes
    ctx.fillStyle = "#080306";
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.74);
    ctx.lineTo(w * 0.14, h * 0.68);
    ctx.lineTo(w * 0.22, h * 0.56);
    ctx.lineTo(w * 0.28, h * 0.7);
    ctx.lineTo(w * 0.5, h * 0.64);
    ctx.lineTo(w * 0.72, h * 0.72);
    ctx.lineTo(w * 0.82, h * 0.54);
    ctx.lineTo(w * 0.9, h * 0.69);
    ctx.lineTo(w, h * 0.75);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  } else if (id === "emerald_forest") {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#041214");
    bg.addColorStop(0.48, "#082924");
    bg.addColorStop(1, "#030b0c");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const mist = ctx.createRadialGradient(w * 0.5, h * 0.36, 10, w * 0.5, h * 0.42, w * 0.9);
    mist.addColorStop(0, "rgba(52, 211, 153, 0.38)");
    mist.addColorStop(0.55, "rgba(16, 185, 129, 0.12)");
    mist.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = mist;
    ctx.fillRect(0, 0, w, h);

    // Layered pine silhouettes
    const rnd = seededRand(909);
    ctx.fillStyle = "#041412";
    for (let i = 0; i < 16; i++) {
      const tx = (i / 15) * w;
      const th = h * (0.18 + rnd() * 0.2);
      const tw = w * 0.09;
      ctx.beginPath();
      ctx.moveTo(tx, h - th);
      ctx.lineTo(tx - tw, h);
      ctx.lineTo(tx + tw, h);
      ctx.closePath();
      ctx.fill();
    }

    // Glowing forest fireflies
    for (let i = 0; i < 38; i++) {
      const fx = rnd() * w;
      const fy = h * 0.15 + rnd() * h * 0.75;
      const fr = (1.2 + rnd() * 2.8) * (w / 600);
      ctx.fillStyle = i % 3 === 0 ? "#d9f99d" : "#6ee7b7";
      ctx.globalAlpha = 0.25 + rnd() * 0.7;
      ctx.beginPath();
      ctx.arc(fx, fy, fr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (id === "golden_noir") {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, "#141008");
    bg.addColorStop(0.5, "#0d0b0c");
    bg.addColorStop(1, "#1a1308");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const spot = ctx.createRadialGradient(
      w * 0.5,
      h * 0.14,
      10,
      w * 0.5,
      h * 0.28,
      w * 0.92
    );
    spot.addColorStop(0, "rgba(251, 191, 36, 0.42)");
    spot.addColorStop(0.48, "rgba(180, 83, 9, 0.16)");
    spot.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, w, h);

    const rnd = seededRand(606);
    for (let i = 0; i < 28; i++) {
      const bx = rnd() * w;
      const by = rnd() * h;
      const br = (6 + rnd() * 28) * (w / 600);
      const bk = ctx.createRadialGradient(bx, by, 0, bx, by, br);
      bk.addColorStop(0, "rgba(254, 240, 138, 0.28)");
      bk.addColorStop(0.7, "rgba(245, 158, 11, 0.08)");
      bk.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = bk;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === "ocean_abyss") {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#082f49");
    bg.addColorStop(0.45, "#061b33");
    bg.addColorStop(1, "#020814");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (let i = 0; i < 5; i++) {
      const xTop = w * (0.12 + i * 0.19);
      const ray = ctx.createLinearGradient(
        xTop,
        0,
        xTop + w * 0.14,
        h * 0.85
      );
      ray.addColorStop(0, "rgba(103, 232, 249, 0.26)");
      ray.addColorStop(0.6, "rgba(56, 189, 248, 0.07)");
      ray.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = ray;
      ctx.beginPath();
      ctx.moveTo(xTop, 0);
      ctx.lineTo(xTop + w * 0.09, 0);
      ctx.lineTo(xTop + w * 0.26, h);
      ctx.lineTo(xTop + w * 0.04, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  } else if (id === "desert_dusk") {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.72);
    sky.addColorStop(0, "#1c0f2e");
    sky.addColorStop(0.42, "#7c2d12");
    sky.addColorStop(0.82, "#ea580c");
    sky.addColorStop(1, "#fbbf24");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Sun glow
    const sun = ctx.createRadialGradient(w * 0.5, h * 0.55, 5, w * 0.5, h * 0.55, w * 0.45);
    sun.addColorStop(0, "rgba(254, 243, 199, 0.92)");
    sun.addColorStop(0.45, "rgba(251, 146, 60, 0.4)");
    sun.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);

    // Sweeping dunes
    ctx.fillStyle = "#431407";
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.66);
    ctx.quadraticCurveTo(w * 0.34, h * 0.57, w * 0.68, h * 0.68);
    ctx.quadraticCurveTo(w * 0.88, h * 0.74, w, h * 0.65);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#1c0a04";
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.78);
    ctx.quadraticCurveTo(w * 0.42, h * 0.7, w * 0.78, h * 0.82);
    ctx.lineTo(w, h * 0.76);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  } else if (id === "solar_flare") {
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 10, w * 0.5, h * 0.45, h * 0.68);
    bg.addColorStop(0, "#fffbeb");
    bg.addColorStop(0.18, "#f59e0b");
    bg.addColorStop(0.42, "#b91c1c");
    bg.addColorStop(0.75, "#1f0812");
    bg.addColorStop(1, "#07040a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const ring = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.2, w * 0.5, h * 0.45, w * 0.56);
    ring.addColorStop(0, "rgba(254, 240, 138, 0)");
    ring.addColorStop(0.7, "rgba(251, 146, 60, 0.35)");
    ring.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = ring;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (id === "hologram_glass") {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, "#0f172a");
    bg.addColorStop(0.5, "#1e1b4b");
    bg.addColorStop(1, "#082f49");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const blobs: [number, number, number, string][] = [
      [0.18, 0.25, 0.75, "rgba(244, 114, 182, 0.5)"],
      [0.82, 0.32, 0.72, "rgba(56, 189, 248, 0.52)"],
      [0.45, 0.72, 0.8, "rgba(167, 139, 250, 0.48)"],
      [0.75, 0.85, 0.65, "rgba(52, 211, 153, 0.38)"],
    ];
    for (const [cx, cy, rad, col] of blobs) {
      const g = ctx.createRadialGradient(w * cx, h * cy, 8, w * cx, h * cy, w * rad);
      g.addColorStop(0, col);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    // Iridescent ribbon wave
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = Math.max(1.5, w * 0.004);
    for (let i = 0; i < 5; i++) {
      const y = h * (0.24 + i * 0.13);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.35, y - h * 0.1, w * 0.65, y + h * 0.1, w, y - h * 0.04);
      ctx.stroke();
    }
  } else if (id === "arcade_vapor") {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#12072e");
    bg.addColorStop(0.5, "#3b0764");
    bg.addColorStop(1, "#0c0a24");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Bold diagonal retro laser stripes
    const stripes = ["#22d3ee", "#e879f9", "#fb7185", "#fde047"];
    for (let i = 0; i < stripes.length; i++) {
      ctx.fillStyle = stripes[i];
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      const y0 = h * (0.22 + i * 0.06);
      ctx.moveTo(0, y0);
      ctx.lineTo(w, y0 - h * 0.14);
      ctx.lineTo(w, y0 - h * 0.11);
      ctx.lineTo(0, y0 + h * 0.03);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Subtle pixel scanlines
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    const step = Math.max(3, Math.round(h / 110));
    for (let y = 0; y < h; y += step * 2) {
      ctx.fillRect(0, y, w, step * 0.7);
    }
  } else {
    // obsidian_carbon
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, "#1c2230");
    bg.addColorStop(0.48, "#0d111a");
    bg.addColorStop(1, "#06080e");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const sheen = ctx.createLinearGradient(0, 0, w, h);
    sheen.addColorStop(0.28, "rgba(255,255,255,0)");
    sheen.addColorStop(0.48, "rgba(255,255,255,0.08)");
    sheen.addColorStop(0.54, `rgba(${palette.primaryRgb}, 0.14)`);
    sheen.addColorStop(0.7, "rgba(255,255,255,0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(255, 255, 255, 0.035)";
    ctx.lineWidth = Math.max(1, w * 0.002);
    const step = w * 0.045;
    for (let x = -h; x < w + h; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + h * 0.45, h);
      ctx.stroke();
    }

    const rim = ctx.createRadialGradient(
      w * 0.5,
      h * 0.96,
      5,
      w * 0.5,
      h * 0.96,
      w * 0.72
    );
    rim.addColorStop(0, `rgba(${palette.primaryRgb}, 0.36)`);
    rim.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

function drawFrameOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  frame: FrameOverlayId,
  palette: ThemePalette
) {
  if (frame === "none") return;
  const u = w / 600;
  ctx.save();

  if (frame === "thin_glass") {
    const pad = 22 * u;
    drawRoundedRectPath(ctx, pad, pad, w - pad * 2, h - pad * 2, 16 * u);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.32)";
    ctx.lineWidth = 2.4 * u;
    ctx.stroke();
  } else if (frame === "hud_corners") {
    const pad = 24 * u;
    const len = 46 * u;
    ctx.strokeStyle = palette.bright;
    ctx.lineWidth = 4 * u;
    ctx.lineCap = "square";
    ctx.shadowColor = palette.primary;
    ctx.shadowBlur = 12 * u;

    const corners: [number, number, number, number][] = [
      [pad, pad, 1, 1],
      [w - pad, pad, -1, 1],
      [pad, h - pad, 1, -1],
      [w - pad, h - pad, -1, -1],
    ];
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + sy * len);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + sx * len, cy);
      ctx.stroke();
    }
  } else if (frame === "collector_gold") {
    const pad1 = 18 * u;
    const pad2 = 28 * u;
    const gold = ctx.createLinearGradient(0, 0, w, h);
    gold.addColorStop(0, "#fef08a");
    gold.addColorStop(0.5, "#d97706");
    gold.addColorStop(1, "#fde047");
    ctx.strokeStyle = gold;
    ctx.lineWidth = 3 * u;
    ctx.strokeRect(pad1, pad1, w - pad1 * 2, h - pad1 * 2);
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 1.4 * u;
    ctx.strokeRect(pad2, pad2, w - pad2 * 2, h - pad2 * 2);
  } else if (frame === "neon_border") {
    const pad = 18 * u;
    drawRoundedRectPath(ctx, pad, pad, w - pad * 2, h - pad * 2, 18 * u);
    ctx.shadowColor = palette.primary;
    ctx.shadowBlur = 24 * u;
    ctx.strokeStyle = palette.bright;
    ctx.lineWidth = 4 * u;
    ctx.stroke();
    ctx.shadowBlur = 6 * u;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.4 * u;
    ctx.stroke();
  } else if (frame === "cinema_bars") {
    const barH = h * 0.08;
    ctx.fillStyle = "rgba(4, 6, 12, 0.92)";
    ctx.fillRect(0, 0, w, barH);
    ctx.fillRect(0, h - barH, w, barH);
    ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
    ctx.fillRect(0, barH, w, 1.5 * u);
    ctx.fillRect(0, h - barH - 1.5 * u, w, 1.5 * u);
  }

  ctx.restore();
}

function wrapTitleLines(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  maxWidth: number
): string[] {
  const cleaned = rawText.trim();
  if (!cleaned) return [];
  const words = cleaned.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else if (lines.length < 2) {
      lines.push(current);
      current = word;
    } else {
      // Keep remaining words on line 3 so fillText(..., maxWidth) fits all words instead of dropping them
      current = candidate;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines;
}

function resolveFontString(
  style: TextLogoStyleId,
  fontChoice: FontChoiceId,
  basePx: number
): string {
  if (fontChoice === "modern") {
    return `900 ${basePx * 0.94}px "Segoe UI", system-ui, sans-serif`;
  }
  if (fontChoice === "impact") {
    return `900 ${basePx * 1.04}px Impact, "Arial Black", "Segoe UI", sans-serif`;
  }
  if (fontChoice === "serif") {
    return `700 ${basePx * 0.96}px Georgia, "Times New Roman", serif`;
  }
  if (fontChoice === "mono") {
    return `800 ${basePx * 0.84}px Consolas, "Cascadia Mono", monospace`;
  }
  if (fontChoice === "wide") {
    return `700 ${basePx * 0.84}px "Trebuchet MS", "Segoe UI", sans-serif`;
  }

  // Style Default fonts
  switch (style) {
    case "cinematic":
      return `800 ${basePx * 0.94}px "Segoe UI", "Trebuchet MS", sans-serif`;
    case "neon":
      return `900 ${basePx * 0.96}px "Segoe UI", system-ui, sans-serif`;
    case "arcade3d":
      return `italic 900 ${basePx * 1.02}px Impact, "Arial Black", sans-serif`;
    case "glass_crest":
      return `800 ${basePx * 0.78}px "Segoe UI", system-ui, sans-serif`;
    case "epic_serif":
      return `700 ${basePx * 0.96}px Georgia, "Times New Roman", serif`;
    case "cyber_slash":
      return `italic 900 ${basePx * 0.98}px "Segoe UI", "Arial Black", sans-serif`;
    case "tactical_stencil":
      return `900 ${basePx * 0.98}px Impact, "Bahnschrift", "Arial Black", sans-serif`;
    case "retro_chrome":
      return `italic 900 ${basePx * 1.0}px "Arial Black", "Segoe UI", sans-serif`;
    case "minimal_art":
      return `600 ${basePx * 0.76}px "Segoe UI", "Trebuchet MS", sans-serif`;
    case "comic_pop":
      return `italic 900 ${basePx * 1.04}px Impact, "Arial Black", sans-serif`;
  }
}

interface RenderCoverParams {
  photoSource: PhotoSource;
  photoImg: HTMLImageElement | null;
  customGrad: { c1: string; c2: string; angle: number };
  photoZoom: number;
  photoPanX: number;
  photoPanY: number;
  photoRotate: number;
  photoFlipX: boolean;
  brightness: number;
  contrast: number;
  saturation: number;
  blur: number;
  vignette: number;
  tint: TintOverlayId;
  frameOverlay: FrameOverlayId;
  logoMode: LogoMode;
  logoImg: HTMLImageElement | null;
  logoText: string;
  subtitleText: string;
  fontChoice: FontChoiceId;
  titleBacking: TitleBackingId;
  logoX: number;
  logoY: number;
  logoScale: number;
  logoRotate: number;
  letterSpacing: number;
  glowStrength: number;
  logoOpacity: number;
  logoColor: string;
  palette: ThemePalette;
  showSnapX?: boolean;
  showSnapY?: boolean;
  showLogoOutline?: boolean;
}

function renderCoverComposition(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  p: RenderCoverParams
) {
  const unit = w / 600;
  ctx.clearRect(0, 0, w, h);

  // 1. Background Photo / Studio Scene with live Hardware Filters
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();

  const filterParts: string[] = [];
  if (p.brightness !== 100) filterParts.push(`brightness(${p.brightness}%)`);
  if (p.contrast !== 100) filterParts.push(`contrast(${p.contrast}%)`);
  if (p.saturation !== 100) filterParts.push(`saturate(${p.saturation}%)`);
  if (p.blur > 0) filterParts.push(`blur(${(p.blur * unit).toFixed(1)}px)`);
  ctx.filter = filterParts.length > 0 ? filterParts.join(" ") : "none";

  // Extra slight bleed when blurred so Gaussian edges stay edge-to-edge solid
  const blurBleed = p.blur > 0 ? 1 + p.blur * 0.008 : 1;

  if (p.photoSource.kind === "builtin") {
    if (p.photoFlipX || p.photoRotate !== 0 || blurBleed > 1) {
      ctx.translate(w / 2, h / 2);
      if (p.photoFlipX) ctx.scale(-1, 1);
      if (p.photoRotate !== 0) ctx.rotate((p.photoRotate * Math.PI) / 180);
      ctx.scale(blurBleed, blurBleed);
      ctx.translate(-w / 2, -h / 2);
    }
    drawBuiltinBackdrop(ctx, w, h, p.photoSource.id, p.palette, p.customGrad);
  } else if (
    p.photoImg &&
    p.photoImg.naturalWidth > 0 &&
    p.photoImg.naturalHeight > 0
  ) {
    const iw = p.photoImg.naturalWidth;
    const ih = p.photoImg.naturalHeight;
    const baseScale = Math.max(w / iw, h / ih);
    const rotBoost = p.photoRotate !== 0 ? 1 + Math.abs(p.photoRotate) * 0.012 : 1;
    const scale = baseScale * Math.max(1, p.photoZoom) * blurBleed * rotBoost;
    const dw = iw * scale;
    const dh = ih * scale;
    const maxOx = Math.max(0, (dw - w) / 2);
    const maxOy = Math.max(0, (dh - h) / 2);
    const ox = p.photoPanX * maxOx;
    const oy = p.photoPanY * maxOy;

    ctx.fillStyle = "#080b14";
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    ctx.translate(w / 2 + ox, h / 2 + oy);
    if (p.photoFlipX) ctx.scale(-1, 1);
    if (p.photoRotate !== 0) ctx.rotate((p.photoRotate * Math.PI) / 180);
    ctx.drawImage(p.photoImg, -dw / 2, -dh / 2, dw, dh);
  } else {
    drawBuiltinBackdrop(ctx, w, h, "theme_prism", p.palette, p.customGrad);
  }
  ctx.filter = "none";
  ctx.restore();

  // 2. Color Tint / Mood Wash
  if (p.tint !== "none") {
    ctx.save();
    let tintStart = "rgba(0,0,0,0)";
    let tintEnd = "rgba(0,0,0,0)";
    if (p.tint === "theme") {
      tintStart = `rgba(${p.palette.primaryRgb}, 0.28)`;
      tintEnd = `rgba(${p.palette.deepRgb}, 0.42)`;
    } else if (p.tint === "purple") {
      tintStart = "rgba(168, 85, 247, 0.28)";
      tintEnd = "rgba(88, 28, 135, 0.44)";
    } else if (p.tint === "cyber") {
      tintStart = "rgba(56, 189, 248, 0.22)";
      tintEnd = "rgba(30, 58, 138, 0.44)";
    } else if (p.tint === "crimson") {
      tintStart = "rgba(244, 63, 94, 0.26)";
      tintEnd = "rgba(127, 29, 29, 0.45)";
    } else if (p.tint === "emerald") {
      tintStart = "rgba(16, 185, 129, 0.24)";
      tintEnd = "rgba(6, 78, 59, 0.44)";
    } else if (p.tint === "golden") {
      tintStart = "rgba(251, 191, 36, 0.24)";
      tintEnd = "rgba(120, 53, 15, 0.44)";
    }
    const tg = ctx.createLinearGradient(0, 0, w, h);
    tg.addColorStop(0, tintStart);
    tg.addColorStop(1, tintEnd);
    ctx.fillStyle = tg;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  // 3. Edge Vignette
  if (p.vignette > 0.01) {
    const vig = ctx.createRadialGradient(
      w * 0.5,
      h * 0.45,
      w * 0.2,
      w * 0.5,
      h * 0.5,
      h * 0.72
    );
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, `rgba(4, 6, 12, ${(p.vignette * 0.88).toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }

  // 4. Decorative Frame Overlay
  drawFrameOverlay(ctx, w, h, p.frameOverlay, p.palette);

  // 5. Magnetic alignment guides (preview-only while dragging)
  if (p.showSnapX) {
    ctx.save();
    ctx.strokeStyle = `rgba(${p.palette.brightRgb}, 0.85)`;
    ctx.lineWidth = Math.max(1.5, w * 0.003);
    ctx.setLineDash([8 * unit, 6 * unit]);
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 0);
    ctx.lineTo(w * 0.5, h);
    ctx.stroke();
    ctx.restore();
  }
  if (p.showSnapY) {
    ctx.save();
    ctx.strokeStyle = `rgba(${p.palette.brightRgb}, 0.85)`;
    ctx.lineWidth = Math.max(1.5, w * 0.003);
    ctx.setLineDash([8 * unit, 6 * unit]);
    ctx.beginPath();
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.5);
    ctx.stroke();
    ctx.restore();
  }

  // 6. Draggable Game Title or Official Logo Layer
  drawTitleOverlayLayer(ctx, w, h, p);
}

function drawTitleOverlayLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  p: Pick<
    RenderCoverParams,
    | "logoMode"
    | "logoImg"
    | "logoText"
    | "subtitleText"
    | "fontChoice"
    | "titleBacking"
    | "logoX"
    | "logoY"
    | "logoScale"
    | "logoRotate"
    | "letterSpacing"
    | "glowStrength"
    | "logoOpacity"
    | "logoColor"
    | "palette"
    | "showLogoOutline"
  > & { standaloneFloating?: boolean }
) {
  if (p.logoMode.kind === "none") return;

  const unit = p.standaloneFloating ? 1.15 : w / 600;
  const cx = w * p.logoX;
  const cy = h * p.logoY;
  const glow = p.glowStrength;
  const isDefaultWhite = p.logoColor.trim().toLowerCase() === "#ffffff";

  ctx.save();
  ctx.globalAlpha = Math.max(0.2, Math.min(1, p.logoOpacity));
  ctx.translate(cx, cy);
  ctx.rotate((p.logoRotate * Math.PI) / 180);

  let boxW = 0;
  let boxH = 0;

  if (p.logoMode.kind === "image") {
    if (
      p.logoImg &&
      p.logoImg.naturalWidth > 0 &&
      p.logoImg.naturalHeight > 0
    ) {
      const maxW = w * 0.78 * p.logoScale;
      const maxH = h * 0.42 * p.logoScale;
      const ratio = Math.min(
        maxW / p.logoImg.naturalWidth,
        maxH / p.logoImg.naturalHeight
      );
      const lw = p.logoImg.naturalWidth * ratio;
      const lh = p.logoImg.naturalHeight * ratio;
      boxW = lw;
      boxH = lh;

      if (p.titleBacking !== "none") {
        drawTitleBacking(
          ctx,
          lw + 36 * unit,
          lh + 24 * unit,
          p.titleBacking,
          p.palette,
          unit,
          p.standaloneFloating
        );
      }

      ctx.shadowColor = `rgba(0, 0, 0, ${(0.35 + glow * 0.55).toFixed(2)})`;
      ctx.shadowBlur = (10 + glow * 26) * unit;
      ctx.shadowOffsetY = 5 * unit;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(p.logoImg, -lw / 2, -lh / 2, lw, lh);
      ctx.shadowColor = "transparent";
    }
  } else {
    const rawTitle = p.logoText.trim() || "GAME";
    const subtitle = p.subtitleText.trim();
    const style = p.logoMode.style;
    const isUpper = style !== "glass_crest";
    const displayText = isUpper ? rawTitle.toUpperCase() : rawTitle;
    const basePx =
      (rawTitle.length > 22 ? 42 : rawTitle.length > 14 ? 52 : 64) *
      unit *
      p.logoScale;

    const ctxExt = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
    const effectiveSpacing =
      style === "minimal_art"
        ? (p.letterSpacing + 6) * unit
        : p.letterSpacing * unit;
    if ("letterSpacing" in ctxExt) {
      ctxExt.letterSpacing = `${effectiveSpacing.toFixed(1)}px`;
    }

    ctx.font = resolveFontString(style, p.fontChoice, basePx);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const maxLineW = p.standaloneFloating ? Math.min(w * 0.72, 620) : w * 0.86;
    const lines = wrapTitleLines(ctx, displayText, maxLineW);
    const lineHeight = basePx * 1.12;
    const maxMeasuredW = lines.reduce(
      (acc, ln) => Math.max(acc, Math.min(maxLineW, ctx.measureText(ln).width)),
      0
    );
    const titleBlockH = lines.length * lineHeight;
    const subExtraH = subtitle ? 26 * unit * p.logoScale : 0;
    const totalH = titleBlockH + subExtraH;
    boxW = Math.min(maxLineW + 40 * unit, maxMeasuredW + 40 * unit);
    boxH = totalH + 28 * unit;

    const startY = -totalH / 2 + lineHeight / 2;

    if (p.titleBacking !== "none" && style !== "glass_crest") {
      drawTitleBacking(
        ctx,
        boxW + 18 * unit,
        boxH + 10 * unit,
        p.titleBacking,
        p.palette,
        unit,
        p.standaloneFloating
      );
    }

    if (style === "cinematic") {
      lines.forEach((line, idx) => {
        const ly = startY + idx * lineHeight;
        ctx.save();
        ctx.shadowColor = `rgba(0, 0, 0, ${(0.5 + glow * 0.45).toFixed(2)})`;
        ctx.shadowBlur = (12 + glow * 22) * unit;
        ctx.shadowOffsetY = 8 * unit;
        ctx.lineWidth = Math.max(3, 7 * unit * p.logoScale);
        ctx.lineJoin = "round";
        ctx.strokeStyle = "rgba(6, 9, 18, 0.88)";
        ctx.strokeText(line, 0, ly, maxLineW);
        ctx.restore();

        const grad = ctx.createLinearGradient(
          0,
          ly - basePx * 0.55,
          0,
          ly + basePx * 0.55
        );
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(0.45, p.logoColor);
        grad.addColorStop(0.56, "#cbd5e1");
        grad.addColorStop(1, p.logoColor);
        ctx.fillStyle = grad;
        ctx.fillText(line, 0, ly, maxLineW);
      });
    } else if (style === "neon") {
      const neonHue = isDefaultWhite ? p.palette.bright : p.logoColor;
      lines.forEach((line, idx) => {
        const ly = startY + idx * lineHeight;
        ctx.save();
        ctx.shadowColor = neonHue;
        ctx.shadowBlur = (16 + glow * 32) * unit * p.logoScale;
        ctx.strokeStyle = neonHue;
        ctx.lineWidth = Math.max(2.5, 6 * unit * p.logoScale);
        ctx.lineJoin = "round";
        ctx.strokeText(line, 0, ly, maxLineW);
        ctx.strokeText(line, 0, ly, maxLineW);

        ctx.shadowBlur = 10 * unit;
        ctx.shadowColor = "#ffffff";
        ctx.fillStyle = "#ffffff";
        ctx.fillText(line, 0, ly, maxLineW);
        ctx.restore();
      });
    } else if (style === "arcade3d") {
      const depth = Math.max(4, Math.round(9 * unit * p.logoScale));
      const faceMid = isDefaultWhite ? p.palette.light : p.logoColor;
      lines.forEach((line, idx) => {
        const ly = startY + idx * lineHeight;
        ctx.fillStyle = "#090d1a";
        ctx.fillText(line, depth + 4 * unit, ly + depth + 5 * unit, maxLineW);

        for (let d = depth; d >= 1; d--) {
          ctx.fillStyle = d > depth * 0.5 ? p.palette.deep : p.palette.primary;
          ctx.fillText(line, d * 0.9, ly + d * 1.15, maxLineW);
        }

        ctx.lineWidth = Math.max(2, 4 * unit * p.logoScale);
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#090d1a";
        ctx.strokeText(line, 0, ly, maxLineW);

        const face = ctx.createLinearGradient(
          0,
          ly - basePx * 0.5,
          0,
          ly + basePx * 0.5
        );
        face.addColorStop(0, "#ffffff");
        face.addColorStop(0.55, faceMid);
        face.addColorStop(1, p.palette.bright);
        ctx.fillStyle = face;
        ctx.fillText(line, 0, ly, maxLineW);
      });
    } else if (style === "glass_crest") {
      const padX = 28 * unit * p.logoScale;
      const padY = 16 * unit * p.logoScale;
      const pillW = Math.min(maxLineW + padX * 1.4, maxMeasuredW + padX * 2);
      const pillH = totalH + padY * 2;
      boxW = pillW;
      boxH = pillH;

      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.62)";
      ctx.shadowBlur = 24 * unit;
      ctx.shadowOffsetY = 8 * unit;
      drawRoundedRectPath(
        ctx,
        -pillW / 2,
        -pillH / 2,
        pillW,
        pillH,
        18 * unit * p.logoScale
      );
      const glass = ctx.createLinearGradient(0, -pillH / 2, 0, pillH / 2);
      glass.addColorStop(0, "rgba(22, 30, 50, 0.84)");
      glass.addColorStop(1, "rgba(8, 12, 24, 0.92)");
      ctx.fillStyle = glass;
      ctx.fill();
      ctx.restore();

      ctx.save();
      drawRoundedRectPath(
        ctx,
        -pillW / 2,
        -pillH / 2,
        pillW,
        pillH,
        18 * unit * p.logoScale
      );
      ctx.clip();
      const topSheen = ctx.createLinearGradient(0, -pillH / 2, 0, 0);
      topSheen.addColorStop(0, "rgba(255,255,255,0.24)");
      topSheen.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = topSheen;
      ctx.fillRect(-pillW / 2, -pillH / 2, pillW, pillH * 0.5);
      ctx.restore();

      drawRoundedRectPath(
        ctx,
        -pillW / 2,
        -pillH / 2,
        pillW,
        pillH,
        18 * unit * p.logoScale
      );
      ctx.strokeStyle = isDefaultWhite ? p.palette.bright : p.logoColor;
      ctx.lineWidth = Math.max(1.5, 2.4 * unit);
      ctx.stroke();

      lines.forEach((line, idx) => {
        const ly = startY + idx * lineHeight;
        ctx.fillStyle = "#ffffff";
        ctx.shadowColor = "rgba(0,0,0,0.6)";
        ctx.shadowBlur = 8 * unit;
        ctx.fillText(line, 0, ly, pillW - padX * 1.4);
      });
    } else if (style === "epic_serif") {
      const goldMid = isDefaultWhite ? "#fde047" : p.logoColor;
      const ruleW = Math.min(maxLineW, maxMeasuredW + 50 * unit);
      const topRuleY = -totalH / 2 - 12 * unit * p.logoScale;
      const botRuleY = totalH / 2 + 12 * unit * p.logoScale;
      boxW = ruleW + 16 * unit;
      boxH = totalH + 44 * unit * p.logoScale;

      const drawRule = (ry: number) => {
        const rg = ctx.createLinearGradient(-ruleW / 2, ry, ruleW / 2, ry);
        rg.addColorStop(0, "rgba(255,255,255,0)");
        rg.addColorStop(0.5, goldMid);
        rg.addColorStop(1, "rgba(255,255,255,0)");
        ctx.strokeStyle = rg;
        ctx.lineWidth = Math.max(1.5, 2.2 * unit);
        ctx.beginPath();
        ctx.moveTo(-ruleW / 2, ry);
        ctx.lineTo(ruleW / 2, ry);
        ctx.stroke();

        const d = 5.5 * unit * p.logoScale;
        ctx.fillStyle = goldMid;
        ctx.beginPath();
        ctx.moveTo(0, ry - d);
        ctx.lineTo(d, ry);
        ctx.lineTo(0, ry + d);
        ctx.lineTo(-d, ry);
        ctx.closePath();
        ctx.fill();
      };
      drawRule(topRuleY);
      drawRule(botRuleY);

      lines.forEach((line, idx) => {
        const ly = startY + idx * lineHeight;
        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, 0.9)";
        ctx.shadowBlur = (12 + glow * 20) * unit;
        ctx.shadowOffsetY = 5 * unit;
        ctx.lineWidth = Math.max(2, 4.5 * unit * p.logoScale);
        ctx.strokeStyle = "rgba(12, 8, 4, 0.85)";
        ctx.strokeText(line, 0, ly, maxLineW);

        const g = ctx.createLinearGradient(
          0,
          ly - basePx * 0.55,
          0,
          ly + basePx * 0.55
        );
        g.addColorStop(0, "#fffbeb");
        g.addColorStop(0.42, goldMid);
        g.addColorStop(1, "#b45309");
        ctx.fillStyle = g;
        ctx.fillText(line, 0, ly, maxLineW);
        ctx.restore();
      });
    } else if (style === "cyber_slash") {
      lines.forEach((line, idx) => {
        const ly = startY + idx * lineHeight;
        const shift = 4.5 * unit * p.logoScale;
        ctx.fillStyle = "rgba(56, 189, 248, 0.88)";
        ctx.fillText(line, -shift, ly - shift * 0.35, maxLineW);

        ctx.fillStyle = "rgba(244, 63, 94, 0.88)";
        ctx.fillText(line, shift, ly + shift * 0.35, maxLineW);

        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
        ctx.shadowBlur = (12 + glow * 18) * unit;
        ctx.fillStyle = p.logoColor;
        ctx.fillText(line, 0, ly, maxLineW);
        ctx.restore();
      });

      const barW = Math.min(maxLineW * 0.9, maxMeasuredW * 0.86);
      const barY = totalH / 2 + 10 * unit * p.logoScale;
      const barGrad = ctx.createLinearGradient(-barW / 2, barY, barW / 2, barY);
      barGrad.addColorStop(0, "#38bdf8");
      barGrad.addColorStop(0.5, p.logoColor);
      barGrad.addColorStop(1, "#f43f5e");
      ctx.fillStyle = barGrad;
      ctx.beginPath();
      ctx.moveTo(-barW / 2 + 8 * unit, barY - 3 * unit);
      ctx.lineTo(barW / 2 + 8 * unit, barY - 3 * unit);
      ctx.lineTo(barW / 2 - 8 * unit, barY + 4 * unit);
      ctx.lineTo(-barW / 2 - 8 * unit, barY + 4 * unit);
      ctx.closePath();
      ctx.fill();
    } else if (style === "tactical_stencil") {
      const stripeW = Math.min(maxLineW, maxMeasuredW + 34 * unit);
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(
        -stripeW / 2,
        -totalH / 2 - 12 * unit * p.logoScale,
        stripeW,
        4 * unit * p.logoScale
      );

      lines.forEach((line, idx) => {
        const ly = startY + idx * lineHeight;
        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, 0.92)";
        ctx.shadowBlur = 16 * unit;
        ctx.lineWidth = Math.max(3, 8 * unit * p.logoScale);
        ctx.lineJoin = "miter";
        ctx.strokeStyle = "#090b10";
        ctx.strokeText(line, 0, ly, maxLineW);
        ctx.fillStyle = p.logoColor;
        ctx.fillText(line, 0, ly, maxLineW);
        ctx.restore();
      });
    } else if (style === "retro_chrome") {
      lines.forEach((line, idx) => {
        const ly = startY + idx * lineHeight;
        ctx.save();
        ctx.shadowColor = "#ec4899";
        ctx.shadowBlur = (16 + glow * 26) * unit * p.logoScale;
        ctx.lineWidth = Math.max(2.5, 5.5 * unit * p.logoScale);
        ctx.strokeStyle = "#1e1b4b";
        ctx.strokeText(line, 0, ly, maxLineW);

        const g = ctx.createLinearGradient(
          0,
          ly - basePx * 0.5,
          0,
          ly + basePx * 0.5
        );
        g.addColorStop(0, "#38bdf8");
        g.addColorStop(0.42, "#ffffff");
        g.addColorStop(0.5, "#312e81");
        g.addColorStop(0.58, "#f472b6");
        g.addColorStop(1, "#fde047");
        ctx.fillStyle = g;
        ctx.fillText(line, 0, ly, maxLineW);
        ctx.restore();
      });
    } else if (style === "minimal_art") {
      lines.forEach((line, idx) => {
        const ly = startY + idx * lineHeight;
        ctx.save();
        ctx.shadowColor = `rgba(0, 0, 0, ${(0.55 + glow * 0.4).toFixed(2)})`;
        ctx.shadowBlur = (14 + glow * 20) * unit;
        ctx.fillStyle = p.logoColor;
        ctx.fillText(line, 0, ly, maxLineW);
        ctx.restore();
      });
    } else if (style === "comic_pop") {
      const popMid = isDefaultWhite ? "#fde047" : p.logoColor;
      lines.forEach((line, idx) => {
        const ly = startY + idx * lineHeight;
        const off = 6.5 * unit * p.logoScale;
        ctx.fillStyle = "#09090b";
        ctx.fillText(line, off, ly + off, maxLineW);

        ctx.lineWidth = Math.max(4, 9 * unit * p.logoScale);
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#09090b";
        ctx.strokeText(line, 0, ly, maxLineW);

        const pop = ctx.createLinearGradient(
          0,
          ly - basePx * 0.5,
          0,
          ly + basePx * 0.5
        );
        pop.addColorStop(0, "#ffffff");
        pop.addColorStop(0.35, popMid);
        pop.addColorStop(1, p.palette.primary);
        ctx.fillStyle = pop;
        ctx.fillText(line, 0, ly, maxLineW);
      });
    }

    // Optional Subtitle / Edition Tag cleanly positioned under main title
    if (subtitle) {
      if ("letterSpacing" in ctxExt) {
        ctxExt.letterSpacing = `${(3.5 * unit).toFixed(1)}px`;
      }
      const subPx = Math.max(13, 18 * unit * p.logoScale);
      const subY = startY + (lines.length - 1) * lineHeight + lineHeight * 0.64;
      ctx.font = `700 ${subPx}px "Segoe UI", system-ui, sans-serif`;
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.92)";
      ctx.shadowBlur = 10 * unit;
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.fillText(subtitle.toUpperCase(), 0, subY, maxLineW);
      ctx.restore();
    }

    if ("letterSpacing" in ctxExt) {
      ctxExt.letterSpacing = "0px";
    }
  }

  // Selection outline on live preview (never exported)
  if (p.showLogoOutline && boxW > 0 && boxH > 0) {
    const pad = 10 * unit;
    drawRoundedRectPath(
      ctx,
      -boxW / 2 - pad,
      -boxH / 2 - pad,
      boxW + pad * 2,
      boxH + pad * 2,
      10 * unit
    );
    ctx.strokeStyle = `rgba(${p.palette.brightRgb}, 0.72)`;
    ctx.lineWidth = Math.max(1.5, 2 * unit);
    ctx.setLineDash([7 * unit, 5 * unit]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
}

function drawTitleBacking(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  backing: TitleBackingId,
  palette: ThemePalette,
  unit: number,
  standaloneFloating = false
) {
  ctx.save();
  if (backing === "soft_glow") {
    if (standaloneFloating) {
      // Elliptical soft dark backdrop sized cleanly to the title box so auto-crop stays tight
      const rx = Math.max(40, w * 0.56);
      const ry = Math.max(24, h * 0.64);
      ctx.save();
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, rx * 0.16, 0, 0, rx);
      g.addColorStop(0, "rgba(4, 7, 15, 0.86)");
      g.addColorStop(0.62, "rgba(4, 7, 15, 0.44)");
      g.addColorStop(1, "rgba(4, 7, 15, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
      ctx.restore();
    } else {
      const r = Math.max(w, h) * 0.68;
      const g = ctx.createRadialGradient(0, 0, r * 0.12, 0, 0, r);
      g.addColorStop(0, "rgba(4, 7, 15, 0.82)");
      g.addColorStop(0.58, "rgba(4, 7, 15, 0.42)");
      g.addColorStop(1, "rgba(4, 7, 15, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(-r, -r, r * 2, r * 2);
    }
  } else if (backing === "dark_bar") {
    const bw = standaloneFloating ? w + 48 * unit : 640 * unit;
    if (standaloneFloating) {
      const g = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0);
      g.addColorStop(0, "rgba(5, 8, 16, 0)");
      g.addColorStop(0.14, "rgba(5, 8, 16, 0.84)");
      g.addColorStop(0.86, "rgba(5, 8, 16, 0.84)");
      g.addColorStop(1, "rgba(5, 8, 16, 0)");
      ctx.fillStyle = g;
      drawRoundedRectPath(ctx, -bw / 2, -h * 0.56, bw, h * 1.12, 14 * unit);
      ctx.fill();
    } else {
      const g = ctx.createLinearGradient(0, -h * 0.65, 0, h * 0.65);
      g.addColorStop(0, "rgba(5, 8, 16, 0)");
      g.addColorStop(0.22, "rgba(5, 8, 16, 0.78)");
      g.addColorStop(0.78, "rgba(5, 8, 16, 0.78)");
      g.addColorStop(1, "rgba(5, 8, 16, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(-bw / 2, -h * 0.65, bw, h * 1.3);
    }
  } else if (backing === "glass_pill") {
    drawRoundedRectPath(ctx, -w / 2, -h / 2, w, h, 16 * unit);
    ctx.fillStyle = "rgba(8, 12, 24, 0.78)";
    ctx.fill();
    ctx.strokeStyle = `rgba(${palette.brightRgb}, 0.52)`;
    ctx.lineWidth = 2 * unit;
    ctx.stroke();
  }
  ctx.restore();
}

function renderStylizedFloatingTitlePng(
  cfg: FloatingTitleConfig,
  defaultTitle: string,
  palette: ThemePalette
): string | null {
  try {
    // Generous canvas prevents any clipping on 3-line + subtitle + ±24° tilt + neon glow
    const W = 960;
    const H = 600;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;

    ctx.clearRect(0, 0, W, H);
    const style = normalizeFloatingTextStyle(cfg.style);
    const fontChoice = (cfg.font as FontChoiceId) || "auto";
    const titleBacking = (cfg.backing as TitleBackingId) || "none";

    drawTitleOverlayLayer(ctx, W, H, {
      logoMode: { kind: "text", style },
      logoImg: null,
      logoText: cfg.text.trim() || defaultTitle,
      subtitleText: cfg.subtitle ?? "",
      fontChoice,
      titleBacking,
      logoX: 0.5,
      logoY: 0.5,
      logoScale: 1.0,
      logoRotate: cfg.tilt ?? 0,
      letterSpacing: cfg.letter_spacing ?? 0,
      glowStrength: cfg.glow ?? 0.72,
      logoOpacity: 1,
      logoColor: cfg.color || "#ffffff",
      palette,
      showLogoOutline: false,
      standaloneFloating: true,
    });

    // Tightly crop transparent margins while preserving soft neon/shadow glow breathing room
    const imgData = ctx.getImageData(0, 0, W, H).data;
    let minX = W;
    let minY = H;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < H; y += 2) {
      const rowOff = y * W * 4;
      for (let x = 0; x < W; x += 2) {
        if (imgData[rowOff + x * 4 + 3] > 10) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < minX || maxY < minY) {
      return canvas.toDataURL("image/png");
    }

    const pad = 20;
    const cx0 = Math.max(0, minX - pad);
    const cy0 = Math.max(0, minY - pad);
    const cx1 = Math.min(W, maxX + pad + 2);
    const cy1 = Math.min(H, maxY + pad + 2);
    const cropW = Math.max(24, cx1 - cx0);
    const cropH = Math.max(24, cy1 - cy0);

    const out = document.createElement("canvas");
    out.width = cropW;
    out.height = cropH;
    const outCtx = out.getContext("2d");
    if (!outCtx) return canvas.toDataURL("image/png");
    outCtx.drawImage(canvas, cx0, cy0, cropW, cropH, 0, 0, cropW, cropH);
    return out.toDataURL("image/png");
  } catch {
    return null;
  }
}

export function CoverEditorModal({
  game,
  currentArtwork,
  separatedHeroUri,
  separatedLogoUri,
  appColor,
  floatingTitleMode = false,
  initialFloatingConfig,
  initialCustomFloatingLogo,
  hasSteamGridDbKey,
  onSaveSteamGridDbKey,
  onOpenSettings,
  onClose,
  onSaved,
  onResetDefault,
}: CoverEditorModalProps) {
  const { t } = useI18n();
  const palette = useMemo(() => getThemePalette(appColor), [appColor]);

  const [tab, setTab] = useState<"background" | "adjust" | "title">("background");
  const [titleSubTab, setTitleSubTab] = useState<"interactive" | "baked">(
    floatingTitleMode ? "interactive" : "baked"
  );
  const [show3dRequiredPopup, setShow3dRequiredPopup] = useState(false);
  const [coverDirty, setCoverDirty] = useState(false);
  const coverDirtyRef = useRef(false);
  const markCoverDirty = useCallback(() => {
    coverDirtyRef.current = true;
    setCoverDirty(true);
  }, []);

  const [loadingAssets, setLoadingAssets] = useState(true);
  const [assets, setAssets] = useState<GamePhotoAssets>({
    photos: [],
    logos: [],
    has_custom_saved: false,
  });

  // Dedicated Interactable 3D Floating Title State (saved separately from flat background PNG)
  const [floatConfig, setFloatConfig] = useState<FloatingTitleConfig>(() => ({
    mode: initialFloatingConfig?.mode ?? "auto",
    style: normalizeFloatingTextStyle(initialFloatingConfig?.style),
    text: initialFloatingConfig?.text ?? "",
    subtitle: initialFloatingConfig?.subtitle ?? "",
    font: initialFloatingConfig?.font ?? "auto",
    backing: initialFloatingConfig?.backing ?? "none",
    color: initialFloatingConfig?.color ?? "#ffffff",
    scale: initialFloatingConfig?.scale ?? 1.0,
    bottom_offset: initialFloatingConfig?.bottom_offset ?? 12,
    letter_spacing: initialFloatingConfig?.letter_spacing ?? 0,
    glow: initialFloatingConfig?.glow ?? 0.72,
    tilt: initialFloatingConfig?.tilt ?? 0,
  }));
  const [floatCustomLogoUri, setFloatCustomLogoUri] = useState<string | null>(() =>
    initialFloatingConfig?.mode === "custom_png"
      ? (initialCustomFloatingLogo ?? null)
      : null
  );
  const [selectedSgdbFloatId, setSelectedSgdbFloatId] = useState<string | null>(null);
  const [floatLogoChanged, setFloatLogoChanged] = useState(false);
  const [floatLogoRemoved, setFloatLogoRemoved] = useState(false);
  const [floatPreviewHovered, setFloatPreviewHovered] = useState(false);
  const [floatDragActive, setFloatDragActive] = useState(false);
  const floatDragRef = useRef<{ startY: number; startOffset: number } | null>(null);
  const [steamCdnLogoUri, setSteamCdnLogoUri] = useState<string | null>(null);

  const updateFloatTextStyle = useCallback(
    (patch: Partial<FloatingTitleConfig>) => {
      setSelectedSgdbFloatId(null);
      setFloatLogoRemoved(false);
      setFloatConfig((prev) => ({
        ...prev,
        ...patch,
        mode: "text",
      }));
    },
    []
  );

  // SteamGridDB remote artwork state
  const [sgdbLoading, setSgdbLoading] = useState(false);
  const [sgdbData, setSgdbData] = useState<SteamGridDbAssetsResponse | null>(null);
  const [sgdbQuery, setSgdbQuery] = useState(game.name);
  const [sgdbFilter, setSgdbFilter] = useState<"all" | "grids" | "heroes">("all");
  const [sgdbKeyDraft, setSgdbKeyDraft] = useState("");
  const [sgdbKeyBusy, setSgdbKeyBusy] = useState(false);
  const [sgdbKeyErr, setSgdbKeyErr] = useState<string | null>(null);
  const [downloadingRemoteId, setDownloadingRemoteId] = useState<string | null>(null);
  const remoteDataUriCacheRef = useRef<Map<string, string>>(new Map());

  // Background Photo & Custom Gradient State
  const [uploadedPhoto, setUploadedPhoto] = useState<GamePhotoCandidate | null>(null);
  const [photoSource, setPhotoSource] = useState<PhotoSource>(() => {
    if (floatingTitleMode) {
      if (separatedHeroUri) {
        return {
          kind: "image",
          id: "separated_hero",
          label: "Current Clean Art",
          dataUri: separatedHeroUri,
        };
      }
      return { kind: "builtin", id: "theme_prism", label: "Theme Prism" };
    }
    return currentArtwork
      ? { kind: "image", id: "current", label: "Current Cover", dataUri: currentArtwork }
      : { kind: "builtin", id: "theme_prism", label: "Theme Prism" };
  });
  const [customGrad, setCustomGrad] = useState({
    c1: palette.primary,
    c2: "#090d1a",
    angle: 135,
  });

  // Photo Edit & Effects State
  const [photoZoom, setPhotoZoom] = useState(1);
  const [photoPanX, setPhotoPanX] = useState(0);
  const [photoPanY, setPhotoPanY] = useState(0);
  const [photoRotate, setPhotoRotate] = useState(0);
  const [photoFlipX, setPhotoFlipX] = useState(false);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [blur, setBlur] = useState(0);
  const [vignette, setVignette] = useState(0.28);
  const [tint, setTint] = useState<TintOverlayId>("none");
  const [frameOverlay, setFrameOverlay] = useState<FrameOverlayId>("none");

  // Static Baked Game Title & Logo State
  const [uploadedLogo, setUploadedLogo] = useState<GamePhotoCandidate | null>(null);
  const [logoMode, setLogoMode] = useState<LogoMode>(() =>
    floatingTitleMode || currentArtwork
      ? { kind: "none" }
      : { kind: "text", style: "cinematic" }
  );
  const [logoText, setLogoText] = useState(game.name);
  const [subtitleText, setSubtitleText] = useState("");
  const [fontChoice, setFontChoice] = useState<FontChoiceId>("auto");
  const [titleBacking, setTitleBacking] = useState<TitleBackingId>("none");
  const [logoX, setLogoX] = useState(0.5);
  const [logoY, setLogoY] = useState(0.74);
  const [logoScale, setLogoScale] = useState(1.0);
  const [logoRotate, setLogoRotate] = useState(0);
  const [letterSpacing, setLetterSpacing] = useState(0);
  const [glowStrength, setGlowStrength] = useState(0.65);
  const [logoOpacity, setLogoOpacity] = useState(1);
  const [logoColor, setLogoColor] = useState("#ffffff");

  // Dragging & UI State
  const [dragTarget, setDragTarget] = useState<"logo" | "photo">("logo");
  const [isDragging, setIsDragging] = useState(false);
  const [snapState, setSnapState] = useState({ x: false, y: false });
  const [isSaving, setIsSaving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null);
  const [logoImg, setLogoImg] = useState<HTMLImageElement | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragInfoRef = useRef<{
    mode: "logo" | "photo";
    startClientX: number;
    startClientY: number;
    startLogoX: number;
    startLogoY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);

  // Generate crisp miniature thumbnails for all 16 Studio Backdrops
  const backdropThumbs = useMemo(() => {
    const map: Record<string, string> = {};
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 180;
    const ctx = c.getContext("2d");
    if (!ctx) return map;
    for (const def of BUILTIN_BACKDROPS) {
      drawBuiltinBackdrop(ctx, c.width, c.height, def.id, palette, customGrad);
      map[def.id] = c.toDataURL("image/png");
    }
    return map;
  }, [palette, customGrad]);

  // Discover local game / Steam photos & official logos (+ Steam CDN hero/logo fallback when uncached)
  useEffect(() => {
    let cancelled = false;
    setLoadingAssets(true);
    setSteamCdnLogoUri(null);
    void api
      .getGamePhotoAssets(game)
      .then(async (res) => {
        if (cancelled) return;
        setAssets(res);

        // If Steam game has no local cached official logo, fetch its official Steam CDN logo for live 3D preview
        if (!separatedLogoUri && res.logos.length === 0 && game.steam_app_id) {
          const appId = game.steam_app_id;
          for (const url of [
            `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/logo_2x.png`,
            `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/logo.png`,
          ]) {
            try {
              const uri = await api.fetchRemoteImageAsDataUri(url);
              if (!cancelled && uri) {
                setSteamCdnLogoUri(uri);
                break;
              }
            } catch {
              // try next fallback
            }
          }
        }

        if (coverDirtyRef.current) return;
        if (floatingTitleMode) {
          if (res.has_custom_saved && currentArtwork) {
            setPhotoSource({
              kind: "image",
              id: "current",
              label: "Current Cover",
              dataUri: currentArtwork,
            });
          } else if (!separatedHeroUri) {
            // Try official Steam CDN textless hero first so preview matches the live 3D library tile
            let loadedSteamHero = false;
            if (game.steam_app_id) {
              const appId = game.steam_app_id;
              for (const url of [
                `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/library_hero_2x.jpg`,
                `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/library_hero.jpg`,
              ]) {
                try {
                  const uri = await api.fetchRemoteImageAsDataUri(url);
                  if (!cancelled && !coverDirtyRef.current && uri) {
                    setPhotoSource({
                      kind: "image",
                      id: "steam_cdn_hero",
                      label: "Steam Clean Art",
                      dataUri: uri,
                    });
                    loadedSteamHero = true;
                    break;
                  }
                } catch {
                  // try next fallback
                }
              }
            }
            if (!loadedSteamHero && !cancelled && !coverDirtyRef.current && res.photos.length > 0) {
              const best = res.photos[0];
              setPhotoSource({
                kind: "image",
                id: best.id,
                label: best.label,
                dataUri: best.data_uri,
              });
            }
          }
        } else if (!currentArtwork && res.photos.length > 0) {
          const best = res.photos[0];
          setPhotoSource({
            kind: "image",
            id: best.id,
            label: best.label,
            dataUri: best.data_uri,
          });
          if (res.logos.length > 0) {
            const firstLogo = res.logos[0];
            setLogoMode({
              kind: "image",
              id: firstLogo.id,
              label: firstLogo.label,
              dataUri: firstLogo.data_uri,
            });
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingAssets(false);
      });
    return () => {
      cancelled = true;
    };
  }, [game, currentArtwork, floatingTitleMode, separatedHeroUri, separatedLogoUri]);

  // Query SteamGridDB / online catalog for posters, key art & official logos
  const runSgdbSearch = useCallback(
    async (queryOverride?: string) => {
      setSgdbLoading(true);
      try {
        const res = await api.searchSteamGridDbAssets(game, queryOverride);
        setSgdbData(res);
      } catch (err) {
        setSgdbData({
          has_api_key: hasSteamGridDbKey,
          source: "error",
          matched_game_name: null,
          matched_game_id: null,
          grids: [],
          heroes: [],
          logos: [],
          error: String(err),
        });
      } finally {
        setSgdbLoading(false);
      }
    },
    [game, hasSteamGridDbKey]
  );

  useEffect(() => {
    void runSgdbSearch();
  }, [runSgdbSearch]);

  const fetchRemoteDataUriCached = useCallback(async (item: RemoteArtItem) => {
    const existing = remoteDataUriCacheRef.current.get(item.full_url);
    if (existing) return existing;
    setDownloadingRemoteId(item.id);
    try {
      const uri = await api.fetchRemoteImageAsDataUri(item.full_url);
      remoteDataUriCacheRef.current.set(item.full_url, uri);
      return uri;
    } finally {
      setDownloadingRemoteId((cur) => (cur === item.id ? null : cur));
    }
  }, []);

  const handleSelectRemotePhoto = useCallback(
    async (item: RemoteArtItem) => {
      setErrorMsg(null);
      try {
        const dataUri = await fetchRemoteDataUriCached(item);
        markCoverDirty();
        setPhotoSource({
          kind: "image",
          id: item.id,
          label: item.label,
          dataUri,
        });
        setPhotoZoom(1);
        setPhotoPanX(0);
        setPhotoPanY(0);
      } catch (err) {
        setErrorMsg(`Could not download SteamGridDB photo: ${String(err)}`);
      }
    },
    [fetchRemoteDataUriCached, markCoverDirty]
  );

  const handleSelectRemoteLogo = useCallback(
    async (item: RemoteArtItem) => {
      setErrorMsg(null);
      try {
        const dataUri = await fetchRemoteDataUriCached(item);
        markCoverDirty();
        setLogoMode({
          kind: "image",
          id: item.id,
          label: item.label,
          dataUri,
        });
        setDragTarget("logo");
      } catch (err) {
        setErrorMsg(`Could not download SteamGridDB logo: ${String(err)}`);
      }
    },
    [fetchRemoteDataUriCached, markCoverDirty]
  );

  const handleSelectFloatingLogoUri = useCallback(
    (dataUri: string, sgdbId: string | null = null) => {
      setSelectedSgdbFloatId(sgdbId);
      setFloatCustomLogoUri(dataUri);
      setFloatLogoChanged(true);
      setFloatLogoRemoved(false);
      setFloatConfig((prev) => ({ ...prev, mode: "custom_png" }));
    },
    []
  );

  const handleSelectRemoteFloatingLogo = useCallback(
    async (item: RemoteArtItem) => {
      setErrorMsg(null);
      try {
        const dataUri = await fetchRemoteDataUriCached(item);
        handleSelectFloatingLogoUri(dataUri, item.id);
      } catch (err) {
        setErrorMsg(`Could not download SteamGridDB logo: ${String(err)}`);
      }
    },
    [fetchRemoteDataUriCached, handleSelectFloatingLogoUri]
  );

  const handleUploadFloatingLogo = useCallback(async () => {
    setErrorMsg(null);
    try {
      const picked = await api.pickImageFile(
        `Choose Interactable 3D Logo PNG for ${game.name}`
      );
      if (!picked) return;
      const dataUri = await api.readImageAsDataUri(picked);
      handleSelectFloatingLogoUri(dataUri, null);
    } catch (err) {
      setErrorMsg(`Could not load logo PNG: ${String(err)}`);
    }
  }, [game.name, handleSelectFloatingLogoUri]);

  const handleResetFloatingTitle = useCallback(() => {
    setSelectedSgdbFloatId(null);
    setFloatConfig({
      mode: "auto",
      style: "cinematic",
      text: "",
      subtitle: "",
      font: "auto",
      backing: "none",
      color: "#ffffff",
      scale: 1.0,
      bottom_offset: 12,
      letter_spacing: 0,
      glow: 0.72,
      tilt: 0,
    });
    setFloatCustomLogoUri(null);
    setFloatLogoChanged(false);
    setFloatLogoRemoved(true);
  }, []);

  const handleConnectSgdbInline = useCallback(async () => {
    const trimmed = sgdbKeyDraft.trim();
    if (!trimmed) return;
    setSgdbKeyBusy(true);
    setSgdbKeyErr(null);
    try {
      await onSaveSteamGridDbKey(trimmed);
      setSgdbKeyDraft("");
      await runSgdbSearch(sgdbQuery !== game.name ? sgdbQuery : undefined);
    } catch (err) {
      setSgdbKeyErr(String(err));
    } finally {
      setSgdbKeyBusy(false);
    }
  }, [game.name, onSaveSteamGridDbKey, runSgdbSearch, sgdbKeyDraft, sgdbQuery]);

  const sgdbPhotoList = useMemo(() => {
    if (!sgdbData) return [];
    if (sgdbFilter === "grids") return sgdbData.grids;
    if (sgdbFilter === "heroes") return sgdbData.heroes;
    return [...sgdbData.grids, ...sgdbData.heroes];
  }, [sgdbData, sgdbFilter]);

  // Keep titleSubTab on Baked Cover Title whenever 3D tile title mode is disabled
  useEffect(() => {
    if (!floatingTitleMode && titleSubTab === "interactive") {
      setTitleSubTab("baked");
    }
  }, [floatingTitleMode, titleSubTab]);

  // Close on Escape (capture phase so underlying modals stay open)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSaving) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (show3dRequiredPopup) {
          setShow3dRequiredPopup(false);
          return;
        }
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [isSaving, onClose, show3dRequiredPopup]);

  useEffect(() => {
    if (photoSource.kind !== "image") {
      setPhotoImg(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setPhotoImg(img);
    };
    img.onerror = () => {
      if (!cancelled) setPhotoImg(null);
    };
    img.src = photoSource.dataUri;
    return () => {
      cancelled = true;
    };
  }, [photoSource]);

  useEffect(() => {
    if (logoMode.kind !== "image") {
      setLogoImg(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setLogoImg(img);
    };
    img.onerror = () => {
      if (!cancelled) setLogoImg(null);
    };
    img.src = logoMode.dataUri;
    return () => {
      cancelled = true;
    };
  }, [logoMode]);

  const gamePhotoOptions = useMemo(() => {
    const list: GamePhotoCandidate[] = [];
    const seen = new Set<string>();
    if (uploadedPhoto) {
      list.push(uploadedPhoto);
      seen.add(uploadedPhoto.data_uri);
    }
    if (floatingTitleMode && separatedHeroUri && !seen.has(separatedHeroUri)) {
      list.push({
        id: "separated_hero",
        label: "Current Clean Art",
        data_uri: separatedHeroUri,
      });
      seen.add(separatedHeroUri);
    }
    const allowCurrentCover = !floatingTitleMode || assets.has_custom_saved;
    if (allowCurrentCover && currentArtwork && !seen.has(currentArtwork)) {
      list.push({
        id: "current_cover",
        label: "Current Cover",
        data_uri: currentArtwork,
      });
      seen.add(currentArtwork);
    }
    for (const p of assets.photos) {
      if (!seen.has(p.data_uri)) {
        list.push(p);
        seen.add(p.data_uri);
      }
    }
    return list;
  }, [
    assets.has_custom_saved,
    assets.photos,
    currentArtwork,
    floatingTitleMode,
    separatedHeroUri,
    uploadedPhoto,
  ]);

  const renderParams: RenderCoverParams = useMemo(
    () => ({
      photoSource,
      photoImg,
      customGrad,
      photoZoom,
      photoPanX,
      photoPanY,
      photoRotate,
      photoFlipX,
      brightness,
      contrast,
      saturation,
      blur,
      vignette,
      tint,
      frameOverlay,
      logoMode,
      logoImg,
      logoText,
      subtitleText,
      fontChoice,
      titleBacking,
      logoX,
      logoY,
      logoScale,
      logoRotate,
      letterSpacing,
      glowStrength,
      logoOpacity,
      logoColor,
      palette,
      showSnapX: isDragging && snapState.x,
      showSnapY: isDragging && snapState.y,
      showLogoOutline:
        tab === "title" && titleSubTab === "baked" && logoMode.kind !== "none",
    }),
    [
      photoSource,
      photoImg,
      customGrad,
      photoZoom,
      photoPanX,
      photoPanY,
      photoRotate,
      photoFlipX,
      brightness,
      contrast,
      saturation,
      blur,
      vignette,
      tint,
      frameOverlay,
      logoMode,
      logoImg,
      logoText,
      subtitleText,
      fontChoice,
      titleBacking,
      logoX,
      logoY,
      logoScale,
      logoRotate,
      letterSpacing,
      glowStrength,
      logoOpacity,
      logoColor,
      palette,
      isDragging,
      snapState.x,
      snapState.y,
      tab,
      titleSubTab,
    ]
  );

  // Live preview render
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    renderCoverComposition(ctx, EXPORT_W, EXPORT_H, renderParams);
  }, [renderParams]);

  const canPanPhoto = useMemo(() => {
    if (photoSource.kind !== "image" || !photoImg) return false;
    if (photoZoom > 1.01) return true;
    const imgAspect =
      photoImg.naturalWidth / Math.max(1, photoImg.naturalHeight);
    const tileAspect = EXPORT_W / EXPORT_H;
    return Math.abs(imgAspect - tileAspect) > 0.04;
  }, [photoImg, photoSource.kind, photoZoom]);

  const handleUploadPcPhoto = useCallback(async () => {
    setErrorMsg(null);
    try {
      const picked = await api.pickImageFile(
        `Choose Background Photo for ${game.name}`
      );
      if (!picked) return;
      const dataUri = await api.readImageAsDataUri(picked);
      const fileName = picked.split(/[\\/]/).pop() ?? "PC Photo";
      const item: GamePhotoCandidate = {
        id: `pc_photo_${Date.now()}`,
        label: fileName.length > 18 ? `${fileName.slice(0, 15)}…` : fileName,
        data_uri: dataUri,
      };
      markCoverDirty();
      setUploadedPhoto(item);
      setPhotoSource({
        kind: "image",
        id: item.id,
        label: item.label,
        dataUri,
      });
      setPhotoZoom(1);
      setPhotoPanX(0);
      setPhotoPanY(0);
    } catch (err) {
      setErrorMsg(`Could not load PC image: ${String(err)}`);
    }
  }, [game.name, markCoverDirty]);

  const handleUploadCustomLogo = useCallback(async () => {
    setErrorMsg(null);
    try {
      const picked = await api.pickImageFile(
        `Choose Custom Logo PNG for ${game.name}`
      );
      if (!picked) return;
      const dataUri = await api.readImageAsDataUri(picked);
      const fileName = picked.split(/[\\/]/).pop() ?? "Custom Logo";
      const item: GamePhotoCandidate = {
        id: `pc_logo_${Date.now()}`,
        label: fileName.length > 16 ? `${fileName.slice(0, 13)}…` : fileName,
        data_uri: dataUri,
      };
      markCoverDirty();
      setUploadedLogo(item);
      setLogoMode({
        kind: "image",
        id: item.id,
        label: item.label,
        dataUri,
      });
      setDragTarget("logo");
    } catch (err) {
      setErrorMsg(`Could not load logo PNG: ${String(err)}`);
    }
  }, [game.name, markCoverDirty]);

  const handleEnterTitleTab = useCallback(() => {
    setTab("title");
    if (floatingTitleMode) {
      setTitleSubTab("interactive");
      return;
    }
    setTitleSubTab("baked");
    setDragTarget("logo");
  }, [floatingTitleMode]);

  const applyFilterPreset = useCallback(
    (preset: (typeof FILTER_PRESETS)[number]) => {
      markCoverDirty();
      setBrightness(preset.brightness);
      setContrast(preset.contrast);
      setSaturation(preset.saturation);
      setBlur(preset.blur);
      setVignette(preset.vignette);
      setTint(preset.tint);
    },
    [markCoverDirty]
  );

  const resetPhotoEdits = useCallback(() => {
    markCoverDirty();
    setPhotoZoom(1);
    setPhotoPanX(0);
    setPhotoPanY(0);
    setPhotoRotate(0);
    setPhotoFlipX(false);
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setBlur(0);
    setVignette(0.28);
    setTint("none");
    setFrameOverlay("none");
  }, [markCoverDirty]);

  const handleCanvasPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = previewCanvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;

      const editingBakedLogo =
        tab === "title" && titleSubTab === "baked" && logoMode.kind !== "none";
      const usePhotoPan =
        (!editingBakedLogo && canPanPhoto) ||
        (dragTarget === "photo" && canPanPhoto) ||
        (e.shiftKey && canPanPhoto) ||
        logoMode.kind === "none";

      canvas.setPointerCapture(e.pointerId);
      setIsDragging(true);

      if (usePhotoPan) {
        dragInfoRef.current = {
          mode: "photo",
          startClientX: e.clientX,
          startClientY: e.clientY,
          startLogoX: logoX,
          startLogoY: logoY,
          startPanX: photoPanX,
          startPanY: photoPanY,
        };
      } else {
        const dist = Math.hypot(nx - logoX, ny - logoY);
        let baseX = logoX;
        let baseY = logoY;
        if (dist > 0.24) {
          baseX = Math.max(0.08, Math.min(0.92, nx));
          baseY = Math.max(0.08, Math.min(0.92, ny));
          markCoverDirty();
          setLogoX(baseX);
          setLogoY(baseY);
        }
        dragInfoRef.current = {
          mode: "logo",
          startClientX: e.clientX,
          startClientY: e.clientY,
          startLogoX: baseX,
          startLogoY: baseY,
          startPanX: photoPanX,
          startPanY: photoPanY,
        };
      }
    },
    [
      canPanPhoto,
      dragTarget,
      logoMode.kind,
      logoX,
      logoY,
      markCoverDirty,
      photoPanX,
      photoPanY,
      tab,
      titleSubTab,
    ]
  );

  const handleCanvasPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const info = dragInfoRef.current;
      const canvas = previewCanvasRef.current;
      if (!info || !canvas) return;

      const rect = canvas.getBoundingClientRect();
      const dx = (e.clientX - info.startClientX) / rect.width;
      const dy = (e.clientY - info.startClientY) / rect.height;

      if (Math.abs(dx) > 0.004 || Math.abs(dy) > 0.004) {
        markCoverDirty();
      }

      if (info.mode === "photo") {
        setPhotoPanX(Math.max(-1, Math.min(1, info.startPanX + dx * 2.2)));
        setPhotoPanY(Math.max(-1, Math.min(1, info.startPanY + dy * 2.2)));
      } else {
        let nextX = Math.max(0.08, Math.min(0.92, info.startLogoX + dx));
        let nextY = Math.max(0.08, Math.min(0.92, info.startLogoY + dy));
        let sx = false;
        let sy = false;

        if (!e.altKey) {
          if (Math.abs(nextX - 0.5) < 0.025) {
            nextX = 0.5;
            sx = true;
          }
          if (Math.abs(nextY - 0.5) < 0.025) {
            nextY = 0.5;
            sy = true;
          }
        }
        setSnapState({ x: sx, y: sy });
        setLogoX(nextX);
        setLogoY(nextY);
      }
    },
    [markCoverDirty]
  );

  const handleCanvasPointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (previewCanvasRef.current?.hasPointerCapture(e.pointerId)) {
        previewCanvasRef.current.releasePointerCapture(e.pointerId);
      }
      dragInfoRef.current = null;
      setIsDragging(false);
      setSnapState({ x: false, y: false });
    },
    []
  );

  // Live crisp transparent PNG preview for Stylized 3D Floating Title (100% WYSIWYG with Library tile!)
  const renderedFloatingTextPng = useMemo(() => {
    if (floatConfig.mode !== "text") return null;
    return renderStylizedFloatingTitlePng(floatConfig, game.name, palette);
  }, [floatConfig, game.name, palette]);

  const handleSave = useCallback(async () => {
    setIsSaving(true);
    setErrorMsg(null);
    try {
      let savedCoverUri: string | null = null;
      // Strictly only overwrite the cover image when the user actually modified the background, effects, or baked title
      if (coverDirty) {
        const exportCanvas = document.createElement("canvas");
        exportCanvas.width = EXPORT_W;
        exportCanvas.height = EXPORT_H;
        const ctx = exportCanvas.getContext("2d");
        if (!ctx) throw new Error("Canvas context unavailable");

        renderCoverComposition(ctx, EXPORT_W, EXPORT_H, {
          ...renderParams,
          showSnapX: false,
          showSnapY: false,
          showLogoOutline: false,
        });

        const pngDataUri = exportCanvas.toDataURL("image/png");
        savedCoverUri = await api.saveCraftedGameArtwork(game.id, pngDataUri);
      }

      let customFloatingLogoUriToSave: string | null | undefined = undefined;
      let removeFloatingLogoFlag = false;

      if (floatConfig.mode === "text") {
        // Export crisp transparent PNG of the stylized 3D title so it floats pixel-identically in 3D on the tile
        const png =
          renderedFloatingTextPng ||
          renderStylizedFloatingTitlePng(floatConfig, game.name, palette);
        if (!png) {
          throw new Error("Could not render stylized 3D title image.");
        }
        customFloatingLogoUriToSave = png;
        removeFloatingLogoFlag = false;
      } else if (floatConfig.mode === "custom_png") {
        if (floatCustomLogoUri) {
          if (floatLogoChanged || initialFloatingConfig?.mode !== "custom_png") {
            customFloatingLogoUriToSave = floatCustomLogoUri;
          }
          removeFloatingLogoFlag = false;
        } else {
          // User selected Custom PNG without uploading/picking a logo; clean any stale text PNG
          removeFloatingLogoFlag = Boolean(initialCustomFloatingLogo) || floatLogoRemoved;
        }
      } else {
        // "auto", "official", or "none": always remove any stale custom/text PNG on disk so official logo shows cleanly
        removeFloatingLogoFlag = Boolean(initialCustomFloatingLogo) || floatLogoRemoved;
      }

      await onSaved({
        coverDataUri: savedCoverUri,
        floatingConfig: floatConfig,
        customFloatingLogoUri: customFloatingLogoUriToSave,
        removeCustomFloatingLogo: removeFloatingLogoFlag,
      });
    } catch (err) {
      setErrorMsg(`Failed to save tile cover: ${String(err)}`);
    } finally {
      setIsSaving(false);
    }
  }, [
    coverDirty,
    floatConfig,
    floatCustomLogoUri,
    floatLogoChanged,
    floatLogoRemoved,
    game.id,
    game.name,
    initialCustomFloatingLogo,
    initialFloatingConfig?.mode,
    onSaved,
    palette,
    renderParams,
    renderedFloatingTextPng,
  ]);

  const handleReset = useCallback(async () => {
    setIsResetting(true);
    setErrorMsg(null);
    try {
      await onResetDefault();
    } catch (err) {
      setErrorMsg(`Could not reset cover: ${String(err)}`);
    } finally {
      setIsResetting(false);
    }
  }, [onResetDefault]);

  const logoColorPresets = useMemo(
    () => [
      { label: "Pure White", value: "#ffffff" },
      { label: "App Theme", value: palette.bright },
      { label: "Royal Gold", value: "#fde047" },
      { label: "Electric Cyan", value: "#38bdf8" },
      { label: "Crimson", value: "#fb7185" },
      { label: "Emerald", value: "#34d399" },
    ],
    [palette.bright]
  );

  const editingBakedLogo =
    tab === "title" && titleSubTab === "baked" && logoMode.kind !== "none";

  const activeCanvasMode =
    (!editingBakedLogo && canPanPhoto) ||
    (dragTarget === "photo" && canPanPhoto) ||
    logoMode.kind === "none"
      ? "photo"
      : "logo";

  const officialFloatingLogoUri = useMemo(
    () => separatedLogoUri || assets.logos[0]?.data_uri || steamCdnLogoUri || null,
    [assets.logos, separatedLogoUri, steamCdnLogoUri]
  );

  const previewFloatingLogoSrc = useMemo(() => {
    if (floatConfig.mode === "none") return null;
    if (floatConfig.mode === "text") return renderedFloatingTextPng;
    if (floatConfig.mode === "custom_png") {
      return floatCustomLogoUri || officialFloatingLogoUri;
    }
    // "auto" & "official" both use the game's official transparent logo (never stale custom/text PNG)
    return officialFloatingLogoUri;
  }, [
    floatConfig.mode,
    floatCustomLogoUri,
    officialFloatingLogoUri,
    renderedFloatingTextPng,
  ]);

  const showFloatingPreviewOverlay =
    floatConfig.mode !== "none" &&
    ((tab === "title" && titleSubTab === "interactive") ||
      (floatingTitleMode && !editingBakedLogo));

  const floatDisplayText = floatConfig.text.trim() || game.name;

  const handleFloatLogoPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      setFloatDragActive(true);
      floatDragRef.current = {
        startY: e.clientY,
        startOffset: floatConfig.bottom_offset,
      };
    },
    [floatConfig.bottom_offset]
  );

  const handleFloatLogoPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const info = floatDragRef.current;
      if (!info) return;
      e.stopPropagation();
      const deltaY = info.startY - e.clientY;
      const nextOffset = Math.max(
        4,
        Math.min(110, Math.round(info.startOffset + deltaY / 1.15))
      );
      setFloatConfig((prev) =>
        prev.bottom_offset === nextOffset ? prev : { ...prev, bottom_offset: nextOffset }
      );
    },
    []
  );

  const handleFloatLogoPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      floatDragRef.current = null;
      setFloatDragActive(false);
    },
    []
  );

  return createPortal(
    <div
      className="modal-backdrop cover-editor-backdrop"
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      <div className="cover-editor-modal" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="cover-editor-header">
          <div style={{ minWidth: 0 }}>
            <div className="row" style={{ gap: 8 }}>
              <Sparkles
                size={16}
                style={{ color: "var(--theme-bright)", flexShrink: 0 }}
              />
              <div className="cover-editor-title">{t("cover_editor_title")}</div>
              <span className="cover-editor-game-pill">{game.name}</span>
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              {t("cover_editor_sub")}
            </div>
          </div>

          <div className="cover-step-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "background"}
              className={`cover-step-tab ${tab === "background" ? "active" : ""}`}
              onClick={() => setTab("background")}
            >
              <ImagePlus size={13} />
              <span>{t("tab_background")}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "adjust"}
              className={`cover-step-tab ${tab === "adjust" ? "active" : ""}`}
              onClick={() => setTab("adjust")}
            >
              <SlidersHorizontal size={13} />
              <span>{t("tab_effects")}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "title"}
              className={`cover-step-tab ${tab === "title" ? "active" : ""}`}
              onClick={handleEnterTitleTab}
            >
              <Type size={13} />
              <span>{t("tab_title_logo")}</span>
            </button>
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close Cover Photo Editor"
          >
            <X size={16} />
          </button>
        </div>

        {/* Main 2-column Editor Body */}
        <div className="cover-editor-body">
          {/* Left: Live Interactive Tile Preview */}
          <div className="cover-preview-col">
            <div
              className={`cover-preview-frame ${
                activeCanvasMode === "logo"
                  ? "cursor-move-logo"
                  : canPanPhoto
                    ? "cursor-pan-photo"
                    : ""
              }`}
            >
              <canvas
                ref={previewCanvasRef}
                width={EXPORT_W}
                height={EXPORT_H}
                className="cover-preview-canvas"
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
              />

              {/* Live Preview of the Separated Interactable 3D Title (NOT baked into PNG) */}
              {showFloatingPreviewOverlay && (
                <>
                  <div className="cover-preview-floating-scrim" />
                  <div
                    className={`cover-preview-floating-layer ${
                      floatPreviewHovered ? "hovered" : ""
                    }`}
                    style={{
                      bottom: Math.round(floatConfig.bottom_offset * 1.15),
                      transform: `translate3d(0px, ${
                        floatPreviewHovered ? -6 : 0
                      }px, 0px) scale(${(
                        floatConfig.scale * (floatPreviewHovered ? 1.1 : 1)
                      ).toFixed(3)})`,
                    }}
                  >
                    <div
                      className={`tile-floating-logo-hit cover-preview-floating-hit${
                        floatDragActive ? " dragging" : ""
                      }`}
                      onPointerEnter={() => setFloatPreviewHovered(true)}
                      onPointerLeave={() => {
                        if (!floatDragRef.current) setFloatPreviewHovered(false);
                      }}
                      onPointerDown={handleFloatLogoPointerDown}
                      onPointerMove={handleFloatLogoPointerMove}
                      onPointerUp={handleFloatLogoPointerUp}
                      onPointerCancel={handleFloatLogoPointerUp}
                      title="Drag up/down to position · Hover to test 3D pop (floats over tile, not baked into cover)"
                    >
                      {previewFloatingLogoSrc ? (
                        <img
                          src={previewFloatingLogoSrc}
                          alt={floatDisplayText}
                          className="tile-floating-logo-img"
                          draggable={false}
                        />
                      ) : (
                        <span
                          className={`tile-floating-title-text style-${floatConfig.style}`}
                          style={{
                            ["--float-title-color" as string]: floatConfig.color,
                          }}
                        >
                          {floatDisplayText}
                        </span>
                      )}
                    </div>
                  </div>
                </>
              )}

              {editingBakedLogo && (
                <div className="cover-preview-badge">
                  <Move size={11} />
                  <span>
                    {dragTarget === "photo" && canPanPhoto
                      ? t("ce_preview_drag_bg")
                      : t("ce_preview_drag_title")}
                  </span>
                </div>
              )}
              {tab === "title" && titleSubTab === "interactive" && (
                <div className="cover-preview-badge interactive-3d">
                  <Layers size={11} />
                  <span>{t("ce_preview_3d_live")}</span>
                </div>
              )}
              {tab !== "title" && canPanPhoto && (
                <div
                  className={`cover-preview-badge${
                    showFloatingPreviewOverlay ? " at-top" : ""
                  }`}
                >
                  <Move size={11} />
                  <span>{t("ce_preview_drag_photo")}</span>
                </div>
              )}
            </div>

            {/* Quick under-preview actions */}
            <div className="cover-preview-actions">
              {editingBakedLogo ? (
                <>
                  {canPanPhoto && (
                    <button
                      type="button"
                      className={`btn btn-sm ${dragTarget === "photo" ? "btn-primary" : ""}`}
                      onClick={() =>
                        setDragTarget((cur) => (cur === "logo" ? "photo" : "logo"))
                      }
                      title={t("ce_tip_drag")}
                    >
                      <Layers size={12} />
                      <span>
                        {dragTarget === "photo"
                          ? t("ce_drag_photo")
                          : t("ce_drag_title")}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      markCoverDirty();
                      setLogoX(0.5);
                      setLogoY(0.2);
                    }}
                  >
                    {t("ce_top")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      markCoverDirty();
                      setLogoX(0.5);
                      setLogoY(0.5);
                    }}
                  >
                    {t("ce_center")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      markCoverDirty();
                      setLogoX(0.5);
                      setLogoY(0.78);
                    }}
                  >
                    {t("ce_bottom")}
                  </button>
                </>
              ) : (
                <div className="row" style={{ width: "100%", gap: 6 }}>
                  {tab === "background" && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => setTab("adjust")}
                    >
                      <SlidersHorizontal size={12} />
                      <span>{t("ce_effects_short")}</span>
                    </button>
                  )}
                  {tab !== "title" && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ flex: 1 }}
                      onClick={handleEnterTitleTab}
                    >
                      <Type size={12} />
                      <span>{t("ce_title_logo_short")}</span>
                    </button>
                  )}
                  {tab === "title" && titleSubTab === "interactive" && (
                    <span
                      style={{
                        fontSize: 11,
                        color: "var(--text-muted)",
                        textAlign: "center",
                        width: "100%",
                      }}
                    >
                      {t("ce_3d_drag_hint")}
                      {canPanPhoto ? ` · ${t("ce_preview_drag_photo")}` : ""}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right: 3-Tab Controls */}
          <div className="cover-controls-col">
            {tab === "background" && (
              <div className="stack-md">
                {/* PC File Upload */}
                <div className="cover-section">
                  <div className="cover-section-label">{t("ce_from_pc")}</div>
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void handleUploadPcPhoto()}
                    >
                      <Upload size={14} />
                      <span>{t("upload_pc_photo")}</span>
                    </button>
                    {uploadedPhoto && (
                      <span className="pill pill-custom" style={{ fontSize: 11.5 }}>
                        <Check size={11} />
                        {uploadedPhoto.label}
                      </span>
                    )}
                  </div>
                </div>

                {/* SteamGridDB / Online Game Photos */}
                <div className="cover-section">
                  <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                    <div className="row" style={{ gap: 6 }}>
                      <Globe size={12} style={{ color: "var(--theme-bright)" }} />
                      <span className="cover-section-label">
                        {sgdbData?.has_api_key || hasSteamGridDbKey
                          ? floatingTitleMode
                            ? t("ce_sgdb_clean_art")
                            : t("ce_sgdb_photos")
                          : floatingTitleMode
                            ? t("ce_clean_textless")
                            : t("ce_sgdb_online")}
                      </span>
                      {floatingTitleMode && (
                        <span className="pill pill-curated" style={{ fontSize: 10 }}>
                          {t("ce_no_text_only")}
                        </span>
                      )}
                      {sgdbData?.matched_game_name && (
                        <span className="pill pill-custom" style={{ fontSize: 10 }}>
                          {sgdbData.matched_game_name}
                        </span>
                      )}
                    </div>

                    {sgdbData &&
                      (sgdbData.grids.length > 0 || sgdbData.heroes.length > 0) && (
                        <div className="sgdb-filter-pills">
                          {(
                            [
                              ["all", t("all_categories")],
                              [
                                "grids",
                                floatingTitleMode
                                  ? t("ce_no_logo_art", { n: sgdbData.grids.length })
                                  : t("ce_posters", { n: sgdbData.grids.length }),
                              ],
                              ["heroes", t("ce_key_art", { n: sgdbData.heroes.length })],
                            ] as const
                          ).map(([key, label]) => (
                            <button
                              key={key}
                              type="button"
                              className={`sgdb-filter-pill ${sgdbFilter === key ? "active" : ""}`}
                              onClick={() => setSgdbFilter(key)}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      )}
                  </div>

                  <div className="row" style={{ gap: 6 }}>
                    <div className="search-box" style={{ flex: 1 }}>
                      <Search size={13} />
                      <input
                        className="search-input"
                        placeholder={t("ce_search_sgdb")}
                        value={sgdbQuery}
                        onChange={(e) => setSgdbQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !sgdbLoading) {
                            void runSgdbSearch(sgdbQuery);
                          }
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={sgdbLoading || !sgdbQuery.trim()}
                      onClick={() => void runSgdbSearch(sgdbQuery)}
                    >
                      {sgdbLoading ? (
                        <Loader2 size={12} className="spin" />
                      ) : (
                        <Search size={12} />
                      )}
                      <span>{t("ce_find")}</span>
                    </button>
                  </div>

                  {!hasSteamGridDbKey && !sgdbData?.has_api_key && (
                    <div className="sgdb-inline-connect">
                      <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                        <span
                          className="row"
                          style={{
                            gap: 6,
                            fontSize: 11.5,
                            color: "var(--text-secondary)",
                          }}
                        >
                          <KeyRound
                            size={12}
                            style={{ color: "var(--theme-bright)" }}
                          />
                          <span>{t("ce_sgdb_connect_prompt")}</span>
                        </span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: "3px 7px", fontSize: 11 }}
                          onClick={() =>
                            void api.openSteamGridDbApiPage().catch(() => {})
                          }
                        >
                          <span>{t("get_free_key")}</span>
                          <ExternalLink size={11} />
                        </button>
                      </div>
                      <div className="row" style={{ gap: 6, marginTop: 6 }}>
                        <input
                          type="password"
                          className="form-input"
                          style={{ flex: 1, padding: "5px 8px", fontSize: 12 }}
                          placeholder={t("sgdb_paste_key")}
                          value={sgdbKeyDraft}
                          onChange={(e) => {
                            setSgdbKeyDraft(e.target.value);
                            if (sgdbKeyErr) setSgdbKeyErr(null);
                          }}
                          onKeyDown={(e) => {
                            if (
                              e.key === "Enter" &&
                              !sgdbKeyBusy &&
                              sgdbKeyDraft.trim()
                            ) {
                              void handleConnectSgdbInline();
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={sgdbKeyBusy || !sgdbKeyDraft.trim()}
                          onClick={() => void handleConnectSgdbInline()}
                        >
                          {sgdbKeyBusy ? (
                            <Loader2 size={12} className="spin" />
                          ) : (
                            <Check size={12} />
                          )}
                          <span>{t("connect")}</span>
                        </button>
                      </div>
                      {sgdbKeyErr && (
                        <div
                          style={{
                            fontSize: 11,
                            color: "var(--accent-rose)",
                            marginTop: 5,
                          }}
                        >
                          {sgdbKeyErr}
                        </div>
                      )}
                    </div>
                  )}

                  {sgdbData?.error && (
                    <div style={{ fontSize: 11.5, color: "var(--accent-amber)" }}>
                      {sgdbData.error}
                    </div>
                  )}

                  {sgdbLoading ? (
                    <div
                      className="row"
                      style={{
                        gap: 7,
                        fontSize: 12,
                        color: "var(--text-muted)",
                        padding: "6px 0",
                      }}
                    >
                      <Loader2 size={13} className="spin" />
                      <span>{t("ce_searching_sgdb", { q: sgdbQuery })}</span>
                    </div>
                  ) : sgdbPhotoList.length > 0 ? (
                    <div className="cover-photo-grid">
                      {sgdbPhotoList.map((item) => {
                        const active =
                          photoSource.kind === "image" &&
                          photoSource.id === item.id;
                        const busy = downloadingRemoteId === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            className={`cover-photo-thumb ${active ? "active" : ""}`}
                            onClick={() => void handleSelectRemotePhoto(item)}
                            disabled={busy}
                          >
                            <img
                              src={item.thumb_url}
                              alt={item.label}
                              loading="lazy"
                            />
                            {busy && (
                              <span className="cover-thumb-loading">
                                <Loader2 size={16} className="spin" />
                              </span>
                            )}
                            <span className="cover-photo-thumb-label">
                              {item.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>

                {/* Local PC Game Photos */}
                {(loadingAssets || gamePhotoOptions.length > 0) && (
                  <div className="cover-section">
                    <div className="row-between">
                      <div className="cover-section-label">
                        {t("ce_local_photos")}
                      </div>
                      {loadingAssets && (
                        <span
                          className="row"
                          style={{
                            gap: 5,
                            fontSize: 11,
                            color: "var(--text-muted)",
                          }}
                        >
                          <Loader2 size={11} className="spin" />
                          {t("ce_loading")}
                        </span>
                      )}
                    </div>
                    {gamePhotoOptions.length > 0 && (
                      <div className="cover-photo-grid">
                        {gamePhotoOptions.map((item) => {
                          const active =
                            photoSource.kind === "image" &&
                            photoSource.dataUri === item.data_uri;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              className={`cover-photo-thumb ${active ? "active" : ""}`}
                              onClick={() => {
                                markCoverDirty();
                                setPhotoSource({
                                  kind: "image",
                                  id: item.id,
                                  label: item.label,
                                  dataUri: item.data_uri,
                                });
                                setPhotoZoom(1);
                                setPhotoPanX(0);
                                setPhotoPanY(0);
                              }}
                            >
                              <img src={item.data_uri} alt={item.label} />
                              <span className="cover-photo-thumb-label">
                                {item.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* 16 Built-in Studio Backgrounds + Custom Gradient */}
                <div className="cover-section">
                  <div className="cover-section-label">{t("ce_builtin_bgs")}</div>
                  <div className="cover-photo-grid">
                    {BUILTIN_BACKDROPS.map((item) => {
                      const active =
                        photoSource.kind === "builtin" &&
                        photoSource.id === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`cover-photo-thumb ${active ? "active" : ""}`}
                          onClick={() => {
                            markCoverDirty();
                            setPhotoSource({
                              kind: "builtin",
                              id: item.id,
                              label: item.label,
                            });
                          }}
                        >
                          {backdropThumbs[item.id] && (
                            <img
                              src={backdropThumbs[item.id]}
                              alt={item.label}
                            />
                          )}
                          <span className="cover-photo-thumb-label">
                            {item.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Custom 2-Color Gradient Maker when "Custom Colors" is selected */}
                  {photoSource.kind === "builtin" &&
                    photoSource.id === "custom_gradient" && (
                      <div className="cover-subcard">
                        <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
                          <label className="cover-grad-pick">
                            <span>{t("ce_color1")}</span>
                            <input
                              type="color"
                              value={customGrad.c1}
                              onChange={(e) => {
                                markCoverDirty();
                                setCustomGrad((g) => ({
                                  ...g,
                                  c1: e.target.value,
                                }));
                              }}
                            />
                          </label>
                          <label className="cover-grad-pick">
                            <span>{t("ce_color2")}</span>
                            <input
                              type="color"
                              value={customGrad.c2}
                              onChange={(e) => {
                                markCoverDirty();
                                setCustomGrad((g) => ({
                                  ...g,
                                  c2: e.target.value,
                                }));
                              }}
                            />
                          </label>
                          <label
                            className="cover-range-row"
                            style={{ flex: 1, minWidth: 160 }}
                          >
                            <span>{t("ce_angle")}</span>
                            <input
                              type="range"
                              min={0}
                              max={360}
                              step={5}
                              value={customGrad.angle}
                              onChange={(e) => {
                                markCoverDirty();
                                setCustomGrad((g) => ({
                                  ...g,
                                  angle: parseInt(e.target.value, 10),
                                }));
                              }}
                            />
                            <span className="cover-range-val num">
                              {customGrad.angle}°
                            </span>
                          </label>
                        </div>
                      </div>
                    )}
                </div>
              </div>
            )}

            {tab === "adjust" && (
              <div className="stack-md">
                {/* Quick Visual Filter Presets */}
                <div className="cover-section">
                  <div className="row-between">
                    <div className="cover-section-label">{t("ce_quick_filters")}</div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={resetPhotoEdits}
                    >
                      <RotateCcw size={12} />
                      <span>{t("ce_reset_effects")}</span>
                    </button>
                  </div>
                  <div className="cover-pill-grid">
                    {FILTER_PRESETS.map((pr) => (
                      <button
                        key={pr.id}
                        type="button"
                        className="cover-chip-btn"
                        onClick={() => applyFilterPreset(pr)}
                      >
                        {pr.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Framing & Transform */}
                <div className="cover-section">
                  <div className="cover-section-label">{t("ce_framing")}</div>
                  <div className="cover-slider-list">
                    {photoSource.kind === "image" && (
                      <label className="cover-range-row">
                        <span>{t("ce_zoom")}</span>
                        <input
                          type="range"
                          min={1}
                          max={2.2}
                          step={0.02}
                          value={photoZoom}
                          onChange={(e) => {
                            markCoverDirty();
                            setPhotoZoom(parseFloat(e.target.value));
                          }}
                        />
                        <span className="cover-range-val num">
                          {Math.round(photoZoom * 100)}%
                        </span>
                      </label>
                    )}
                    <label className="cover-range-row">
                      <span>{t("ce_straighten")}</span>
                      <input
                        type="range"
                        min={-30}
                        max={30}
                        step={1}
                        value={photoRotate}
                        onChange={(e) => {
                          markCoverDirty();
                          setPhotoRotate(parseInt(e.target.value, 10));
                        }}
                      />
                      <span className="cover-range-val num">{photoRotate}°</span>
                    </label>
                  </div>
                  <div className="row" style={{ gap: 8, marginTop: 4 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${photoFlipX ? "btn-primary" : ""}`}
                      onClick={() => {
                        markCoverDirty();
                        setPhotoFlipX((v) => !v);
                      }}
                    >
                      <FlipHorizontal2 size={13} />
                      <span>{t("ce_flip_h")}</span>
                    </button>
                    {(photoPanX !== 0 || photoPanY !== 0) && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          markCoverDirty();
                          setPhotoPanX(0);
                          setPhotoPanY(0);
                        }}
                      >
                        {t("ce_center_crop")}
                      </button>
                    )}
                  </div>
                </div>

                {/* Color, Blur & Mood Sliders */}
                <div className="cover-section">
                  <div className="cover-section-label">{t("ce_adjustments")}</div>
                  <div className="cover-slider-list">
                    <label className="cover-range-row">
                      <span>{t("ce_brightness")}</span>
                      <input
                        type="range"
                        min={50}
                        max={150}
                        step={1}
                        value={brightness}
                        onChange={(e) => {
                          markCoverDirty();
                          setBrightness(parseInt(e.target.value, 10));
                        }}
                      />
                      <span className="cover-range-val num">{brightness}%</span>
                    </label>
                    <label className="cover-range-row">
                      <span>{t("ce_contrast")}</span>
                      <input
                        type="range"
                        min={60}
                        max={160}
                        step={1}
                        value={contrast}
                        onChange={(e) => {
                          markCoverDirty();
                          setContrast(parseInt(e.target.value, 10));
                        }}
                      />
                      <span className="cover-range-val num">{contrast}%</span>
                    </label>
                    <label className="cover-range-row">
                      <span>{t("ce_saturation")}</span>
                      <input
                        type="range"
                        min={0}
                        max={180}
                        step={1}
                        value={saturation}
                        onChange={(e) => {
                          markCoverDirty();
                          setSaturation(parseInt(e.target.value, 10));
                        }}
                      />
                      <span className="cover-range-val num">{saturation}%</span>
                    </label>
                    <label className="cover-range-row">
                      <span>{t("ce_blur")}</span>
                      <input
                        type="range"
                        min={0}
                        max={18}
                        step={1}
                        value={blur}
                        onChange={(e) => {
                          markCoverDirty();
                          setBlur(parseInt(e.target.value, 10));
                        }}
                      />
                      <span className="cover-range-val num">{blur}px</span>
                    </label>
                    <label className="cover-range-row">
                      <span>{t("ce_vignette")}</span>
                      <input
                        type="range"
                        min={0}
                        max={0.9}
                        step={0.02}
                        value={vignette}
                        onChange={(e) => {
                          markCoverDirty();
                          setVignette(parseFloat(e.target.value));
                        }}
                      />
                      <span className="cover-range-val num">
                        {Math.round(vignette * 100)}%
                      </span>
                    </label>
                  </div>
                </div>

                {/* Color Tint Wash */}
                <div className="cover-section">
                  <div className="cover-section-label">{t("ce_tint_wash")}</div>
                  <div className="cover-pill-grid">
                    {TINT_OVERLAYS.map((tintOpt) => (
                      <button
                        key={tintOpt.id}
                        type="button"
                        className={`cover-chip-btn ${tint === tintOpt.id ? "active" : ""}`}
                        onClick={() => {
                          markCoverDirty();
                          setTint(tintOpt.id);
                        }}
                      >
                        {tintOpt.id !== "none" && (
                          <span
                            className="cover-mini-dot"
                            style={{ background: tintOpt.dot }}
                          />
                        )}
                        <span>
                          {tintOpt.id === "none" ? t("ce_backing_none") : tintOpt.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Decorative Frame Overlay */}
                <div className="cover-section">
                  <div className="cover-section-label">{t("ce_frame_overlay")}</div>
                  <div className="cover-pill-grid">
                    {FRAME_OVERLAYS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className={`cover-chip-btn ${frameOverlay === f.id ? "active" : ""}`}
                        onClick={() => {
                          markCoverDirty();
                          setFrameOverlay(f.id);
                        }}
                      >
                        {f.id === "none" ? t("ce_backing_none") : f.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === "title" && (
              <div className="stack-md">
                {/* Dedicated Sub-Section Switcher: Interactable 3D Title vs Baked Cover Title */}
                <div className="cover-title-subtabs" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={floatingTitleMode && titleSubTab === "interactive"}
                    aria-disabled={!floatingTitleMode}
                    className={`cover-title-subtab ${
                      !floatingTitleMode
                        ? "is-locked"
                        : titleSubTab === "interactive"
                          ? "active"
                          : ""
                    }`}
                    title={!floatingTitleMode ? t("require_3d_title_msg") : undefined}
                    onClick={() => {
                      if (!floatingTitleMode) {
                        setShow3dRequiredPopup(true);
                        return;
                      }
                      setTitleSubTab("interactive");
                    }}
                  >
                    {floatingTitleMode ? <Layers size={13} /> : <Lock size={12} />}
                    <span>{t("subtab_interactive_3d")}</span>
                    <span
                      className={`cover-subtab-pill ${
                        !floatingTitleMode ? "is-locked" : ""
                      }`}
                    >
                      {floatingTitleMode ? "3D Live" : t("off")}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={titleSubTab === "baked"}
                    className={`cover-title-subtab ${
                      titleSubTab === "baked" ? "active" : ""
                    }`}
                    onClick={() => setTitleSubTab("baked")}
                  >
                    <Type size={13} />
                    <span>{t("subtab_baked_title")}</span>
                  </button>
                </div>

                {floatingTitleMode && titleSubTab === "interactive" && (
                  <div className="stack-md">
                    {!floatingTitleMode && (
                      <div className="cover-3d-hint-banner">
                        <Layers size={13} style={{ flexShrink: 0 }} />
                        <span>
                          These settings customize the floating 3D title on tiles. Turn on{" "}
                          <strong>Floating 3D Game Titles on Tiles</strong> in Settings to
                          display it live in your library.
                        </span>
                      </div>
                    )}

                    {logoMode.kind !== "none" && (
                      <div
                        className="cover-3d-hint-banner"
                        style={{
                          borderColor: "rgba(251, 191, 36, 0.36)",
                          background: "rgba(245, 158, 11, 0.08)",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <span>{t("ce_clear_baked_warn")}</span>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ flexShrink: 0, padding: "4px 9px", fontSize: 11 }}
                          onClick={() => {
                            markCoverDirty();
                            setLogoMode({ kind: "none" });
                          }}
                        >
                          {t("ce_clear_baked_btn")}
                        </button>
                      </div>
                    )}

                    {/* Interactable 3D Title Mode */}
                    <div className="cover-section">
                      <div className="row-between">
                        <div className="cover-section-label">
                          {t("ce_3d_source")}
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: "3px 7px", fontSize: 11 }}
                          onClick={handleResetFloatingTitle}
                        >
                          <RotateCcw size={11} />
                          <span>{t("reset_3d_title")}</span>
                        </button>
                      </div>
                      <div className="cover-pill-grid">
                        {FLOATING_MODES.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            className={`cover-chip-btn ${
                              floatConfig.mode === m.id ? "active" : ""
                            }`}
                            title={t(m.hintKey)}
                            onClick={() => {
                              if (m.id === "official" || m.id === "auto" || m.id === "none") {
                                setSelectedSgdbFloatId(null);
                                setFloatLogoChanged(false);
                                setFloatLogoRemoved(true);
                              } else if (m.id === "custom_png") {
                                setFloatLogoRemoved(false);
                              }
                              setFloatConfig((prev) => ({ ...prev, mode: m.id }));
                            }}
                          >
                            {t(m.labelKey)}
                          </button>
                        ))}
                      </div>
                      <div
                        style={{
                          fontSize: 11.5,
                          color: "var(--text-muted)",
                          marginTop: 2,
                        }}
                      >
                        {(() => {
                          const activeMode = FLOATING_MODES.find(
                            (m) => m.id === floatConfig.mode
                          );
                          return activeMode ? t(activeMode.hintKey) : "";
                        })()}
                      </div>
                    </div>

                    {/* Transparent PNG Logo Picker (always available when not Hidden so 1 click switches cleanly) */}
                    {floatConfig.mode !== "none" && (
                      <div className="cover-section">
                        <div className="cover-section-label">
                          {t("ce_choose_3d_png")}
                        </div>
                        <div className="cover-logo-source-grid">
                          {officialFloatingLogoUri && (
                            <button
                              type="button"
                              className={`cover-logo-chip ${
                                floatConfig.mode === "official" ||
                                floatConfig.mode === "auto"
                                  ? "active"
                                  : ""
                              }`}
                              onClick={() => {
                                setSelectedSgdbFloatId(null);
                                setFloatLogoChanged(false);
                                setFloatLogoRemoved(true);
                                setFloatConfig((prev) => ({
                                  ...prev,
                                  mode: "official",
                                }));
                              }}
                            >
                              <span className="cover-logo-chip-preview img">
                                <img src={officialFloatingLogoUri} alt="Official Logo" />
                              </span>
                              <span className="cover-logo-chip-name">
                                {t("ce_default_official")}
                              </span>
                            </button>
                          )}

                          {assets.logos.map((logo) => {
                            const active =
                              floatConfig.mode === "custom_png" &&
                              !selectedSgdbFloatId &&
                              floatCustomLogoUri === logo.data_uri;
                            return (
                              <button
                                key={`fl_local_${logo.id}`}
                                type="button"
                                className={`cover-logo-chip ${active ? "active" : ""}`}
                                onClick={() =>
                                  handleSelectFloatingLogoUri(logo.data_uri, null)
                                }
                              >
                                <span className="cover-logo-chip-preview img">
                                  <img src={logo.data_uri} alt={logo.label} />
                                </span>
                                <span className="cover-logo-chip-name">
                                  {logo.label}
                                </span>
                              </button>
                            );
                          })}

                          {sgdbData?.logos.map((logo) => {
                            const busy = downloadingRemoteId === logo.id;
                            const active =
                              floatConfig.mode === "custom_png" &&
                              selectedSgdbFloatId === logo.id;
                            return (
                              <button
                                key={`fl_sgdb_${logo.id}`}
                                type="button"
                                className={`cover-logo-chip ${active ? "active" : ""}`}
                                disabled={busy}
                                onClick={() =>
                                  void handleSelectRemoteFloatingLogo(logo)
                                }
                              >
                                <span className="cover-logo-chip-preview img">
                                  {busy ? (
                                    <Loader2 size={14} className="spin" />
                                  ) : (
                                    <img
                                      src={logo.thumb_url}
                                      alt={logo.label}
                                      loading="lazy"
                                    />
                                  )}
                                </span>
                                <span className="cover-logo-chip-name">
                                  {sgdbData.has_api_key
                                    ? `SGDB · ${logo.label}`
                                    : logo.label}
                                </span>
                              </button>
                            );
                          })}

                          {floatCustomLogoUri &&
                            !selectedSgdbFloatId &&
                            !assets.logos.some(
                              (l) => l.data_uri === floatCustomLogoUri
                            ) && (
                              <button
                                type="button"
                                className={`cover-logo-chip ${
                                  floatConfig.mode === "custom_png" ? "active" : ""
                                }`}
                                onClick={() => {
                                  setFloatLogoChanged(true);
                                  setFloatLogoRemoved(false);
                                  setFloatConfig((prev) => ({
                                    ...prev,
                                    mode: "custom_png",
                                  }));
                                }}
                              >
                                <span className="cover-logo-chip-preview img">
                                  <img
                                    src={floatCustomLogoUri}
                                    alt="Custom 3D Logo"
                                  />
                                </span>
                                <span className="cover-logo-chip-name">
                                  {t("ce_custom_3d_png")}
                                </span>
                              </button>
                            )}

                          <button
                            type="button"
                            className="cover-logo-chip upload"
                            onClick={() => void handleUploadFloatingLogo()}
                          >
                            <span className="cover-logo-chip-preview">
                              <Upload size={16} />
                            </span>
                            <span className="cover-logo-chip-name">
                              {t("ce_upload_png")}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* All 10 Studio Stylized 3D Floating Title Looks (1-click auto-activates live 3D title!) */}
                    {floatConfig.mode !== "none" && (
                      <div className="cover-section">
                        <div className="cover-section-label">
                          {t("ce_3d_looks")}
                        </div>

                        <div className="cover-style-grid">
                          {TEXT_LOGO_STYLES.map((st) => {
                            const active =
                              floatConfig.mode === "text" &&
                              normalizeFloatingTextStyle(floatConfig.style) === st.id;
                            return (
                              <button
                                key={`fl_st_${st.id}`}
                                type="button"
                                className={`cover-style-card ${active ? "active" : ""}`}
                                onClick={() =>
                                  updateFloatTextStyle({ style: st.id })
                                }
                              >
                                <span className={`cover-style-sample style-${st.id}`}>
                                  {st.sample}
                                </span>
                                <span className="cover-style-name">{st.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Detailed Stylized 3D Title Text, Subtitle, Font, Color, Backing & Effects */}
                    {floatConfig.mode === "text" && (
                      <div className="cover-section">
                        <div className="cover-section-label">
                          {t("ce_customize_3d")}
                        </div>

                        <div className="stack-sm" style={{ marginBottom: 8 }}>
                          <div className="cover-text-inputs">
                            <input
                              type="text"
                              className="form-input"
                              value={floatConfig.text}
                              onChange={(e) =>
                                updateFloatTextStyle({ text: e.target.value })
                              }
                              placeholder={`${game.name}`}
                              maxLength={64}
                            />
                            <input
                              type="text"
                              className="form-input"
                              value={floatConfig.subtitle ?? ""}
                              onChange={(e) =>
                                updateFloatTextStyle({ subtitle: e.target.value })
                              }
                              placeholder={t("ce_subtitle_ph")}
                              maxLength={40}
                            />
                          </div>

                          <div className="row" style={{ gap: 5, flexWrap: "wrap" }}>
                            {SUBTITLE_CHIPS.map((chip) => (
                              <button
                                key={`fl_sub_${chip}`}
                                type="button"
                                className={`sgdb-filter-pill ${
                                  (floatConfig.subtitle ?? "").toUpperCase() === chip
                                    ? "active"
                                    : ""
                                }`}
                                onClick={() =>
                                  updateFloatTextStyle({
                                    subtitle:
                                      (floatConfig.subtitle ?? "").toUpperCase() ===
                                      chip
                                        ? ""
                                        : chip,
                                  })
                                }
                              >
                                {chip}
                              </button>
                            ))}
                          </div>

                          {/* Font + Color Row */}
                          <div
                            className="row-between"
                            style={{ gap: 10, flexWrap: "wrap", marginTop: 2 }}
                          >
                            <div className="row" style={{ gap: 6 }}>
                              <span
                                style={{ fontSize: 11.5, color: "var(--text-muted)" }}
                              >
                                {t("ce_font")}
                              </span>
                              <select
                                className="form-select"
                                style={{
                                  width: 132,
                                  padding: "4px 8px",
                                  fontSize: 12,
                                }}
                                value={floatConfig.font ?? "auto"}
                                onChange={(e) =>
                                  updateFloatTextStyle({ font: e.target.value })
                                }
                              >
                                {FONT_CHOICES.map((f) => (
                                  <option key={f.id} value={f.id}>
                                    {f.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                              <Palette
                                size={12}
                                style={{ color: "var(--text-muted)" }}
                              />
                              {logoColorPresets.map((c) => (
                                <button
                                  key={`fl_col_${c.value}`}
                                  type="button"
                                  className={`cover-color-dot ${
                                    floatConfig.color.toLowerCase() ===
                                    c.value.toLowerCase()
                                      ? "active"
                                      : ""
                                  }`}
                                  style={{ background: c.value }}
                                  title={c.label}
                                  onClick={() =>
                                    updateFloatTextStyle({ color: c.value })
                                  }
                                />
                              ))}
                              <label className="cover-color-dot custom">
                                <span>+</span>
                                <input
                                  type="color"
                                  value={floatConfig.color}
                                  onChange={(e) =>
                                    updateFloatTextStyle({ color: e.target.value })
                                  }
                                />
                              </label>
                            </div>
                          </div>

                          {/* Backing Row */}
                          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                            <span
                              style={{ fontSize: 11.5, color: "var(--text-muted)" }}
                            >
                              {t("ce_backing")}
                            </span>
                            {(
                              [
                                ["none", t("ce_backing_none")],
                                ["soft_glow", t("ce_backing_glow")],
                                ["dark_bar", t("ce_backing_strip")],
                                ["glass_pill", t("ce_backing_pill")],
                              ] as const
                            ).map(([id, label]) => (
                              <button
                                key={`fl_bk_${id}`}
                                type="button"
                                className={`sgdb-filter-pill ${
                                  (floatConfig.backing ?? "none") === id
                                    ? "active"
                                    : ""
                                }`}
                                onClick={() => updateFloatTextStyle({ backing: id })}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Size, Bottom Height & Tuning for Interactable 3D Title */}
                    {floatConfig.mode !== "none" && (
                      <div className="cover-section">
                        <div className="cover-section-label">
                          {t("ce_3d_placement")}
                        </div>
                        <div className="cover-slider-list">
                          <label className="cover-range-row">
                            <span>{t("ce_size")}</span>
                            <input
                              type="range"
                              min={0.55}
                              max={1.55}
                              step={0.02}
                              value={floatConfig.scale}
                              onChange={(e) =>
                                setFloatConfig((prev) => ({
                                  ...prev,
                                  scale: parseFloat(e.target.value),
                                }))
                              }
                            />
                            <span className="cover-range-val num">
                              {Math.round(floatConfig.scale * 100)}%
                            </span>
                          </label>
                          <label className="cover-range-row">
                            <span>{t("ce_height")}</span>
                            <input
                              type="range"
                              min={4}
                              max={110}
                              step={1}
                              value={floatConfig.bottom_offset}
                              onChange={(e) =>
                                setFloatConfig((prev) => ({
                                  ...prev,
                                  bottom_offset: parseInt(e.target.value, 10),
                                }))
                              }
                            />
                            <span className="cover-range-val num">
                              {floatConfig.bottom_offset}px
                            </span>
                          </label>
                          {floatConfig.mode === "text" && (
                            <>
                              <label className="cover-range-row">
                                <span>{t("ce_tilt")}</span>
                                <input
                                  type="range"
                                  min={-24}
                                  max={24}
                                  step={1}
                                  value={floatConfig.tilt ?? 0}
                                  onChange={(e) =>
                                    updateFloatTextStyle({
                                      tilt: parseInt(e.target.value, 10),
                                    })
                                  }
                                />
                                <span className="cover-range-val num">
                                  {floatConfig.tilt ?? 0}°
                                </span>
                              </label>
                              <label className="cover-range-row">
                                <span>{t("ce_spacing")}</span>
                                <input
                                  type="range"
                                  min={-2}
                                  max={14}
                                  step={1}
                                  value={floatConfig.letter_spacing ?? 0}
                                  onChange={(e) =>
                                    updateFloatTextStyle({
                                      letter_spacing: parseInt(e.target.value, 10),
                                    })
                                  }
                                />
                                <span className="cover-range-val num">
                                  {floatConfig.letter_spacing ?? 0}
                                </span>
                              </label>
                              <label className="cover-range-row">
                                <span>{t("ce_glow")}</span>
                                <input
                                  type="range"
                                  min={0}
                                  max={1}
                                  step={0.05}
                                  value={floatConfig.glow ?? 0.72}
                                  onChange={(e) =>
                                    updateFloatTextStyle({
                                      glow: parseFloat(e.target.value),
                                    })
                                  }
                                />
                                <span className="cover-range-val num">
                                  {Math.round((floatConfig.glow ?? 0.72) * 100)}%
                                </span>
                              </label>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {titleSubTab === "baked" && (
                  <div className="stack-md">
                    {/* Official / Custom PNG Logo Row */}
                    <div className="cover-section">
                      <div className="cover-section-label">
                        {t("ce_baked_source")}
                      </div>
                      <div className="cover-logo-source-grid">
                        <button
                          type="button"
                          className={`cover-logo-chip ${
                            logoMode.kind === "none" ? "active" : ""
                          }`}
                          onClick={() => {
                            markCoverDirty();
                            setLogoMode({ kind: "none" });
                          }}
                        >
                          <span className="cover-logo-chip-preview none">
                            {t("ce_photo_only")}
                          </span>
                          <span className="cover-logo-chip-name">
                            {t("ce_no_title")}
                          </span>
                        </button>

                        {assets.logos.map((logo) => {
                          const active =
                            logoMode.kind === "image" &&
                            logoMode.dataUri === logo.data_uri;
                          return (
                            <button
                              key={logo.id}
                              type="button"
                              className={`cover-logo-chip ${active ? "active" : ""}`}
                              onClick={() => {
                                markCoverDirty();
                                setLogoMode({
                                  kind: "image",
                                  id: logo.id,
                                  label: logo.label,
                                  dataUri: logo.data_uri,
                                });
                                setDragTarget("logo");
                              }}
                            >
                              <span className="cover-logo-chip-preview img">
                                <img src={logo.data_uri} alt={logo.label} />
                              </span>
                              <span className="cover-logo-chip-name">
                                {logo.label}
                              </span>
                            </button>
                          );
                        })}

                        {sgdbData?.logos.map((logo) => {
                          const active =
                            logoMode.kind === "image" && logoMode.id === logo.id;
                          const busy = downloadingRemoteId === logo.id;
                          return (
                            <button
                              key={logo.id}
                              type="button"
                              className={`cover-logo-chip ${active ? "active" : ""}`}
                              disabled={busy}
                              onClick={() => void handleSelectRemoteLogo(logo)}
                            >
                              <span className="cover-logo-chip-preview img">
                                {busy ? (
                                  <Loader2 size={14} className="spin" />
                                ) : (
                                  <img
                                    src={logo.thumb_url}
                                    alt={logo.label}
                                    loading="lazy"
                                  />
                                )}
                              </span>
                              <span className="cover-logo-chip-name">
                                {sgdbData.has_api_key
                                  ? `SGDB · ${logo.label}`
                                  : logo.label}
                              </span>
                            </button>
                          );
                        })}

                        {uploadedLogo && (
                          <button
                            type="button"
                            className={`cover-logo-chip ${
                              logoMode.kind === "image" &&
                              logoMode.dataUri === uploadedLogo.data_uri
                                ? "active"
                                : ""
                            }`}
                            onClick={() => {
                              markCoverDirty();
                              setLogoMode({
                                kind: "image",
                                id: uploadedLogo.id,
                                label: uploadedLogo.label,
                                dataUri: uploadedLogo.data_uri,
                              });
                              setDragTarget("logo");
                            }}
                          >
                            <span className="cover-logo-chip-preview img">
                              <img
                                src={uploadedLogo.data_uri}
                                alt={uploadedLogo.label}
                              />
                            </span>
                            <span className="cover-logo-chip-name">
                              {uploadedLogo.label}
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          className="cover-logo-chip upload"
                          onClick={() => void handleUploadCustomLogo()}
                        >
                          <span className="cover-logo-chip-preview">
                            <Upload size={16} />
                          </span>
                          <span className="cover-logo-chip-name">
                            {t("ce_upload_png")}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* 10 Stylized Game Title Options */}
                    <div className="cover-section">
                      <div className="cover-section-label">
                        {t("ce_title_styles")}
                      </div>
                      <div className="cover-style-grid">
                        {TEXT_LOGO_STYLES.map((st) => {
                          const active =
                            logoMode.kind === "text" && logoMode.style === st.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              className={`cover-style-card ${active ? "active" : ""}`}
                              onClick={() => {
                                markCoverDirty();
                                setLogoMode({ kind: "text", style: st.id });
                                setDragTarget("logo");
                              }}
                            >
                              <span className={`cover-style-sample style-${st.id}`}>
                                {st.sample}
                              </span>
                              <span className="cover-style-name">{st.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Full Title Text, Subtitle, Font, Backing, Sliders & 9-Point Snap */}
                    {logoMode.kind !== "none" && (
                      <div className="cover-section">
                        <div className="cover-section-label">
                          {t("ce_customize_baked")}
                        </div>

                        {logoMode.kind === "text" && (
                          <div className="stack-sm" style={{ marginBottom: 8 }}>
                            <div className="cover-text-inputs">
                              <input
                                type="text"
                                className="form-input"
                                value={logoText}
                                onChange={(e) => {
                                  markCoverDirty();
                                  setLogoText(e.target.value);
                                }}
                                placeholder={t("ce_game_title_ph")}
                                maxLength={64}
                              />
                              <input
                                type="text"
                                className="form-input"
                                value={subtitleText}
                                onChange={(e) => {
                                  markCoverDirty();
                                  setSubtitleText(e.target.value);
                                }}
                                placeholder={t("ce_subtitle_ph")}
                                maxLength={40}
                              />
                            </div>

                            <div className="row" style={{ gap: 5, flexWrap: "wrap" }}>
                              {SUBTITLE_CHIPS.map((chip) => (
                                <button
                                  key={chip}
                                  type="button"
                                  className={`sgdb-filter-pill ${
                                    subtitleText.toUpperCase() === chip
                                      ? "active"
                                      : ""
                                  }`}
                                  onClick={() => {
                                    markCoverDirty();
                                    setSubtitleText((cur) =>
                                      cur.toUpperCase() === chip ? "" : chip
                                    );
                                  }}
                                >
                                  {chip}
                                </button>
                              ))}
                            </div>

                            {/* Font Selector + Color Row */}
                            <div
                              className="row-between"
                              style={{ gap: 10, flexWrap: "wrap", marginTop: 2 }}
                            >
                              <div className="row" style={{ gap: 6 }}>
                                <span
                                  style={{ fontSize: 11.5, color: "var(--text-muted)" }}
                                >
                                  {t("ce_font")}
                                </span>
                                <select
                                  className="form-select"
                                  style={{
                                    width: 132,
                                    padding: "4px 8px",
                                    fontSize: 12,
                                  }}
                                  value={fontChoice}
                                  onChange={(e) => {
                                    markCoverDirty();
                                    setFontChoice(e.target.value as FontChoiceId);
                                  }}
                                >
                                  {FONT_CHOICES.map((f) => (
                                    <option key={f.id} value={f.id}>
                                      {f.label}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                                <Palette
                                  size={12}
                                  style={{ color: "var(--text-muted)" }}
                                />
                                {logoColorPresets.map((c) => (
                                  <button
                                    key={c.value}
                                    type="button"
                                    className={`cover-color-dot ${
                                      logoColor.toLowerCase() ===
                                      c.value.toLowerCase()
                                        ? "active"
                                        : ""
                                    }`}
                                    style={{ background: c.value }}
                                    title={c.label}
                                    onClick={() => {
                                      markCoverDirty();
                                      setLogoColor(c.value);
                                    }}
                                  />
                                ))}
                                <label className="cover-color-dot custom">
                                  <span>+</span>
                                  <input
                                    type="color"
                                    value={logoColor}
                                    onChange={(e) => {
                                      markCoverDirty();
                                      setLogoColor(e.target.value);
                                    }}
                                  />
                                </label>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Title Backing (Readability Boost) */}
                        <div
                          className="row"
                          style={{ gap: 6, flexWrap: "wrap", marginBottom: 8 }}
                        >
                          <span
                            style={{ fontSize: 11.5, color: "var(--text-muted)" }}
                          >
                            {t("ce_backing")}
                          </span>
                          {(
                            [
                              ["none", t("ce_backing_none")],
                              ["soft_glow", t("ce_backing_glow")],
                              ["dark_bar", t("ce_backing_strip")],
                              ["glass_pill", t("ce_backing_pill")],
                            ] as const
                          ).map(([id, label]) => (
                            <button
                              key={id}
                              type="button"
                              className={`sgdb-filter-pill ${
                                titleBacking === id ? "active" : ""
                              }`}
                              onClick={() => {
                                markCoverDirty();
                                setTitleBacking(id);
                              }}
                            >
                              {label}
                            </button>
                          ))}
                        </div>

                        {/* Sliders + 9-Point Snap Grid side by side */}
                        <div className="cover-title-tuning-grid">
                          <div className="cover-slider-list">
                            <label className="cover-range-row">
                              <span>{t("ce_size")}</span>
                              <input
                                type="range"
                                min={0.45}
                                max={1.85}
                                step={0.02}
                                value={logoScale}
                                onChange={(e) => {
                                  markCoverDirty();
                                  setLogoScale(parseFloat(e.target.value));
                                }}
                              />
                              <span className="cover-range-val num">
                                {Math.round(logoScale * 100)}%
                              </span>
                            </label>
                            <label className="cover-range-row">
                              <span>{t("ce_tilt")}</span>
                              <input
                                type="range"
                                min={-30}
                                max={30}
                                step={1}
                                value={logoRotate}
                                onChange={(e) => {
                                  markCoverDirty();
                                  setLogoRotate(parseInt(e.target.value, 10));
                                }}
                              />
                              <span className="cover-range-val num">
                                {logoRotate}°
                              </span>
                            </label>
                            {logoMode.kind === "text" && (
                              <label className="cover-range-row">
                                <span>{t("ce_spacing")}</span>
                                <input
                                  type="range"
                                  min={-2}
                                  max={14}
                                  step={1}
                                  value={letterSpacing}
                                  onChange={(e) => {
                                    markCoverDirty();
                                    setLetterSpacing(parseInt(e.target.value, 10));
                                  }}
                                />
                                <span className="cover-range-val num">
                                  {letterSpacing}
                                </span>
                              </label>
                            )}
                            <label className="cover-range-row">
                              <span>{t("ce_glow")}</span>
                              <input
                                type="range"
                                min={0}
                                max={1}
                                step={0.05}
                                value={glowStrength}
                                onChange={(e) => {
                                  markCoverDirty();
                                  setGlowStrength(parseFloat(e.target.value));
                                }}
                              />
                              <span className="cover-range-val num">
                                {Math.round(glowStrength * 100)}%
                              </span>
                            </label>
                            <label className="cover-range-row">
                              <span>{t("ce_opacity")}</span>
                              <input
                                type="range"
                                min={0.25}
                                max={1}
                                step={0.05}
                                value={logoOpacity}
                                onChange={(e) => {
                                  markCoverDirty();
                                  setLogoOpacity(parseFloat(e.target.value));
                                }}
                              />
                              <span className="cover-range-val num">
                                {Math.round(logoOpacity * 100)}%
                              </span>
                            </label>
                          </div>

                          {/* 3x3 Snap Placement Pad */}
                          <div className="cover-snap-pad-wrap">
                            <span className="cover-section-label">
                              {t("ce_quick_snap")}
                            </span>
                            <div className="cover-snap-pad">
                              {POSITION_PRESETS.map((pos) => {
                                const active =
                                  Math.abs(logoX - pos.x) < 0.04 &&
                                  Math.abs(logoY - pos.y) < 0.04;
                                return (
                                  <button
                                    key={pos.label}
                                    type="button"
                                    className={`cover-snap-cell ${
                                      active ? "active" : ""
                                    }`}
                                    title={pos.label}
                                    onClick={() => {
                                      markCoverDirty();
                                      setLogoX(pos.x);
                                      setLogoY(pos.y);
                                    }}
                                  >
                                    <span className="cover-snap-dot" />
                                  </button>
                                );
                              })}
                            </div>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: "3px 6px", fontSize: 11 }}
                              onClick={() => {
                                markCoverDirty();
                                setLogoScale(1);
                                setLogoRotate(0);
                                setLetterSpacing(0);
                                setGlowStrength(0.65);
                                setLogoOpacity(1);
                              }}
                            >
                              <RotateCcw size={11} />
                              <span>{t("reset")}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="banner banner-amber" style={{ marginTop: 10 }}>
                {errorMsg}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="cover-editor-footer">
          <div className="row" style={{ gap: 8 }}>
            {assets.has_custom_saved ||
            Boolean(initialFloatingConfig) ||
            Boolean(initialCustomFloatingLogo) ? (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => void handleReset()}
                disabled={isSaving || isResetting}
              >
                <RotateCcw size={13} />
                <span>
                  {isResetting ? t("ce_resetting") : t("reset_default_cover")}
                </span>
              </button>
            ) : (
              <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                {t("ce_tip_drag")}
              </span>
            )}
          </div>

          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onClose}
              disabled={isSaving}
            >
              {t("cancel")}
            </button>
            {tab !== "title" && (
              <button
                type="button"
                className="btn"
                onClick={handleEnterTitleTab}
                disabled={isSaving}
              >
                <Type size={13} />
                <span>{t("tab_title_logo")} →</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handleSave()}
              disabled={isSaving}
            >
              {isSaving ? (
                <Loader2 size={14} className="spin" />
              ) : (
                <Check size={14} />
              )}
              <span>{isSaving ? t("setup_saving") : t("save_to_tile")}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Popup when user clicks greyed-out Interactable 3D Title tab while 3D Tile Mode is disabled */}
      {show3dRequiredPopup && (
        <div
          className="modal-backdrop cover-locked-popup-backdrop"
          onClick={(e) => {
            e.stopPropagation();
            setShow3dRequiredPopup(false);
          }}
        >
          <div
            className="modal-card cover-locked-popup-card"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="cover-3d-req-title"
            aria-describedby="cover-3d-req-msg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row" style={{ gap: 11, alignItems: "center" }}>
              <div className="cover-locked-popup-ico">
                <Lock size={18} />
              </div>
              <div id="cover-3d-req-title" className="modal-title" style={{ margin: 0 }}>
                {t("require_3d_title_title")}
              </div>
            </div>

            <div
              id="cover-3d-req-msg"
              style={{
                fontSize: 13.5,
                lineHeight: 1.5,
                color: "var(--text-primary)",
              }}
            >
              {t("require_3d_title_msg")}
            </div>

            <div className="row" style={{ justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              {onOpenSettings && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setShow3dRequiredPopup(false);
                    onOpenSettings();
                  }}
                >
                  <Layers size={13} />
                  <span>{t("open_settings")}</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setShow3dRequiredPopup(false)}
              >
                <span>OK</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
