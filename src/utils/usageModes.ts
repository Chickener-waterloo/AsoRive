import type { UsageLevel } from "../types";

export interface UsageModeSpec {
  level: UsageLevel;
  label: string;
  shortLabel: string;
  tickLabel: string;
  tagline: string;
  accent: string;
  highlights: string[];
}

export const USAGE_MODES: UsageModeSpec[] = [
  {
    level: 0,
    label: "Ugh, fix my computer already",
    shortLabel: "Auto Fix",
    tickLabel: "Ugh, fix it",
    tagline:
      "One-click safe cleanup across your whole library. Zero file lists or technical knobs — always backed up in Quarantine.",
    accent: "#10d998",
    highlights: [
      "1-click 'Fix All Games' button",
      "Simple 1-button game cleanup",
      "Always uses Safe Quarantine",
      "Minimal, clutter-free UI",
    ],
  },
  {
    level: 1,
    label: "I want to customize some things, but do the rest of the major stuff",
    shortLabel: "Guided",
    tickLabel: "Some things",
    tagline:
      "Toggle major categories and languages you care about while AsoRive automates the rest safely.",
    accent: "#22d3ee",
    highlights: [
      "1-click 'Fix All Games' shortcut",
      "Toggleable Category & Language cards",
      "Optional peek into individual files",
      "Backup folder & boot screen controls",
    ],
  },
  {
    level: 2,
    label: "I want to customize some stuff",
    shortLabel: "Custom",
    tickLabel: "Customize stuff",
    tagline:
      "Browse individual flagged files, switch between Quarantine, Recycle Bin, or Delete, and manage game profiles.",
    accent: "#38bdf8",
    highlights: [
      "Full individual file table & search",
      "Quarantine / Recycle Bin / Permanent modes",
      "0-byte video stubs toggle",
      "Curated Game Profiles tab",
    ],
  },
  {
    level: 3,
    label: "I want ALL customization",
    shortLabel: "Full Control",
    tickLabel: "ALL control",
    tagline:
      "Every single lever unlocked: manual large-video explorer, global filename ignore rules, caution presets & visual tuning.",
    accent: "#a78bfa",
    highlights: [
      "Large Videos (Manual) explorer tab",
      "Global filename ignore/protect rules",
      "Custom Large-Video MB threshold",
      "Caution auto-select, 3D frame & telemetry controls",
    ],
  },
];

export function getUsageMode(level: number): UsageModeSpec {
  const clamped = Math.max(0, Math.min(3, Math.round(level)));
  return USAGE_MODES[clamped];
}
