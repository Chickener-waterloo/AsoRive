import {
  Check,
  CheckCircle2,
  ChevronRight,
  Eye,
  EyeOff,
  FolderOpen,
  FolderPlus,
  ImagePlus,
  LayoutGrid,
  List,
  Loader2,
  Pencil,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  X,
  Zap,
} from "lucide-react";
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type {
  FloatingTitleConfig,
  GameDetailsOverride,
  GameInfo,
  SeparatedTileArt,
  UsageLevel,
} from "../types";
import { formatBytes, lookupByGameId } from "../utils/format";
import {
  buildGameGroups,
  type GameGroup,
  resolveActiveVariant,
  resolveGroupArtwork,
  resolveGroupSeparatedArt,
} from "../utils/gameGroups";
import { useI18n } from "../utils/i18n";
import {
  GameFrame3D,
  type ReclaimEstimate,
  type TilePlatformTab,
} from "./GameFrame3D";
import type { TileOriginRect } from "./GameFrostModal";
import {
  getPlatformLabel,
  getPlatformMeta,
  matchesPlatformSearch,
  PLATFORM_OPTIONS,
  type PlatformId,
  PlatformLogoBadge,
  PlatformSvg,
  resolveGamePlatform,
} from "./PlatformIcons";

export type LibraryViewMode = "grid" | "list";

interface GameListPanelProps {
  games: GameInfo[];
  artworkMap: Record<string, string | null>;
  separatedArtMap: Record<string, SeparatedTileArt>;
  floatingTitleMode: boolean;
  floatingTitleConfigs: Record<string, FloatingTitleConfig>;
  customFloatingLogos: Record<string, string>;
  estimatesMap: Record<string, ReclaimEstimate>;
  platformOverrides: Record<string, string>;
  customPlatformIcons: Record<string, string>;
  gameDetailsOverrides: Record<string, GameDetailsOverride>;
  hideCleanGames: boolean;
  viewMode: LibraryViewMode;
  usageLevel: UsageLevel;
  enable3DFrames: boolean;
  isAutoFixingAll: boolean;
  launchingGameId?: string | null;
  liftedGameId?: string | null;
  activeVariantByGroup: Record<string, string>;
  onSelectGroupVariant: (groupKey: string, gameId: string) => void;
  onChangeViewMode: (mode: LibraryViewMode) => void;
  onToggleHideClean: () => void;
  onSelectGame: (game: GameInfo, originRect?: TileOriginRect) => void;
  onLaunchGame: (game: GameInfo) => Promise<void>;
  onAutoFixAllGames: () => Promise<void>;
  onOpenAddManualGame: () => void;
  onEditGameDetails: (game: GameInfo) => void;
  onRemoveCustomFolder: (folderPath: string) => void;
  onChangeArtwork: (game: GameInfo) => void;
  onRevealPath: (path: string) => void;
  onSetPlatformOverride: (game: GameInfo, platform: Exclude<PlatformId, "custom">) => void;
  onUploadCustomPlatformIcon: (game: GameInfo) => void;
  onResetPlatformIcon: (game: GameInfo) => void;
}

interface TileRectSnapshot {
  groupKey: string;
  left: number;
  top: number;
  width: number;
  height: number;
  game: GameInfo;
  variants: GameInfo[];
}

interface ExitingTile {
  uid: string;
  groupKey: string;
  game: GameInfo;
  variants: GameInfo[];
  left: number;
  top: number;
  width: number;
  height: number;
}

const EXIT_ANIM_MS = 440;

const GameListRow = memo(function GameListRow({
  game,
  localArtwork,
  estimate,
  platformId,
  customPlatformIcon,
  platformTabs,
  note,
  isLaunching = false,
  tabbable = true,
  onSelect,
  onLaunch,
  onSelectPlatformTab,
  onRemoveCustom,
  onChangeArtwork,
  onContextMenu,
}: {
  game: GameInfo;
  localArtwork: string | null | undefined;
  estimate?: ReclaimEstimate;
  platformId: PlatformId;
  customPlatformIcon?: string | null;
  platformTabs?: TilePlatformTab[];
  note?: string | null;
  isLaunching?: boolean;
  tabbable?: boolean;
  onSelect: (game: GameInfo) => void;
  onLaunch: (game: GameInfo) => void;
  onSelectPlatformTab?: (gameId: string) => void;
  onRemoveCustom: (path: string) => void;
  onChangeArtwork: (game: GameInfo) => void;
  onContextMenu: (e: React.MouseEvent<HTMLDivElement>, game: GameInfo) => void;
}) {
  const { t } = useI18n();
  const totalSize = estimate?.gameBytes ?? game.size_bytes;
  const reducibleBytes = estimate
    ? estimate.safeBytes > 0
      ? estimate.safeBytes
      : estimate.totalBytes
    : null;
  const isManualOnly =
    estimate != null && estimate.safeBytes === 0 && estimate.totalBytes > 0;
  const hasMultiTabs = Boolean(platformTabs && platformTabs.length > 1);

  return (
    <div
      role="button"
      tabIndex={tabbable ? 0 : -1}
      className="library-list-row"
      onClick={() => onSelect(game)}
      onContextMenu={(e) => onContextMenu(e, game)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(game);
        }
      }}
    >
      <GameFrame3D game={game} localArtwork={localArtwork} variant="thumb" />

      <div style={{ minWidth: 0 }}>
        <div className="row" style={{ gap: 7, flexWrap: "wrap" }}>
          <span className="game-card-name">{game.name}</span>
          {hasMultiTabs && platformTabs ? (
            <div
              className="list-platform-tabs"
              role="tablist"
              aria-label={t("owned_on_platforms", { n: platformTabs.length })}
              onClick={(e) => e.stopPropagation()}
            >
              {platformTabs.map((tab) => {
                const isActive = tab.gameId === game.id;
                const meta = getPlatformMeta(tab.platformId);
                return (
                  <button
                    key={tab.gameId}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    tabIndex={tabbable ? 0 : -1}
                    className={`list-platform-tab${isActive ? " active" : ""}`}
                    style={
                      isActive
                        ? {
                            borderColor: meta.badgeBorder,
                            boxShadow: `0 0 8px ${meta.accent}2e`,
                          }
                        : undefined
                    }
                    title={t("switch_platform_tab", { platform: tab.label })}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectPlatformTab?.(tab.gameId);
                    }}
                  >
                    <span
                      className="list-platform-tab-ico"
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
                    <span>{tab.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <PlatformLogoBadge
              platform={platformId}
              customIconUri={customPlatformIcon}
              size={13}
              className="list-platform-badge"
              title={t("right_click_icon_tip", {
                platform: getPlatformLabel(platformId),
              })}
            />
          )}
          {game.matched_profile && (
            <span className="pill pill-curated">
              <Sparkles size={10} />
              <span>{t("profile_badge")}</span>
            </span>
          )}
          {game.anti_cheat && (
            <span className="pill pill-anticheat">
              <ShieldAlert size={10} />
              <span>{game.anti_cheat}</span>
            </span>
          )}
          {note && note.trim() && (
            <span className="game-note-pill" title={note}>
              <Tag size={10} />
              <span>{note}</span>
            </span>
          )}
        </div>
        <div className="file-meta-line mono" style={{ marginTop: 2 }}>
          {game.install_path}
        </div>
      </div>

      <div className="list-metric-col">
        <span className="list-metric-sub">{t("game_size_col")}</span>
        <strong className="num" style={{ fontSize: 13.5 }}>
          {totalSize > 0 ? formatBytes(totalSize) : "—"}
        </strong>
      </div>

      <div className="list-metric-col">
        <span className="list-metric-sub">{t("can_reduce_col")}</span>
        <strong
          className="num"
          style={{
            fontSize: 13.5,
            color:
              reducibleBytes && reducibleBytes > 0
                ? isManualOnly
                  ? "var(--accent-amber)"
                  : "var(--theme-secondary)"
                : "var(--text-muted)",
          }}
        >
          {estimate?.scanning || reducibleBytes === null
            ? t("scanning_short")
            : reducibleBytes > 0
              ? `-${formatBytes(reducibleBytes)}`
              : t("tile_clean")}
        </strong>
      </div>

      <div
        className="row"
        style={{ gap: 4, justifyContent: "flex-end" }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          className="btn btn-play btn-sm"
          title={t("launch_game")}
          disabled={isLaunching}
          tabIndex={tabbable ? 0 : -1}
          onClick={() => onLaunch(game)}
          style={{ padding: "4px 9px" }}
        >
          {isLaunching ? (
            <Loader2 size={12} className="spin" />
          ) : (
            <Play size={12} fill="currentColor" />
          )}
          <span>{t("play_game")}</span>
        </button>
        <button
          className="btn btn-ghost btn-icon file-row-action"
          title={t("change_cover_tip")}
          tabIndex={tabbable ? 0 : -1}
          onClick={() => onChangeArtwork(game)}
        >
          <ImagePlus size={14} />
        </button>
        {game.source === "custom" && (
          <button
            className="btn btn-ghost btn-icon file-row-action"
            title={t("remove_from_list_tip")}
            tabIndex={tabbable ? 0 : -1}
            onClick={() => onRemoveCustom(game.install_path)}
          >
            <Trash2 size={14} />
          </button>
        )}
        <ChevronRight size={16} style={{ color: "var(--text-muted)" }} />
      </div>
    </div>
  );
});

export const GameListPanel = memo(function GameListPanel({
  games,
  artworkMap,
  separatedArtMap,
  floatingTitleMode,
  floatingTitleConfigs,
  customFloatingLogos,
  estimatesMap,
  platformOverrides,
  customPlatformIcons,
  gameDetailsOverrides,
  hideCleanGames,
  viewMode,
  usageLevel,
  enable3DFrames,
  isAutoFixingAll,
  launchingGameId = null,
  liftedGameId = null,
  activeVariantByGroup,
  onSelectGroupVariant,
  onChangeViewMode,
  onToggleHideClean,
  onSelectGame,
  onLaunchGame,
  onAutoFixAllGames,
  onOpenAddManualGame,
  onEditGameDetails,
  onRemoveCustomFolder,
  onChangeArtwork,
  onRevealPath,
  onSetPlatformOverride,
  onUploadCustomPlatformIcon,
  onResetPlatformIcon,
}: GameListPanelProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [sortBy, setSortBy] = useState<"savings" | "size" | "name">("savings");
  const [confirmFixAllOpen, setConfirmFixAllOpen] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{
    game: GameInfo;
    x: number;
    y: number;
  } | null>(null);
  const [emptyCtxMenu, setEmptyCtxMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);

  const openContextMenu = useCallback(
    (e: React.MouseEvent, game: GameInfo) => {
      e.preventDefault();
      e.stopPropagation();
      setEmptyCtxMenu(null);
      const menuW = 286;
      const menuH = 340;
      const x = Math.max(10, Math.min(e.clientX, window.innerWidth - menuW - 10));
      const y = Math.max(10, Math.min(e.clientY, window.innerHeight - menuH - 10));
      setCtxMenu({ game, x, y });
    },
    []
  );

  const openEmptySpaceMenu = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        ".game-frame-stage, .library-list-row, input, textarea, select, button"
      )
    ) {
      return;
    }
    e.preventDefault();
    setCtxMenu(null);
    const menuW = 244;
    const menuH = 152;
    const x = Math.max(10, Math.min(e.clientX, window.innerWidth - menuW - 10));
    const y = Math.max(10, Math.min(e.clientY, window.innerHeight - menuH - 10));
    setEmptyCtxMenu({ x, y });
  }, []);

  useEffect(() => {
    if (!ctxMenu && !emptyCtxMenu) return;
    const close = () => {
      setCtxMenu(null);
      setEmptyCtxMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
    };
  }, [ctxMenu, emptyCtxMenu]);

  // Smooth grid fade-out & FLIP glide animation state
  const gridRef = useRef<HTMLDivElement | null>(null);
  const cellRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const prevRectsRef = useRef<Map<string, TileRectSnapshot>>(new Map());
  const hasMountedGridRef = useRef(false);
  const exitTimersRef = useRef<Map<string, number>>(new Map());
  const [exitingTiles, setExitingTiles] = useState<ExitingTile[]>([]);

  const { totalSafeReclaimable, safeGameCount, totalReclaimableAcrossLibrary } =
    useMemo(() => {
      let safeSum = 0;
      let safeGames = 0;
      let totalSum = 0;
      for (const g of games) {
        const est = estimatesMap[g.id];
        if (est) {
          if (est.safeBytes > 0) {
            safeSum += est.safeBytes;
            safeGames++;
          }
          totalSum += est.safeBytes > 0 ? est.safeBytes : est.totalBytes;
        }
      }
      return {
        totalSafeReclaimable: safeSum,
        safeGameCount: safeGames,
        totalReclaimableAcrossLibrary: totalSum,
      };
    }, [games, estimatesMap]);

  const groups = useMemo(
    () => buildGameGroups(games, platformOverrides),
    [games, platformOverrides]
  );

  const buildPlatformTabsForGroup = useCallback(
    (variants: GameInfo[]): TilePlatformTab[] | undefined => {
      if (variants.length <= 1) return undefined;
      return variants.map((v) => {
        const pid = resolveGamePlatform(v, platformOverrides);
        const meta = getPlatformMeta(pid);
        const est = estimatesMap[v.id];
        const red = est
          ? est.safeBytes > 0
            ? est.safeBytes
            : est.totalBytes
          : null;
        return {
          gameId: v.id,
          platformId: pid,
          label: meta.label,
          shortLabel: meta.shortLabel,
          customIconUri: lookupByGameId(customPlatformIcons, v.id),
          sizeBytes: est?.gameBytes ?? v.size_bytes,
          reducibleBytes: red,
        };
      });
    },
    [customPlatformIcons, estimatesMap, platformOverrides]
  );

  const sortedGroups = useMemo(() => {
    const maxGroupSize = (grp: GameGroup) =>
      Math.max(...grp.variants.map((v) => estimatesMap[v.id]?.gameBytes ?? v.size_bytes));
    const maxGroupSavings = (grp: GameGroup) =>
      Math.max(
        ...grp.variants.map(
          (v) => estimatesMap[v.id]?.safeBytes ?? estimatesMap[v.id]?.totalBytes ?? -1
        )
      );

    const list = [...groups];
    list.sort((a, b) => {
      const nameA = a.variants[0].name;
      const nameB = b.variants[0].name;
      if (sortBy === "name") return nameA.localeCompare(nameB);
      if (sortBy === "size") {
        const sa = maxGroupSize(a);
        const sb = maxGroupSize(b);
        return sb - sa || nameA.localeCompare(nameB);
      }
      const ra = maxGroupSavings(a);
      const rb = maxGroupSavings(b);
      return rb - ra || maxGroupSize(b) - maxGroupSize(a) || nameA.localeCompare(nameB);
    });
    return list;
  }, [groups, sortBy, estimatesMap]);

  const isGroupClean = useCallback(
    (grp: GameGroup): boolean =>
      grp.variants.every((g) => {
        const est = estimatesMap[g.id];
        if (!est || est.scanning) return false;
        const red = est.safeBytes > 0 ? est.safeBytes : est.totalBytes;
        return red === 0;
      }),
    [estimatesMap]
  );

  const cleanGroupCount = useMemo(
    () => sortedGroups.filter(isGroupClean).length,
    [sortedGroups, isGroupClean]
  );

  const matchingGroupKeys = useMemo(() => {
    const terms = deferredQuery
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const set = new Set<string>();
    for (const grp of sortedGroups) {
      if (hideCleanGames && isGroupClean(grp)) {
        continue;
      }
      if (terms.length === 0) {
        set.add(grp.groupKey);
        continue;
      }
      const matched = grp.variants.some((g) => {
        const plat = resolveGamePlatform(g, platformOverrides);
        const note = gameDetailsOverrides[g.id]?.notes?.toLowerCase() ?? "";
        const hay = `${g.name} ${g.install_path} ${note} ${g.matched_profile ?? ""}`.toLowerCase();
        return terms.every((term) => hay.includes(term) || matchesPlatformSearch(plat, term));
      });
      if (matched) set.add(grp.groupKey);
    }
    return set;
  }, [
    sortedGroups,
    deferredQuery,
    platformOverrides,
    gameDetailsOverrides,
    hideCleanGames,
    isGroupClean,
  ]);

  const filteredGroups = useMemo(
    () => sortedGroups.filter((grp) => matchingGroupKeys.has(grp.groupKey)),
    [sortedGroups, matchingGroupKeys]
  );

  // Capture live visual tile positions before a search/sort update so mid-flight glides stay seamless
  const snapshotGridRects = useCallback(() => {
    if (viewMode !== "grid") return;
    const gridEl = gridRef.current;
    if (!gridEl) return;
    const gridRect = gridEl.getBoundingClientRect();
    const map = new Map<string, TileRectSnapshot>();
    for (const grp of filteredGroups) {
      const el = cellRefs.current.get(grp.groupKey);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      map.set(grp.groupKey, {
        groupKey: grp.groupKey,
        left: r.left - gridRect.left,
        top: r.top - gridRect.top,
        width: r.width,
        height: r.height,
        game: resolveActiveVariant(grp, activeVariantByGroup),
        variants: grp.variants,
      });
    }
    prevRectsRef.current = map;
  }, [activeVariantByGroup, filteredGroups, viewMode]);

  const handleQueryChange = useCallback(
    (nextQuery: string) => {
      snapshotGridRects();
      setQuery(nextQuery);
    },
    [snapshotGridRects]
  );

  const handleSortChange = useCallback(
    (nextSort: "savings" | "size" | "name") => {
      snapshotGridRects();
      setSortBy(nextSort);
    },
    [snapshotGridRects]
  );

  const handleToggleHideClean = useCallback(() => {
    snapshotGridRects();
    onToggleHideClean();
  }, [onToggleHideClean, snapshotGridRects]);

  // Clear pending ghost timers on unmount
  useEffect(() => {
    return () => {
      for (const timer of exitTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      exitTimersRef.current.clear();
    };
  }, []);

  // FLIP smooth glide + smooth fade-out ghosts for Tiles Grid search & sort
  useLayoutEffect(() => {
    if (viewMode !== "grid") {
      hasMountedGridRef.current = false;
      prevRectsRef.current.clear();
      for (const timer of exitTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      exitTimersRef.current.clear();
      setExitingTiles((cur) => (cur.length > 0 ? [] : cur));
      return;
    }

    const gridEl = gridRef.current;
    if (!gridEl) return;

    const nextKeys = new Set(filteredGroups.map((g) => g.groupKey));

    if (hasMountedGridRef.current) {
      // Remove any ghosts for games that just re-matched while still fading out
      setExitingTiles((prev) => {
        const kept = prev.filter((item) => {
          if (nextKeys.has(item.groupKey)) {
            const t = exitTimersRef.current.get(item.groupKey);
            if (t !== undefined) {
              window.clearTimeout(t);
              exitTimersRef.current.delete(item.groupKey);
            }
            return false;
          }
          return true;
        });
        return kept.length === prev.length ? prev : kept;
      });

      // Spawn smooth fade-out ghosts (capped at 24 simultaneous tiles to keep GPU frame times crisp on huge libraries)
      const newlyExiting: ExitingTile[] = [];
      for (const [key, prev] of prevRectsRef.current.entries()) {
        if (!nextKeys.has(key)) {
          newlyExiting.push({
            uid: `${key}-${performance.now()}`,
            groupKey: key,
            game: prev.game,
            variants: prev.variants,
            left: prev.left,
            top: prev.top,
            width: prev.width,
            height: prev.height,
          });
        }
      }

      if (newlyExiting.length > 0 && newlyExiting.length <= 24) {
        setExitingTiles((prev) => {
          const filteredPrev = prev.filter(
            (existing) => !newlyExiting.some((n) => n.groupKey === existing.groupKey)
          );
          return [...filteredPrev, ...newlyExiting];
        });

        for (const item of newlyExiting) {
          const prevTimer = exitTimersRef.current.get(item.groupKey);
          if (prevTimer !== undefined) window.clearTimeout(prevTimer);
          const timer = window.setTimeout(() => {
            exitTimersRef.current.delete(item.groupKey);
            setExitingTiles((cur) => cur.filter((x) => x.uid !== item.uid));
          }, EXIT_ANIM_MS);
          exitTimersRef.current.set(item.groupKey, timer);
        }
      }

      // Animate surviving tiles via FLIP glide & newly appearing tiles via soft fade-in
      // Skip expensive blur keyframes when animating large batches (> 24 tiles)
      const useLightEnter = filteredGroups.length > 24;
      for (const grp of filteredGroups) {
        const el = cellRefs.current.get(grp.groupKey);
        if (!el) continue;
        const prev = prevRectsRef.current.get(grp.groupKey);
        const newLeft = el.offsetLeft;
        const newTop = el.offsetTop;

        if (prev) {
          const dx = prev.left - newLeft;
          const dy = prev.top - newTop;
          if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
            el.getAnimations().forEach((a) => a.cancel());
            el.animate(
              [
                { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)` },
                { transform: "translate3d(0, 0, 0)" },
              ],
              {
                duration: 380,
                easing: "cubic-bezier(0.16, 1, 0.3, 1)",
              }
            );
          }
        } else if (!useLightEnter) {
          el.getAnimations().forEach((a) => a.cancel());
          el.animate(
            [
              {
                opacity: 0,
                transform: "scale(0.95) translateY(6px)",
              },
              {
                opacity: 1,
                transform: "scale(1) translateY(0)",
              },
            ],
            {
              duration: 340,
              easing: "cubic-bezier(0.16, 1, 0.3, 1)",
            }
          );
        }
      }
    }

    // Store fresh layout coordinates for the next filter/sort transition
    const fresh = new Map<string, TileRectSnapshot>();
    for (const grp of filteredGroups) {
      const el = cellRefs.current.get(grp.groupKey);
      if (!el) continue;
      fresh.set(grp.groupKey, {
        groupKey: grp.groupKey,
        left: el.offsetLeft,
        top: el.offsetTop,
        width: el.offsetWidth,
        height: el.offsetHeight,
        game: resolveActiveVariant(grp, activeVariantByGroup),
        variants: grp.variants,
      });
    }
    prevRectsRef.current = fresh;
    hasMountedGridRef.current = true;
  }, [activeVariantByGroup, filteredGroups, viewMode]);

  const setCellRef = useCallback((id: string, node: HTMLDivElement | null) => {
    if (node) cellRefs.current.set(id, node);
    else cellRefs.current.delete(id);
  }, []);

  return (
    <section className="library-full view-animate">
      {/* Clean Modern Library Header */}
      <div className="library-topbar">
        <div>
          <div className="page-title">{t("library_title")}</div>
          <div className="page-subtitle">
            {query.trim() || (hideCleanGames && cleanGroupCount > 0)
              ? t("games_shown", { shown: filteredGroups.length, total: groups.length })
              : t("games_detected", { n: groups.length })}
            {hideCleanGames && cleanGroupCount > 0 && (
              <> · {t("clean_hidden_count", { n: cleanGroupCount })}</>
            )}
            {totalReclaimableAcrossLibrary > 0 && (
              <>
                {" "}
                ·{" "}
                <strong style={{ color: "var(--theme-secondary)" }} className="num">
                  {formatBytes(totalReclaimableAcrossLibrary)}
                </strong>{" "}
                {t("ready_to_reclaim")}
              </>
            )}
          </div>
        </div>

        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <div className="search-box" style={{ width: 226 }}>
            <Search size={14} />
            <input
              className="search-input"
              placeholder={t("search_games")}
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
            />
            {query.length > 0 && (
              <button
                type="button"
                className="search-clear-btn"
                onClick={() => handleQueryChange("")}
                title={t("clear_search")}
                aria-label={t("clear_search")}
              >
                <X size={13} />
              </button>
            )}
          </div>

          <select
            className="form-select"
            style={{ width: 148, padding: "7px 10px", fontSize: 12.5 }}
            value={sortBy}
            onChange={(e) =>
              handleSortChange(e.target.value as "savings" | "size" | "name")
            }
            aria-label="Sort games"
          >
            <option value="savings">{t("sort_reducible")}</option>
            <option value="size">{t("sort_largest")}</option>
            <option value="name">{t("sort_name")}</option>
          </select>

          {/* Hide Clean Games Toggle */}
          <button
            type="button"
            className={`btn btn-sm hide-clean-btn ${hideCleanGames ? "active" : ""}`}
            aria-pressed={hideCleanGames}
            onClick={handleToggleHideClean}
            title={t("hide_clean_toggle")}
          >
            {hideCleanGames ? <EyeOff size={13} /> : <Eye size={13} />}
            <span>{t("hide_clean_toggle")}</span>
            {cleanGroupCount > 0 && (
              <span className="hide-clean-count num">{cleanGroupCount}</span>
            )}
          </button>

          {/* Grid / List View Switcher */}
          <div className="mode-segmented" role="group" aria-label="Library view mode">
            <button
              className={`mode-btn ${viewMode === "grid" ? "active" : ""}`}
              onClick={() => onChangeViewMode("grid")}
              title={t("view_tiles")}
              style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
            >
              <LayoutGrid size={13} />
              <span>{t("view_tiles")}</span>
            </button>
            <button
              className={`mode-btn ${viewMode === "list" ? "active" : ""}`}
              onClick={() => onChangeViewMode("list")}
              title={t("view_list")}
              style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
            >
              <List size={13} />
              <span>{t("view_list")}</span>
            </button>
          </div>

          {usageLevel <= 1 && totalSafeReclaimable > 0 && (
            <button
              className="btn btn-primary btn-sm"
              disabled={isAutoFixingAll}
              onClick={() => setConfirmFixAllOpen(true)}
            >
              {isAutoFixingAll ? (
                <Loader2 size={14} className="spin" />
              ) : (
                <Zap size={14} />
              )}
              <span>
                {isAutoFixingAll
                  ? t("fixing")
                  : t("fix_all", { size: formatBytes(totalSafeReclaimable) })}
              </span>
            </button>
          )}

          <button
            className={`btn ${usageLevel <= 1 && totalSafeReclaimable > 0 ? "" : "btn-primary"} btn-sm`}
            onClick={onOpenAddManualGame}
            title={t("add_manual_title")}
          >
            <FolderPlus size={14} />
            <span>{t("add_folder")}</span>
          </button>
        </div>
      </div>

      {/* Main Scrollable Grid or List (Right-click empty space to open Add Game Manually popup) */}
      <div className="library-scroll" onContextMenu={openEmptySpaceMenu}>
        {games.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">
              <LayoutGrid size={26} />
            </div>
            <div
              style={{
                fontWeight: 700,
                fontSize: 17,
                color: "var(--text-primary)",
              }}
            >
              {t("no_games_title")}
            </div>
            <div style={{ maxWidth: 400, fontSize: 13 }}>
              {t("no_games_desc")}
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn btn-primary" onClick={onOpenAddManualGame}>
                <FolderPlus size={15} />
                <span>{t("browse_game_folder")}</span>
              </button>
            </div>
          </div>
        ) : viewMode === "grid" ? (
          <div className="library-grid-stage">
            <div ref={gridRef} className="library-tile-grid">
              {exitingTiles.map((ghost) => {
                const ghostPlatform = resolveGamePlatform(
                  ghost.game,
                  platformOverrides
                );
                const ghostTabs = buildPlatformTabsForGroup(ghost.variants);
                return (
                  <div
                    key={ghost.uid}
                    className="tile-exit-ghost"
                    style={{
                      left: ghost.left,
                      top: ghost.top,
                      width: ghost.width,
                      height: ghost.height,
                    }}
                    aria-hidden="true"
                  >
                    <GameFrame3D
                      game={ghost.game}
                      localArtwork={resolveGroupArtwork(
                        ghost.game,
                        ghost.variants,
                        artworkMap
                      )}
                      separatedArt={resolveGroupSeparatedArt(
                        ghost.game,
                        ghost.variants,
                        separatedArtMap
                      )}
                      floatingTitleMode={floatingTitleMode}
                      floatingTitleConfig={floatingTitleConfigs[ghost.game.id]}
                      customFloatingLogo={lookupByGameId(customFloatingLogos, ghost.game.id)}
                      estimate={estimatesMap[ghost.game.id]}
                      platformId={ghostPlatform}
                      customPlatformIcon={lookupByGameId(customPlatformIcons, ghost.game.id)}
                      platformTabs={ghostTabs}
                      disable3D
                      variant="tile"
                    />
                  </div>
                );
              })}

              {filteredGroups.map((group) => {
                const activeGame = resolveActiveVariant(group, activeVariantByGroup);
                const isLifted =
                  liftedGameId !== null &&
                  group.variants.some((v) => v.id === liftedGameId);
                const platformId = resolveGamePlatform(activeGame, platformOverrides);
                const platformTabs = buildPlatformTabsForGroup(group.variants);
                const groupArtwork = resolveGroupArtwork(
                  activeGame,
                  group.variants,
                  artworkMap
                );
                const groupSeparatedArt = resolveGroupSeparatedArt(
                  activeGame,
                  group.variants,
                  separatedArtMap
                );
                return (
                  <div
                    key={group.groupKey}
                    ref={(node) => setCellRef(group.groupKey, node)}
                    data-game-group-key={group.groupKey}
                    data-game-tile-id={activeGame.id}
                    className={`tile-anim-cell ${isLifted ? "is-lifted" : ""}`}
                  >
                    <GameFrame3D
                      game={activeGame}
                      localArtwork={groupArtwork}
                      separatedArt={groupSeparatedArt}
                      floatingTitleMode={floatingTitleMode}
                      floatingTitleConfig={floatingTitleConfigs[activeGame.id]}
                      customFloatingLogo={lookupByGameId(customFloatingLogos, activeGame.id)}
                      estimate={estimatesMap[activeGame.id]}
                      platformId={platformId}
                      customPlatformIcon={lookupByGameId(customPlatformIcons, activeGame.id)}
                      platformTabs={platformTabs}
                      onSelectPlatformTab={(gameId) =>
                        onSelectGroupVariant(group.groupKey, gameId)
                      }
                      disable3D={!enable3DFrames}
                      variant="tile"
                      onClickFrame={() => {
                        const node = cellRefs.current.get(group.groupKey);
                        if (node) {
                          const r = node.getBoundingClientRect();
                          onSelectGame(activeGame, {
                            left: r.left,
                            top: r.top,
                            width: r.width,
                            height: r.height,
                          });
                        } else {
                          onSelectGame(activeGame);
                        }
                      }}
                      onContextMenuFrame={(e) => openContextMenu(e, activeGame)}
                      onChangeArtwork={() => onChangeArtwork(activeGame)}
                      onLaunchGame={() => void onLaunchGame(activeGame)}
                      onRemoveCustom={
                        activeGame.source === "custom"
                          ? () => onRemoveCustomFolder(activeGame.install_path)
                          : undefined
                      }
                    />
                  </div>
                );
              })}
            </div>

            {filteredGroups.length === 0 && (
              <div className="empty-state library-search-empty">
                {!query.trim() && hideCleanGames && cleanGroupCount > 0 ? (
                  <>
                    <div className="empty-icon" style={{ color: "var(--accent-emerald)" }}>
                      <CheckCircle2 size={26} />
                    </div>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 17,
                        color: "var(--text-primary)",
                      }}
                    >
                      {t("all_clean_hidden_title")}
                    </div>
                    <div style={{ maxWidth: 400, fontSize: 13 }}>
                      {t("all_clean_hidden_desc")}
                    </div>
                    <button
                      className="btn btn-primary btn-sm"
                      style={{ marginTop: 4 }}
                      onClick={handleToggleHideClean}
                    >
                      <Eye size={13} />
                      <span>{t("show_clean_btn")}</span>
                    </button>
                  </>
                ) : (
                  <>
                    <div className="empty-icon">
                      <Search size={24} />
                    </div>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 17,
                        color: "var(--text-primary)",
                      }}
                    >
                      {t("no_matches_title")}
                    </div>
                    <div style={{ maxWidth: 380, fontSize: 13 }}>
                      {t("no_matches_desc")}
                    </div>
                    <div className="row" style={{ gap: 8, marginTop: 4 }}>
                      {query.trim() && (
                        <button
                          className="btn btn-sm"
                          onClick={() => handleQueryChange("")}
                        >
                          {t("clear_search")}
                        </button>
                      )}
                      {hideCleanGames && cleanGroupCount > 0 && (
                        <button
                          className="btn btn-sm"
                          onClick={handleToggleHideClean}
                        >
                          <Eye size={13} />
                          <span>{t("show_clean_btn")}</span>
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="library-list-stage">
            <div className="library-list-stack">
              {sortedGroups.map((group) => {
                const isMatch = matchingGroupKeys.has(group.groupKey);
                const activeGame = resolveActiveVariant(group, activeVariantByGroup);
                const platformId = resolveGamePlatform(activeGame, platformOverrides);
                const platformTabs = buildPlatformTabsForGroup(group.variants);
                const groupArtwork = resolveGroupArtwork(
                  activeGame,
                  group.variants,
                  artworkMap
                );
                return (
                  <div
                    key={group.groupKey}
                    className={`library-list-item-anim ${isMatch ? "" : "is-filtered-out"}`}
                    aria-hidden={!isMatch}
                  >
                    <div className="library-list-item-inner">
                      <GameListRow
                        game={activeGame}
                        localArtwork={groupArtwork}
                        estimate={estimatesMap[activeGame.id]}
                        platformId={platformId}
                        customPlatformIcon={lookupByGameId(
                          customPlatformIcons,
                          activeGame.id
                        )}
                        platformTabs={platformTabs}
                        note={gameDetailsOverrides[activeGame.id]?.notes}
                        isLaunching={launchingGameId === activeGame.id}
                        tabbable={isMatch}
                        onSelect={onSelectGame}
                        onLaunch={(g) => void onLaunchGame(g)}
                        onSelectPlatformTab={(gameId) =>
                          onSelectGroupVariant(group.groupKey, gameId)
                        }
                        onRemoveCustom={onRemoveCustomFolder}
                        onChangeArtwork={onChangeArtwork}
                        onContextMenu={openContextMenu}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {filteredGroups.length === 0 && (
              <div className="empty-state library-search-empty">
                {!query.trim() && hideCleanGames && cleanGroupCount > 0 ? (
                  <>
                    <div className="empty-icon" style={{ color: "var(--accent-emerald)" }}>
                      <CheckCircle2 size={26} />
                    </div>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 17,
                        color: "var(--text-primary)",
                      }}
                    >
                      {t("all_clean_hidden_title")}
                    </div>
                    <div style={{ maxWidth: 400, fontSize: 13 }}>
                      {t("all_clean_hidden_desc")}
                    </div>
                    <button
                      className="btn btn-primary btn-sm"
                      style={{ marginTop: 4 }}
                      onClick={handleToggleHideClean}
                    >
                      <Eye size={13} />
                      <span>{t("show_clean_btn")}</span>
                    </button>
                  </>
                ) : (
                  <>
                    <div className="empty-icon">
                      <Search size={24} />
                    </div>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 17,
                        color: "var(--text-primary)",
                      }}
                    >
                      {t("no_matches_title")}
                    </div>
                    <div style={{ maxWidth: 380, fontSize: 13 }}>
                      {t("no_matches_desc")}
                    </div>
                    <div className="row" style={{ gap: 8, marginTop: 4 }}>
                      {query.trim() && (
                        <button
                          className="btn btn-sm"
                          onClick={() => handleQueryChange("")}
                        >
                          {t("clear_search")}
                        </button>
                      )}
                      {hideCleanGames && cleanGroupCount > 0 && (
                        <button
                          className="btn btn-sm"
                          onClick={handleToggleHideClean}
                        >
                          <Eye size={13} />
                          <span>{t("show_clean_btn")}</span>
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right-Click Tile / Row Platform & Icon Customization Context Menu */}
      {ctxMenu &&
        createPortal(
          <div
            className="tile-context-menu"
            style={{ left: ctxMenu.x, top: ctxMenu.y }}
            onPointerDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            role="menu"
          >
            <div className="tile-ctx-header">
              <span className="tile-ctx-title">{ctxMenu.game.name}</span>
              <span className="tile-ctx-sub">{t("ctx_customize_platform")}</span>
            </div>

            <button
              type="button"
              className="tile-ctx-action play-highlight"
              onClick={() => {
                const target = ctxMenu.game;
                setCtxMenu(null);
                void onLaunchGame(target);
              }}
            >
              <Play size={13} fill="currentColor" />
              <span>{t("ctx_launch_game")}</span>
            </button>

            <div className="tile-ctx-divider" />

            <div className="tile-ctx-grid">
              {PLATFORM_OPTIONS.map((p) => {
                const cur = resolveGamePlatform(ctxMenu.game, platformOverrides);
                const active = cur === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`tile-ctx-plat-btn ${active ? "active" : ""}`}
                    title={p.label}
                    onClick={() => {
                      onSetPlatformOverride(ctxMenu.game, p.id);
                      setCtxMenu(null);
                    }}
                  >
                    <span
                      className="tile-ctx-plat-badge"
                      style={{
                        background: p.badgeBg,
                        color: p.badgeFg,
                        borderColor: p.badgeBorder,
                      }}
                    >
                      <PlatformSvg platform={p.id} size={13} />
                    </span>
                    <span>{p.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            <div className="tile-ctx-divider" />

            <button
              type="button"
              className="tile-ctx-action"
              onClick={() => {
                const target = ctxMenu.game;
                setCtxMenu(null);
                onUploadCustomPlatformIcon(target);
              }}
            >
              <Upload size={13} />
              <span>{t("ctx_upload_icon")}</span>
            </button>

            {platformOverrides[ctxMenu.game.id] && (
              <button
                type="button"
                className="tile-ctx-action"
                onClick={() => {
                  const target = ctxMenu.game;
                  setCtxMenu(null);
                  onResetPlatformIcon(target);
                }}
              >
                <RotateCcw size={13} />
                <span>{t("ctx_reset_icon")}</span>
              </button>
            )}

            <div className="tile-ctx-divider" />

            <button
              type="button"
              className="tile-ctx-action"
              onClick={() => {
                const target = ctxMenu.game;
                setCtxMenu(null);
                onEditGameDetails(target);
              }}
            >
              <Pencil size={13} />
              <span>{t("ctx_edit_game")}</span>
            </button>

            <button
              type="button"
              className="tile-ctx-action"
              onClick={() => {
                const target = ctxMenu.game;
                setCtxMenu(null);
                onChangeArtwork(target);
              }}
            >
              <ImagePlus size={13} />
              <span>{t("ctx_cover_editor")}</span>
            </button>

            <button
              type="button"
              className="tile-ctx-action"
              onClick={() => {
                const p = ctxMenu.game.install_path;
                setCtxMenu(null);
                onRevealPath(p);
              }}
            >
              <FolderOpen size={13} />
              <span>{t("ctx_open_folder")}</span>
            </button>

            {ctxMenu.game.source === "custom" && (
              <button
                type="button"
                className="tile-ctx-action danger"
                onClick={() => {
                  const p = ctxMenu.game.install_path;
                  setCtxMenu(null);
                  onRemoveCustomFolder(p);
                }}
              >
                <Trash2 size={13} />
                <span>{t("ctx_remove_library")}</span>
              </button>
            )}
          </div>,
          document.body
        )}

      {/* Right-Click Empty Space Context Popup inside Game Library */}
      {emptyCtxMenu &&
        createPortal(
          <div
            className="tile-context-menu library-ctx-menu"
            style={{ left: emptyCtxMenu.x, top: emptyCtxMenu.y }}
            onPointerDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            role="menu"
          >
            <div className="tile-ctx-header">
              <span className="tile-ctx-title">{t("library_title")}</span>
              <span className="tile-ctx-sub">{t("ctx_library_sub")}</span>
            </div>

            <button
              type="button"
              className="tile-ctx-action primary-highlight"
              onClick={() => {
                setEmptyCtxMenu(null);
                onOpenAddManualGame();
              }}
            >
              <FolderPlus size={14} />
              <span>{t("ctx_add_manual")}</span>
            </button>

            <div className="tile-ctx-divider" />

            <button
              type="button"
              className="tile-ctx-action"
              style={{ justifyContent: "space-between" }}
              onClick={() => {
                setEmptyCtxMenu(null);
                handleToggleHideClean();
              }}
            >
              <span className="row" style={{ gap: 8 }}>
                {hideCleanGames ? <Eye size={13} /> : <EyeOff size={13} />}
                <span>{t("hide_clean_toggle")}</span>
              </span>
              {hideCleanGames && (
                <Check size={13} style={{ color: "var(--theme-secondary)" }} />
              )}
            </button>
          </div>,
          document.body
        )}

      {/* 1-Click Fix All Games Modal (Levels 0 & 1) */}
      {confirmFixAllOpen && (
        <div
          className="modal-backdrop"
          onClick={() => !isAutoFixingAll && setConfirmFixAllOpen(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{t("fix_all_title")}</div>
            <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
              {t("fix_all_body", {
                size: formatBytes(totalSafeReclaimable),
                games:
                  safeGameCount === 1
                    ? t("game_word_one")
                    : t("games_word", { n: safeGameCount }),
              })}
            </div>
            <div className="banner banner-emerald">
              <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>{t("fix_all_quarantine")}</div>
            </div>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button
                className="btn"
                onClick={() => setConfirmFixAllOpen(false)}
                disabled={isAutoFixingAll}
              >
                {t("cancel")}
              </button>
              <button
                className="btn btn-primary"
                disabled={isAutoFixingAll}
                onClick={async () => {
                  setConfirmFixAllOpen(false);
                  await onAutoFixAllGames();
                }}
              >
                <Zap size={14} />
                <span>
                  {t("fix_all_confirm", {
                    size: formatBytes(totalSafeReclaimable),
                  })}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
});
