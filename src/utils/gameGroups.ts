import type { GameInfo, SeparatedTileArt } from "../types";
import { type PlatformId, resolveGamePlatform } from "../components/PlatformIcons";

export interface GameGroup {
  groupKey: string;
  variants: GameInfo[];
}

const PLATFORM_ORDER: Record<PlatformId, number> = {
  steam: 0,
  epic: 1,
  gog: 2,
  ea: 3,
  ubisoft: 4,
  xbox: 5,
  battlenet: 6,
  riot: 7,
  rockstar: 8,
  pc: 9,
  custom: 10,
};

/**
 * Normalizes a game title so identical games owned across two different
 * PC launchers (e.g. Steam + Epic Games, Steam + GOG, EA + Xbox) merge into
 * a single library tile while keeping sequels/editions distinct.
 */
export function normalizeGameTitleKey(name: string): string {
  const cleaned = name
    .replace(/[™®©]/g, "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s*(\(|\[)\s*(pc|windows|win|steam|epic|gog|xbox|ea|ubisoft)\s*(\)|\])\s*$/g, "")
    .replace(/\s*[-–—]\s*(windows|pc)\s*(edition|version)?\s*$/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

  return cleaned;
}

/**
 * Merges copies of the exact same game owned on 2+ different platforms into a
 * single `GameGroup` (one tile with platform tabs). Copies on the same platform
 * remain separate unless another distinct platform copy is also present.
 */
export function buildGameGroups(
  games: GameInfo[],
  platformOverrides: Record<string, string>
): GameGroup[] {
  const buckets = new Map<string, GameInfo[]>();

  for (const game of games) {
    const titleKey = normalizeGameTitleKey(game.name);
    const key = titleKey || `id:${game.id}`;
    const list = buckets.get(key);
    if (list) {
      list.push(game);
    } else {
      buckets.set(key, [game]);
    }
  }

  const groups: GameGroup[] = [];
  for (const [titleKey, list] of buckets.entries()) {
    if (list.length <= 1) {
      const only = list[0];
      groups.push({ groupKey: only.id, variants: [only] });
      continue;
    }

    const distinctPlatforms = new Set<PlatformId>(
      list.map((g) => resolveGamePlatform(g, platformOverrides))
    );

    if (distinctPlatforms.size <= 1) {
      // Same platform copies stay individual so nothing unexpected collapses
      for (const g of list) {
        groups.push({ groupKey: g.id, variants: [g] });
      }
      continue;
    }

    const sortedVariants = [...list].sort((a, b) => {
      const pa = PLATFORM_ORDER[resolveGamePlatform(a, platformOverrides)] ?? 99;
      const pb = PLATFORM_ORDER[resolveGamePlatform(b, platformOverrides)] ?? 99;
      if (pa !== pb) return pa - pb;
      return b.size_bytes - a.size_bytes || a.id.localeCompare(b.id);
    });

    groups.push({
      groupKey: `merged:${titleKey}`,
      variants: sortedVariants,
    });
  }

  return groups;
}

/**
 * Resolves the active variant for a merged tile group, falling back cleanly to
 * the first variant if the previously selected copy was removed.
 */
export function resolveActiveVariant(
  group: GameGroup,
  activeVariantByGroup: Record<string, string>
): GameInfo {
  const chosenId = activeVariantByGroup[group.groupKey];
  if (chosenId) {
    const match = group.variants.find((v) => v.id === chosenId);
    if (match) return match;
  }
  return group.variants[0];
}

/**
 * Picks artwork for the active variant, gracefully borrowing a sibling platform
 * copy's artwork if the currently selected platform has none locally.
 */
export function resolveGroupArtwork(
  activeGame: GameInfo,
  variants: GameInfo[],
  artworkMap: Record<string, string | null>
): string | null | undefined {
  const own = artworkMap[activeGame.id];
  if (own) return own;
  for (const v of variants) {
    if (v.id !== activeGame.id && artworkMap[v.id]) {
      return artworkMap[v.id];
    }
  }
  return own;
}

/**
 * Picks separated 3D hero/logo art for the active variant, borrowing missing
 * hero or logo from a sibling platform copy when available.
 */
export function resolveGroupSeparatedArt(
  activeGame: GameInfo,
  variants: GameInfo[],
  separatedArtMap: Record<string, SeparatedTileArt>
): SeparatedTileArt | undefined {
  const own = separatedArtMap[activeGame.id];
  if (variants.length <= 1) return own;
  if (own?.has_custom) return own;

  let hero = own?.hero ?? null;
  let logo = own?.logo ?? null;
  for (const v of variants) {
    if (v.id === activeGame.id) continue;
    const sib = separatedArtMap[v.id];
    if (!sib) continue;
    if (!hero && sib.hero) hero = sib.hero;
    if (!logo && sib.logo) logo = sib.logo;
    if (hero && logo) break;
  }

  if (!own && !hero && !logo) return undefined;
  return {
    hero,
    logo,
    has_custom: Boolean(own?.has_custom),
  };
}
