import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Film,
  FolderOpen,
  Gauge,
  HardDrive,
  Info,
  Loader2,
  Play,
  Puzzle,
  RefreshCw,
  Scissors,
  Search,
  ShieldAlert,
  Sparkles,
  Tag,
  X,
  Zap,
} from "lucide-react";
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useAnimatedNumber } from "../hooks/useAnimatedNumber";
import type {
  AppSettings,
  GameInfo,
  NexusUserStatus,
  RemovalMode,
  ScanResult,
  TrimCandidate,
  TrimCategory,
} from "../types";
import {
  CATEGORY_META,
  formatBytes,
  lookupByGameId,
  SAFETY_META,
} from "../utils/format";
import {
  getTranslatedCategoryDescription,
  getTranslatedCategoryLabel,
  getTranslatedRemovalMode,
  getTranslatedSafetyLabel,
  translateLanguageName,
  translateScanReason,
  useI18n,
} from "../utils/i18n";
import { explainSafety } from "../utils/safetyInfo";
import {
  GameFrame3D,
  GameFrameShowcaseModal,
  type ReclaimEstimate,
} from "./GameFrame3D";
import {
  type GameLaunchOptionsPatch,
  GameOptimizeTab,
} from "./GameOptimizeTab";
import { InfoTooltip } from "./InfoTooltip";
import { ModsView } from "./ModsView";
import {
  getPlatformMeta,
  PlatformSvg,
  resolveGamePlatform,
} from "./PlatformIcons";

const ROW_HEIGHT = 56;
const OVERSCAN = 8;

interface ScannerViewProps {
  game: GameInfo | null;
  localArtwork: string | null | undefined;
  scanResult: ScanResult | null;
  isScanning: boolean;
  isTrimming: boolean;
  isLaunching?: boolean;
  settings: AppSettings;
  gameNote?: string | null;
  platformVariants?: GameInfo[];
  estimatesMap?: Record<string, ReclaimEstimate>;
  customPlatformIcons?: Record<string, string>;
  onSwitchVariant?: (game: GameInfo) => void;
  isFrostedModal?: boolean;
  hideHeroFrame?: boolean;
  onBack: () => void;
  onRescan: () => void;
  onRevealPath: (path: string) => void;
  onChangeArtwork: () => void;
  onEditDetails?: () => void;
  onLaunchGame?: () => void;
  onSaveGameLaunchOptions?: (
    game: GameInfo,
    patch: GameLaunchOptionsPatch
  ) => Promise<void>;
  onSwitchToFullCustomizability?: () => Promise<void>;
  onSaveNexusKey?: (apiKey: string) => Promise<NexusUserStatus>;
  onNotify?: (text: string, isError?: boolean) => void;
  onExecuteTrim: (
    selectedIds: string[],
    mode: RemovalMode,
    createVideoStubs: boolean
  ) => Promise<void>;
}

const FileRow = memo(function FileRow({
  candidate,
  checked,
  topOffset,
  showPowerMeta,
  onToggle,
  onReveal,
}: {
  candidate: TrimCandidate;
  checked: boolean;
  topOffset: number;
  showPowerMeta: boolean;
  onToggle: (id: string) => void;
  onReveal: (path: string) => void;
}) {
  const { lang, t } = useI18n();
  const catMeta = CATEGORY_META[candidate.category];
  const safetyMeta = SAFETY_META[candidate.safety];
  const translatedReason = translateScanReason(lang, candidate.reason);
  const safetyInfo = explainSafety(
    lang,
    candidate.safety,
    candidate.category,
    candidate.reason
  );

  return (
    <div
      className={`file-row ${checked ? "row-selected" : ""}`}
      style={{
        position: "absolute",
        top: topOffset,
        left: 0,
        right: 0,
        height: ROW_HEIGHT - 4,
      }}
      onClick={() => onToggle(candidate.id)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ display: "grid", placeItems: "center" }}
      >
        <input
          type="checkbox"
          className="checkbox"
          checked={checked}
          onChange={() => onToggle(candidate.id)}
        />
      </div>

      <div style={{ minWidth: 0 }}>
        <div className="row" style={{ gap: 6 }}>
          {candidate.is_video && (
            <Film
              size={13}
              style={{ color: "var(--accent-violet)", flexShrink: 0 }}
            />
          )}
          <span className="file-name">{candidate.file_name}</span>
          {showPowerMeta && (
            <span
              className={`pill ${
                candidate.matched_by === "curated" ? "pill-curated" : "badge-manual"
              }`}
              style={{ fontSize: 10, padding: "1px 6px" }}
            >
              {candidate.matched_by === "curated"
                ? t("profile_badge")
                : t("heuristic_badge")}
            </span>
          )}
        </div>
        <div className="file-meta-line">
          <span className="mono">{candidate.relative_path}</span> · {translatedReason}
        </div>
      </div>

      <div>
        <span className={`pill ${catMeta.colorClass}`}>
          {getTranslatedCategoryLabel(lang, candidate.category, true)}
        </span>
      </div>

      <div>
        <InfoTooltip
          title={safetyInfo.title}
          body={safetyInfo.body}
          detail={safetyInfo.detail}
          tip={safetyInfo.tip}
          tone={safetyInfo.tone}
        >
          <span className={`pill pill-explainable ${safetyMeta.badgeClass}`}>
            {candidate.safety === "caution" && <AlertTriangle size={10} />}
            {candidate.safety === "manual" && <Info size={10} />}
            <span>{getTranslatedSafetyLabel(lang, candidate.safety)}</span>
          </span>
        </InfoTooltip>
      </div>

      <div
        className="num"
        style={{ textAlign: "right", fontWeight: 700, fontSize: 13 }}
      >
        {formatBytes(candidate.size_bytes)}
      </div>

      <div onClick={(e) => e.stopPropagation()}>
        <button
          className="btn btn-ghost btn-icon file-row-action"
          title={t("reveal_explorer")}
          onClick={() => onReveal(candidate.full_path)}
        >
          <ExternalLink size={13} />
        </button>
      </div>
    </div>
  );
});

export function ScannerView({
  game,
  localArtwork,
  scanResult,
  isScanning,
  isTrimming,
  isLaunching = false,
  settings,
  gameNote,
  platformVariants,
  estimatesMap,
  customPlatformIcons,
  onSwitchVariant,
  isFrostedModal = false,
  hideHeroFrame = false,
  onBack,
  onRescan,
  onRevealPath,
  onChangeArtwork,
  onEditDetails,
  onLaunchGame,
  onSaveGameLaunchOptions,
  onSwitchToFullCustomizability,
  onSaveNexusKey,
  onNotify,
  onExecuteTrim,
}: ScannerViewProps) {
  const { lang, t } = useI18n();
  const usageLevel = settings.usage_level ?? 2;
  const [gameTab, setGameTab] = useState<"trim" | "optimize" | "mods">("trim");

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeCategory, setActiveCategory] = useState<"all" | TrimCategory>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearch = useDeferredValue(searchQuery);
  const [removalMode, setRemovalMode] = useState<RemovalMode>(
    usageLevel <= 1 ? "quarantine" : settings.default_removal_mode
  );
  const [createVideoStubs, setCreateVideoStubs] = useState<boolean>(
    settings.create_video_stubs_by_default
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [showProfileTip, setShowProfileTip] = useState(false);
  const [showcaseOpen, setShowcaseOpen] = useState(false);
  const [expandedFileList, setExpandedFileList] = useState(usageLevel >= 2);

  // Virtualized scroll state
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(500);

  useEffect(() => {
    setRemovalMode(usageLevel <= 1 ? "quarantine" : settings.default_removal_mode);
    setCreateVideoStubs(settings.create_video_stubs_by_default);
    setExpandedFileList(usageLevel >= 2);
  }, [
    usageLevel,
    settings.default_removal_mode,
    settings.create_video_stubs_by_default,
  ]);

  useEffect(() => {
    if (!scanResult) {
      setSelectedIds(new Set());
      return;
    }
    const initial = new Set<string>();
    for (const c of scanResult.candidates) {
      if (usageLevel < 3 && c.category === "large_media") continue;
      if (c.recommended_selected) {
        initial.add(c.id);
      }
    }
    setSelectedIds(initial);
    setActiveCategory("all");
    setSearchQuery("");
    setShowProfileTip(false);
    setScrollTop(0);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [scanResult, usageLevel]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const updateSize = () => setViewportHeight(el.clientHeight || 500);
    updateSize();
    const obs = new ResizeObserver(updateSize);
    obs.observe(el);
    return () => obs.disconnect();
  }, [scanResult, isScanning, expandedFileList]);

  // Filter out manual-only large_media unless user chose Level 3 ("ALL customization")
  const eligibleCandidates = useMemo(() => {
    if (!scanResult) return [];
    if (usageLevel >= 3) return scanResult.candidates;
    return scanResult.candidates.filter((c) => c.category !== "large_media");
  }, [scanResult, usageLevel]);

  // Pre-build a fast lowercase search haystack per candidate once per scan + language
  // so typing in the search bar stays instant even with thousands of detected files.
  const searchIndex = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of eligibleCandidates) {
      const parts = [
        c.file_name,
        c.relative_path,
        c.reason,
        translateScanReason(lang, c.reason),
        c.category,
        getTranslatedCategoryLabel(lang, c.category, false),
        c.safety,
        getTranslatedSafetyLabel(lang, c.safety),
      ];
      if (c.detected_language) {
        parts.push(c.detected_language, translateLanguageName(lang, c.detected_language));
      }
      map.set(c.id, parts.join(" ").toLowerCase());
    }
    return map;
  }, [eligibleCandidates, lang]);

  const visibleCandidates = useMemo(() => {
    const terms = deferredSearch
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    return eligibleCandidates.filter((c) => {
      if (activeCategory !== "all" && c.category !== activeCategory) {
        return false;
      }
      if (terms.length === 0) return true;
      const hay = searchIndex.get(c.id) ?? "";
      return terms.every((term) => hay.includes(term));
    });
  }, [eligibleCandidates, activeCategory, deferredSearch, searchIndex]);

  const languageGroups = useMemo(() => {
    const map = new Map<string, { lang: string; ids: string[]; bytes: number }>();
    for (const c of eligibleCandidates) {
      if (c.category === "languages" && c.detected_language) {
        const cur = map.get(c.detected_language) ?? {
          lang: c.detected_language,
          ids: [],
          bytes: 0,
        };
        cur.ids.push(c.id);
        cur.bytes += c.size_bytes;
        map.set(c.detected_language, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.bytes - a.bytes);
  }, [eligibleCandidates]);

  const categoryBuckets = useMemo(() => {
    const order: TrimCategory[] =
      usageLevel >= 3
        ? ["languages", "boot_videos", "optional_videos", "redist_bloat", "large_media"]
        : ["languages", "boot_videos", "optional_videos", "redist_bloat"];

    return order
      .map((cat) => {
        const items = eligibleCandidates.filter((c) => c.category === cat);
        const totalBytes = items.reduce((s, c) => s + c.size_bytes, 0);
        const selectedInCat = items.filter((c) => selectedIds.has(c.id));
        const selectedCatBytes = selectedInCat.reduce((s, c) => s + c.size_bytes, 0);
        const cautionItems = items.filter((c) => c.safety === "caution");
        const manualItems = items.filter((c) => c.safety === "manual");
        return {
          category: cat,
          items,
          totalBytes,
          selectedCount: selectedInCat.length,
          selectedBytes: selectedCatBytes,
          cautionCount: cautionItems.length,
          manualCount: manualItems.length,
          sampleCautionReason: cautionItems[0]?.reason ?? manualItems[0]?.reason,
        };
      })
      .filter((b) => b.items.length > 0);
  }, [eligibleCandidates, selectedIds, usageLevel]);

  const visibleRiskyCount = useMemo(
    () =>
      visibleCandidates.filter(
        (c) => c.safety === "caution" || c.safety === "manual"
      ).length,
    [visibleCandidates]
  );

  const { selectedCount, selectedBytes, selectedVideoCount } = useMemo(() => {
    let count = 0;
    let bytes = 0;
    let videos = 0;
    for (const c of eligibleCandidates) {
      if (selectedIds.has(c.id)) {
        count++;
        bytes += c.size_bytes;
        if (c.is_video) videos++;
      }
    }
    return { selectedCount: count, selectedBytes: bytes, selectedVideoCount: videos };
  }, [eligibleCandidates, selectedIds]);

  const animatedSelectedBytes = useAnimatedNumber(selectedBytes, 340);

  const toggleOne = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleCategoryBucket = useCallback((items: TrimCandidate[]) => {
    const ids = items.map((c) => c.id);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const anySelected = ids.some((id) => next.has(id));
      for (const id of ids) {
        if (anySelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }, []);

  const toggleLanguageGroup = useCallback((ids: string[]) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const allIn = ids.every((id) => next.has(id));
      for (const id of ids) {
        if (allIn) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }, []);

  const selectAllSafe = () => {
    setSelectedIds(
      new Set(
        eligibleCandidates.filter((c) => c.safety === "safe").map((c) => c.id)
      )
    );
  };

  const selectVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const c of visibleCandidates) next.add(c.id);
      return next;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());

  // Virtual window slice
  const totalHeight = visibleCandidates.length * ROW_HEIGHT;
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const endIdx = Math.min(
    visibleCandidates.length,
    Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + OVERSCAN
  );
  const windowedCandidates = visibleCandidates.slice(startIdx, endIdx);

  if (!game) {
    return (
      <div className="empty-state">
        <div className="empty-icon">
          <HardDrive size={26} />
        </div>
        <div style={{ fontSize: 18, fontWeight: 700, color: "var(--text-primary)" }}>
          {t("choose_game_scan")}
        </div>
      </div>
    );
  }

  const totalBytes = scanResult?.total_game_bytes ?? game.size_bytes;
  const remainingBytes = Math.max(0, totalBytes - selectedBytes);
  const savePct = totalBytes > 0 ? (selectedBytes / totalBytes) * 100 : 0;

  return (
    <div
      className={`scanner-pane ${isFrostedModal ? "scanner-frosted" : "view-animate"}`}
    >
      {/* Streamlined Header with Interactive 3D Picture Frame */}
      <div className="scanner-header">
        <div className="scanner-back-row">
          <button
            className="btn btn-ghost btn-sm"
            onClick={onBack}
            style={{ paddingLeft: 6 }}
          >
            <ArrowLeft size={14} />
            <span>{t("back_library")}</span>
          </button>

          {/* In-Game Section Tabs: Clean & Trim | Optimize | Mods */}
          <div className="mode-segmented game-detail-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={gameTab === "trim"}
              className={`mode-btn ${gameTab === "trim" ? "active" : ""}`}
              onClick={() => setGameTab("trim")}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <Scissors size={13} />
              <span>{t("game_tab_clean")}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={gameTab === "optimize"}
              className={`mode-btn ${gameTab === "optimize" ? "active" : ""}`}
              onClick={() => setGameTab("optimize")}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <Gauge size={13} />
              <span>{t("game_tab_optimize")}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={gameTab === "mods"}
              className={`mode-btn ${gameTab === "mods" ? "active" : ""}`}
              onClick={() => setGameTab("mods")}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <Puzzle size={13} />
              <span>{t("game_tab_mods")}</span>
            </button>
          </div>

          {isFrostedModal && (
            <button
              className="btn btn-ghost btn-icon frost-close-btn"
              onClick={onBack}
              title={`${t("close")} (Esc)`}
              aria-label={t("close")}
            >
              <X size={16} />
            </button>
          )}
        </div>

        <div className="scanner-hero-layout">
          <div
            data-frost-hero-slot=""
            style={{
              opacity: hideHeroFrame ? 0 : 1,
              flexShrink: 0,
            }}
          >
            <GameFrame3D
              game={game}
              localArtwork={localArtwork}
              disable3D={!settings.enable_3d_frames}
              variant="hero"
              onClickFrame={() => setShowcaseOpen(true)}
            />
          </div>

          <div className="scanner-hero-main">
            <div className="scanner-title-row">
              <div style={{ minWidth: 0 }}>
                <div className="scanner-title">
                  <span>{game.name}</span>
                  {scanResult?.matched_profile_name && usageLevel >= 1 && (
                    <button
                      className="pill pill-curated"
                      style={{
                        cursor: "pointer",
                        border: "1px solid rgba(16,217,152,0.28)",
                      }}
                      onClick={() => setShowProfileTip((v) => !v)}
                      title={t("toggle_profile_tips")}
                    >
                      <Sparkles size={11} />
                      <span>{scanResult.matched_profile_name}</span>
                      <Info size={11} />
                    </button>
                  )}
                  {game.anti_cheat && (
                    <InfoTooltip
                      title={t("anticheat_detected_title", { ac: game.anti_cheat })}
                      body={t("anticheat_detected_body")}
                      tip={t("tip_caution_tip")}
                      tone="caution"
                    >
                      <span className="pill pill-explainable pill-anticheat">
                        <ShieldAlert size={11} />
                        <span>{game.anti_cheat}</span>
                      </span>
                    </InfoTooltip>
                  )}
                  {gameNote && gameNote.trim() && (
                    <span className="game-note-pill" title={gameNote}>
                      <Tag size={10} />
                      <span>{gameNote}</span>
                    </span>
                  )}
                </div>
                {usageLevel >= 2 && (
                  <div className="scanner-path selectable">{game.install_path}</div>
                )}
              </div>

              <div className="row" style={{ flexShrink: 0 }}>
                {onLaunchGame && (
                  <button
                    className="btn btn-play btn-sm"
                    disabled={isLaunching}
                    onClick={onLaunchGame}
                    title={t("launch_game")}
                  >
                    {isLaunching ? (
                      <Loader2 size={13} className="spin" />
                    ) : (
                      <Play size={13} fill="currentColor" />
                    )}
                    <span>{isLaunching ? t("launching_game") : t("play_game")}</span>
                  </button>
                )}
                {usageLevel >= 1 && (
                  <button
                    className="btn btn-sm"
                    onClick={() => onRevealPath(game.install_path)}
                    title={t("open_folder")}
                  >
                    <FolderOpen size={14} />
                    <span>{t("open_folder")}</span>
                  </button>
                )}
                {gameTab === "trim" && (
                  <button
                    className="btn btn-sm"
                    onClick={onRescan}
                    disabled={isScanning}
                  >
                    <RefreshCw size={14} className={isScanning ? "spin" : ""} />
                    <span>{isScanning ? t("scanning_short") : t("rescan")}</span>
                  </button>
                )}
              </div>
            </div>

            {platformVariants && platformVariants.length > 1 && onSwitchVariant && (
              <div className="scanner-platform-bar">
                <span className="scanner-platform-bar-label">
                  {t("owned_on_platforms", { n: platformVariants.length })}
                </span>
                <div className="scanner-platform-tabs" role="tablist">
                  {platformVariants.map((variant) => {
                    const isActive = variant.id === game.id;
                    const pid = resolveGamePlatform(
                      variant,
                      settings.game_platform_overrides
                    );
                    const meta = getPlatformMeta(pid);
                    const customIcon = customPlatformIcons
                      ? lookupByGameId(customPlatformIcons, variant.id)
                      : undefined;
                    const est = estimatesMap?.[variant.id];
                    const variantSize = est?.gameBytes ?? variant.size_bytes;
                    const variantRed = est
                      ? est.safeBytes > 0
                        ? est.safeBytes
                        : est.totalBytes
                      : 0;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        className={`scanner-platform-tab${isActive ? " active" : ""}`}
                        style={
                          isActive
                            ? {
                                borderColor: meta.badgeBorder,
                                boxShadow: `0 0 12px ${meta.accent}33`,
                              }
                            : undefined
                        }
                        disabled={isTrimming}
                        title={variant.install_path}
                        onClick={() => {
                          if (!isActive) onSwitchVariant(variant);
                        }}
                      >
                        <span
                          className="scanner-platform-tab-ico"
                          style={{
                            background:
                              pid === "custom" && customIcon
                                ? "rgba(8, 12, 22, 0.9)"
                                : meta.badgeBg,
                            color: meta.badgeFg,
                          }}
                        >
                          {pid === "custom" && customIcon ? (
                            <img
                              src={customIcon}
                              alt={meta.label}
                              className="platform-custom-img"
                              draggable={false}
                            />
                          ) : (
                            <PlatformSvg
                              platform={pid === "custom" ? "pc" : pid}
                              size={11}
                            />
                          )}
                        </span>
                        <span>{meta.label}</span>
                        {variantSize > 0 && (
                          <span className="num" style={{ opacity: 0.72, fontSize: 10.5 }}>
                            {formatBytes(variantSize)}
                          </span>
                        )}
                        {variantRed > 0 && (
                          <span className="scanner-platform-tab-meta num">
                            -{formatBytes(variantRed)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Minimal Hero Storage Card */}
            {gameTab === "trim" && scanResult && (
              <div className="impact-card">
                <div className="impact-metrics">
                  <div
                    className="row"
                    style={{ gap: 16, flexWrap: "wrap", alignItems: "baseline" }}
                  >
                    <div className="impact-stat-big num">
                      -{formatBytes(Math.round(animatedSelectedBytes))}
                    </div>
                    <div
                      style={{ fontSize: 12.5, color: "var(--text-secondary)" }}
                      className="num"
                    >
                      <strong style={{ color: "var(--text-primary)" }}>
                        {formatBytes(totalBytes)}
                      </strong>{" "}
                      →{" "}
                      <strong style={{ color: "var(--text-primary)" }}>
                        {formatBytes(remainingBytes)}
                      </strong>{" "}
                      ({t("smaller_pct", { pct: savePct.toFixed(1) })})
                    </div>
                  </div>
                  <div
                    style={{ fontSize: 11.5, color: "var(--text-muted)" }}
                    className="num"
                  >
                    {usageLevel >= 3
                      ? `${t("files_count", {
                          n: scanResult.total_files_scanned.toLocaleString(),
                        })} · ${scanResult.scan_duration_ms} ms · `
                      : ""}
                    {t("keeping_langs", {
                      langs: settings.keep_languages
                        .map((l) => l.toUpperCase())
                        .join(", "),
                    })}
                  </div>
                </div>

                <div className="impact-bar-track">
                  <div
                    className="impact-bar-keep"
                    style={{ width: `${Math.max(0, 100 - savePct)}%` }}
                  />
                  <div
                    className="impact-bar-save"
                    style={{ width: `${Math.min(100, savePct)}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Category Tabs (shown when inspecting individual files) */}
        {gameTab === "trim" && scanResult && expandedFileList && eligibleCandidates.length > 0 && (
          <div className="category-tabs">
            <button
              className={`cat-tab ${activeCategory === "all" ? "active" : ""}`}
              onClick={() => {
                setActiveCategory("all");
                setScrollTop(0);
                if (scrollRef.current) scrollRef.current.scrollTop = 0;
              }}
            >
              <span>
                {t("all_categories")} ({eligibleCandidates.length})
              </span>
              <span className="cat-tab-size num">
                {formatBytes(
                  eligibleCandidates.reduce((sum, c) => sum + c.size_bytes, 0)
                )}
              </span>
            </button>

            {categoryBuckets.map((b) => {
              const hasRisk = b.cautionCount > 0 || b.manualCount > 0;
              const riskSafety = b.cautionCount > 0 ? "caution" : "manual";
              const riskInfo = hasRisk
                ? explainSafety(lang, riskSafety, b.category, b.sampleCautionReason)
                : null;
              const translatedSampleReason = b.sampleCautionReason
                ? translateScanReason(lang, b.sampleCautionReason)
                : undefined;
              const tabBtn = (
                <button
                  className={`cat-tab ${
                    activeCategory === b.category ? "active" : ""
                  }`}
                  onClick={() => {
                    setActiveCategory(b.category);
                    setScrollTop(0);
                    if (scrollRef.current) scrollRef.current.scrollTop = 0;
                  }}
                >
                  {b.cautionCount > 0 && (
                    <AlertTriangle
                      size={11}
                      style={{ color: "var(--accent-amber)", flexShrink: 0 }}
                    />
                  )}
                  {b.cautionCount === 0 && b.manualCount > 0 && (
                    <Info
                      size={11}
                      style={{ color: "var(--accent-violet)", flexShrink: 0 }}
                    />
                  )}
                  <span>
                    {getTranslatedCategoryLabel(lang, b.category, true)} ({b.items.length})
                  </span>
                  <span className="cat-tab-size num">
                    {formatBytes(b.totalBytes)}
                  </span>
                </button>
              );

              return (
                <InfoTooltip
                  key={b.category}
                  title={
                    riskInfo
                      ? `${getTranslatedCategoryLabel(lang, b.category)} · ${riskInfo.title}`
                      : getTranslatedCategoryLabel(lang, b.category)
                  }
                  body={
                    riskInfo
                      ? riskInfo.body
                      : getTranslatedCategoryDescription(lang, b.category)
                  }
                  detail={
                    riskInfo
                      ? b.cautionCount > 0
                        ? `${b.cautionCount} ${getTranslatedSafetyLabel(lang, "caution")}${
                            translatedSampleReason ? ` — ${translatedSampleReason}` : ""
                          }`
                        : `${b.manualCount} ${getTranslatedSafetyLabel(lang, "manual")}`
                      : undefined
                  }
                  tip={riskInfo?.tip}
                  tone={riskInfo ? riskInfo.tone : "neutral"}
                >
                  {tabBtn}
                </InfoTooltip>
              );
            })}
          </div>
        )}

        {/* Compact Anti-cheat alert */}
        {gameTab === "trim" && game.anti_cheat && (
          <div className="banner banner-amber">
            <ShieldAlert size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>{t("anticheat_banner_strong", { ac: game.anti_cheat })}</strong>{" "}
              {t("anticheat_banner_body")}
            </div>
          </div>
        )}

        {/* Expandable Profile Tip */}
        {gameTab === "trim" && showProfileTip && scanResult?.matched_profile_notes && (
          <div className="banner banner-emerald">
            <Info size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>{scanResult.matched_profile_notes}</div>
          </div>
        )}
      </div>

      {/* Per-Game Optimize Tab, Mods Tab, OR Trim Loading/Clean/Content Body */}
      {gameTab === "optimize" ? (
        <GameOptimizeTab
          game={game}
          settings={settings}
          onSaveGameLaunchOptions={
            onSaveGameLaunchOptions ?? (async () => {})
          }
          onSwitchToFullCustomizability={
            onSwitchToFullCustomizability ?? (async () => {})
          }
          onRevealPath={onRevealPath}
          onNotify={onNotify ?? (() => {})}
        />
      ) : gameTab === "mods" ? (
        <ModsView
          games={[game]}
          lockedGame={game}
          embedded
          enable3DFrames={settings.enable_3d_frames}
          hasNexusApiKey={Boolean(settings.nexus_api_key?.trim())}
          onSaveNexusKey={
            onSaveNexusKey ??
            (async () => ({
              connected: false,
              username: null,
              is_premium: false,
              is_supporter: false,
            }))
          }
          onRevealPath={onRevealPath}
          onNotify={onNotify ?? (() => {})}
        />
      ) : isScanning ? (
        <div className="skeleton-list">
          <div
            className="row"
            style={{ color: "var(--text-secondary)", fontSize: 12.5, marginBottom: 4 }}
          >
            <Loader2
              size={15}
              className="spin"
              style={{ color: "var(--accent-emerald)" }}
            />
            <span>{t("scanning_game", { name: game.name })}</span>
          </div>
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="skeleton-row"
              style={{ opacity: 1 - i * 0.12 }}
            />
          ))}
        </div>
      ) : !scanResult ? (
        <div className="empty-state">
          <button className="btn btn-primary" onClick={onRescan}>
            {t("scan_game_btn")}
          </button>
        </div>
      ) : eligibleCandidates.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon" style={{ color: "var(--accent-emerald)" }}>
            <CheckCircle2 size={28} />
          </div>
          <div style={{ fontSize: 17, fontWeight: 700, color: "var(--text-primary)" }}>
            {t("already_clean_title")}
          </div>
          <div style={{ maxWidth: 380, fontSize: 13 }}>
            {t("already_clean_desc")}
          </div>
        </div>
      ) : !expandedFileList ? (
        /* ==============================================================
           SIMPLIFIED MODES: LEVEL 0 ("Ugh, fix it") & LEVEL 1 ("Guided")
           ============================================================== */
        <div className="page-scroll" style={{ paddingTop: 20 }}>
          {usageLevel === 0 ? (
            /* LEVEL 0: Super clean 1-click Auto-Fix card */
            <div className="autofix-card view-animate">
              <div className="autofix-badge">
                <Zap size={14} />
                <span>{t("autofix_badge")}</span>
              </div>
              <div className="autofix-headline num">
                {t("autofix_headline", {
                  size: formatBytes(Math.round(animatedSelectedBytes)),
                })}
              </div>
              <div style={{ fontSize: 13, color: "var(--text-secondary)", maxWidth: 460 }}>
                {t("autofix_desc")}
              </div>

              <div className="autofix-summary-pills">
                {categoryBuckets.map((b) => {
                  if (b.selectedCount === 0) return null;
                  const meta = CATEGORY_META[b.category];
                  return (
                    <span
                      key={b.category}
                      className={`pill ${meta.colorClass}`}
                      style={{ padding: "5px 11px", fontSize: 12 }}
                    >
                      <span>
                        {b.selectedCount} {getTranslatedCategoryLabel(lang, b.category, true)}
                      </span>
                      <strong className="num">· {formatBytes(b.selectedBytes)}</strong>
                    </span>
                  );
                })}
              </div>

              <div className="row" style={{ marginTop: 8, gap: 12 }}>
                <button
                  className="btn btn-primary"
                  style={{ padding: "11px 24px", fontSize: 14 }}
                  disabled={selectedCount === 0 || isTrimming}
                  onClick={() => setConfirmOpen(true)}
                >
                  {isTrimming ? (
                    <Loader2 size={16} className="spin" />
                  ) : (
                    <Zap size={16} />
                  )}
                  <span>
                    {isTrimming
                      ? t("fixing")
                      : t("fix_this_game", {
                          size: formatBytes(Math.round(animatedSelectedBytes)),
                        })}
                  </span>
                </button>
              </div>

              <button
                className="btn btn-ghost btn-sm"
                style={{ marginTop: 6 }}
                onClick={() => setExpandedFileList(true)}
              >
                <ChevronDown size={14} />
                <span>{t("peek_files", { n: eligibleCandidates.length })}</span>
              </button>
            </div>
          ) : (
            /* LEVEL 1: Guided Category Cards + Language Quick Toggles */
            <div className="stack-md view-animate" style={{ maxWidth: 880 }}>
              <div className="row-between" style={{ flexWrap: "wrap" }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>
                    {t("guided_title")}
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                    {t("guided_sub")}
                  </div>
                </div>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => setExpandedFileList(true)}
                >
                  <ChevronDown size={14} />
                  <span>{t("inspect_files", { n: eligibleCandidates.length })}</span>
                </button>
              </div>

              <div className="guided-cat-grid">
                {categoryBuckets.map((b) => {
                  const meta = CATEGORY_META[b.category];
                  const active = b.selectedCount > 0;
                  const hasCaution = b.cautionCount > 0;
                  const hasManual = b.manualCount > 0;
                  const cardRiskInfo =
                    hasCaution || hasManual
                      ? explainSafety(
                          lang,
                          hasCaution ? "caution" : "manual",
                          b.category,
                          b.sampleCautionReason
                        )
                      : null;
                  const translatedSampleReason = b.sampleCautionReason
                    ? translateScanReason(lang, b.sampleCautionReason)
                    : undefined;
                  return (
                    <InfoTooltip
                      key={b.category}
                      inline={false}
                      disabled={!cardRiskInfo}
                      title={cardRiskInfo?.title ?? ""}
                      body={cardRiskInfo?.body ?? ""}
                      detail={
                        hasCaution
                          ? `${b.cautionCount} ${getTranslatedSafetyLabel(lang, "caution")}${
                              translatedSampleReason ? ` — ${translatedSampleReason}` : ""
                            }`
                          : hasManual
                            ? `${b.manualCount} ${getTranslatedSafetyLabel(lang, "manual")}`
                            : undefined
                      }
                      tip={cardRiskInfo?.tip}
                      tone={cardRiskInfo?.tone ?? "neutral"}
                    >
                      <button
                        className={`guided-cat-card ${active ? "active" : ""}`}
                        style={{ width: "100%" }}
                        onClick={() => toggleCategoryBucket(b.items)}
                      >
                        <div className="row-between" style={{ width: "100%", gap: 6 }}>
                          <div className="row" style={{ gap: 5, flexWrap: "wrap" }}>
                            <span className={`pill ${meta.colorClass}`}>
                              {getTranslatedCategoryLabel(lang, b.category, true)}
                            </span>
                            {hasCaution && (
                              <span
                                className="pill badge-caution"
                                style={{ fontSize: 10, padding: "2px 6px", gap: 3 }}
                              >
                                <AlertTriangle size={9} />
                                <span>{getTranslatedSafetyLabel(lang, "caution")}</span>
                              </span>
                            )}
                            {!hasCaution && hasManual && (
                              <span
                                className="pill badge-manual"
                                style={{ fontSize: 10, padding: "2px 6px", gap: 3 }}
                              >
                                <Info size={9} />
                                <span>{getTranslatedSafetyLabel(lang, "manual")}</span>
                              </span>
                            )}
                          </div>
                          <span className={`guided-check ${active ? "on" : ""}`}>
                            {active && <Check size={12} />}
                          </span>
                        </div>
                        <div
                          className="num"
                          style={{
                            fontSize: 20,
                            fontWeight: 800,
                            color: active ? "var(--accent-emerald)" : "var(--text-muted)",
                            marginTop: 6,
                          }}
                        >
                          {active ? `-${formatBytes(b.selectedBytes)}` : formatBytes(b.totalBytes)}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                          {b.items.length === 1
                            ? t("file_one")
                            : t("files_count", { n: b.items.length })}{" "}
                          · {getTranslatedCategoryDescription(lang, b.category)}
                        </div>
                      </button>
                    </InfoTooltip>
                  );
                })}
              </div>

              {languageGroups.length > 0 && (
                <div className="card stack-sm">
                  <div style={{ fontWeight: 600, fontSize: 13 }}>
                    {t("toggle_langs_remove")}
                  </div>
                  <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
                    {languageGroups.map((g) => {
                      const allSelected = g.ids.every((id) => selectedIds.has(id));
                      return (
                        <button
                          key={g.lang}
                          className={`lang-chip ${allSelected ? "all-selected" : ""}`}
                          onClick={() => toggleLanguageGroup(g.ids)}
                        >
                          <span>{translateLanguageName(lang, g.lang)}</span>
                          <span className="num" style={{ opacity: 0.85 }}>
                            {formatBytes(g.bytes)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="row" style={{ justifyContent: "flex-end", marginTop: 4 }}>
                <button
                  className="btn btn-primary"
                  style={{ padding: "10px 22px", fontSize: 13.5 }}
                  disabled={selectedCount === 0 || isTrimming}
                  onClick={() => setConfirmOpen(true)}
                >
                  {isTrimming ? (
                    <Loader2 size={15} className="spin" />
                  ) : (
                    <Scissors size={15} />
                  )}
                  <span>
                    {isTrimming
                      ? t("trimming")
                      : t("trim_selected_size", {
                          size: formatBytes(Math.round(animatedSelectedBytes)),
                        })}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ==============================================================
           DETAILED FILE TABLE (LEVELS 2 & 3, OR EXPANDED FROM 0/1)
           ============================================================== */
        <>
          {(activeCategory === "all" || activeCategory === "languages") &&
            languageGroups.length > 0 && (
              <div className="lang-chips-row">
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: "var(--text-muted)",
                    marginRight: 2,
                  }}
                >
                  {t("languages_label")}
                </span>
                {languageGroups.map((g) => {
                  const allSelected = g.ids.every((id) => selectedIds.has(id));
                  return (
                    <button
                      key={g.lang}
                      className={`lang-chip ${allSelected ? "all-selected" : ""}`}
                      onClick={() => toggleLanguageGroup(g.ids)}
                    >
                      <span>{translateLanguageName(lang, g.lang)}</span>
                      <span className="num" style={{ opacity: 0.85 }}>
                        {formatBytes(g.bytes)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

          <div className="table-toolbar">
            <div className="row" style={{ gap: 8 }}>
              <div className="search-box" style={{ width: 250 }}>
                <Search size={14} />
                <input
                  className="search-input"
                  placeholder={t("filter_files")}
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setScrollTop(0);
                    if (scrollRef.current) scrollRef.current.scrollTop = 0;
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    style={{ width: 22, height: 22, padding: 0, flexShrink: 0 }}
                    title={t("clear")}
                    aria-label={t("clear")}
                    onClick={() => {
                      setSearchQuery("");
                      setScrollTop(0);
                      if (scrollRef.current) scrollRef.current.scrollTop = 0;
                    }}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
              {usageLevel <= 1 && (
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => setExpandedFileList(false)}
                >
                  <ChevronUp size={13} />
                  <span>{t("simple_view")}</span>
                </button>
              )}
            </div>

            <div className="row" style={{ gap: 6 }}>
              <InfoTooltip
                title={t("safety_safe")}
                body={t("tip_safe_only_info")}
                tone="safe"
              >
                <button className="btn btn-sm" onClick={selectAllSafe}>
                  {t("safe_only")}
                </button>
              </InfoTooltip>
              <InfoTooltip
                disabled={visibleRiskyCount === 0}
                title={t("tip_why_caution")}
                body={t("tip_select_all_caution", { n: visibleRiskyCount })}
                tip={t("tip_caution_tip")}
                tone="caution"
              >
                <button className="btn btn-sm" onClick={selectVisible}>
                  {t("select_all_n", { n: visibleCandidates.length })}
                </button>
              </InfoTooltip>
              <button className="btn btn-ghost btn-sm" onClick={clearSelection}>
                {t("clear")}
              </button>
            </div>
          </div>

          {/* Virtualized 60+ FPS File List */}
          <div
            ref={scrollRef}
            className="candidates-scroll"
            onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
          >
            {visibleCandidates.length === 0 ? (
              <div
                className="empty-state"
                style={{ minHeight: 180, padding: "28px 16px" }}
              >
                <Search size={22} style={{ color: "var(--text-muted)" }} />
                <div style={{ fontSize: 13.5, color: "var(--text-secondary)" }}>
                  {searchQuery.trim()
                    ? `No files match "${searchQuery.trim()}"`
                    : t("already_clean_title")}
                </div>
                {(searchQuery.trim() || activeCategory !== "all") && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setSearchQuery("");
                      setActiveCategory("all");
                      setScrollTop(0);
                      if (scrollRef.current) scrollRef.current.scrollTop = 0;
                    }}
                  >
                    {t("clear")}
                  </button>
                )}
              </div>
            ) : (
              <div style={{ position: "relative", height: totalHeight }}>
                {windowedCandidates.map((c, idx) => (
                  <FileRow
                    key={c.id}
                    candidate={c}
                    checked={selectedIds.has(c.id)}
                    topOffset={(startIdx + idx) * ROW_HEIGHT}
                    showPowerMeta={usageLevel >= 3}
                    onToggle={toggleOne}
                    onReveal={onRevealPath}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Floating Frosted-Glass Trim Dock */}
          <div className="trim-dock-wrap">
            <div className="trim-dock">
              <div className="row" style={{ gap: 12 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }} className="num">
                    {t("selected_count", { n: selectedCount })} ·{" "}
                    <span style={{ color: "var(--accent-emerald)" }}>
                      {formatBytes(Math.round(animatedSelectedBytes))}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                    {getTranslatedRemovalMode(lang, removalMode).hint}
                  </div>
                </div>
              </div>

              <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
                {usageLevel >= 2 && selectedVideoCount > 0 && (
                  <InfoTooltip
                    title={t("video_stubs_title")}
                    body={t("tip_stub_info")}
                    tone="neutral"
                  >
                    <label className="stub-toggle">
                      <input
                        type="checkbox"
                        className="checkbox"
                        checked={createVideoStubs}
                        onChange={(e) => setCreateVideoStubs(e.target.checked)}
                      />
                      <span>{t("video_stubs_count", { n: selectedVideoCount })}</span>
                    </label>
                  </InfoTooltip>
                )}

                {usageLevel >= 2 && (
                  <div
                    className="mode-segmented"
                    role="group"
                    aria-label={t("removal_mode_aria")}
                  >
                    {(
                      ["quarantine", "recycle_bin", "permanent"] as RemovalMode[]
                    ).map((mode) => {
                      const info = getTranslatedRemovalMode(lang, mode);
                      return (
                        <InfoTooltip
                          key={mode}
                          title={info.label}
                          body={
                            mode === "permanent"
                              ? t("tip_permanent_warn")
                              : info.hint
                          }
                          tone={
                            mode === "permanent"
                              ? "danger"
                              : mode === "quarantine"
                                ? "safe"
                                : "neutral"
                          }
                        >
                          <button
                            className={`mode-btn ${
                              removalMode === mode ? "active" : ""
                            } ${mode === "permanent" ? "danger" : ""}`}
                            onClick={() => setRemovalMode(mode)}
                          >
                            {info.label}
                          </button>
                        </InfoTooltip>
                      );
                    })}
                  </div>
                )}

                <button
                  className={`btn ${
                    removalMode === "permanent" ? "btn-danger" : "btn-primary"
                  }`}
                  disabled={selectedCount === 0 || isTrimming}
                  onClick={() => setConfirmOpen(true)}
                >
                  {isTrimming ? (
                    <Loader2 size={15} className="spin" />
                  ) : (
                    <Scissors size={15} />
                  )}
                  <span>
                    {isTrimming
                      ? t("trimming")
                      : `${t("trim_selected")} · ${formatBytes(Math.round(animatedSelectedBytes))}`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Confirm Trim Modal (portaled to body so frosted modal backdrop/overflow never clips it) */}
      {confirmOpen &&
        createPortal(
          <div
            className="modal-backdrop"
            onClick={() => !isTrimming && setConfirmOpen(false)}
          >
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="modal-title">
                {t("confirm_trim_title", { name: game.name })}
              </div>

              <div style={{ color: "var(--text-secondary)", fontSize: 13 }}>
                {t("confirm_trim_summary", {
                  count:
                    selectedCount === 1
                      ? t("file_one")
                      : t("files_count", { n: selectedCount }),
                  size: formatBytes(selectedBytes),
                  mode: getTranslatedRemovalMode(lang, removalMode).label,
                })}
              </div>

              {removalMode === "quarantine" && (
                <div className="banner banner-emerald">
                  <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                  <div>
                    {t("confirm_trim_quarantine", { dir: settings.quarantine_dir })}
                  </div>
                </div>
              )}

              {removalMode === "permanent" && (
                <div className="banner banner-rose">
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                  <div>
                    <strong>{t("confirm_trim_permanent_strong")}</strong>{" "}
                    {t("confirm_trim_permanent_hint")}
                  </div>
                </div>
              )}

              {createVideoStubs && selectedVideoCount > 0 && (
                <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                  • {t("confirm_trim_stubs", { n: selectedVideoCount })}
                </div>
              )}

              <div className="row" style={{ justifyContent: "flex-end", marginTop: 4 }}>
                <button
                  className="btn"
                  onClick={() => setConfirmOpen(false)}
                  disabled={isTrimming}
                >
                  {t("cancel")}
                </button>
                <button
                  className={`btn ${
                    removalMode === "permanent" ? "btn-danger" : "btn-primary"
                  }`}
                  disabled={isTrimming}
                  onClick={async () => {
                    setConfirmOpen(false);
                    await onExecuteTrim(
                      Array.from(selectedIds),
                      removalMode,
                      createVideoStubs
                    );
                  }}
                >
                  <Scissors size={14} />
                  <span>
                    {removalMode === "permanent"
                      ? t("btn_delete_perm")
                      : removalMode === "recycle_bin"
                        ? t("btn_recycle_bin")
                        : t("btn_move_quarantine")}
                  </span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Interactive 3D Picture Frame Showcase Modal (portaled cleanly above frost sheet) */}
      {showcaseOpen &&
        createPortal(
          <GameFrameShowcaseModal
            game={game}
            localArtwork={localArtwork}
            onClose={() => setShowcaseOpen(false)}
            onChangeArtwork={onChangeArtwork}
            onEditDetails={onEditDetails}
          />,
          document.body
        )}
    </div>
  );
}
