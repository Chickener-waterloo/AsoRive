import { Check } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { UsageLevel } from "../types";
import { getTranslatedUsageMode, useI18n } from "../utils/i18n";
import { getThemePalette } from "../utils/themes";
import { getUsageMode, USAGE_MODES } from "../utils/usageModes";

interface ControlLevelSliderProps {
  value: UsageLevel;
  onChange: (level: UsageLevel) => void;
  appColor?: string;
  compact?: boolean;
}

const CHECKLIST_BY_LEVEL: Record<UsageLevel, string[]> = {
  0: [
    "1-click “Fix All Games” button right in your Library",
    "Auto-picks only verified safe languages, boot logos & junk",
    "Always backs up trimmed files to Safe Quarantine for 1-click undo",
    "Hides technical file lists & extra knobs for a clean screen",
  ],
  1: [
    "Toggle whole Categories & Languages on or off per game",
    "Keeps the 1-click “Fix All Games” shortcut for fast cleanups",
    "Handles all individual files safely inside Quarantine",
    "Optional peek into individual files whenever you want",
  ],
  2: [
    "Opens straight into the full searchable individual file list",
    "Pick Safe Quarantine, Recycle Bin, or Permanent Delete",
    "Toggle placeholder video stubs to prevent crashes in picky games",
    "Unlocks the Curated Game Profiles tab for custom rules",
  ],
  3: [
    "Unlocks Large Videos (Manual) tab to spot giant video files",
    "Global Protected Keywords so matching paths are never touched",
    "Custom Large-Video MB threshold & Auto-select Caution toggle",
    "Full visual & telemetry controls (3D frames, rule badges, scan speed)",
  ],
};

function ThemeStickman({
  level,
  appColor = "amethyst",
}: {
  level: UsageLevel;
  appColor?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const gradId = `smGrad_${uid}`;
  const glowId = `smGlow_${uid}`;
  const theme = getThemePalette(appColor);
  const headFill = `rgba(${theme.deepRgb}, 0.3)`;
  const headFillStrong = `rgba(${theme.deepRgb}, 0.42)`;

  return (
    <div className="stickman-stage">
      <svg
        width="124"
        height="104"
        viewBox="0 0 124 104"
        fill="none"
        className="stickman-svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id={gradId}
            x1="28"
            y1="8"
            x2="96"
            y2="96"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor={theme.light} />
            <stop offset="48%" stopColor={theme.secondary} />
            <stop offset="100%" stopColor={theme.primary} />
          </linearGradient>
          <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2.4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <ellipse
          cx="62"
          cy="96"
          rx="28"
          ry="4.5"
          fill={`rgba(${theme.primaryRgb}, 0.24)`}
        />

        {/* LEVEL 0: Confused stickman */}
        <g
          className={`sm-pose ${level === 0 ? "active" : ""}`}
          filter={`url(#${glowId})`}
          stroke={`url(#${gradId})`}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <text
            x="26"
            y="26"
            fill={theme.bright}
            stroke="none"
            fontSize="16"
            fontWeight="800"
            className="sm-float-a"
          >
            ?
          </text>
          <text
            x="89"
            y="22"
            fill={theme.secondary}
            stroke="none"
            fontSize="13"
            fontWeight="800"
            className="sm-float-b"
          >
            ?
          </text>

          <g transform="rotate(-7 62 28)">
            <circle
              cx="62"
              cy="26"
              r="14"
              strokeWidth="3.2"
              fill={headFill}
            />
            <path d="M54 20 L60 22" strokeWidth="2" />
            <path d="M65 18 Q68 16 71 19" strokeWidth="2" />
            <circle cx="57" cy="25" r="1.5" fill={theme.light} stroke="none" />
            <circle cx="68" cy="25" r="2" fill={theme.light} stroke="none" />
            <path d="M56 32 Q59 29.5 62 32 Q65 34.5 68 31.5" strokeWidth="2.1" />
          </g>

          <path d="M62 40 L62 69" strokeWidth="3.4" />
          <path d="M62 49 L44 57 L35 48" strokeWidth="3.2" />
          <path d="M62 48 L80 42 L74 22" strokeWidth="3.2" />
          <path d="M62 69 L49 92" strokeWidth="3.4" />
          <path d="M62 69 L75 92" strokeWidth="3.4" />
        </g>

        {/* LEVEL 1: Half-confused Left / Half-happy Thumbs-Up Right */}
        <g
          className={`sm-pose ${level === 1 ? "active" : ""}`}
          filter={`url(#${glowId})`}
          stroke={`url(#${gradId})`}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <line
            x1="62"
            y1="8"
            x2="62"
            y2="90"
            stroke={`rgba(${theme.secondaryRgb}, 0.28)`}
            strokeWidth="1.2"
            strokeDasharray="3 3"
          />
          <text
            x="25"
            y="26"
            fill={theme.secondary}
            stroke="none"
            fontSize="16"
            fontWeight="800"
            className="sm-float-a"
          >
            ?
          </text>
          <path
            d="M95 16 L97 21 L102 23 L97 25 L95 30 L93 25 L88 23 L93 21 Z"
            fill={theme.bright}
            stroke="none"
            className="sm-float-b"
          />

          <circle
            cx="62"
            cy="26"
            r="14"
            strokeWidth="3.2"
            fill={headFill}
          />
          {/* Left half: confused */}
          <path d="M52 20 L59 22" strokeWidth="2" />
          <circle cx="56" cy="25.5" r="1.6" fill={theme.light} stroke="none" />
          <path d="M55 32.5 Q58.5 30 62 32.2" strokeWidth="2" />
          {/* Right half: happy */}
          <path d="M66 25 Q68.5 21.5 71 25" strokeWidth="2.1" stroke={theme.light} />
          <path d="M62 32.2 Q67.5 35 71 29.5" strokeWidth="2.2" stroke={theme.light} />

          <path d="M62 40 L62 69" strokeWidth="3.4" />
          <path d="M62 49 L44 58 L35 49" strokeWidth="3.2" />
          <path d="M62 49 L81 49 L88 38" strokeWidth="3.2" stroke={theme.light} />
          <circle
            cx="89.5"
            cy="37.5"
            r="3.2"
            fill={theme.secondary}
            stroke={theme.light}
            strokeWidth="1.6"
          />
          <path d="M89.5 34 L89.5 27.5" strokeWidth="3" stroke="#ffffff" />

          <path d="M62 69 L50 92" strokeWidth="3.4" />
          <path d="M62 69 L75 92" strokeWidth="3.4" />
        </g>

        {/* LEVEL 2: Confident tinkerer adjusting a slider */}
        <g
          className={`sm-pose ${level === 2 ? "active" : ""}`}
          filter={`url(#${glowId})`}
          stroke={`url(#${gradId})`}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <line
            x1="84"
            y1="36"
            x2="108"
            y2="36"
            stroke={`rgba(${theme.secondaryRgb}, 0.48)`}
            strokeWidth="2.5"
          />
          <circle
            cx="98"
            cy="36"
            r="4"
            fill={theme.bright}
            stroke="#ffffff"
            strokeWidth="1.4"
          />
          <line
            x1="84"
            y1="47"
            x2="108"
            y2="47"
            stroke={`rgba(${theme.secondaryRgb}, 0.48)`}
            strokeWidth="2.5"
          />
          <circle
            cx="91"
            cy="47"
            r="3.5"
            fill={theme.primary}
            stroke={theme.light}
            strokeWidth="1.3"
          />

          <circle
            cx="56"
            cy="26"
            r="14"
            strokeWidth="3.2"
            fill={headFill}
          />
          <circle cx="51.5" cy="24.5" r="1.8" fill="#ffffff" stroke="none" />
          <circle cx="61" cy="24.5" r="1.8" fill="#ffffff" stroke="none" />
          <path d="M50.5 31 Q56 36 62 31" strokeWidth="2.2" stroke={theme.light} />

          <path d="M56 40 L56 69" strokeWidth="3.4" />
          <path d="M56 48 L41 55 L49 64" strokeWidth="3.2" />
          <path d="M56 48 L74 44 L85 37" strokeWidth="3.2" stroke={theme.light} />
          <path d="M56 69 L44 92" strokeWidth="3.4" />
          <path d="M56 69 L69 92" strokeWidth="3.4" />
        </g>

        {/* LEVEL 3: Full power-user stickman */}
        <g
          className={`sm-pose ${level === 3 ? "active" : ""}`}
          filter={`url(#${glowId})`}
          stroke={`url(#${gradId})`}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path
            d="M24 22 L26 27 L31 29 L26 31 L24 36 L22 31 L17 29 L22 27 Z"
            fill={theme.bright}
            stroke="none"
            className="sm-float-a"
          />
          <path
            d="M100 18 L102 23 L107 25 L102 27 L100 32 L98 27 L93 25 L98 23 Z"
            fill={theme.secondary}
            stroke="none"
            className="sm-float-b"
          />
          <polygon
            points="62,2 67,7 62,12 57,7"
            fill={theme.bright}
            stroke="#ffffff"
            strokeWidth="1"
            className="sm-float-a"
          />

          <circle
            cx="62"
            cy="29"
            r="14"
            strokeWidth="3.2"
            fill={headFillStrong}
          />
          <rect
            x="51"
            y="22.5"
            width="22"
            height="6.5"
            rx="3.2"
            fill={theme.primary}
            stroke="#ffffff"
            strokeWidth="1.6"
          />
          <path d="M55 34.5 Q62 40.5 69 34.5" strokeWidth="2.4" stroke="#ffffff" />

          <path d="M62 43 L62 71" strokeWidth="3.5" />
          <path d="M62 51 L41 44 L31 29" strokeWidth="3.3" stroke={theme.light} />
          <path d="M62 51 L83 44 L93 29" strokeWidth="3.3" stroke={theme.light} />
          <path d="M62 71 L47 93" strokeWidth="3.5" />
          <path d="M62 71 L77 93" strokeWidth="3.5" />
        </g>
      </svg>
    </div>
  );
}

export function ControlLevelSlider({
  value,
  onChange,
  appColor = "amethyst",
  compact = false,
}: ControlLevelSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLDivElement | null>(null);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const trackWidthRef = useRef<number>(0);

  const posRef = useRef<number>(value);
  const velRef = useRef<number>(0);
  const targetRef = useRef<number>(value);
  const draggingRef = useRef<boolean>(false);
  const rafRef = useRef<number>(0);
  const lastCommittedRef = useRef<UsageLevel>(value);

  const [displayLevel, setDisplayLevel] = useState<UsageLevel>(value);
  const [pulseStop, setPulseStop] = useState<number | null>(null);

  const applyVisuals = useCallback((pos: number, vel: number) => {
    const trackEl = trackRef.current;
    const width = trackWidthRef.current || trackEl?.clientWidth || 0;

    // Allow a subtle elastic rubber-band past the 0 and 3 ends so every stop bounces equally cleanly
    const thumbPos = Math.max(-0.14, Math.min(3.14, pos));
    const fillPct = Math.max(0, Math.min(1, pos / 3));
    const xPx = (thumbPos / 3) * width;
    const speed = Math.min(1, Math.abs(vel) / 14);

    if (fillRef.current) {
      fillRef.current.style.transform = `scaleX(${fillPct.toFixed(4)})`;
    }
    if (thumbRef.current) {
      const stretchX = 1 + speed * 0.18;
      const squashY = 1 - speed * 0.09;
      const blurPx = speed * 1.0;
      thumbRef.current.style.transform = `translate3d(${xPx.toFixed(2)}px, -50%, 0) translateX(-50%) scale(${stretchX.toFixed(3)}, ${squashY.toFixed(3)})`;
      thumbRef.current.style.filter =
        blurPx > 0.1 ? `blur(${blurPx.toFixed(2)}px)` : "none";
    }
    if (ghostRef.current) {
      if (speed > 0.08) {
        const lagOffset = -Math.sign(vel) * Math.min(18, speed * 18);
        ghostRef.current.style.opacity = String((speed * 0.54).toFixed(3));
        ghostRef.current.style.transform = `translate3d(${(xPx + lagOffset).toFixed(2)}px, -50%, 0) translateX(-50%) scaleX(${(1 + speed * 0.55).toFixed(2)})`;
      } else {
        ghostRef.current.style.opacity = "0";
      }
    }
  }, []);

  const kickSpring = useCallback(() => {
    if (rafRef.current) return;
    let lastTime = performance.now();

    const step = (now: number) => {
      const frameDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      // Fixed-timestep substeps keep the bounce 100% consistent at 60Hz, 120Hz, 144Hz, and 240Hz
      const SUBSTEP = 1 / 240;
      const substeps = Math.min(16, Math.max(1, Math.ceil(frameDt / SUBSTEP)));
      const dt = frameDt / substeps;

      const stiffness = draggingRef.current ? 780 : 340;
      const damping = draggingRef.current ? 56 : 22.5;
      const maxVel = draggingRef.current ? 22 : 16;

      for (let i = 0; i < substeps; i++) {
        const force = (targetRef.current - posRef.current) * stiffness;
        velRef.current += (force - velRef.current * damping) * dt;
        if (velRef.current > maxVel) velRef.current = maxVel;
        else if (velRef.current < -maxVel) velRef.current = -maxVel;
        posRef.current += velRef.current * dt;
      }

      applyVisuals(posRef.current, velRef.current);

      const settled =
        !draggingRef.current &&
        Math.abs(targetRef.current - posRef.current) < 0.0015 &&
        Math.abs(velRef.current) < 0.008;

      if (settled) {
        posRef.current = targetRef.current;
        velRef.current = 0;
        applyVisuals(posRef.current, 0);
        rafRef.current = 0;
      } else {
        rafRef.current = requestAnimationFrame(step);
      }
    };

    rafRef.current = requestAnimationFrame(step);
  }, [applyVisuals]);

  // Keep pixel alignment synced on mount and resize
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const syncWidth = () => {
      trackWidthRef.current = el.clientWidth;
      applyVisuals(posRef.current, velRef.current);
    };
    syncWidth();
    const ro = new ResizeObserver(syncWidth);
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [applyVisuals]);

  // Only resync if prop changed from an external source (prevents double-bounce on save roundtrip)
  useEffect(() => {
    if (value !== lastCommittedRef.current) {
      lastCommittedRef.current = value;
      targetRef.current = value;
      setDisplayLevel(value);
      kickSpring();
    }
  }, [value, kickSpring]);

  const selectStop = useCallback(
    (next: UsageLevel) => {
      const delta = next - posRef.current;
      targetRef.current = next;

      // Cancel wrong-way drag momentum so releasing near a midpoint snaps smoothly instead of kicking back
      if (Math.abs(delta) < 0.01) {
        velRef.current = 0;
      } else if (Math.sign(velRef.current) !== Math.sign(delta)) {
        velRef.current = 0;
      } else {
        velRef.current =
          Math.sign(delta) * Math.min(5.5, Math.abs(velRef.current) * 0.35);
      }

      setDisplayLevel(next);
      setPulseStop(next);
      window.setTimeout(
        () => setPulseStop((cur) => (cur === next ? null : cur)),
        420
      );
      kickSpring();

      if (next !== lastCommittedRef.current) {
        lastCommittedRef.current = next;
        onChange(next);
      }
    },
    [kickSpring, onChange]
  );

  const posFromClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return posRef.current;
    const rect = el.getBoundingClientRect();
    trackWidthRef.current = rect.width;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * 3;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    const nextPos = posFromClientX(e.clientX);
    targetRef.current = nextPos;
    const nearest = Math.round(nextPos) as UsageLevel;
    setDisplayLevel((prev) => (prev === nearest ? prev : nearest));
    kickSpring();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const nextPos = posFromClientX(e.clientX);
    targetRef.current = nextPos;
    const nearest = Math.round(nextPos) as UsageLevel;
    setDisplayLevel((prev) => (prev === nearest ? prev : nearest));
    kickSpring();
  };

  const handlePointerUp = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    const snapped = Math.max(
      0,
      Math.min(3, Math.round(targetRef.current))
    ) as UsageLevel;
    selectStop(snapped);
  };

  const { lang, t } = useI18n();
  const activeMode = getUsageMode(displayLevel);
  const trActiveMode = getTranslatedUsageMode(lang, displayLevel);

  return (
    <div
      className={`spring-slider-root ${compact ? "compact" : ""}`}
      style={{ ["--mode-accent" as string]: activeMode.accent }}
    >
      {/* Clean Mode Title Header */}
      <div style={{ minWidth: 0 }}>
        <div
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.08em",
            color: "var(--theme-secondary)",
          }}
        >
          {trActiveMode.shortLabel}
        </div>
        <div
          style={{
            fontWeight: 800,
            fontSize: compact ? 15 : 16.5,
            letterSpacing: "-0.02em",
            lineHeight: 1.3,
            marginTop: 1,
          }}
        >
          “{trActiveMode.label}”
        </div>
      </div>

      {/* Smooth Fixed-Timestep Spring + Subtle Motion-Blur Interactive Track */}
      <div className="spring-track-shell">
        <div
          ref={trackRef}
          className="spring-track-hit"
          role="slider"
          tabIndex={0}
          aria-label="Control level slider"
          aria-valuemin={0}
          aria-valuemax={3}
          aria-valuenow={displayLevel}
          aria-valuetext={trActiveMode.label}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowUp") {
              e.preventDefault();
              selectStop(Math.min(3, displayLevel + 1) as UsageLevel);
            } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
              e.preventDefault();
              selectStop(Math.max(0, displayLevel - 1) as UsageLevel);
            }
          }}
        >
          <div className="spring-track-rail">
            <div ref={fillRef} className="spring-track-fill" />
          </div>

          {USAGE_MODES.map((m) => (
            <div
              key={m.level}
              className={`spring-notch ${m.level <= displayLevel ? "passed" : ""} ${
                pulseStop === m.level ? "pulse" : ""
              }`}
              style={{ left: `${(m.level / 3) * 100}%` }}
            />
          ))}

          <div ref={ghostRef} className="spring-thumb-ghost" />
          <div ref={thumbRef} className="spring-thumb" />
        </div>

        <div className="usage-stops-row">
          {USAGE_MODES.map((m) => {
            const isSelected = m.level === displayLevel;
            const isPassed = m.level <= displayLevel;
            const trM = getTranslatedUsageMode(lang, m.level);
            return (
              <button
                key={m.level}
                type="button"
                className={`usage-stop-btn ${isSelected ? "active" : ""} ${
                  isPassed ? "passed" : ""
                }`}
                onClick={() => selectStop(m.level)}
              >
                <span className="usage-stop-label">{trM.tickLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Stickman ABOVE the zero-jump crossfading Checklist */}
      <div className="stickman-checklist-card">
        <ThemeStickman level={displayLevel} appColor={appColor} />

        <div className="stickman-checklist-heading">{t("slider_what_it_does")}:</div>
        {lang === "en" ? (
          <div className="stickman-checklist-stack">
            {USAGE_MODES.map((m) => {
              const isActive = m.level === displayLevel;
              return (
                <ul
                  key={m.level}
                  className={`stickman-checklist ${isActive ? "is-active" : ""}`}
                  aria-hidden={!isActive}
                >
                  {CHECKLIST_BY_LEVEL[m.level].map((line) => (
                    <li key={line} className="stickman-checklist-item">
                      <span className="stickman-check-box">
                        <Check size={12} />
                      </span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              );
            })}
          </div>
        ) : (
          <div
            style={{
              fontSize: 12.5,
              lineHeight: 1.5,
              color: "var(--text-secondary)",
              textAlign: "center",
              maxWidth: 460,
              padding: "4px 6px",
            }}
          >
            {trActiveMode.tagline}
          </div>
        )}
      </div>
    </div>
  );
}
