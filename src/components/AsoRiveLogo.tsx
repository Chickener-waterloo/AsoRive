import { useId } from "react";
import { getThemePalette } from "../utils/themes";

interface AsoRiveLogoProps {
  size?: number;
  className?: string;
  colorId?: string;
}

/**
 * Faceted cut crystal emblem for AsoRive — dynamically tinted by the chosen gem color.
 */
export function AsoRiveLogo({
  size = 24,
  className,
  colorId = "amethyst",
}: AsoRiveLogoProps) {
  const uid = useId().replace(/:/g, "");
  const gCore = `gem_core_${uid}`;
  const gTopL = `gem_tl_${uid}`;
  const gBotR = `gem_br_${uid}`;
  const f = getThemePalette(colorId).facets;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={gCore}
          x1="10"
          y1="6"
          x2="22"
          y2="26"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={f.core0} />
          <stop offset="45%" stopColor={f.core1} />
          <stop offset="100%" stopColor={f.core2} />
        </linearGradient>
        <linearGradient
          id={gTopL}
          x1="6"
          y1="4"
          x2="16"
          y2="14"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={f.topLStart} />
          <stop offset="100%" stopColor={f.topLEnd} />
        </linearGradient>
        <linearGradient
          id={gBotR}
          x1="16"
          y1="16"
          x2="26"
          y2="28"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={f.botRStart} />
          <stop offset="100%" stopColor={f.botREnd} />
        </linearGradient>
      </defs>

      {/* Outer bevel crystal facets */}
      <polygon points="16,2.5 6.5,10.5 16,8.2" fill={`url(#${gTopL})`} />
      <polygon points="16,2.5 16,8.2 25.5,10.5" fill={f.topR} />
      <polygon points="6.5,10.5 10.8,13.2 16,8.2" fill={f.upperMidL} />
      <polygon points="25.5,10.5 16,8.2 21.2,13.2" fill={f.upperMidR} />

      <polygon points="6.5,10.5 6.5,21.5 10.8,13.2" fill={f.midL} />
      <polygon points="6.5,21.5 11.4,19.4 10.8,13.2" fill={f.midL2} />

      <polygon points="25.5,10.5 21.2,13.2 25.5,21.5" fill={f.midR} />
      <polygon points="25.5,21.5 21.2,13.2 20.6,19.4" fill={f.midR2} />

      <polygon points="6.5,21.5 16,29.5 11.4,19.4" fill={f.botL} />
      <polygon points="11.4,19.4 16,29.5 16,23.2" fill={f.botL2} />
      <polygon points="25.5,21.5 20.6,19.4 16,29.5" fill={`url(#${gBotR})`} />
      <polygon points="20.6,19.4 16,23.2 16,29.5" fill={f.botR2} />

      {/* Luminous center crown table */}
      <polygon
        points="16,8.2 10.8,13.2 11.4,19.4 16,23.2 20.6,19.4 21.2,13.2"
        fill={`url(#${gCore})`}
      />

      {/* Crisp crystalline facet highlight lines */}
      <path
        d="M16 2.5L6.5 10.5V21.5L16 29.5L25.5 21.5V10.5L16 2.5Z"
        stroke={f.strokeOuter}
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      <path
        d="M16 8.2L10.8 13.2L11.4 19.4L16 23.2L20.6 19.4L21.2 13.2L16 8.2ZM16 2.5V8.2M6.5 10.5L10.8 13.2M25.5 10.5L21.2 13.2M6.5 21.5L11.4 19.4M25.5 21.5L20.6 19.4M16 23.2V29.5"
        stroke={f.strokeInner}
        strokeWidth="0.65"
        strokeLinejoin="round"
      />

      {/* Specular diamond glint on top-left facet */}
      <circle cx="11" cy="10.2" r="1.25" fill="#ffffff" opacity="0.88" />
    </svg>
  );
}
