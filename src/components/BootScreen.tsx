import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../utils/i18n";
import { type BootPalette, getThemePalette } from "../utils/themes";
import { AsoRiveLogo } from "./AsoRiveLogo";

interface BootScreenProps {
  isReady: boolean;
  discoveredGamesCount: number;
  bootGemColor?: string;
  iconColor?: string;
  onComplete: () => void;
}

interface Shard {
  pts: [number, number][];
  cx: number;
  cy: number;
  vx: number;
  vy: number;
  rotSpeed: number;
  shade: string;
  stroke: string;
}

interface Ember {
  sx: number;
  sy: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  orbitAngle: number;
  orbitRadius: number;
  prevX: number;
  prevY: number;
}

interface FloatingTag {
  label: string;
  saved: string;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

const FLOATING_TAGS: FloatingTag[] = [
  { label: "FR.PSARC", saved: "-4.2 GB", x: -116, y: -56, dx: -46, dy: -26 },
  { label: "LOGO.BK2", saved: "-240 MB", x: 112, y: -48, dx: 48, dy: -22 },
  { label: "BONUS.MP4", saved: "-6.1 GB", x: -108, y: 58, dx: -42, dy: 28 },
  { label: "REDIST", saved: "-920 MB", x: 108, y: 54, dx: 44, dy: 24 },
];

const STAGE_MESSAGES = [
  "Measuring disk weight…",
  "Cleaving bloat signatures…",
  "Indexing game libraries…",
  "Carving breathing room…",
];

function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function createCrystalShards(bp: BootPalette): Shard[] {
  const rOuter = 66;
  const rMid = 34;
  const ringOuter: [number, number][] = [];
  const ringMid: [number, number][] = [];

  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 6;
    ringOuter.push([Math.cos(a) * rOuter, Math.sin(a) * rOuter]);
    ringMid.push([Math.cos(a + 0.14) * rMid, Math.sin(a + 0.14) * rMid]);
  }

  const shards: Shard[] = [];
  const pushTri = (
    p1: [number, number],
    p2: [number, number],
    p3: [number, number],
    idx: number
  ) => {
    const cx = (p1[0] + p2[0] + p3[0]) / 3;
    const cy = (p1[1] + p2[1] + p3[1]) / 3;
    const side = cx * -0.56 + cy * -0.83 >= 0 ? -1 : 1;
    const len = Math.hypot(cx, cy) || 1;
    const radialBoost = 76 + (idx % 4) * 26;
    const slashKick = side * 46;
    shards.push({
      pts: [p1, p2, p3],
      cx,
      cy,
      vx: (cx / len) * radialBoost + -0.56 * slashKick,
      vy: (cy / len) * radialBoost + -0.83 * slashKick,
      rotSpeed: (idx % 2 === 0 ? 1 : -1) * (1.1 + (idx % 5) * 0.36),
      shade: bp.shardShades[idx % bp.shardShades.length],
      stroke: idx % 2 === 0 ? bp.strokeBright : bp.strokeSoft,
    });
  };

  for (let i = 0; i < 6; i++) {
    const next = (i + 1) % 6;
    pushTri([0, 0], ringMid[i], ringMid[next], i);
    pushTri(ringMid[i], ringOuter[i], ringOuter[next], i + 6);
    pushTri(ringMid[i], ringOuter[next], ringMid[next], i + 12);
  }
  return shards;
}

function createEmbers(count: number, bp: BootPalette): Ember[] {
  const embers: Ember[] = [];
  for (let i = 0; i < count; i++) {
    const t = (i / count) * 2 - 1;
    const sx = t * 90;
    const sy = -t * 60;
    const angle = (i * 2.39996) % (Math.PI * 2);
    const burst = 58 + ((i * 37) % 102);
    embers.push({
      sx,
      sy,
      vx: Math.cos(angle) * burst,
      vy: Math.sin(angle) * burst,
      size: 1.35 + (i % 4) * 0.7,
      color: bp.embers[i % bp.embers.length],
      orbitAngle: angle,
      orbitRadius: 34 + (i % 5) * 11,
      prevX: sx,
      prevY: sy,
    });
  }
  return embers;
}

export function BootScreen({
  isReady,
  discoveredGamesCount,
  bootGemColor = "amethyst",
  iconColor = "amethyst",
  onComplete,
}: BootScreenProps) {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const barFillRef = useRef<HTMLDivElement | null>(null);
  const pctRef = useRef<HTMLSpanElement | null>(null);
  const tagRefs = useRef<(HTMLDivElement | null)[]>([]);

  const bootTheme = useMemo(() => getThemePalette(bootGemColor), [bootGemColor]);
  const bootThemeRef = useRef(bootTheme);
  bootThemeRef.current = bootTheme;

  // Only flip React state on discrete phase milestones (zero per-frame React re-renders!)
  const [phase, setPhase] = useState({
    slashed: false,
    emblemVisible: false,
    stageIdx: 0,
    isDone: false,
  });
  const [exiting, setExiting] = useState(false);

  const readyRef = useRef(isReady);
  const completedRef = useRef(false);

  useEffect(() => {
    readyRef.current = isReady;
  }, [isReady]);

  const triggerExit = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    if (barFillRef.current) barFillRef.current.style.transform = "scaleX(1)";
    if (pctRef.current) pctRef.current.textContent = "100%";
    setExiting(true);
    window.setTimeout(onComplete, 480);
  };

  useEffect(() => {
    const bp = bootThemeRef.current.boot;
    const shards = createCrystalShards(bp);
    const embers = createEmbers(56, bp);
    const totalMs = 2200;
    const start = performance.now();
    let rafId = 0;

    let lastSlashed = false;
    let lastEmblem = false;
    let lastStage = 0;
    let lastDone = false;

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d", { alpha: true }) ?? null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = 400;
    const H = 290;
    if (canvas) {
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
    }

    const drawShardPoly = (
      c: CanvasRenderingContext2D,
      s: Shard,
      eased: number,
      alpha: number
    ) => {
      c.save();
      const tx = s.vx * eased;
      const ty = s.vy * eased;
      const rot = s.rotSpeed * eased;
      const sc = 1 - eased * 0.42;
      c.translate(s.cx + tx, s.cy + ty);
      c.rotate(rot);
      c.scale(sc, sc);
      c.translate(-s.cx, -s.cy);

      c.beginPath();
      c.moveTo(s.pts[0][0], s.pts[0][1]);
      c.lineTo(s.pts[1][0], s.pts[1][1]);
      c.lineTo(s.pts[2][0], s.pts[2][1]);
      c.closePath();

      c.globalAlpha = alpha;
      c.fillStyle = s.shade;
      c.fill();
      c.lineWidth = 1;
      c.strokeStyle = s.stroke;
      c.stroke();
      c.restore();
    };

    const drawFrame = (p: number) => {
      if (!ctx) return;
      const curBp = bootThemeRef.current.boot;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, W, H);
      const midX = W / 2;
      const midY = H / 2;

      // Ambient central gem glow
      const haloR = p < 0.35 ? 82 + p * 42 : 100 + Math.sin(p * Math.PI) * 38;
      const halo = ctx.createRadialGradient(midX, midY, 8, midX, midY, haloR);
      halo.addColorStop(0, p > 0.33 && p < 0.52 ? curBp.haloFlash : curBp.haloCore);
      halo.addColorStop(0.55, curBp.haloMid);
      halo.addColorStop(1, curBp.haloFade);
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, W, H);

      // Phase 1 & 3: Crystal -> Smooth Shattering Shards with subtle directional motion-blur echoes
      if (p < 0.8) {
        const shatterT = Math.max(0, (p - 0.35) / 0.45);
        const eased = easeOutQuart(Math.min(1, shatterT));
        const alpha =
          shatterT <= 0
            ? easeOutQuart(Math.min(1, p / 0.16))
            : Math.max(0, 1 - Math.pow(shatterT, 1.35) * 1.08);

        // Smooth organic pre-slash resonance
        const tension = p > 0.18 && p < 0.35 ? ((p - 0.18) / 0.17) * 1.9 : 0;
        const jx = tension ? Math.sin(p * 240) * tension : 0;
        const jy = tension ? Math.cos(p * 205) * tension : 0;

        ctx.save();
        ctx.translate(midX + jx, midY + jy);

        // Velocity-scaled sub-frame motion blur echoes right behind flying shards
        const velocity = shatterT > 0 && shatterT < 0.72 ? Math.pow(1 - shatterT, 2.2) : 0;
        if (velocity > 0.04) {
          const lag1 = easeOutQuart(Math.max(0, shatterT - 0.045));
          const lag2 = easeOutQuart(Math.max(0, shatterT - 0.09));
          ctx.save();
          ctx.filter = "blur(1.4px)";
          for (const s of shards) {
            drawShardPoly(ctx, s, lag2, alpha * 0.14 * velocity);
            drawShardPoly(ctx, s, lag1, alpha * 0.26 * velocity);
          }
          ctx.restore();
        }

        // Main sharp crystal facets
        for (const s of shards) {
          drawShardPoly(ctx, s, eased, alpha);
        }

        // Pre-slash glowing fracture seam charging up
        if (p > 0.15 && p < 0.37) {
          const charge = easeInOutCubic(Math.min(1, (p - 0.15) / 0.19));
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(-72 * charge, 48 * charge);
          ctx.lineTo(72 * charge, -48 * charge);
          ctx.strokeStyle = `rgba(${curBp.seamStrokeRgb}, ${charge * 0.92})`;
          ctx.lineWidth = 1.4 + charge * 1.6;
          ctx.shadowColor = curBp.seamShadow;
          ctx.shadowBlur = 16;
          ctx.stroke();
          ctx.restore();
        }

        ctx.restore();
      }

      // Phase 2: GEM BLADE SLASH with soft motion-blurred plasma trail
      if (p >= 0.3 && p <= 0.54) {
        const slashT = (p - 0.3) / 0.24;
        const head = easeOutQuart(Math.min(1, slashT * 1.85));
        const tail = easeInOutCubic(Math.max(0, (slashT - 0.2) / 0.8));
        const sx0 = midX - 165 + 330 * tail;
        const sy0 = midY + 110 - 220 * tail;
        const sx1 = midX - 165 + 330 * head;
        const sy1 = midY + 110 - 220 * head;
        const bladeAlpha = Math.max(0, 1 - Math.max(0, (slashT - 0.42) / 0.58));

        ctx.save();
        ctx.filter = "blur(3.2px)";
        const softGrad = ctx.createLinearGradient(sx0, sy0, sx1, sy1);
        softGrad.addColorStop(0, curBp.slashSoftZero);
        softGrad.addColorStop(0.5, `rgba(${curBp.slashSoftMidRgb}, ${bladeAlpha * 0.72})`);
        softGrad.addColorStop(1, `rgba(${curBp.slashSoftTipRgb}, ${bladeAlpha * 0.9})`);
        ctx.beginPath();
        ctx.moveTo(sx0, sy0);
        ctx.lineTo(sx1, sy1);
        ctx.strokeStyle = softGrad;
        ctx.lineWidth = 11 * bladeAlpha + 2;
        ctx.lineCap = "round";
        ctx.stroke();
        ctx.restore();

        ctx.save();
        const coreGrad = ctx.createLinearGradient(sx0, sy0, sx1, sy1);
        coreGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
        coreGrad.addColorStop(0.65, `rgba(${curBp.slashCoreMidRgb}, ${bladeAlpha * 0.92})`);
        coreGrad.addColorStop(1, `rgba(255, 255, 255, ${bladeAlpha})`);
        ctx.beginPath();
        ctx.moveTo(sx0, sy0);
        ctx.lineTo(sx1, sy1);
        ctx.strokeStyle = coreGrad;
        ctx.lineWidth = 2.4;
        ctx.lineCap = "round";
        ctx.shadowColor = curBp.slashShadow;
        ctx.shadowBlur = 14;
        ctx.stroke();
        ctx.restore();
      }

      // Phase 3 -> 4: Velocity-streaked Gem Embers
      if (p >= 0.33) {
        const emberT = Math.min(1, (p - 0.33) / 0.58);
        ctx.save();
        ctx.translate(midX, midY);
        ctx.lineCap = "round";

        for (const e of embers) {
          let ex: number;
          let ey: number;
          let ea: number;

          if (emberT < 0.46) {
            const bt = emberT / 0.46;
            const eOut = easeOutQuart(bt);
            ex = e.sx + e.vx * eOut;
            ey = e.sy + e.vy * eOut;
            ea = Math.min(1, bt * 3.5);
          } else {
            const ct = (emberT - 0.46) / 0.54;
            const eSmooth = easeInOutCubic(ct);
            const startX = e.sx + e.vx;
            const startY = e.sy + e.vy;
            const targetAngle = e.orbitAngle + ct * 2.2;
            const targetR = e.orbitRadius * (1 - eSmooth * 0.42);
            const tx = Math.cos(targetAngle) * targetR;
            const ty = Math.sin(targetAngle) * targetR;
            ex = startX + (tx - startX) * eSmooth;
            ey = startY + (ty - startY) * eSmooth;
            ea = Math.max(0, 1 - Math.max(0, (ct - 0.58) / 0.42));
          }

          const dx = ex - e.prevX;
          const dy = ey - e.prevY;
          const tailX = ex - dx * 2.2;
          const tailY = ey - dy * 2.2;

          ctx.globalAlpha = ea * 0.88;
          ctx.strokeStyle = e.color;
          ctx.lineWidth = e.size * 1.3;
          ctx.shadowColor = e.color;
          ctx.shadowBlur = 7;
          ctx.beginPath();
          ctx.moveTo(tailX, tailY);
          ctx.lineTo(ex, ey);
          ctx.stroke();

          e.prevX = ex;
          e.prevY = ey;
        }
        ctx.restore();
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      if (completedRef.current) return;
      const elapsed = now - start;
      const rawT = Math.min(1, elapsed / totalMs);
      let p = rawT;
      if (!readyRef.current && p > 0.93) {
        p = 0.93;
      }

      if (barFillRef.current) {
        barFillRef.current.style.transform = `scaleX(${p.toFixed(4)})`;
      }
      if (pctRef.current) {
        pctRef.current.textContent = `${Math.round(p * 100)}%`;
      }

      const slashedNow = p >= 0.35;
      const emblemNow = p >= 0.65;
      const stageNow = Math.min(
        STAGE_MESSAGES.length - 1,
        Math.floor(p * STAGE_MESSAGES.length)
      );
      const doneNow = p >= 0.99 && readyRef.current;

      for (let i = 0; i < FLOATING_TAGS.length; i++) {
        const el = tagRefs.current[i];
        if (!el) continue;
        const tag = FLOATING_TAGS[i];
        if (!slashedNow) {
          const fadeIn = Math.min(1, p / 0.14);
          el.style.opacity = String((fadeIn * 0.86).toFixed(3));
          el.style.transform = `translate3d(calc(-50% + ${tag.x}px), calc(-50% + ${tag.y}px), 0)`;
          el.style.filter = "blur(0px)";
        } else {
          const dt = Math.min(1, (p - 0.35) / 0.44);
          const eOut = easeOutQuart(dt);
          const x = tag.x + tag.dx * eOut;
          const y = tag.y + tag.dy * eOut;
          const blurPx = (1 - dt) * 1.8 + dt * 2.2;
          el.style.opacity = String(Math.max(0, (1 - dt * 1.15) * 0.9).toFixed(3));
          el.style.transform = `translate3d(calc(-50% + ${x.toFixed(1)}px), calc(-50% + ${y.toFixed(1)}px), 0) scale(${(1 - eOut * 0.16).toFixed(3)})`;
          el.style.filter = `blur(${blurPx.toFixed(2)}px)`;
        }
      }

      if (
        slashedNow !== lastSlashed ||
        emblemNow !== lastEmblem ||
        stageNow !== lastStage ||
        doneNow !== lastDone
      ) {
        lastSlashed = slashedNow;
        lastEmblem = emblemNow;
        lastStage = stageNow;
        lastDone = doneNow;
        setPhase({
          slashed: slashedNow,
          emblemVisible: emblemNow,
          stageIdx: stageNow,
          isDone: doneNow,
        });
      }

      drawFrame(p);

      if (rawT < 1 || !readyRef.current) {
        rafId = requestAnimationFrame(tick);
      } else {
        window.setTimeout(triggerExit, 320);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [bootGemColor]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === " " || e.key === "Enter") {
        triggerExit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const stageMessages = [
    t("boot_m0"),
    t("boot_m1"),
    t("boot_m2"),
    t("boot_m3"),
  ];

  const statusText = phase.isDone
    ? discoveredGamesCount > 0
      ? discoveredGamesCount === 1
        ? t("boot_ready_one")
        : t("boot_ready_games", { n: discoveredGamesCount })
      : t("boot_ready_default")
    : stageMessages[phase.stageIdx] ?? STAGE_MESSAGES[phase.stageIdx];

  const bootVars = {
    "--boot-bg-center": bootTheme.boot.bgCenter,
    "--boot-glow-a": bootTheme.boot.glowA,
    "--boot-glow-b": bootTheme.boot.glowB,
    "--boot-primary": bootTheme.primary,
    "--boot-primary-rgb": bootTheme.primaryRgb,
    "--boot-bright": bootTheme.bright,
    "--boot-bright-rgb": bootTheme.brightRgb,
    "--boot-secondary": bootTheme.secondary,
    "--boot-secondary-rgb": bootTheme.secondaryRgb,
    "--boot-deep": bootTheme.deep,
    "--boot-light": bootTheme.light,
  } as CSSProperties;

  return (
    <div
      className={`boot-overlay boot-purple ${exiting ? "exiting" : ""}`}
      style={bootVars}
      onClick={triggerExit}
      role="status"
      aria-label="Loading AsoRive"
    >
      <div className="boot-glow boot-glow-purple-a" />
      <div className="boot-glow boot-glow-purple-b" />

      <div className="boot-stage" onClick={(e) => e.stopPropagation()}>
        <div className="boot-fracture-stage">
          <canvas ref={canvasRef} className="boot-canvas" />

          {FLOATING_TAGS.map((tag, idx) => (
            <div
              key={tag.label}
              ref={(el) => {
                tagRefs.current[idx] = el;
              }}
              className={`boot-shard-tag ${phase.slashed ? "cleaved" : ""}`}
              style={{ opacity: 0 }}
            >
              {phase.slashed ? tag.saved : tag.label}
            </div>
          ))}

          <div
            className={`boot-forged-crest ${phase.emblemVisible ? "visible" : ""} ${
              phase.isDone ? "done" : ""
            }`}
          >
            <div className="boot-crest-halo" />
            <div className="boot-crest-badge">
              <AsoRiveLogo size={58} colorId={iconColor} />
            </div>
            {phase.emblemVisible && <div className="boot-crest-ring-pulse" />}
          </div>
        </div>

        <div className={`boot-copy ${phase.emblemVisible ? "lit" : ""}`}>
          <div className="boot-wordmark boot-wordmark-purple">
            Aso<span>Rive</span>
          </div>
        </div>

        <div className="boot-progress-block">
          <div className="boot-bar-track">
            <div
              ref={barFillRef}
              className="boot-bar-fill boot-bar-fill-purple boot-bar-gpu"
            />
          </div>
          <div className="boot-status-row">
            <span>{statusText}</span>
            <span ref={pctRef} className="mono">
              0%
            </span>
          </div>
        </div>
      </div>

      <button className="boot-skip-hint" onClick={triggerExit}>
        {t("boot_skip")}
      </button>
    </div>
  );
}
