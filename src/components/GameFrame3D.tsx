import { ImagePlus, Maximize2, Pencil, Play, ShieldAlert, Sparkles, Trash2, X } from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FloatingTitleConfig, GameInfo, SeparatedTileArt } from "../types";
import { formatBytes } from "../utils/format";
import { useI18n } from "../utils/i18n";
import {
  getPlatformLabel,
  getPlatformMeta,
  type PlatformId,
  PlatformLogoBadge,
  PlatformSvg,
} from "./PlatformIcons";

export interface ReclaimEstimate {
  safeBytes: number;
  totalBytes: number;
  gameBytes: number;
  scanning?: boolean;
}

export interface TilePlatformTab {
  gameId: string;
  platformId: PlatformId;
  customIconUri?: string | null;
  label: string;
  shortLabel: string;
  sizeBytes: number;
  reducibleBytes: number | null;
}

interface GameFrame3DProps {
  game: GameInfo;
  localArtwork: string | null | undefined;
  separatedArt?: SeparatedTileArt | null;
  floatingTitleMode?: boolean;
  floatingTitleConfig?: FloatingTitleConfig | null;
  customFloatingLogo?: string | null;
  variant?: "hero" | "thumb" | "tile" | "showcase";
  estimate?: ReclaimEstimate;
  disable3D?: boolean;
  platformId?: PlatformId;
  customPlatformIcon?: string | null;
  platformTabs?: TilePlatformTab[];
  onSelectPlatformTab?: (gameId: string) => void;
  onChangeArtwork?: () => void;
  onLaunchGame?: () => void;
  onRemoveCustom?: () => void;
  onClickFrame?: () => void;
  onContextMenuFrame?: (e: React.MouseEvent<HTMLDivElement>) => void;
}

// Bounded module-level caches + single reused offscreen canvas for instant (<0.3ms) smart art framing & logo checks
const MAX_ART_CACHE = 400;
const FOCAL_POS_CACHE = new Map<string, string>();
const LOGO_META_CACHE = new Map<string, { valid: boolean; darkInk: boolean }>();
let SHARED_ANALYSIS_CANVAS: HTMLCanvasElement | null = null;

function setBoundedCache<V>(map: Map<string, V>, key: string, value: V) {
  if (map.size >= MAX_ART_CACHE) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
}

function getSharedAnalysisContext(w: number, h: number): CanvasRenderingContext2D | null {
  if (!SHARED_ANALYSIS_CANVAS) {
    SHARED_ANALYSIS_CANVAS = document.createElement("canvas");
  }
  if (SHARED_ANALYSIS_CANVAS.width !== w) SHARED_ANALYSIS_CANVAS.width = w;
  if (SHARED_ANALYSIS_CANVAS.height !== h) SHARED_ANALYSIS_CANVAS.height = h;
  return SHARED_ANALYSIS_CANVAS.getContext("2d", { willReadFrequently: true });
}

function computeSmartObjectPosition(img: HTMLImageElement, src: string): string {
  if (!src) return "50% 50%";
  const cached = FOCAL_POS_CACHE.get(src);
  if (cached) return cached;

  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  if (!natW || !natH) return "50% 50%";

  const aspect = natW / natH;
  // Already portrait tile aspect (~0.71) -> preserve exact full framing
  if (aspect >= 0.62 && aspect <= 0.88) {
    setBoundedCache(FOCAL_POS_CACHE, src, "50% 50%");
    return "50% 50%";
  }
  // Extra-tall vertical image -> favor upper framing so faces/subjects stay visible
  if (aspect < 0.62) {
    setBoundedCache(FOCAL_POS_CACHE, src, "50% 24%");
    return "50% 24%";
  }

  // Landscape / wide hero banner: analyze local data: URI on a tiny 48x20 grid to center on the actual subject
  if (src.startsWith("data:")) {
    try {
      const W = 48;
      const H = 20;
      const ctx = getSharedAnalysisContext(W, H);
      if (ctx) {
        ctx.clearRect(0, 0, W, H);
        ctx.drawImage(img, 0, 0, W, H);
        const data = ctx.getImageData(0, 0, W, H).data;
        const lum = new Float32Array(W * H);
        const sat = new Float32Array(W * H);
        for (let i = 0; i < W * H; i++) {
          const r = data[i * 4];
          const g = data[i * 4 + 1];
          const b = data[i * 4 + 2];
          lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
          const mx = Math.max(r, g, b);
          const mn = Math.min(r, g, b);
          sat[i] = mx - mn;
        }

        // Accumulate detail + color saliency per column (upper 70% weighted higher for characters/faces)
        const colEnergy = new Float32Array(W);
        for (let y = 1; y < H - 1; y++) {
          const yFrac = y / (H - 1);
          const rowWeight = yFrac >= 0.08 && yFrac <= 0.72 ? 1.35 : 0.72;
          for (let x = 1; x < W - 1; x++) {
            const idx = y * W + x;
            const gx = Math.abs(lum[idx + 1] - lum[idx - 1]);
            const gy = Math.abs(lum[idx + W] - lum[idx - W]);
            const detail = gx + gy;
            // Ignore flat pitch-black margins; reward rich edges + color
            const litBoost = lum[idx] > 18 ? 1.0 : 0.35;
            colEnergy[x] += (detail + sat[idx] * 0.36) * rowWeight * litBoost;
          }
        }

        // Exact width of the portrait tile crop window in grid columns
        const tileAspect = 0.71;
        const winCols = Math.max(8, Math.min(W - 2, Math.round(W * (tileAspect / aspect))));
        let bestX0 = Math.round((W - winCols) / 2);
        let bestScore = -1;

        for (let x0 = 1; x0 <= W - 1 - winCols; x0++) {
          let sum = 0;
          for (let dx = 0; dx < winCols; dx++) {
            sum += colEnergy[x0 + dx];
          }
          const centerFrac = (x0 + winCols * 0.5) / W;
          // Gentle center gravity so symmetric scenes stay dead-center while off-center subjects still win
          const centerPref = 1.0 - 0.16 * Math.abs(centerFrac - 0.5) * 2;
          const score = sum * centerPref;
          if (score > bestScore) {
            bestScore = score;
            bestX0 = x0;
          }
        }

        const denom = Math.max(1, W - winCols);
        const posX = Math.round(Math.max(10, Math.min(90, (bestX0 / denom) * 100)));
        const pos = `${posX}% 24%`;
        setBoundedCache(FOCAL_POS_CACHE, src, pos);
        return pos;
      }
    } catch {
      // Fall through to safe default
    }
  }

  return aspect > 1.35 ? "50% 24%" : "50% 34%";
}

function inspectFloatingLogoImg(
  img: HTMLImageElement,
  src: string
): { valid: boolean; darkInk: boolean } {
  if (img.naturalWidth <= 8 || img.naturalHeight <= 8) {
    return { valid: false, darkInk: false };
  }
  const cached = LOGO_META_CACHE.get(src);
  if (cached) return cached;

  if (!src.startsWith("data:")) {
    return { valid: true, darkInk: false };
  }

  try {
    const W = 48;
    const H = 24;
    const ctx = getSharedAnalysisContext(W, H);
    if (ctx) {
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(img, 0, 0, W, H);
      const data = ctx.getImageData(0, 0, W, H).data;
      let opaqueCount = 0;
      let lumSum = 0;
      for (let i = 0; i < W * H; i++) {
        const a = data[i * 4 + 3];
        if (a > 12) {
          opaqueCount++;
          const r = data[i * 4];
          const g = data[i * 4 + 1];
          const b = data[i * 4 + 2];
          lumSum += 0.299 * r + 0.587 * g + 0.114 * b;
        }
      }
      if (opaqueCount === 0) {
        const res = { valid: false, darkInk: false };
        setBoundedCache(LOGO_META_CACHE, src, res);
        return res;
      }
      const avgLum = lumSum / opaqueCount;
      const res = { valid: true, darkInk: avgLum < 62 };
      setBoundedCache(LOGO_META_CACHE, src, res);
      return res;
    }
  } catch {
    // Ignore canvas errors
  }

  return { valid: true, darkInk: false };
}

function getSteamCdnFallbacks(appId: string | null): string[] {
  if (!appId) return [];
  return [
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/library_600x900_2x.jpg`,
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/library_600x900.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/library_600x900.jpg`,
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/library_capsule.jpg`,
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/header.jpg`,
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/capsule_616x353.jpg`,
  ];
}

function getSteamHeroFallbacks(appId: string | null): string[] {
  if (!appId) return [];
  return [
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/library_hero_2x.jpg`,
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/library_hero.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/library_hero.jpg`,
  ];
}

function getSteamLogoFallbacks(appId: string | null): string[] {
  if (!appId) return [];
  return [
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/logo_2x.png`,
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/logo.png`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/logo.png`,
  ];
}

function deterministicPosterLayout(seed: string): {
  x: number;
  y: number;
  initials: string;
} {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const positions = [
    { x: 26, y: 20 },
    { x: 74, y: 22 },
    { x: 50, y: 18 },
    { x: 30, y: 76 },
    { x: 72, y: 72 },
  ];
  const pos = positions[Math.abs(hash) % positions.length];
  const words = seed
    .replace(/\(.*?\)/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : seed.slice(0, 2).toUpperCase();
  return { ...pos, initials };
}

export const GameFrame3D = memo(function GameFrame3D({
  game,
  localArtwork,
  separatedArt,
  floatingTitleMode = false,
  floatingTitleConfig,
  customFloatingLogo,
  variant = "hero",
  estimate,
  disable3D = false,
  platformId,
  customPlatformIcon,
  platformTabs,
  onSelectPlatformTab,
  onChangeArtwork,
  onLaunchGame,
  onRemoveCustom,
  onClickFrame,
  onContextMenuFrame,
}: GameFrame3DProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const mediaRef = useRef<HTMLElement | null>(null);
  const glareRef = useRef<HTMLDivElement | null>(null);
  const floatingLogoRef = useRef<HTMLDivElement | null>(null);
  const hoveredRef = useRef(false);
  const logoHoveredRef = useRef(false);
  const pressedRef = useRef(false);
  const rafRef = useRef<number>(0);
  const lastFrameTimeRef = useRef<number>(0);
  const targetTiltRef = useRef({ rx: 0, ry: 0, gx: 50, gy: 35 });
  const springRef = useRef({
    rx: 0,
    vrx: 0,
    ry: 0,
    vry: 0,
    scale: 1,
    vScale: 0,
    ty: 0,
    vTy: 0,
    mediaScale: 1.02,
    vMediaScale: 0,
    logoScale: 1,
    vLogoScale: 0,
    logoZ: 22,
    vLogoZ: 0,
    logoLift: 0,
    vLogoLift: 0,
    gx: 50,
    gy: 35,
  });

  const [fallbackIdx, setFallbackIdx] = useState(0);
  const [logoFallbackIdx, setLogoFallbackIdx] = useState(0);
  const [focalPos, setFocalPos] = useState("50% 50%");
  const logoImgRef = useRef<HTMLImageElement | null>(null);
  const [loadedLogoState, setLoadedLogoState] = useState<{
    src: string;
    darkInk: boolean;
  } | null>(null);

  const isFloatingTitleTile = variant === "tile" && floatingTitleMode;
  const isCustomCover = Boolean(separatedArt?.has_custom);

  const cfgMode = floatingTitleConfig?.mode ?? "auto";
  const cfgStyle = floatingTitleConfig?.style ?? "metallic";
  const cfgText = floatingTitleConfig?.text?.trim() || game.name;
  const cfgColor = floatingTitleConfig?.color?.trim() || "#ffffff";
  const cfgScale = Math.max(0.55, Math.min(1.55, floatingTitleConfig?.scale ?? 1.0));
  const cfgBottom = Math.max(4, Math.min(120, floatingTitleConfig?.bottom_offset ?? 12));

  // Always display the interactive floating 3D title in 3D mode (including over custom covers)
  // unless the user explicitly chooses "Hidden" ("none") in Cover Photo Editor.
  const showFloatingLogo = isFloatingTitleTile && cfgMode !== "none";

  const sources = useMemo(() => {
    const list: string[] = [];
    if (isFloatingTitleTile) {
      if (isCustomCover && localArtwork) {
        list.push(localArtwork);
        return list;
      }
      // 3D Floating Title Mode: STRICTLY pure textless game art only — never load text-bearing posters/grids!
      if (separatedArt?.hero) {
        list.push(separatedArt.hero);
      }
      list.push(...getSteamHeroFallbacks(game.steam_app_id));
      return list;
    }
    if (localArtwork) {
      list.push(localArtwork);
    }
    list.push(...getSteamCdnFallbacks(game.steam_app_id));
    return list;
  }, [
    isFloatingTitleTile,
    isCustomCover,
    separatedArt?.hero,
    localArtwork,
    game.steam_app_id,
  ]);

  const logoSources = useMemo(() => {
    if (!showFloatingLogo) return [];
    const list: string[] = [];
    if (cfgMode === "text") {
      // Stylized 3D titles created in Cover Photo Editor are rendered to crisp transparent PNGs
      if (customFloatingLogo) list.push(customFloatingLogo);
      return list;
    }
    if (cfgMode === "custom_png") {
      if (customFloatingLogo) list.push(customFloatingLogo);
      if (separatedArt?.logo) list.push(separatedArt.logo);
      list.push(...getSteamLogoFallbacks(game.steam_app_id));
      return list;
    }
    if (cfgMode === "official") {
      if (separatedArt?.logo) list.push(separatedArt.logo);
      list.push(...getSteamLogoFallbacks(game.steam_app_id));
      return list;
    }
    // "auto": official local/SGDB logo -> Steam CDN logo (never pull stale custom/text PNGs)
    if (separatedArt?.logo) list.push(separatedArt.logo);
    list.push(...getSteamLogoFallbacks(game.steam_app_id));
    return list;
  }, [
    showFloatingLogo,
    cfgMode,
    customFloatingLogo,
    separatedArt?.logo,
    game.steam_app_id,
  ]);

  useEffect(() => {
    setFallbackIdx(0);
    setFocalPos("50% 50%");
  }, [game.id, localArtwork, separatedArt?.hero, isFloatingTitleTile, isCustomCover]);

  useEffect(() => {
    setLogoFallbackIdx(0);
  }, [game.id, separatedArt?.logo, customFloatingLogo, cfgMode, showFloatingLogo]);

  const currentSrc = fallbackIdx < sources.length ? sources[fallbackIdx] : null;
  const currentLogoSrc =
    logoFallbackIdx < logoSources.length ? logoSources[logoFallbackIdx] : null;

  const logoImgReady = Boolean(
    currentLogoSrc && loadedLogoState && loadedLogoState.src === currentLogoSrc
  );
  // Skip auto dark-ink white halo on user-crafted Stylized 3D Text titles so custom dark pill/strip backings stay crisp
  const logoDarkInk =
    cfgMode !== "text" && logoImgReady && Boolean(loadedLogoState?.darkInk);

  // Synchronously confirm cached/instant data: URI logos so they never get stuck waiting on onLoad
  useEffect(() => {
    if (!currentLogoSrc) return;
    if (loadedLogoState?.src === currentLogoSrc) return;
    const img = logoImgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      const meta = inspectFloatingLogoImg(img, currentLogoSrc);
      if (meta.valid) {
        setLoadedLogoState({ src: currentLogoSrc, darkInk: meta.darkInk });
      } else {
        setLogoFallbackIdx((i) => i + 1);
      }
    }
  }, [currentLogoSrc, loadedLogoState?.src]);

  const poster = useMemo(() => deterministicPosterLayout(game.name), [game.name]);

  const interactive = variant !== "thumb" && !disable3D;
  const maxTilt =
    variant === "showcase" ? 16 : variant === "tile" ? 12 : variant === "hero" ? 14 : 0;
  const cfgScaleRef = useRef(cfgScale);
  cfgScaleRef.current = cfgScale;

  // Write current spring state directly to GPU DOM nodes (zero React re-renders per frame!)
  const paintSpringDom = useCallback(() => {
    const card = cardRef.current;
    if (!card) return;

    const s = springRef.current;
    const isHov = hoveredRef.current;
    const isLogoHov = logoHoveredRef.current;
    const scaleMult = cfgScaleRef.current;

    card.style.transform = `perspective(820px) translate3d(0px, ${s.ty.toFixed(
      2
    )}px, 0px) rotateX(${s.rx.toFixed(2)}deg) rotateY(${s.ry.toFixed(
      2
    )}deg) scale3d(${s.scale.toFixed(4)}, ${s.scale.toFixed(4)}, ${s.scale.toFixed(4)})`;
    card.style.setProperty("--gx", `${s.gx.toFixed(1)}%`);
    card.style.setProperty("--gy", `${s.gy.toFixed(1)}%`);

    if (mediaRef.current) {
      mediaRef.current.style.transform = `translate3d(${(-s.ry * 0.42).toFixed(2)}px, ${(
        s.rx * 0.42
      ).toFixed(2)}px, 0) scale(${s.mediaScale.toFixed(4)})`;
    }
    if (glareRef.current) {
      glareRef.current.style.background = `radial-gradient(circle at ${s.gx.toFixed(
        1
      )}% ${s.gy.toFixed(
        1
      )}%, rgba(255,255,255,0.26) 0%, rgba(var(--theme-primary-rgb), 0.16) 28%, transparent 62%)`;
      glareRef.current.style.opacity = isHov ? "1" : "0.14";
    }
    if (floatingLogoRef.current) {
      const tx = s.ry * 0.95;
      const ty = -s.rx * 0.85 + s.logoLift;
      const rz = isLogoHov ? s.ry * 0.16 : s.ry * 0.04;
      const ls = s.logoScale * scaleMult;

      floatingLogoRef.current.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(
        2
      )}px, ${s.logoZ.toFixed(2)}px) rotateZ(${rz.toFixed(2)}deg) scale(${ls.toFixed(3)})`;

      const shX = (-s.ry * 0.85).toFixed(1);
      const shY = (6 + s.rx * 0.65).toFixed(1);
      floatingLogoRef.current.style.filter = isLogoHov
        ? `drop-shadow(${shX}px ${shY}px 15px rgba(0, 0, 0, 0.92)) drop-shadow(0 0 14px rgba(var(--theme-bright-rgb), 0.72))`
        : isHov
          ? `drop-shadow(${shX}px ${shY}px 12px rgba(0, 0, 0, 0.88))`
          : `drop-shadow(0px 5px 10px rgba(0, 0, 0, 0.82))`;
    }
  }, []);

  // Real-time continuous physical spring loop: smooth tracking on hover + soft cushioned bounce on hover-off
  const stepSpring = useCallback(
    (now: number) => {
      rafRef.current = 0;
      const prev = lastFrameTimeRef.current || now;
      lastFrameTimeRef.current = now;
      const rawDt = Math.min(0.036, Math.max(0.001, (now - prev) / 1000));
      const subSteps = rawDt > 0.018 ? 2 : 1;
      const dt = rawDt / subSteps;

      const s = springRef.current;
      const tTilt = targetTiltRef.current;
      const isHov = hoveredRef.current;
      const isLogoHov = logoHoveredRef.current;
      const isPrs = pressedRef.current;

      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      const targetRx = isHov ? tTilt.rx : 0;
      const targetRy = isHov ? tTilt.ry : 0;
      const targetScale = isPrs
        ? 0.975
        : isHov
          ? variant === "tile"
            ? 1.032
            : 1.04
          : 1;
      const targetTy = isPrs ? 1.5 : isHov ? -3.5 : 0;
      const targetMediaScale = isHov ? 1.07 : 1.02;
      const targetLogoScale = isPrs ? 0.94 : isLogoHov ? 1.13 : isHov ? 1.05 : 1;
      const targetLogoZ = isPrs ? 18 : isLogoHov ? 54 : isHov ? 38 : 22;
      const targetLogoLift = isHov ? (isLogoHov ? -5 : -2) : 0;

      // Active hover: silky responsive tracking; Hover-off: velvety underdamped settle bounce (ζ ≈ 0.46)
      const k = prefersReduced ? 360 : isHov ? 275 : 175;
      const c = prefersReduced ? 38 : isHov ? 27 : 12.2;
      const kLogo = prefersReduced ? 360 : isHov ? 250 : 155;
      const cLogo = prefersReduced ? 38 : isHov ? 24 : 11.2;

      for (let i = 0; i < subSteps; i++) {
        s.vrx += ((targetRx - s.rx) * k - s.vrx * c) * dt;
        s.rx += s.vrx * dt;

        s.vry += ((targetRy - s.ry) * k - s.vry * c) * dt;
        s.ry += s.vry * dt;

        s.vScale += ((targetScale - s.scale) * k - s.vScale * c) * dt;
        s.scale += s.vScale * dt;

        s.vTy += ((targetTy - s.ty) * k - s.vTy * c) * dt;
        s.ty += s.vTy * dt;

        s.vMediaScale +=
          ((targetMediaScale - s.mediaScale) * k - s.vMediaScale * c) * dt;
        s.mediaScale += s.vMediaScale * dt;

        s.vLogoScale +=
          ((targetLogoScale - s.logoScale) * kLogo - s.vLogoScale * cLogo) * dt;
        s.logoScale += s.vLogoScale * dt;

        s.vLogoZ += ((targetLogoZ - s.logoZ) * kLogo - s.vLogoZ * cLogo) * dt;
        s.logoZ += s.vLogoZ * dt;

        s.vLogoLift +=
          ((targetLogoLift - s.logoLift) * kLogo - s.vLogoLift * cLogo) * dt;
        s.logoLift += s.vLogoLift * dt;

        const gAlpha = Math.min(1, 14 * dt);
        s.gx += (tTilt.gx - s.gx) * gAlpha;
        s.gy += (tTilt.gy - s.gy) * gAlpha;
      }

      const settled =
        Math.abs(targetRx - s.rx) < 0.02 &&
        Math.abs(s.vrx) < 0.04 &&
        Math.abs(targetRy - s.ry) < 0.02 &&
        Math.abs(s.vry) < 0.04 &&
        Math.abs(targetScale - s.scale) < 0.0004 &&
        Math.abs(s.vScale) < 0.002 &&
        Math.abs(targetTy - s.ty) < 0.02 &&
        Math.abs(s.vTy) < 0.04 &&
        Math.abs(targetMediaScale - s.mediaScale) < 0.0005 &&
        Math.abs(s.vMediaScale) < 0.002 &&
        Math.abs(targetLogoScale - s.logoScale) < 0.0005 &&
        Math.abs(s.vLogoScale) < 0.002 &&
        Math.abs(targetLogoZ - s.logoZ) < 0.04 &&
        Math.abs(s.vLogoZ) < 0.08 &&
        Math.abs(targetLogoLift - s.logoLift) < 0.02 &&
        Math.abs(s.vLogoLift) < 0.04;

      if (settled) {
        s.rx = targetRx;
        s.vrx = 0;
        s.ry = targetRy;
        s.vry = 0;
        s.scale = targetScale;
        s.vScale = 0;
        s.ty = targetTy;
        s.vTy = 0;
        s.mediaScale = targetMediaScale;
        s.vMediaScale = 0;
        s.logoScale = targetLogoScale;
        s.vLogoScale = 0;
        s.logoZ = targetLogoZ;
        s.vLogoZ = 0;
        s.logoLift = targetLogoLift;
        s.vLogoLift = 0;
        s.gx = tTilt.gx;
        s.gy = tTilt.gy;
        paintSpringDom();
        lastFrameTimeRef.current = 0;
        return;
      }

      paintSpringDom();
      rafRef.current = requestAnimationFrame(stepSpring);
    },
    [paintSpringDom, variant]
  );

  const wakeSpring = useCallback(() => {
    if (!rafRef.current) {
      lastFrameTimeRef.current = performance.now();
      rafRef.current = requestAnimationFrame(stepSpring);
    }
  }, [stepSpring]);

  useEffect(() => {
    if (interactive) {
      paintSpringDom();
    } else {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      if (cardRef.current) cardRef.current.style.transform = "";
      if (mediaRef.current) mediaRef.current.style.transform = "";
      if (floatingLogoRef.current) {
        floatingLogoRef.current.style.transform = "";
        floatingLogoRef.current.style.filter = "";
      }
    }
  }, [cfgScale, currentSrc, interactive, paintSpringDom]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!interactive) return;
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      targetTiltRef.current = {
        rx: (0.5 - py) * 2 * maxTilt,
        ry: (px - 0.5) * 2 * maxTilt,
        gx: px * 100,
        gy: py * 100,
      };
      wakeSpring();
    },
    [interactive, maxTilt, wakeSpring]
  );

  const handlePointerEnter = useCallback(() => {
    if (!interactive) return;
    hoveredRef.current = true;
    containerRef.current?.classList.add("hovered");
    wakeSpring();
  }, [interactive, wakeSpring]);

  const handleLogoPointerEnter = useCallback(() => {
    logoHoveredRef.current = true;
    floatingLogoRef.current?.classList.add("logo-hovered");
    if (interactive) wakeSpring();
  }, [interactive, wakeSpring]);

  const handleLogoPointerLeave = useCallback(() => {
    logoHoveredRef.current = false;
    floatingLogoRef.current?.classList.remove("logo-hovered");
    if (interactive) wakeSpring();
  }, [interactive, wakeSpring]);

  const handlePointerLeave = useCallback(() => {
    const wasHovered = hoveredRef.current;
    hoveredRef.current = false;
    logoHoveredRef.current = false;
    pressedRef.current = false;
    containerRef.current?.classList.remove("hovered");
    floatingLogoRef.current?.classList.remove("logo-hovered");
    targetTiltRef.current = { rx: 0, ry: 0, gx: 50, gy: 35 };

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (wasHovered && interactive && !prefersReduced) {
      // Gentle downward release momentum ensures a silky, tactile little cushion bounce even when leaving straight off center
      const s = springRef.current;
      s.vScale -= 0.28;
      s.vTy += 22;
      s.vLogoScale -= 0.36;
      s.vLogoZ -= 80;
    }
    if (interactive) wakeSpring();
  }, [interactive, wakeSpring]);

  const handlePointerDown = useCallback(() => {
    if (!interactive) return;
    pressedRef.current = true;
    wakeSpring();
  }, [interactive, wakeSpring]);

  const handlePointerUp = useCallback(() => {
    if (!pressedRef.current) return;
    pressedRef.current = false;
    wakeSpring();
  }, [wakeSpring]);

  const totalSize = estimate?.gameBytes ?? game.size_bytes;
  const reducibleBytes = estimate
    ? estimate.safeBytes > 0
      ? estimate.safeBytes
      : estimate.totalBytes
    : null;
  const isManualOnly =
    estimate != null && estimate.safeBytes === 0 && estimate.totalBytes > 0;

  const hasMultiPlatformTabs = Boolean(platformTabs && platformTabs.length > 1);

  return (
    <div
      ref={containerRef}
      className={`game-frame-stage game-frame-${variant}${
        isFloatingTitleTile ? " floating-logo-mode" : ""
      }${interactive ? " spring-driven" : ""}`}
      onPointerMove={interactive ? handlePointerMove : undefined}
      onPointerEnter={interactive ? handlePointerEnter : undefined}
      onPointerLeave={interactive ? handlePointerLeave : undefined}
      onPointerDown={interactive ? handlePointerDown : undefined}
      onPointerUp={interactive ? handlePointerUp : undefined}
      onClick={onClickFrame}
      onContextMenu={onContextMenuFrame}
      role={onClickFrame ? "button" : undefined}
      tabIndex={onClickFrame ? 0 : undefined}
      onKeyDown={
        onClickFrame
          ? (e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClickFrame();
              }
            }
          : undefined
      }
      title={
        variant === "hero"
          ? t("hero_tilt_hint")
          : variant === "tile"
            ? t("tile_click_scan", { name: game.name })
            : undefined
      }
    >
      <div ref={cardRef} className="game-frame-card">
        {/* Crisp, thin luminous glow rim */}
        <div className="game-frame-rim" />

        {/* Recessed photo mat aperture */}
        <div className="game-frame-aperture">
          {currentSrc ? (
            <img
              key={currentSrc}
              ref={(node) => {
                mediaRef.current = node;
              }}
              src={currentSrc}
              alt={game.name}
              className="game-frame-img"
              style={{ objectPosition: focalPos }}
              draggable={false}
              loading="lazy"
              decoding="async"
              onLoad={(e) => {
                setFocalPos(computeSmartObjectPosition(e.currentTarget, currentSrc));
              }}
              onError={() => setFallbackIdx((i) => i + 1)}
            />
          ) : (
            <div
              ref={(node) => {
                mediaRef.current = node;
              }}
              className="game-frame-poster"
              style={{
                background: `radial-gradient(circle at ${poster.x}% ${poster.y}%, rgba(var(--theme-primary-rgb), 0.34), rgba(var(--theme-deep-rgb), 0.24) 44%, #090c15 84%)`,
              }}
            >
              <div
                className="game-frame-poster-ring"
                style={{ borderColor: "rgba(var(--theme-secondary-rgb), 0.42)" }}
              />
              {!showFloatingLogo && (
                <div
                  className="game-frame-poster-initials"
                  style={{ color: "var(--theme-light)" }}
                >
                  {poster.initials}
                </div>
              )}
              {variant !== "thumb" && variant !== "tile" && (
                <div className="game-frame-poster-title">{game.name}</div>
              )}
            </div>
          )}

          {/* Museum-glass specular glare */}
          {interactive && (
            <div
              ref={glareRef}
              className="game-frame-glare"
              style={{
                background:
                  "radial-gradient(circle at 50% 35%, rgba(255,255,255,0.26) 0%, rgba(var(--theme-primary-rgb), 0.16) 28%, transparent 62%)",
                opacity: 0.14,
              }}
            />
          )}

          {/* Subtle recessed glass shadow vignette */}
          <div
            className={`game-frame-inner-shadow ${
              variant === "tile"
                ? isFloatingTitleTile
                  ? "tile-scrim floating-logo-scrim"
                  : "tile-scrim"
                : ""
            }`}
          />

          {/* TILED PHOTO OVERLAY: Top-Left = Baby Platform Logo, Left = Game Size, Right = Reducible Size, Bottom = Title */}
          {variant === "tile" && (
            <>
              <div className="tile-top-bar">
                <div className="row" style={{ gap: 5, minWidth: 0 }}>
                  {hasMultiPlatformTabs && platformTabs ? (
                    <div
                      className="tile-platform-tabs"
                      role="tablist"
                      aria-label={t("owned_on_platforms", { n: platformTabs.length })}
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      {platformTabs.map((tab) => {
                        const isActive = tab.gameId === game.id;
                        const meta = getPlatformMeta(tab.platformId);
                        const tipStats = [
                          tab.sizeBytes > 0 ? formatBytes(tab.sizeBytes) : null,
                          tab.reducibleBytes && tab.reducibleBytes > 0
                            ? `-${formatBytes(tab.reducibleBytes)}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ");
                        return (
                          <button
                            key={tab.gameId}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            className={`tile-platform-tab${isActive ? " active" : ""}`}
                            style={
                              isActive
                                ? {
                                    borderColor: meta.badgeBorder,
                                    boxShadow: `0 0 10px ${meta.accent}33`,
                                  }
                                : undefined
                            }
                            title={
                              tipStats
                                ? `${t("switch_platform_tab", { platform: tab.label })} (${tipStats})`
                                : t("switch_platform_tab", { platform: tab.label })
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectPlatformTab?.(tab.gameId);
                            }}
                            onPointerDown={(e) => e.stopPropagation()}
                          >
                            <span
                              className="tile-platform-tab-ico"
                              style={{
                                background:
                                  tab.platformId === "custom" && tab.customIconUri
                                    ? "rgba(8, 12, 22, 0.9)"
                                    : meta.badgeBg,
                                color: meta.badgeFg,
                              }}
                            >
                              {tab.platformId === "custom" && tab.customIconUri ? (
                                <img
                                  src={tab.customIconUri}
                                  alt={tab.label}
                                  className="platform-custom-img"
                                  draggable={false}
                                />
                              ) : (
                                <PlatformSvg
                                  platform={
                                    tab.platformId === "custom" ? "pc" : tab.platformId
                                  }
                                  size={10}
                                />
                              )}
                            </span>
                            {isActive && (
                              <span className="tile-platform-tab-label">
                                {tab.shortLabel}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    platformId && (
                      <PlatformLogoBadge
                        platform={platformId}
                        customIconUri={customPlatformIcon}
                        size={13}
                        title={t("right_click_icon_tip", {
                          platform: getPlatformLabel(platformId),
                        })}
                      />
                    )
                  )}
                  {game.matched_profile && !hasMultiPlatformTabs && (
                    <span className="tile-mini-tag curated" title={t("profile_badge")}>
                      <Sparkles size={10} />
                      <span>{t("profile_badge")}</span>
                    </span>
                  )}
                  {game.anti_cheat && (
                    <span
                      className="tile-mini-tag anticheat"
                      title={t("anticheat_detected_title", { ac: game.anti_cheat })}
                    >
                      <ShieldAlert size={10} />
                    </span>
                  )}
                </div>

                <div className="tile-hover-tools">
                  {onLaunchGame && (
                    <button
                      className="game-frame-chip-btn play-chip"
                      title={t("launch_game")}
                      onClick={(e) => {
                        e.stopPropagation();
                        onLaunchGame();
                      }}
                    >
                      <Play size={11} fill="currentColor" />
                    </button>
                  )}
                  {onChangeArtwork && (
                    <button
                      className="game-frame-chip-btn"
                      title={t("change_cover_tip")}
                      onClick={(e) => {
                        e.stopPropagation();
                        onChangeArtwork();
                      }}
                    >
                      <ImagePlus size={12} />
                    </button>
                  )}
                  {game.source === "custom" && onRemoveCustom && (
                    <button
                      className="game-frame-chip-btn danger"
                      title={t("remove_from_list_tip")}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveCustom();
                      }}
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
              </div>

              <div className="tile-side-metrics">
                <div className="tile-metric-pill tile-metric-left" title={t("game_size_col")}>
                  <span className="tile-metric-label">{t("tile_size")}</span>
                  <span className="tile-metric-val num">
                    {totalSize > 0 ? formatBytes(totalSize) : "—"}
                  </span>
                </div>

                <div
                  className={`tile-metric-pill tile-metric-right ${
                    reducibleBytes && reducibleBytes > 0
                      ? isManualOnly
                        ? "manual"
                        : "savings"
                      : "clean"
                  }`}
                  title={
                    estimate?.scanning
                      ? t("scanning_short")
                      : reducibleBytes && reducibleBytes > 0
                        ? t("can_reduce_col")
                        : t("tile_clean")
                  }
                >
                  <span className="tile-metric-label">{t("tile_reduce")}</span>
                  <span className="tile-metric-val num">
                    {estimate?.scanning || reducibleBytes === null
                      ? "…"
                      : reducibleBytes > 0
                        ? `-${formatBytes(reducibleBytes)}`
                        : t("tile_clean")}
                  </span>
                </div>
              </div>

              {!isFloatingTitleTile && (
                <div className="tile-bottom-title">
                  <div className="tile-title-text">{game.name}</div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Separated Interactive 3D Floating Game Title / Logo Layer (Bottom-Middle, True 3D Z-Depth) */}
        {showFloatingLogo && (
          <div
            ref={floatingLogoRef}
            className="tile-floating-logo-layer"
            style={{
              bottom: cfgBottom,
              transform: `translate3d(0px, 0px, 22px) scale(${cfgScale})`,
            }}
          >
            <div
              className="tile-floating-logo-hit"
              onPointerEnter={handleLogoPointerEnter}
              onPointerLeave={handleLogoPointerLeave}
              title={t("tile_click_scan", { name: cfgText })}
            >
              {currentLogoSrc && (
                <img
                  ref={logoImgRef}
                  key={currentLogoSrc}
                  src={currentLogoSrc}
                  alt={cfgText}
                  className={`tile-floating-logo-img${logoDarkInk ? " dark-ink-logo" : ""}`}
                  style={
                    logoImgReady
                      ? undefined
                      : {
                          position: "absolute",
                          width: 1,
                          height: 1,
                          opacity: 0,
                          pointerEvents: "none",
                        }
                  }
                  draggable={false}
                  decoding="async"
                  onLoad={(e) => {
                    const meta = inspectFloatingLogoImg(e.currentTarget, currentLogoSrc);
                    if (meta.valid) {
                      setLoadedLogoState({
                        src: currentLogoSrc,
                        darkInk: meta.darkInk,
                      });
                    } else {
                      setLogoFallbackIdx((i) => i + 1);
                    }
                  }}
                  onError={() => {
                    setLogoFallbackIdx((i) => i + 1);
                  }}
                />
              )}
              {(!currentLogoSrc || !logoImgReady) && (
                <span
                  className={`tile-floating-title-text style-${cfgStyle}`}
                  style={{ ["--float-title-color" as string]: cfgColor }}
                >
                  {cfgText}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Floating 3D Hover Indicator on Hero frame */}
        {variant === "hero" && (
          <div className="game-frame-overlay-actions">
            <span className="game-frame-chip-btn" aria-hidden="true">
              <Maximize2 size={11} />
            </span>
          </div>
        )}
      </div>
    </div>
  );
});

export function GameFrameShowcaseModal({
  game,
  localArtwork,
  onClose,
  onChangeArtwork,
  onEditDetails,
}: {
  game: GameInfo;
  localArtwork: string | null | undefined;
  onClose: () => void;
  onChangeArtwork: () => void;
  onEditDetails?: () => void;
}) {
  const { t } = useI18n();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="frame-showcase-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <GameFrame3D
          game={game}
          localArtwork={localArtwork}
          variant="showcase"
        />

        <div className="frame-showcase-meta">
          <div style={{ fontWeight: 700, fontSize: 16 }}>{game.name}</div>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {t("showcase_hint")}
          </div>
          <div className="row" style={{ marginTop: 6, flexWrap: "wrap", justifyContent: "center" }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                onClose();
                onChangeArtwork();
              }}
            >
              <ImagePlus size={13} />
              <span>{t("edit_cover")}</span>
            </button>
            {onEditDetails && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  onClose();
                  onEditDetails();
                }}
              >
                <Pencil size={13} />
                <span>{t("edit_details_btn")}</span>
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              <X size={13} />
              <span>{t("close")}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
