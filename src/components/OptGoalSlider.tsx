import { Check } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { OptimizationProfile } from "../types";
import { type AnyI18nKey, useI18n } from "../utils/i18n";
import { getThemePalette } from "../utils/themes";

interface OptGoalSliderProps {
  value: OptimizationProfile;
  onChange: (profile: OptimizationProfile) => void;
  appColor?: string;
}

interface GoalStopMeta {
  idx: 0 | 1 | 2;
  profile: OptimizationProfile;
  titleKey: AnyI18nKey;
  subKey: AnyI18nKey;
  accent: string;
  checklistKeys: AnyI18nKey[];
}

const GOAL_STOPS: GoalStopMeta[] = [
  {
    idx: 0,
    profile: "quality",
    titleKey: "opt_prof_quality",
    subKey: "opt_prof_quality_sub",
    accent: "#38bdf8",
    checklistKeys: ["opt_q_item_1", "opt_q_item_2", "opt_q_item_3"],
  },
  {
    idx: 1,
    profile: "balanced",
    titleKey: "opt_prof_balanced",
    subKey: "opt_prof_balanced_sub",
    accent: "#a855f7",
    checklistKeys: ["opt_b_item_1", "opt_b_item_2", "opt_b_item_3"],
  },
  {
    idx: 2,
    profile: "performance",
    titleKey: "opt_prof_performance",
    subKey: "opt_prof_performance_sub",
    accent: "#f97316",
    checklistKeys: ["opt_p_item_1", "opt_p_item_2", "opt_p_item_3"],
  },
];

function profileToStop(p: OptimizationProfile): 0 | 1 | 2 {
  if (p === "quality") return 0;
  if (p === "performance") return 2;
  return 1;
}

function stopToProfile(idx: number): OptimizationProfile {
  if (idx <= 0) return "quality";
  if (idx >= 2) return "performance";
  return "balanced";
}

function OptGoalStickman({
  stop,
  appColor = "amethyst",
}: {
  stop: 0 | 1 | 2;
  appColor?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const gradId = `ogGrad_${uid}`;
  const glowId = `ogGlow_${uid}`;
  const theme = getThemePalette(appColor);
  const headFill = `rgba(${theme.deepRgb}, 0.3)`;
  const headFillStrong = `rgba(${theme.deepRgb}, 0.44)`;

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
            x1="24"
            y1="8"
            x2="100"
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

        {/* STOP 0: QUALITY — Relaxed artist/cinema stickman admiring sparkling 4K visuals */}
        <g
          className={`sm-pose ${stop === 0 ? "active" : ""}`}
          filter={`url(#${glowId})`}
          stroke={`url(#${gradId})`}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* Floating visual sparkles */}
          <path
            d="M27 18 L29 23 L34 25 L29 27 L27 32 L25 27 L20 25 L25 23 Z"
            fill={theme.bright}
            stroke="none"
            className="sm-float-a"
          />
          <path
            d="M96 15 L97.8 19.5 L102.5 21.3 L97.8 23.1 L96 27.6 L94.2 23.1 L89.5 21.3 L94.2 19.5 Z"
            fill="#7dd3fc"
            stroke="none"
            className="sm-float-b"
          />
          {/* Floating crystal display frame held on right */}
          <rect
            x="84"
            y="36"
            width="24"
            height="17"
            rx="4"
            strokeWidth="2.2"
            stroke={theme.light}
            fill={`rgba(${theme.primaryRgb}, 0.16)`}
          />
          <path d="M90 48 L95 42 L99 46 L103 41" strokeWidth="1.8" stroke="#ffffff" />

          {/* Head + relaxed smile + stylish cinema glasses */}
          <circle cx="56" cy="26" r="14" strokeWidth="3.2" fill={headFill} />
          <rect
            x="45.5"
            y="21"
            width="9.5"
            height="6"
            rx="2.2"
            strokeWidth="1.8"
            stroke="#ffffff"
            fill={`rgba(${theme.secondaryRgb}, 0.28)`}
          />
          <rect
            x="57"
            y="21"
            width="9.5"
            height="6"
            rx="2.2"
            strokeWidth="1.8"
            stroke="#ffffff"
            fill={`rgba(${theme.secondaryRgb}, 0.28)`}
          />
          <line x1="55" y1="24" x2="57" y2="24" strokeWidth="1.6" stroke="#ffffff" />
          <path d="M51 33 Q56 37 61.5 33" strokeWidth="2.1" stroke={theme.light} />

          {/* Torso, admiring arm raised toward sparkling frame, relaxed stance */}
          <path d="M56 40 L56 69" strokeWidth="3.4" />
          <path d="M56 49 L41 58 L46 66" strokeWidth="3.2" />
          <path d="M56 49 L73 47 L84 44" strokeWidth="3.2" stroke={theme.light} />
          <path d="M56 69 L45 92" strokeWidth="3.4" />
          <path d="M56 69 L68 92" strokeWidth="3.4" />
        </g>

        {/* STOP 1: BALANCED — Confident gamer stickman balancing controller + smooth harmony */}
        <g
          className={`sm-pose ${stop === 1 ? "active" : ""}`}
          filter={`url(#${glowId})`}
          stroke={`url(#${gradId})`}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* Floating balance stars */}
          <circle
            cx="26"
            cy="28"
            r="3"
            fill={theme.bright}
            stroke="none"
            className="sm-float-a"
          />
          <path
            d="M98 20 L100 24.5 L104.5 26.5 L100 28.5 L98 33 L96 28.5 L91.5 26.5 L96 24.5 Z"
            fill={theme.secondary}
            stroke="none"
            className="sm-float-b"
          />

          {/* Head + happy focused eyes */}
          <circle cx="62" cy="25" r="14" strokeWidth="3.2" fill={headFill} />
          <circle cx="57" cy="23.5" r="1.9" fill="#ffffff" stroke="none" />
          <circle cx="67" cy="23.5" r="1.9" fill="#ffffff" stroke="none" />
          <path d="M56 31 Q62 36.2 68 31" strokeWidth="2.3" stroke={theme.light} />

          {/* Torso + arms holding sleek game controller */}
          <path d="M62 39 L62 69" strokeWidth="3.4" />
          <path d="M62 47 L45 55 L52 60" strokeWidth="3.2" stroke={theme.light} />
          <path d="M62 47 L79 55 L72 60" strokeWidth="3.2" stroke={theme.light} />

          {/* Gamepad */}
          <rect
            x="50"
            y="55"
            width="24"
            height="12"
            rx="6"
            fill={theme.primary}
            stroke="#ffffff"
            strokeWidth="1.7"
          />
          <line x1="55.5" y1="61" x2="59.5" y2="61" stroke="#ffffff" strokeWidth="1.7" />
          <line x1="57.5" y1="59" x2="57.5" y2="63" stroke="#ffffff" strokeWidth="1.7" />
          <circle cx="67.5" cy="59.5" r="1.15" fill="#ffffff" stroke="none" />
          <circle cx="69.5" cy="62" r="1.15" fill="#ffffff" stroke="none" />

          <path d="M62 69 L49 92" strokeWidth="3.4" />
          <path d="M62 69 L75 92" strokeWidth="3.4" />
        </g>

        {/* STOP 2: MAX PERFORMANCE — Turbo speed-runner stickman with visor & speed lines */}
        <g
          className={`sm-pose ${stop === 2 ? "active" : ""}`}
          filter={`url(#${glowId})`}
          stroke={`url(#${gradId})`}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* Turbo speed lines */}
          <line
            x1="14"
            y1="28"
            x2="34"
            y2="28"
            stroke={theme.bright}
            strokeWidth="2.2"
            className="sm-float-a"
          />
          <line
            x1="10"
            y1="44"
            x2="28"
            y2="44"
            stroke={theme.secondary}
            strokeWidth="2"
            className="sm-float-b"
          />
          <line
            x1="16"
            y1="62"
            x2="32"
            y2="62"
            stroke={theme.light}
            strokeWidth="1.8"
            className="sm-float-a"
          />

          {/* Lightning bolt spark */}
          <path
            d="M99 12 L92 25 L98 25 L94 37 L107 21 L100 21 Z"
            fill="#fb923c"
            stroke="#ffffff"
            strokeWidth="1"
            className="sm-float-b"
          />

          {/* Forward-leaning speedster head + glowing turbo visor */}
          <circle cx="68" cy="27" r="14" strokeWidth="3.2" fill={headFillStrong} />
          <rect
            x="61"
            y="21"
            width="19"
            height="6.2"
            rx="3.1"
            fill="#f97316"
            stroke="#ffffff"
            strokeWidth="1.6"
          />
          <path d="M64 33.5 Q70 38 76 32.5" strokeWidth="2.3" stroke="#ffffff" />

          {/* Dynamic sprint torso & limbs */}
          <path d="M65 41 L58 67" strokeWidth="3.5" />
          <path d="M63 48 L43 44 L36 53" strokeWidth="3.3" stroke={theme.light} />
          <path d="M63 48 L84 44 L94 37" strokeWidth="3.3" stroke={theme.light} />
          <path d="M58 67 L40 82 L31 79" strokeWidth="3.5" />
          <path d="M58 67 L74 78 L86 92" strokeWidth="3.5" />
        </g>
      </svg>
    </div>
  );
}

export function OptGoalSlider({
  value,
  onChange,
  appColor = "amethyst",
}: OptGoalSliderProps) {
  const { t } = useI18n();
  const initialStop = profileToStop(value);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLDivElement | null>(null);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const trackWidthRef = useRef<number>(0);

  const posRef = useRef<number>(initialStop);
  const velRef = useRef<number>(0);
  const targetRef = useRef<number>(initialStop);
  const draggingRef = useRef<boolean>(false);
  const rafRef = useRef<number>(0);
  const lastCommittedRef = useRef<0 | 1 | 2>(initialStop);

  const [displayStop, setDisplayStop] = useState<0 | 1 | 2>(initialStop);
  const [pulseStop, setPulseStop] = useState<number | null>(null);

  const applyVisuals = useCallback((pos: number, vel: number) => {
    const trackEl = trackRef.current;
    const width = trackWidthRef.current || trackEl?.clientWidth || 0;

    // Subtle elastic rubber-band past 0 and 2 so all 3 stops bounce cleanly
    const thumbPos = Math.max(-0.12, Math.min(2.12, pos));
    const fillPct = Math.max(0, Math.min(1, pos / 2));
    const xPx = (thumbPos / 2) * width;
    const speed = Math.min(1, Math.abs(vel) / 12);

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

      const SUBSTEP = 1 / 240;
      const substeps = Math.min(16, Math.max(1, Math.ceil(frameDt / SUBSTEP)));
      const dt = frameDt / substeps;

      const stiffness = draggingRef.current ? 780 : 340;
      const damping = draggingRef.current ? 56 : 22.5;
      const maxVel = draggingRef.current ? 20 : 14;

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

  useEffect(() => {
    const nextStop = profileToStop(value);
    if (nextStop !== lastCommittedRef.current) {
      lastCommittedRef.current = nextStop;
      targetRef.current = nextStop;
      setDisplayStop(nextStop);
      kickSpring();
    }
  }, [value, kickSpring]);

  const selectStop = useCallback(
    (next: 0 | 1 | 2) => {
      const delta = next - posRef.current;
      targetRef.current = next;

      if (Math.abs(delta) < 0.01) {
        velRef.current = 0;
      } else if (Math.sign(velRef.current) !== Math.sign(delta)) {
        velRef.current = 0;
      } else {
        velRef.current =
          Math.sign(delta) * Math.min(5.2, Math.abs(velRef.current) * 0.35);
      }

      setDisplayStop(next);
      setPulseStop(next);
      window.setTimeout(
        () => setPulseStop((cur) => (cur === next ? null : cur)),
        420
      );
      kickSpring();

      if (next !== lastCommittedRef.current) {
        lastCommittedRef.current = next;
        onChange(stopToProfile(next));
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
    return ratio * 2;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    const nextPos = posFromClientX(e.clientX);
    targetRef.current = nextPos;
    const nearest = Math.max(0, Math.min(2, Math.round(nextPos))) as 0 | 1 | 2;
    setDisplayStop((prev) => (prev === nearest ? prev : nearest));
    kickSpring();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const nextPos = posFromClientX(e.clientX);
    targetRef.current = nextPos;
    const nearest = Math.max(0, Math.min(2, Math.round(nextPos))) as 0 | 1 | 2;
    setDisplayStop((prev) => (prev === nearest ? prev : nearest));
    kickSpring();
  };

  const handlePointerUp = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    const snapped = Math.max(
      0,
      Math.min(2, Math.round(targetRef.current))
    ) as 0 | 1 | 2;
    selectStop(snapped);
  };

  const activeMeta = GOAL_STOPS[displayStop];

  return (
    <div
      className="spring-slider-root"
      style={{ ["--mode-accent" as string]: activeMeta.accent }}
    >
      {/* Header matching ControlLevelSlider */}
      <div style={{ minWidth: 0, textAlign: "center" }}>
        <div
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.08em",
            color: "var(--theme-secondary)",
          }}
        >
          {t("settings_opt_goal_label")}
        </div>
        <div
          style={{
            fontWeight: 800,
            fontSize: 18,
            letterSpacing: "-0.02em",
            lineHeight: 1.3,
            marginTop: 2,
          }}
        >
          {t(activeMeta.titleKey)}
        </div>
        <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}>
          {t(activeMeta.subKey)}
        </div>
      </div>

      {/* Fixed-Timestep Spring + Motion-Blur Interactive Track */}
      <div className="spring-track-shell">
        <div
          ref={trackRef}
          className="spring-track-hit"
          role="slider"
          tabIndex={0}
          aria-label={t("opt_wizard_title")}
          aria-valuemin={0}
          aria-valuemax={2}
          aria-valuenow={displayStop}
          aria-valuetext={t(activeMeta.titleKey)}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowUp") {
              e.preventDefault();
              selectStop(Math.min(2, displayStop + 1) as 0 | 1 | 2);
            } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
              e.preventDefault();
              selectStop(Math.max(0, displayStop - 1) as 0 | 1 | 2);
            }
          }}
        >
          <div className="spring-track-rail">
            <div ref={fillRef} className="spring-track-fill" />
          </div>

          {GOAL_STOPS.map((s) => (
            <div
              key={s.profile}
              className={`spring-notch ${s.idx <= displayStop ? "passed" : ""} ${
                pulseStop === s.idx ? "pulse" : ""
              }`}
              style={{ left: `${(s.idx / 2) * 100}%` }}
            />
          ))}

          <div ref={ghostRef} className="spring-thumb-ghost" />
          <div ref={thumbRef} className="spring-thumb" />
        </div>

        <div
          className="usage-stops-row"
          style={{ gridTemplateColumns: "repeat(3, 1fr)" }}
        >
          {GOAL_STOPS.map((s) => {
            const isSelected = s.idx === displayStop;
            const isPassed = s.idx <= displayStop;
            return (
              <button
                key={s.profile}
                type="button"
                className={`usage-stop-btn ${isSelected ? "active" : ""} ${
                  isPassed ? "passed" : ""
                }`}
                onClick={() => selectStop(s.idx)}
              >
                <span className="usage-stop-label">{t(s.titleKey)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Animated Stickman ABOVE the zero-jump crossfading Checklist */}
      <div className="stickman-checklist-card">
        <OptGoalStickman stop={displayStop} appColor={appColor} />

        <div className="stickman-checklist-heading">{t("opt_wizard_preview")}:</div>
        <div className="stickman-checklist-stack">
          {GOAL_STOPS.map((s) => {
            const isActive = s.idx === displayStop;
            return (
              <ul
                key={s.profile}
                className={`stickman-checklist ${isActive ? "is-active" : ""}`}
                aria-hidden={!isActive}
              >
                {s.checklistKeys.map((key) => (
                  <li key={key} className="stickman-checklist-item">
                    <span className="stickman-check-box">
                      <Check size={12} />
                    </span>
                    <span>{t(key)}</span>
                  </li>
                ))}
              </ul>
            );
          })}
        </div>
      </div>
    </div>
  );
}
