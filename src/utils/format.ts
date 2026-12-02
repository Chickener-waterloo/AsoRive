import type { RemovalMode, SafetyLevel, TrimCategory } from "../types";

export function sanitizeGameId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "_");
}

export function lookupByGameId<T>(
  map: Record<string, T> | undefined | null,
  gameId: string
): T | undefined {
  if (!map) return undefined;
  if (gameId in map) return map[gameId];
  const san = sanitizeGameId(gameId);
  return san in map ? map[san] : undefined;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx++;
  }
  const decimals = unitIdx === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(decimals)} ${units[unitIdx]}`;
}

export function formatDateTime(iso: string, locale?: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString(locale || undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export const CATEGORY_META: Record<
  TrimCategory,
  { label: string; shortLabel: string; description: string; colorClass: string }
> = {
  languages: {
    label: "Unused Languages",
    shortLabel: "Languages",
    description: "Voiceover packs, dubs, localized videos & text for languages you don't play in.",
    colorClass: "cat-languages",
  },
  boot_videos: {
    label: "Bootup & Logo Videos",
    shortLabel: "Boot Logos",
    description: "Publisher logos, studio splashes, engine intros & startup legal screens.",
    colorClass: "cat-boot",
  },
  optional_videos: {
    label: "Optional Game Videos",
    shortLabel: "Optional Videos",
    description: "Making-of documentaries, commentary, trailers, attract loops & credits.",
    colorClass: "cat-optional",
  },
  redist_bloat: {
    label: "Redistributables & Junk",
    shortLabel: "Redist & Junk",
    description: "Leftover DirectX / VCRedist installers, crash dumps & oversized logs.",
    colorClass: "cat-redist",
  },
  large_media: {
    label: "Large Videos (Manual)",
    shortLabel: "Large Videos",
    description: "Other large video files discovered in this game — inspect before trimming.",
    colorClass: "cat-large",
  },
};

export const SAFETY_META: Record<SafetyLevel, { label: string; badgeClass: string }> = {
  safe: { label: "Safe", badgeClass: "badge-safe" },
  caution: { label: "Caution", badgeClass: "badge-caution" },
  manual: { label: "Manual", badgeClass: "badge-manual" },
};

export const REMOVAL_MODE_META: Record<
  RemovalMode,
  { label: string; shortLabel: string; hint: string }
> = {
  quarantine: {
    label: "Safe Quarantine",
    shortLabel: "Quarantine",
    hint: "Moves files to AsoRive's backup folder with 1-click Restore.",
  },
  recycle_bin: {
    label: "Recycle Bin",
    shortLabel: "Recycle Bin",
    hint: "Sends files to the standard Windows Recycle Bin.",
  },
  permanent: {
    label: "Permanent Delete",
    shortLabel: "Permanent",
    hint: "Deletes immediately to free space right away (cannot be undone).",
  },
};
