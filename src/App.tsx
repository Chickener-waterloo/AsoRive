import { AlertCircle, CheckCircle2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { BootScreen } from "./components/BootScreen";
import { ControllerHud } from "./components/ControllerHud";
import { CoverEditorModal } from "./components/CoverEditorModal";
import { FaqView } from "./components/FaqView";
import {
  type EditGameDetailsPayload,
  GameDetailsModal,
  type ManualGamePayload,
} from "./components/GameDetailsModal";
import { FirstRunModal } from "./components/FirstRunModal";
import type { ReclaimEstimate, TilePlatformTab } from "./components/GameFrame3D";
import { GameFrostModal, type TileOriginRect } from "./components/GameFrostModal";
import type { GameLaunchOptionsPatch } from "./components/GameOptimizeTab";
import { GameListPanel, type LibraryViewMode } from "./components/GameListPanel";
import {
  getPlatformMeta,
  type PlatformId,
  resolveGamePlatform,
} from "./components/PlatformIcons";
import { OptimizeView } from "./components/OptimizeView";
import { ProfilesView } from "./components/ProfilesView";
import { QuarantineView } from "./components/QuarantineView";
import { ScannerView } from "./components/ScannerView";
import { Sidebar, type NavTab } from "./components/Sidebar";
import { SettingsView } from "./components/SettingsView";
import { useGamepadNavigation } from "./hooks/useGamepadNavigation";
import type {
  AppEnvironmentInfo,
  AppSettings,
  GameDetailsOverride,
  GameInfo,
  GameProfile,
  LanguageOption,
  OptimizationProfile,
  OptimizerPreferences,
  QuarantineBatch,
  RemovalMode,
  ScanResult,
  SeparatedTileArt,
  SteamLibraryStatus,
} from "./types";
import { formatBytes, lookupByGameId, sanitizeGameId } from "./utils/format";
import {
  buildGameGroups,
  resolveGroupArtwork,
  resolveGroupSeparatedArt,
} from "./utils/gameGroups";
import {
  type AnyI18nKey,
  I18nProvider,
  loadCachedUiLang,
  normalizeUiLang,
  saveCachedUiLang,
  translate,
} from "./utils/i18n";
import {
  applyAppThemeCssVars,
  loadCachedShowBoot,
  loadCachedThemeColors,
  saveCachedShowBoot,
  saveCachedThemeColors,
} from "./utils/themes";

interface ToastMessage {
  id: number;
  text: string;
  isError?: boolean;
  actionLabel?: string;
  onAction?: () => void;
}

const CACHED_COLORS = loadCachedThemeColors();
const CACHED_SHOW_BOOT = loadCachedShowBoot();
const CACHED_UI_LANG = loadCachedUiLang();

const DEFAULT_OPT_PREFS: OptimizerPreferences = {
  profile: "balanced",
  show_hardware_telemetry: true,
  show_system_tweaks: true,
  show_per_game_optimizer: true,
  default_high_perf_gpu: true,
  default_disable_fso: false,
  default_high_priority: false,
  show_config_finder: true,
  show_vendor_caches: true,
};

const DEFAULT_SETTINGS: AppSettings = {
  keep_languages: ["en"],
  quarantine_dir: "",
  default_removal_mode: "quarantine",
  create_video_stubs_by_default: false,
  large_media_threshold_mb: 25,
  custom_game_paths: [],
  total_lifetime_saved_bytes: 0,
  show_boot_screen: CACHED_SHOW_BOOT,
  usage_level: 2,
  ignore_patterns: [],
  enable_3d_frames: true,
  auto_select_caution: false,
  onboarding_completed: true,
  app_color: CACHED_COLORS.app_color,
  boot_gem_color: CACHED_COLORS.boot_gem_color,
  icon_color: CACHED_COLORS.icon_color,
  game_platform_overrides: {},
  enabled_platforms: [
    "steam",
    "epic",
    "ea",
    "ubisoft",
    "gog",
    "xbox",
    "battlenet",
    "riot",
    "rockstar",
  ],
  steamgriddb_api_key: "",
  floating_tile_logos: false,
  game_floating_titles: {},
  ui_language: CACHED_UI_LANG,
  game_details_overrides: {},
  hide_clean_games: false,
  opt_onboarding_completed: false,
  opt_prefs: DEFAULT_OPT_PREFS,
};

function normWinPath(p: string): string {
  return p.trim().replace(/[\\/]+$/, "").toLowerCase();
}

function applyGameDetailsOverride(
  g: GameInfo,
  overrides?: Record<string, GameDetailsOverride>
): GameInfo {
  const ov = overrides?.[g.id];
  if (!ov) return g;
  const nextName = ov.display_name?.trim() || g.name;
  const nextAppId = ov.steam_app_id?.trim() || g.steam_app_id;
  if (nextName === g.name && nextAppId === g.steam_app_id) return g;
  return {
    ...g,
    name: nextName,
    steam_app_id: nextAppId,
  };
}

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>("games");
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [languages, setLanguages] = useState<LanguageOption[]>([]);
  const [rawGames, setRawGames] = useState<GameInfo[]>([]);
  const [steamStatus, setSteamStatus] = useState<SteamLibraryStatus | null>(null);
  const [installedPlatforms, setInstalledPlatforms] = useState<Record<string, boolean>>({});
  const installedPlatformsRef = useRef<Record<string, boolean>>({});
  const [profiles, setProfiles] = useState<GameProfile[]>([]);
  const [quarantineBatches, setQuarantineBatches] = useState<QuarantineBatch[]>([]);
  const [appEnv, setAppEnv] = useState<AppEnvironmentInfo | null>(null);

  const [selectedGame, setSelectedGame] = useState<GameInfo | null>(null);
  const [activeVariantByGroup, setActiveVariantByGroup] = useState<Record<string, string>>({});
  const [coverEditorGame, setCoverEditorGame] = useState<GameInfo | null>(null);
  const [addManualModalOpen, setAddManualModalOpen] = useState(false);
  const [editingGameId, setEditingGameId] = useState<string | null>(null);
  const [frostOriginRect, setFrostOriginRect] = useState<TileOriginRect | null>(null);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [artworkMap, setArtworkMap] = useState<Record<string, string | null>>({});
  const [separatedArtMap, setSeparatedArtMap] = useState<Record<string, SeparatedTileArt>>({});
  const [customPlatformIcons, setCustomPlatformIcons] = useState<Record<string, string>>({});
  const [customFloatingLogos, setCustomFloatingLogos] = useState<Record<string, string>>({});
  const [estimatesMap, setEstimatesMap] = useState<Record<string, ReclaimEstimate>>({});
  const [libraryViewMode, setLibraryViewMode] = useState<LibraryViewMode>(() => {
    try {
      const saved = window.localStorage.getItem("gametrim_library_view");
      return saved === "list" ? "list" : "grid";
    } catch {
      return "grid";
    }
  });
  const [isRefreshingLibrary, setIsRefreshingLibrary] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isTrimming, setIsTrimming] = useState(false);
  const [isAutoFixingAll, setIsAutoFixingAll] = useState(false);
  const [launchingGameId, setLaunchingGameId] = useState<string | null>(null);
  const [busyBatchId, setBusyBatchId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Boot screen state, first-run welcome popup & instant per-game scan cache
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [showBoot, setShowBoot] = useState<boolean>(CACHED_SHOW_BOOT);
  const [bootKey, setBootKey] = useState(0);
  const [showFirstRun, setShowFirstRun] = useState(false);
  const scanCacheRef = useRef<Map<string, ScanResult>>(new Map());
  const artworkLoadedRef = useRef<Set<string>>(new Set());
  const onlineArtworkAttemptedRef = useRef<Set<string>>(new Set());
  const separatedLoadedRef = useRef<Set<string>>(new Set());
  const separatedOnlineAttemptedRef = useRef<Set<string>>(new Set());
  const settingsSaveTimerRef = useRef<number | null>(null);
  const bgScanRunIdRef = useRef(0);
  const activeScanReqIdRef = useRef(0);
  const onboardingCompletedRef = useRef<boolean>(false);
  const uiLangRef = useRef(normalizeUiLang(settings.ui_language));
  uiLangRef.current = normalizeUiLang(settings.ui_language);
  const gameDetailsOverridesRef = useRef<Record<string, GameDetailsOverride>>(
    settings.game_details_overrides ?? {}
  );
  gameDetailsOverridesRef.current = settings.game_details_overrides ?? {};

  const games = useMemo(
    () =>
      rawGames.map((g) =>
        applyGameDetailsOverride(g, settings.game_details_overrides)
      ),
    [rawGames, settings.game_details_overrides]
  );

  const effectiveSelectedGame = useMemo(() => {
    if (!selectedGame) return null;
    return (
      games.find((g) => g.id === selectedGame.id) ??
      applyGameDetailsOverride(selectedGame, settings.game_details_overrides)
    );
  }, [games, selectedGame, settings.game_details_overrides]);

  const tr = useCallback(
    (key: AnyI18nKey, vars?: Record<string, string | number>) =>
      translate(uiLangRef.current, key, vars),
    []
  );

  const handleChangeLibraryViewMode = useCallback((mode: LibraryViewMode) => {
    setLibraryViewMode(mode);
    try {
      window.localStorage.setItem("gametrim_library_view", mode);
    } catch {
      // ignore storage errors
    }
  }, []);

  const startBackgroundEstimates = useCallback((gameList: GameInfo[], force = false) => {
    const runId = ++bgScanRunIdRef.current;
    const queue = gameList.filter((g) => force || !scanCacheRef.current.has(g.id));
    if (queue.length === 0) return;

    setEstimatesMap((prev) => {
      const next = { ...prev };
      for (const g of queue) {
        next[g.id] = {
          safeBytes: prev[g.id]?.safeBytes ?? 0,
          totalBytes: prev[g.id]?.totalBytes ?? 0,
          gameBytes: prev[g.id]?.gameBytes ?? g.size_bytes,
          scanning: true,
        };
      }
      return next;
    });

    // Batch state flushes so background scans never cause rapid per-game React re-renders
    let pending: Record<string, ReclaimEstimate> = {};
    let flushTimer: number | null = null;
    const flushPending = () => {
      if (flushTimer !== null) {
        window.clearTimeout(flushTimer);
        flushTimer = null;
      }
      if (bgScanRunIdRef.current !== runId) return;
      const batch = pending;
      if (Object.keys(batch).length === 0) return;
      pending = {};
      setEstimatesMap((prev) => ({ ...prev, ...batch }));
    };
    const queueFlush = () => {
      if (flushTimer === null) {
        flushTimer = window.setTimeout(flushPending, 220);
      }
    };

    const waitUntilVisible = () =>
      new Promise<void>((resolve) => {
        if (!document.hidden || bgScanRunIdRef.current !== runId) {
          resolve();
          return;
        }
        const onVis = () => {
          if (!document.hidden || bgScanRunIdRef.current !== runId) {
            document.removeEventListener("visibilitychange", onVis);
            resolve();
          }
        };
        document.addEventListener("visibilitychange", onVis);
      });

    let cursor = 0;
    const worker = async () => {
      while (cursor < queue.length && bgScanRunIdRef.current === runId) {
        if (document.hidden) {
          await waitUntilVisible();
          if (bgScanRunIdRef.current !== runId) return;
        }
        const game = queue[cursor++];
        if (!force && scanCacheRef.current.has(game.id)) {
          continue;
        }
        try {
          const res = await api.scanGameFolder(game);
          if (bgScanRunIdRef.current !== runId) return;
          scanCacheRef.current.set(res.game.id, res);
          pending[res.game.id] = {
            safeBytes: res.reclaimable_safe_bytes,
            totalBytes: res.reclaimable_total_bytes,
            gameBytes: res.total_game_bytes,
            scanning: false,
          };
          queueFlush();
        } catch {
          if (bgScanRunIdRef.current !== runId) return;
          pending[game.id] = {
            safeBytes: 0,
            totalBytes: 0,
            gameBytes: game.size_bytes,
            scanning: false,
          };
          queueFlush();
        }
        // Brief yield between games so background disk I/O stays ultra gentle on the PC
        if (cursor < queue.length && bgScanRunIdRef.current === runId) {
          await new Promise((r) => window.setTimeout(r, 45));
        }
      }
    };

    // Run 1 gentle sequential background worker so AsoRive never saturates SSD or CPU queues
    void worker().then(flushPending);
  }, []);

  const showToast = useCallback(
    (
      text: string,
      opts?: { isError?: boolean; actionLabel?: string; onAction?: () => void }
    ) => {
      const id = Date.now();
      setToast({ id, text, ...opts });
      window.setTimeout(() => {
        setToast((cur) => (cur?.id === id ? null : cur));
      }, 6000);
    },
    []
  );

  const fetchOnlineCoversForOtherPlatforms = useCallback(
    (gameList: GameInfo[], force = false) => {
      const targets = gameList.filter(
        (g) =>
          (g.source !== "steam" || !g.steam_app_id) &&
          (force || !onlineArtworkAttemptedRef.current.has(g.id))
      );
      if (targets.length === 0) return;
      for (const g of targets) {
        onlineArtworkAttemptedRef.current.add(g.id);
      }

      void api
        .fetchOnlineArtworkBatch(targets)
        .then((onlineBatch) => {
          const keys = Object.keys(onlineBatch);
          if (keys.length === 0) return;
          for (const id of keys) {
            artworkLoadedRef.current.add(id);
          }
          setArtworkMap((prev) => ({ ...prev, ...onlineBatch }));
        })
        .catch(() => {});
    },
    []
  );

  const loadArtworkForGames = useCallback(
    (gameList: GameInfo[]) => {
      const missing = gameList.filter((g) => !artworkLoadedRef.current.has(g.id));
      if (missing.length > 0) {
        void api
          .getGamesArtworkBatch(missing)
          .then((batch) => {
            for (const id of Object.keys(batch)) {
              artworkLoadedRef.current.add(id);
            }
            setArtworkMap((prev) => ({ ...prev, ...batch }));
            fetchOnlineCoversForOtherPlatforms(gameList, false);
          })
          .catch(() => {
            fetchOnlineCoversForOtherPlatforms(gameList, false);
          });
      } else {
        fetchOnlineCoversForOtherPlatforms(gameList, false);
      }
    },
    [fetchOnlineCoversForOtherPlatforms]
  );

  const refreshLibrary = useCallback(
    async (
      forceReestimate = false,
      overridesOverride?: Record<string, GameDetailsOverride>
    ) => {
      setIsRefreshingLibrary(true);
      try {
        const res = await api.discoverLibrary();
        setRawGames(res.games);
        setSteamStatus(res.steam_status);
        if (res.steam_status.installed_platforms) {
          installedPlatformsRef.current = res.steam_status.installed_platforms;
          setInstalledPlatforms(res.steam_status.installed_platforms);
        }
        const activeOverrides = overridesOverride ?? gameDetailsOverridesRef.current;
        const effectiveList = res.games.map((g) =>
          applyGameDetailsOverride(g, activeOverrides)
        );
        loadArtworkForGames(effectiveList);
        if (onboardingCompletedRef.current) {
          startBackgroundEstimates(effectiveList, forceReestimate);
        }
        return effectiveList;
      } catch (err) {
        showToast(tr("toast_scan_failed", { err: String(err) }), { isError: true });
        return [];
      } finally {
        setIsRefreshingLibrary(false);
      }
    },
    [loadArtworkForGames, showToast, startBackgroundEstimates, tr]
  );

  const refreshQuarantine = useCallback(async () => {
    try {
      const batches = await api.getQuarantineBatches();
      setQuarantineBatches(batches);
    } catch (err) {
      showToast(`Failed to load quarantine: ${String(err)}`, { isError: true });
    }
  }, [showToast]);

  const refreshSettings = useCallback(async () => {
    try {
      const cfg = await api.getSettings();
      onboardingCompletedRef.current = Boolean(cfg.onboarding_completed);
      setSettings(cfg);
      saveCachedThemeColors(cfg);
      saveCachedShowBoot(cfg.show_boot_screen);
      saveCachedUiLang(cfg.ui_language);
      return cfg;
    } catch (err) {
      showToast(`Failed to load settings: ${String(err)}`, { isError: true });
      return null;
    }
  }, [showToast]);

  // Apply chosen App Color CSS variables & UI language live & keep cached startup preferences synced
  useEffect(() => {
    applyAppThemeCssVars(settings.app_color);
    saveCachedThemeColors(settings);
    saveCachedShowBoot(settings.show_boot_screen);
    saveCachedUiLang(settings.ui_language);
    document.documentElement.lang = normalizeUiLang(settings.ui_language);
  }, [
    settings.app_color,
    settings.boot_gem_color,
    settings.icon_color,
    settings.show_boot_screen,
    settings.ui_language,
  ]);

  // Load separated textless key art + official transparent logos whenever Interactive Floating Tile Titles is enabled
  useEffect(() => {
    if (!settings.floating_tile_logos || games.length === 0) return;

    const missingLocal = games.filter((g) => !separatedLoadedRef.current.has(g.id));
    const fetchMissingOnline = (currentMap: Record<string, SeparatedTileArt>) => {
      const needOnline = games.filter((g) => {
        if (separatedOnlineAttemptedRef.current.has(g.id)) return false;
        const art = currentMap[g.id];
        return !art || !art.hero || !art.logo;
      });
      if (needOnline.length === 0) return;
      for (const g of needOnline) {
        separatedOnlineAttemptedRef.current.add(g.id);
      }
      void api
        .fetchSeparatedOnlineArtBatch(needOnline)
        .then((online) => {
          if (Object.keys(online).length === 0) return;
          setSeparatedArtMap((prev) => {
            const next = { ...prev };
            for (const [id, item] of Object.entries(online)) {
              const cur = next[id];
              next[id] = {
                hero: item.hero ?? cur?.hero ?? null,
                logo: item.logo ?? cur?.logo ?? null,
                has_custom: cur?.has_custom ?? item.has_custom,
              };
            }
            return next;
          });
        })
        .catch(() => {});
    };

    if (missingLocal.length > 0) {
      void api
        .getSeparatedTileArtBatch(missingLocal)
        .then((localBatch) => {
          for (const id of Object.keys(localBatch)) {
            separatedLoadedRef.current.add(id);
          }
          setSeparatedArtMap((prev) => {
            const merged = { ...prev, ...localBatch };
            fetchMissingOnline(merged);
            return merged;
          });
        })
        .catch(() => {});
    } else {
      fetchMissingOnline(separatedArtMap);
    }
  }, [settings.floating_tile_logos, settings.steamgriddb_api_key, games]);

  const refreshProfiles = useCallback(async () => {
    try {
      const list = await api.getProfiles();
      setProfiles(list);
    } catch (err) {
      showToast(`Failed to load profiles: ${String(err)}`, { isError: true });
    }
  }, [showToast]);

  const refreshAppEnv = useCallback(async () => {
    try {
      const env = await api.getAppEnvironment();
      setAppEnv(env);
      return env;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const [cfg, , , , loadedGames] = await Promise.all([
        refreshSettings(),
        api.getSupportedLanguages().then(setLanguages).catch(() => {}),
        refreshProfiles(),
        refreshQuarantine(),
        refreshLibrary(),
        refreshAppEnv(),
        api.getCustomPlatformIcons().then(setCustomPlatformIcons).catch(() => {}),
        api.getCustomFloatingLogos().then(setCustomFloatingLogos).catch(() => {}),
      ]);
      if (cfg && cfg.show_boot_screen === false) {
        setShowBoot(false);
      }
      if (cfg && !cfg.onboarding_completed) {
        setShowFirstRun(true);
      } else if (loadedGames && loadedGames.length > 0) {
        startBackgroundEstimates(loadedGames, false);
      }
      setInitialLoaded(true);
    })();
  }, [
    refreshAppEnv,
    refreshLibrary,
    refreshProfiles,
    refreshQuarantine,
    refreshSettings,
    startBackgroundEstimates,
  ]);

  // Pause decorative GPU animations while AsoRive is unfocused or minimized (0% idle GPU drain while gaming)
  useEffect(() => {
    const syncActiveClass = () => {
      const inactive = document.hidden || !document.hasFocus();
      document.body.classList.toggle("window-inactive", inactive);
    };
    syncActiveClass();
    window.addEventListener("blur", syncActiveClass);
    window.addEventListener("focus", syncActiveClass);
    document.addEventListener("visibilitychange", syncActiveClass);
    return () => {
      window.removeEventListener("blur", syncActiveClass);
      window.removeEventListener("focus", syncActiveClass);
      document.removeEventListener("visibilitychange", syncActiveClass);
      document.body.classList.remove("window-inactive");
    };
  }, []);

  // Real-time PC platform installation watcher: detects newly installed/uninstalled launchers live
  useEffect(() => {
    let cancelled = false;
    let inFlight = false;

    const pollInstalledPlatforms = async () => {
      if (cancelled || inFlight || document.hidden || !document.hasFocus()) return;
      inFlight = true;
      try {
        const live = await api.checkInstalledPlatforms();
        if (cancelled) return;

        const prev = installedPlatformsRef.current;
        const prevKeys = Object.keys(prev);
        const nextKeys = Object.keys(live);
        const hadBaseline = prevKeys.length > 0;
        const changed =
          prevKeys.length !== nextKeys.length ||
          nextKeys.some((k) => Boolean(prev[k]) !== Boolean(live[k]));

        if (changed) {
          installedPlatformsRef.current = live;
          setInstalledPlatforms(live);
          setSteamStatus((cur) =>
            cur ? { ...cur, installed_platforms: live } : cur
          );
          if (hadBaseline) {
            void refreshLibrary(false);
          }
        }
      } catch {
        // Ignore transient probe errors
      } finally {
        inFlight = false;
      }
    };

    void pollInstalledPlatforms();
    const intervalMs = activeTab === "settings" ? 8000 : 30000;
    const timer = window.setInterval(() => void pollInstalledPlatforms(), intervalMs);
    const onFocus = () => void pollInstalledPlatforms();
    const onVis = () => {
      if (!document.hidden) void pollInstalledPlatforms();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVis);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [activeTab, refreshLibrary]);

  const runScan = useCallback(
    async (game: GameInfo, forceFresh = false) => {
      const reqId = ++activeScanReqIdRef.current;
      setSelectedGame(game);

      if (!forceFresh) {
        const cached = scanCacheRef.current.get(game.id);
        if (cached) {
          setIsScanning(false);
          setScanResult(cached);
          setSelectedGame(cached.game);
          return;
        }
      }

      setIsScanning(true);
      setScanResult(null);
      try {
        const result = await api.scanGameFolder(game);
        scanCacheRef.current.set(result.game.id, result);
        setEstimatesMap((prev) => ({
          ...prev,
          [result.game.id]: {
            safeBytes: result.reclaimable_safe_bytes,
            totalBytes: result.reclaimable_total_bytes,
            gameBytes: result.total_game_bytes,
            scanning: false,
          },
        }));
        setRawGames((prev) =>
          prev.map((g) =>
            g.id === result.game.id
              ? {
                  ...g,
                  size_bytes: result.total_game_bytes,
                  matched_profile: result.matched_profile_name ?? g.matched_profile,
                }
              : g
          )
        );
        // Ignore stale response if the user already switched to another game while this scan was running
        if (activeScanReqIdRef.current !== reqId) return;
        setScanResult(result);
        setSelectedGame(result.game);
      } catch (err) {
        if (activeScanReqIdRef.current !== reqId) return;
        showToast(tr("toast_scan_failed", { err: String(err) }), { isError: true });
      } finally {
        if (activeScanReqIdRef.current === reqId) {
          setIsScanning(false);
        }
      }
    },
    [showToast, tr]
  );

  const handleRemoveCustomFolder = useCallback(
    async (folderPath: string) => {
      try {
        const updated = await api.removeCustomGameFolder(folderPath);
        setSettings(updated);
        if (selectedGame?.install_path.toLowerCase() === folderPath.toLowerCase()) {
          scanCacheRef.current.delete(selectedGame.id);
          setSelectedGame(null);
          setScanResult(null);
        }
        await refreshLibrary();
        showToast(tr("toast_removed_folder"));
      } catch (err) {
        showToast(tr("toast_trim_failed", { err: String(err) }), { isError: true });
      }
    },
    [refreshLibrary, selectedGame, showToast, tr]
  );

  const handleExecuteTrim = useCallback(
    async (selectedIds: string[], mode: RemovalMode, createVideoStubs: boolean) => {
      if (!effectiveSelectedGame || !scanResult) return;
      const idSet = new Set(selectedIds);
      const chosen = scanResult.candidates.filter((c) => idSet.has(c.id));
      if (chosen.length === 0) return;

      setIsTrimming(true);
      try {
        const report = await api.trimGameFiles({
          game_id: effectiveSelectedGame.id,
          game_name: effectiveSelectedGame.name,
          game_path: effectiveSelectedGame.install_path,
          files: chosen.map((c) => ({
            full_path: c.full_path,
            relative_path: c.relative_path,
            category: c.category,
            is_video: c.is_video,
          })),
          mode,
          create_video_stubs: createVideoStubs,
        });

        scanCacheRef.current.delete(effectiveSelectedGame.id);
        await Promise.all([
          refreshSettings(),
          refreshQuarantine(),
          runScan(effectiveSelectedGame, true),
        ]);

        if (report.failed_count > 0) {
          showToast(
            tr("toast_trimmed_partial", {
              n: report.processed_count,
              size: formatBytes(report.bytes_reclaimed),
              failed: report.failed_count,
              err: report.errors[0] ?? "",
            }),
            { isError: true }
          );
        } else {
          showToast(
            tr("toast_reclaimed", {
              size: formatBytes(report.bytes_reclaimed),
              n: report.processed_count,
            }),
            report.batch_id
              ? {
                  actionLabel: tr("nav_quarantine"),
                  onAction: () => {
                    setSelectedGame(null);
                    setFrostOriginRect(null);
                    setActiveTab("quarantine");
                  },
                }
              : undefined
          );
        }
      } catch (err) {
        showToast(tr("toast_trim_failed", { err: String(err) }), { isError: true });
      } finally {
        setIsTrimming(false);
      }
    },
    [
      effectiveSelectedGame,
      refreshQuarantine,
      refreshSettings,
      runScan,
      scanResult,
      showToast,
      tr,
    ]
  );

  const handleRestoreBatch = useCallback(
    async (batchId: string) => {
      setBusyBatchId(batchId);
      try {
        const res = await api.restoreQuarantineBatch(batchId);
        scanCacheRef.current.clear();
        await Promise.all([refreshQuarantine(), refreshSettings(), refreshLibrary(true)]);
        if (selectedGame) await runScan(selectedGame, true);
        showToast(
          tr("toast_restored", {
            n: res.restored_count,
            size: formatBytes(res.bytes_restored),
          })
        );
      } catch (err) {
        showToast(tr("toast_restore_failed", { err: String(err) }), { isError: true });
      } finally {
        setBusyBatchId(null);
      }
    },
    [refreshLibrary, refreshQuarantine, refreshSettings, runScan, selectedGame, showToast, tr]
  );

  const handleRestoreFile = useCallback(
    async (batchId: string, relativePath: string) => {
      setBusyBatchId(batchId);
      try {
        const res = await api.restoreQuarantineFile(batchId, relativePath);
        scanCacheRef.current.clear();
        await Promise.all([refreshQuarantine(), refreshSettings(), refreshLibrary(true)]);
        if (selectedGame) await runScan(selectedGame, true);
        showToast(
          tr("toast_restored_file", {
            path: relativePath,
            size: formatBytes(res.bytes_restored),
          })
        );
      } catch (err) {
        showToast(tr("toast_restore_failed", { err: String(err) }), { isError: true });
      } finally {
        setBusyBatchId(null);
      }
    },
    [refreshLibrary, refreshQuarantine, refreshSettings, runScan, selectedGame, showToast, tr]
  );

  const handlePurgeBatch = useCallback(
    async (batchId: string) => {
      setBusyBatchId(batchId);
      try {
        const freed = await api.purgeQuarantineBatch(batchId);
        await refreshQuarantine();
        showToast(tr("toast_purged", { size: formatBytes(freed) }));
      } catch (err) {
        showToast(tr("toast_purge_failed", { err: String(err) }), { isError: true });
      } finally {
        setBusyBatchId(null);
      }
    },
    [refreshQuarantine, showToast, tr]
  );

  const handlePurgeAllBatches = useCallback(async () => {
    setBusyBatchId("__ALL__");
    try {
      const report = await api.purgeAllQuarantineBatches();
      await refreshQuarantine();
      showToast(
        tr("toast_quar_purged_all", {
          count: report.purged_batches,
          size: formatBytes(report.freed_bytes),
        })
      );
    } catch (err) {
      showToast(tr("toast_purge_failed", { err: String(err) }), { isError: true });
    } finally {
      setBusyBatchId(null);
    }
  }, [refreshQuarantine, showToast, tr]);

  const handleUpdateSettings = useCallback(
    async (next: AppSettings) => {
      const platformsChanged =
        (next.enabled_platforms ?? []).join(",") !==
        (settings.enabled_platforms ?? []).join(",");

      const affectsScanner =
        next.large_media_threshold_mb !== settings.large_media_threshold_mb ||
        next.auto_select_caution !== settings.auto_select_caution ||
        next.usage_level !== settings.usage_level ||
        next.keep_languages.join(",") !== settings.keep_languages.join(",") ||
        next.ignore_patterns.join(",") !== settings.ignore_patterns.join(",");

      // Optimistic live UI update so color/toggle changes feel instant (even when dragging a custom color wheel)
      setSettings(next);
      saveCachedShowBoot(next.show_boot_screen);

      const onlyThemeChanged =
        !affectsScanner &&
        !platformsChanged &&
        next.show_boot_screen === settings.show_boot_screen &&
        next.quarantine_dir === settings.quarantine_dir &&
        next.default_removal_mode === settings.default_removal_mode &&
        next.create_video_stubs_by_default === settings.create_video_stubs_by_default &&
        next.enable_3d_frames === settings.enable_3d_frames &&
        (next.app_color !== settings.app_color ||
          next.boot_gem_color !== settings.boot_gem_color ||
          next.icon_color !== settings.icon_color);

      if (onlyThemeChanged) {
        if (settingsSaveTimerRef.current !== null) {
          window.clearTimeout(settingsSaveTimerRef.current);
        }
        settingsSaveTimerRef.current = window.setTimeout(() => {
          settingsSaveTimerRef.current = null;
          void api
            .updateSettings(next)
            .then((saved) => {
              saveCachedThemeColors(saved);
            })
            .catch((err) => {
              showToast(`Failed to save color: ${String(err)}`, { isError: true });
            });
        }, 160);
        return;
      }

      try {
        const saved = await api.updateSettings(next);
        setSettings(saved);
        saveCachedThemeColors(saved);
        saveCachedShowBoot(saved.show_boot_screen);
        if (platformsChanged) {
          scanCacheRef.current.clear();
          artworkLoadedRef.current.clear();
          await refreshLibrary(true);
        } else if (affectsScanner) {
          scanCacheRef.current.clear();
          startBackgroundEstimates(games, true);
          if (selectedGame) {
            await runScan(selectedGame, true);
          }
        }
      } catch (err) {
        showToast(`Failed to save settings: ${String(err)}`, { isError: true });
      }
    },
    [
      games,
      refreshLibrary,
      runScan,
      selectedGame,
      settings,
      showToast,
      startBackgroundEstimates,
    ]
  );

  const handlePickQuarantineDir = useCallback(async () => {
    const picked = await api.pickFolder(tr("change_folder"));
    if (!picked) return;
    await handleUpdateSettings({ ...settings, quarantine_dir: picked });
    await refreshQuarantine();
    showToast(tr("toast_quarantine_updated"));
  }, [handleUpdateSettings, refreshQuarantine, settings, showToast, tr]);

  const handleSaveProfile = useCallback(
    async (profile: GameProfile) => {
      try {
        await api.saveProfile(profile);
        scanCacheRef.current.clear();
        await Promise.all([refreshProfiles(), refreshLibrary()]);
        if (selectedGame) await runScan(selectedGame, true);
        showToast(tr("toast_profile_saved", { name: profile.name }));
      } catch (err) {
        showToast(tr("toast_trim_failed", { err: String(err) }), { isError: true });
      }
    },
    [refreshLibrary, refreshProfiles, runScan, selectedGame, showToast, tr]
  );

  const handleDeleteProfile = useCallback(
    async (profileId: string) => {
      try {
        await api.deleteProfile(profileId);
        scanCacheRef.current.clear();
        await Promise.all([refreshProfiles(), refreshLibrary()]);
        showToast(tr("toast_profile_deleted"));
      } catch (err) {
        showToast(tr("toast_trim_failed", { err: String(err) }), { isError: true });
      }
    },
    [refreshLibrary, refreshProfiles, showToast, tr]
  );

  const handleRevealPath = useCallback(
    async (targetPath: string) => {
      try {
        await api.revealInExplorer(targetPath);
      } catch (err) {
        showToast(`Could not open Explorer: ${String(err)}`, { isError: true });
      }
    },
    [showToast]
  );

  const handleAutoFixAllGames = useCallback(async () => {
    setIsAutoFixingAll(true);
    let totalSaved = 0;
    let totalFiles = 0;
    let gamesCleaned = 0;
    try {
      for (const game of games) {
        let scan = scanCacheRef.current.get(game.id);
        if (!scan) {
          scan = await api.scanGameFolder(game);
        }
        const safeFiles = scan.candidates.filter((c) => c.safety === "safe");
        if (safeFiles.length === 0) continue;

        const report = await api.trimGameFiles({
          game_id: game.id,
          game_name: game.name,
          game_path: game.install_path,
          files: safeFiles.map((c) => ({
            full_path: c.full_path,
            relative_path: c.relative_path,
            category: c.category,
            is_video: c.is_video,
          })),
          mode: "quarantine",
          create_video_stubs: settings.create_video_stubs_by_default,
        });
        totalSaved += report.bytes_reclaimed;
        totalFiles += report.processed_count;
        if (report.processed_count > 0) gamesCleaned++;
      }

      scanCacheRef.current.clear();
      await Promise.all([refreshSettings(), refreshQuarantine(), refreshLibrary(true)]);

      if (totalFiles > 0) {
        showToast(
          tr("toast_autofix_done", {
            games:
              gamesCleaned === 1
                ? tr("game_word_one")
                : tr("games_word", { n: gamesCleaned }),
            size: formatBytes(totalSaved),
          }),
          {
            actionLabel: tr("nav_quarantine"),
            onAction: () => setActiveTab("quarantine"),
          }
        );
      } else {
        showToast(tr("toast_all_clean"));
      }
    } catch (err) {
      showToast(tr("toast_trim_failed", { err: String(err) }), { isError: true });
    } finally {
      setIsAutoFixingAll(false);
    }
  }, [
    games,
    refreshLibrary,
    refreshQuarantine,
    refreshSettings,
    settings.create_video_stubs_by_default,
    showToast,
    tr,
  ]);

  const handleChangeGameArtwork = useCallback((game: GameInfo) => {
    setCoverEditorGame(game);
  }, []);

  const handleSaveSteamGridDbKey = useCallback(
    async (apiKey: string) => {
      const saved = await api.testAndSaveSteamGridDbKey(apiKey);
      setSettings(saved);
      onlineArtworkAttemptedRef.current.clear();
      separatedOnlineAttemptedRef.current.clear();
      if (saved.steamgriddb_api_key.trim()) {
        fetchOnlineCoversForOtherPlatforms(games, true);
        showToast(tr("toast_sgdb_connected"));
      } else {
        showToast(tr("toast_sgdb_removed"));
      }
      return saved;
    },
    [fetchOnlineCoversForOtherPlatforms, games, showToast, tr]
  );

  const handleSetPlatformOverride = useCallback(
    (game: GameInfo, platform: Exclude<PlatformId, "custom">) => {
      const nextOverrides = {
        ...(settings.game_platform_overrides ?? {}),
        [game.id]: platform,
      };
      void handleUpdateSettings({
        ...settings,
        game_platform_overrides: nextOverrides,
      });
    },
    [handleUpdateSettings, settings]
  );

  const handleUploadCustomPlatformIcon = useCallback(
    async (game: GameInfo) => {
      try {
        const picked = await api.pickImageFile(tr("ctx_upload_icon"));
        if (!picked) return;
        const dataUri = await api.setCustomPlatformIcon(game.id, picked);
        setCustomPlatformIcons((prev) => ({
          ...prev,
          [game.id]: dataUri,
          [sanitizeGameId(game.id)]: dataUri,
        }));
        const nextOverrides = {
          ...(settings.game_platform_overrides ?? {}),
          [game.id]: "custom",
        };
        await handleUpdateSettings({
          ...settings,
          game_platform_overrides: nextOverrides,
        });
        showToast(tr("toast_icon_updated", { name: game.name }));
      } catch (err) {
        showToast(tr("toast_trim_failed", { err: String(err) }), { isError: true });
      }
    },
    [handleUpdateSettings, settings, showToast, tr]
  );

  const handleResetPlatformIcon = useCallback(
    (game: GameInfo) => {
      void api.removeCustomPlatformIcon(game.id).catch(() => {});
      setCustomPlatformIcons((prev) => {
        const san = sanitizeGameId(game.id);
        if (!(game.id in prev) && !(san in prev)) return prev;
        const copy = { ...prev };
        delete copy[game.id];
        delete copy[san];
        return copy;
      });
      const nextOverrides = { ...(settings.game_platform_overrides ?? {}) };
      delete nextOverrides[game.id];
      void handleUpdateSettings({
        ...settings,
        game_platform_overrides: nextOverrides,
      });
    },
    [handleUpdateSettings, settings]
  );

  const handleCreateDesktopShortcut = useCallback(async () => {
    try {
      await api.createDesktopShortcut();
      await refreshAppEnv();
      showToast(tr("toast_shortcut_added"));
    } catch (err) {
      showToast(tr("toast_trim_failed", { err: String(err) }), { isError: true });
    }
  }, [refreshAppEnv, showToast, tr]);

  const handleRemoveDesktopShortcut = useCallback(async () => {
    try {
      await api.removeDesktopShortcut();
      await refreshAppEnv();
      showToast(tr("toast_shortcut_removed"));
    } catch (err) {
      showToast(tr("toast_trim_failed", { err: String(err) }), { isError: true });
    }
  }, [refreshAppEnv, showToast, tr]);

  const handleOpenAppLocation = useCallback(
    async (targetPath: string, isFile: boolean) => {
      try {
        await api.openAppLocation(targetPath, isFile);
        await refreshAppEnv();
      } catch (err) {
        showToast(`Could not open location: ${String(err)}`, { isError: true });
      }
    },
    [refreshAppEnv, showToast]
  );

  const handleCompleteOnboarding = useCallback(
    async (
      usageLevel: AppSettings["usage_level"],
      keepLanguages: string[],
      addDesktopShortcut: boolean,
      uiLanguage: string,
      pairedSteamGridDbKey?: string
    ) => {
      try {
        const saved = await api.updateSettings({
          ...settings,
          ...(pairedSteamGridDbKey !== undefined
            ? { steamgriddb_api_key: pairedSteamGridDbKey }
            : {}),
          usage_level: usageLevel,
          keep_languages: keepLanguages,
          ui_language: normalizeUiLang(uiLanguage),
          onboarding_completed: true,
        });
        setSettings(saved);
        saveCachedUiLang(saved.ui_language);
        if (addDesktopShortcut) {
          await api.createDesktopShortcut().catch(() => {});
          await refreshAppEnv();
        }
        setShowFirstRun(false);
        onboardingCompletedRef.current = true;
        scanCacheRef.current.clear();
        startBackgroundEstimates(games, true);
        if (selectedGame) {
          await runScan(selectedGame, true);
        }
      } catch (err) {
        showToast(`Failed to save setup: ${String(err)}`, { isError: true });
      }
    },
    [
      games,
      refreshAppEnv,
      runScan,
      selectedGame,
      settings,
      showToast,
      startBackgroundEstimates,
    ]
  );

  const handleReplayBootScreen = useCallback(() => {
    setBootKey((k) => k + 1);
    setShowBoot(true);
  }, []);

  const handleSaveNexusKey = useCallback(
    async (apiKey: string) => {
      const [savedCfg, userStatus] = await api.testAndSaveNexusKey(apiKey);
      setSettings(savedCfg);
      if (savedCfg.nexus_api_key?.trim()) {
        showToast(
          tr("mods_toast_nexus_connected", {
            user: userStatus.username || "Nexus Mods",
          })
        );
      } else {
        showToast(tr("mods_toast_nexus_disconnected"));
      }
      return userStatus;
    },
    [showToast, tr]
  );

  const visibleMainTabs = useMemo<NavTab[]>(() => {
    const list: NavTab[] = ["games", "optimize", "quarantine"];
    if (settings.usage_level >= 2) {
      list.push("profiles");
    }
    list.push("faq", "settings");
    return list;
  }, [settings.usage_level]);

  const gamepadState = useGamepadNavigation({
    enabled: !showBoot,
    onCycleMainTab: (delta) => {
      setActiveTab((cur) => {
        const idx = visibleMainTabs.indexOf(cur);
        const nextIdx =
          ((idx >= 0 ? idx : 0) + delta + visibleMainTabs.length) %
          visibleMainTabs.length;
        return visibleMainTabs[nextIdx];
      });
    },
    onBack: () => {
      if (activeTab === "games" && selectedGame) {
        setSelectedGame(null);
        setFrostOriginRect(null);
      } else if (activeTab !== "games") {
        setActiveTab("games");
      }
    },
  });

  const handleToggleHideClean = useCallback(() => {
    void handleUpdateSettings({
      ...settings,
      hide_clean_games: !settings.hide_clean_games,
    });
  }, [handleUpdateSettings, settings]);

  const handleLaunchGame = useCallback(
    async (game: GameInfo) => {
      setLaunchingGameId(game.id);
      try {
        const res = await api.launchGame(game);
        setSettings((prev) => {
          const prevOverrides = prev.game_details_overrides ?? {};
          const existing = prevOverrides[game.id] ?? {};
          return {
            ...prev,
            game_details_overrides: {
              ...prevOverrides,
              [game.id]: {
                ...existing,
                last_played_at: res.last_played_at,
                launch_count: res.launch_count,
              },
            },
          };
        });
        showToast(tr("toast_launched", { name: game.name }));
      } catch (err) {
        showToast(
          tr("toast_launch_failed", { name: game.name, err: String(err) }),
          { isError: true }
        );
      } finally {
        setLaunchingGameId((cur) => (cur === game.id ? null : cur));
      }
    },
    [showToast, tr]
  );

  const handleSaveGameLaunchOptions = useCallback(
    async (game: GameInfo, patch: GameLaunchOptionsPatch) => {
      const nextDetails: Record<string, GameDetailsOverride> = {
        ...(settings.game_details_overrides ?? {}),
      };
      const existing = nextDetails[game.id] ?? {};
      const updatedOv: GameDetailsOverride = { ...existing };

      if (patch.launchExe !== undefined) {
        const trimmed = patch.launchExe.trim();
        updatedOv.launch_exe = trimmed || undefined;
      }
      if (patch.launchArgs !== undefined) {
        const trimmed = patch.launchArgs.trim();
        updatedOv.launch_args = trimmed || undefined;
      }
      if (patch.priorityClass !== undefined) {
        updatedOv.high_priority_launch =
          patch.priorityClass !== "normal" || undefined;
        updatedOv.priority_class =
          patch.priorityClass !== "normal" ? patch.priorityClass : undefined;
      }
      if (patch.cpuAffinity !== undefined) {
        const trimmed = patch.cpuAffinity.trim();
        updatedOv.cpu_affinity =
          trimmed && trimmed.toLowerCase() !== "all" ? trimmed : undefined;
      }
      if (patch.envVars !== undefined) {
        const trimmed = patch.envVars.trim();
        updatedOv.env_vars = trimmed || undefined;
      }

      if (
        updatedOv.display_name ||
        updatedOv.notes ||
        updatedOv.steam_app_id ||
        updatedOv.launch_exe ||
        updatedOv.launch_args ||
        updatedOv.high_priority_launch ||
        updatedOv.priority_class ||
        updatedOv.cpu_affinity ||
        updatedOv.env_vars ||
        updatedOv.last_played_at ||
        (updatedOv.launch_count ?? 0) > 0
      ) {
        nextDetails[game.id] = updatedOv;
      } else {
        delete nextDetails[game.id];
      }

      await handleUpdateSettings({
        ...settings,
        game_details_overrides: nextDetails,
      });
    },
    [handleUpdateSettings, settings]
  );

  const handleCompleteOptWizard = useCallback(
    async (profile: OptimizationProfile, applied: boolean) => {
      const curPrefs: OptimizerPreferences = {
        ...DEFAULT_OPT_PREFS,
        ...(settings.opt_prefs ?? {}),
      };
      const nextPrefs: OptimizerPreferences = {
        ...curPrefs,
        profile,
        ...(applied
          ? {
              default_high_perf_gpu: profile !== "quality",
              default_disable_fso: profile === "performance",
              default_high_priority: profile === "performance",
            }
          : {}),
      };
      await handleUpdateSettings({
        ...settings,
        opt_onboarding_completed: true,
        opt_prefs: nextPrefs,
      });
    },
    [handleUpdateSettings, settings]
  );

  const handleChangeOptProfile = useCallback(
    async (profile: OptimizationProfile, _applyNow: boolean) => {
      const curPrefs: OptimizerPreferences = {
        ...DEFAULT_OPT_PREFS,
        ...(settings.opt_prefs ?? {}),
      };
      await handleUpdateSettings({
        ...settings,
        opt_onboarding_completed: true,
        opt_prefs: {
          ...curPrefs,
          profile,
        },
      });
    },
    [handleUpdateSettings, settings]
  );

  const handleApplyOptProfileFromSettings = useCallback(
    async (profile: OptimizationProfile) => {
      try {
        await api.applyOptimizationProfile(profile);
        await handleChangeOptProfile(profile, true);
        const label =
          profile === "quality"
            ? tr("opt_prof_quality")
            : profile === "performance"
              ? tr("opt_prof_performance")
              : tr("opt_prof_balanced");
        showToast(tr("opt_profile_applied", { profile: label }));
      } catch (err) {
        showToast(tr("toast_opt_failed", { err: String(err) }), { isError: true });
      }
    },
    [handleChangeOptProfile, showToast, tr]
  );

  const handleReplayOptWizard = useCallback(() => {
    void handleUpdateSettings({
      ...settings,
      opt_onboarding_completed: false,
    });
    setActiveTab("optimize");
  }, [handleUpdateSettings, settings]);

  const handleSwitchToFullCustomizability = useCallback(async () => {
    await handleUpdateSettings({
      ...settings,
      usage_level: 3,
    });
    showToast(tr("opt_expert_badge"));
  }, [handleUpdateSettings, settings, showToast, tr]);

  const handleAddManualGame = useCallback(
    async (payload: ManualGamePayload) => {
      const updatedCfg = await api.addCustomGameFolder(payload.folderPath);
      const discovered = await refreshLibrary(false, updatedCfg.game_details_overrides);
      const added = discovered.find(
        (g) => normWinPath(g.install_path) === normWinPath(payload.folderPath)
      );
      if (added) {
        const nextDetails: Record<string, GameDetailsOverride> = {
          ...(updatedCfg.game_details_overrides ?? {}),
        };
        const ov: GameDetailsOverride = {};
        if (payload.displayName.trim() && payload.displayName.trim() !== added.name) {
          ov.display_name = payload.displayName.trim();
        }
        if (payload.notes.trim()) {
          ov.notes = payload.notes.trim();
        }
        if (payload.steamAppId.trim()) {
          ov.steam_app_id = payload.steamAppId.trim();
        }
        if (payload.launchExe?.trim()) {
          ov.launch_exe = payload.launchExe.trim();
        }
        if (payload.launchArgs?.trim()) {
          ov.launch_args = payload.launchArgs.trim();
        }
        if (
          ov.display_name ||
          ov.notes ||
          ov.steam_app_id ||
          ov.launch_exe ||
          ov.launch_args
        ) {
          nextDetails[added.id] = ov;
        }

        const nextPlatformOverrides = { ...(updatedCfg.game_platform_overrides ?? {}) };
        if (payload.platform && payload.platform !== "pc") {
          nextPlatformOverrides[added.id] = payload.platform;
        }

        const mergedSettings: AppSettings = {
          ...updatedCfg,
          game_details_overrides: nextDetails,
          game_platform_overrides: nextPlatformOverrides,
        };
        await handleUpdateSettings(mergedSettings);

        const effectiveAdded = applyGameDetailsOverride(added, nextDetails);
        artworkLoadedRef.current.delete(added.id);
        onlineArtworkAttemptedRef.current.delete(added.id);
        separatedLoadedRef.current.delete(added.id);
        separatedOnlineAttemptedRef.current.delete(added.id);
        loadArtworkForGames([effectiveAdded]);
        setActiveTab("games");
        showToast(tr("toast_game_added", { name: effectiveAdded.name }));
      } else {
        setSettings(updatedCfg);
        showToast(tr("toast_added_folder"));
      }
    },
    [handleUpdateSettings, loadArtworkForGames, refreshLibrary, showToast, tr]
  );

  const handleSaveGameDetails = useCallback(
    async (targetRaw: GameInfo, payload: EditGameDetailsPayload) => {
      let currentSettings = settings;
      let targetId = targetRaw.id;
      let targetOriginalName = targetRaw.name;
      let targetOriginalAppId = targetRaw.steam_app_id;

      if (payload.newFolderPath && targetRaw.source === "custom") {
        currentSettings = await api.replaceCustomGameFolder(
          targetRaw.install_path,
          payload.newFolderPath
        );
        const refreshed = await refreshLibrary(
          true,
          currentSettings.game_details_overrides
        );
        const moved = refreshed.find(
          (g) => normWinPath(g.install_path) === normWinPath(payload.newFolderPath!)
        );
        if (moved) {
          targetId = moved.id;
        }
      }

      const nextDetails: Record<string, GameDetailsOverride> = {
        ...(currentSettings.game_details_overrides ?? {}),
      };
      const prevOv = nextDetails[targetId];
      const nextOv: GameDetailsOverride = {};
      const trimmedName = payload.displayName.trim();
      if (trimmedName && trimmedName !== targetOriginalName) {
        nextOv.display_name = trimmedName;
      }
      if (payload.notes.trim()) {
        nextOv.notes = payload.notes.trim();
      }
      const trimmedAppId = payload.steamAppId.trim();
      if (trimmedAppId && trimmedAppId !== (targetOriginalAppId ?? "")) {
        nextOv.steam_app_id = trimmedAppId;
      }
      if (payload.launchExe.trim()) {
        nextOv.launch_exe = payload.launchExe.trim();
      }
      if (payload.launchArgs.trim()) {
        nextOv.launch_args = payload.launchArgs.trim();
      }
      if (payload.highPriorityLaunch) {
        nextOv.high_priority_launch = true;
      }
      if (payload.priorityClass !== undefined) {
        if (payload.priorityClass !== "normal") {
          nextOv.priority_class = payload.priorityClass;
        }
      } else if (prevOv?.priority_class) {
        nextOv.priority_class = prevOv.priority_class;
      }
      if (payload.cpuAffinity !== undefined) {
        const aff = payload.cpuAffinity.trim();
        if (aff && aff.toLowerCase() !== "all") {
          nextOv.cpu_affinity = aff;
        }
      } else if (prevOv?.cpu_affinity) {
        nextOv.cpu_affinity = prevOv.cpu_affinity;
      }
      if (payload.envVars !== undefined) {
        const ev = payload.envVars.trim();
        if (ev) {
          nextOv.env_vars = ev;
        }
      } else if (prevOv?.env_vars) {
        nextOv.env_vars = prevOv.env_vars;
      }
      if (prevOv?.last_played_at) {
        nextOv.last_played_at = prevOv.last_played_at;
      }
      if (prevOv?.launch_count && prevOv.launch_count > 0) {
        nextOv.launch_count = prevOv.launch_count;
      }

      if (
        nextOv.display_name ||
        nextOv.notes ||
        nextOv.steam_app_id ||
        nextOv.launch_exe ||
        nextOv.launch_args ||
        nextOv.high_priority_launch ||
        nextOv.priority_class ||
        nextOv.cpu_affinity ||
        nextOv.env_vars ||
        nextOv.last_played_at ||
        (nextOv.launch_count ?? 0) > 0
      ) {
        nextDetails[targetId] = nextOv;
      } else {
        delete nextDetails[targetId];
      }

      const nextPlatformOverrides = {
        ...(currentSettings.game_platform_overrides ?? {}),
      };
      if (payload.platform === null) {
        delete nextPlatformOverrides[targetId];
      } else {
        nextPlatformOverrides[targetId] = payload.platform;
      }

      const nextSettings: AppSettings = {
        ...currentSettings,
        game_details_overrides: nextDetails,
        game_platform_overrides: nextPlatformOverrides,
      };
      await handleUpdateSettings(nextSettings);

      if (payload.effectiveExeForOpt) {
        if (payload.highPerfGpu !== undefined) {
          await api.setGameGpuPreference(
            payload.effectiveExeForOpt,
            payload.highPerfGpu
          );
        }
        if (payload.disableFullscreenOpt !== undefined) {
          await api.setGameFullscreenOpt(
            payload.effectiveExeForOpt,
            payload.disableFullscreenOpt
          );
        }
        if (payload.highDpiOverride !== undefined) {
          await api.setGameHighDpiOverride(
            payload.effectiveExeForOpt,
            payload.highDpiOverride
          );
        }
      }

      const finalName = trimmedName || targetOriginalName;
      const artQueryChanged =
        (prevOv?.display_name ?? targetOriginalName) !== finalName ||
        (prevOv?.steam_app_id ?? targetOriginalAppId ?? "") !==
          (trimmedAppId || targetOriginalAppId || "");

      if (artQueryChanged) {
        artworkLoadedRef.current.delete(targetId);
        onlineArtworkAttemptedRef.current.delete(targetId);
        separatedLoadedRef.current.delete(targetId);
        separatedOnlineAttemptedRef.current.delete(targetId);
        scanCacheRef.current.delete(targetId);
        const updatedGame = applyGameDetailsOverride(
          { ...targetRaw, id: targetId },
          nextDetails
        );
        loadArtworkForGames([updatedGame]);
        if (selectedGame?.id === targetRaw.id || selectedGame?.id === targetId) {
          void runScan(updatedGame, true);
        }
      }

      showToast(tr("toast_game_updated", { name: finalName }));
    },
    [
      handleUpdateSettings,
      loadArtworkForGames,
      refreshLibrary,
      runScan,
      selectedGame?.id,
      settings,
      showToast,
      tr,
    ]
  );

  const handleResetGameDetails = useCallback(
    async (targetRaw: GameInfo) => {
      const nextDetails = { ...(settings.game_details_overrides ?? {}) };
      const existing = nextDetails[targetRaw.id];
      if (existing?.last_played_at || (existing?.launch_count ?? 0) > 0) {
        nextDetails[targetRaw.id] = {
          last_played_at: existing.last_played_at,
          launch_count: existing.launch_count,
        };
      } else {
        delete nextDetails[targetRaw.id];
      }
      const nextPlatformOverrides = { ...(settings.game_platform_overrides ?? {}) };
      delete nextPlatformOverrides[targetRaw.id];
      void api.removeCustomPlatformIcon(targetRaw.id).catch(() => {});
      setCustomPlatformIcons((prev) => {
        const san = sanitizeGameId(targetRaw.id);
        if (!(targetRaw.id in prev) && !(san in prev)) return prev;
        const copy = { ...prev };
        delete copy[targetRaw.id];
        delete copy[san];
        return copy;
      });

      await handleUpdateSettings({
        ...settings,
        game_details_overrides: nextDetails,
        game_platform_overrides: nextPlatformOverrides,
      });

      artworkLoadedRef.current.delete(targetRaw.id);
      onlineArtworkAttemptedRef.current.delete(targetRaw.id);
      separatedLoadedRef.current.delete(targetRaw.id);
      separatedOnlineAttemptedRef.current.delete(targetRaw.id);
      scanCacheRef.current.delete(targetRaw.id);
      loadArtworkForGames([targetRaw]);
      if (selectedGame?.id === targetRaw.id) {
        void runScan(targetRaw, true);
      }
      showToast(tr("toast_game_reset", { name: targetRaw.name }));
    },
    [
      handleUpdateSettings,
      loadArtworkForGames,
      runScan,
      selectedGame?.id,
      settings,
      showToast,
      tr,
    ]
  );

  const editingGame = useMemo(
    () => (editingGameId ? games.find((g) => g.id === editingGameId) ?? null : null),
    [editingGameId, games]
  );
  const editingOriginalGame = useMemo(
    () =>
      editingGameId ? rawGames.find((g) => g.id === editingGameId) ?? null : null,
    [editingGameId, rawGames]
  );

  const gameGroups = useMemo(
    () => buildGameGroups(games, settings.game_platform_overrides ?? {}),
    [games, settings.game_platform_overrides]
  );

  const handleSelectGroupVariant = useCallback(
    (groupKey: string, gameId: string) => {
      setActiveVariantByGroup((prev) =>
        prev[groupKey] === gameId ? prev : { ...prev, [groupKey]: gameId }
      );
    },
    []
  );

  const selectedGameGroup = useMemo(() => {
    if (!effectiveSelectedGame) return null;
    return (
      gameGroups.find((grp) =>
        grp.variants.some((v) => v.id === effectiveSelectedGame.id)
      ) ?? null
    );
  }, [gameGroups, effectiveSelectedGame]);

  const selectedGroupPlatformTabs = useMemo<TilePlatformTab[] | undefined>(() => {
    if (!selectedGameGroup || selectedGameGroup.variants.length <= 1) return undefined;
    const overrides = settings.game_platform_overrides ?? {};
    return selectedGameGroup.variants.map((v) => {
      const pid = resolveGamePlatform(v, overrides);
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
  }, [
    customPlatformIcons,
    estimatesMap,
    selectedGameGroup,
    settings.game_platform_overrides,
  ]);

  const handleSwitchSelectedVariant = useCallback(
    (nextGame: GameInfo) => {
      if (selectedGameGroup) {
        setActiveVariantByGroup((prev) =>
          prev[selectedGameGroup.groupKey] === nextGame.id
            ? prev
            : { ...prev, [selectedGameGroup.groupKey]: nextGame.id }
        );
      }
      void runScan(nextGame);
    },
    [runScan, selectedGameGroup]
  );

  const selectedGameArtwork = effectiveSelectedGame
    ? resolveGroupArtwork(
        effectiveSelectedGame,
        selectedGameGroup?.variants ?? [effectiveSelectedGame],
        artworkMap
      )
    : undefined;

  const selectedGameSeparatedArt = effectiveSelectedGame
    ? resolveGroupSeparatedArt(
        effectiveSelectedGame,
        selectedGameGroup?.variants ?? [effectiveSelectedGame],
        separatedArtMap
      )
    : undefined;

  const coverEditorGroup = useMemo(() => {
    if (!coverEditorGame) return null;
    return (
      gameGroups.find((grp) => grp.variants.some((v) => v.id === coverEditorGame.id)) ??
      null
    );
  }, [coverEditorGame, gameGroups]);

  return (
    <I18nProvider lang={settings.ui_language}>
      {showBoot && (
        <BootScreen
          key={bootKey}
          isReady={initialLoaded}
          discoveredGamesCount={gameGroups.length}
          bootGemColor={settings.boot_gem_color}
          iconColor={settings.icon_color}
          onComplete={() => setShowBoot(false)}
        />
      )}

      <div className={`app-shell ${showBoot ? "app-hidden" : "app-visible"}`}>
        <Sidebar
          activeTab={activeTab}
          onSelectTab={(tab) => {
            if (tab === "games" && activeTab === "games") {
              setSelectedGame(null);
              setFrostOriginRect(null);
            } else if (tab !== "games" && frostOriginRect) {
              setSelectedGame(null);
              setFrostOriginRect(null);
            }
            setActiveTab(tab);
          }}
          gameCount={gameGroups.length}
          quarantineBatches={quarantineBatches}
          profileCount={profiles.length}
          lifetimeSavedBytes={settings.total_lifetime_saved_bytes}
          usageLevel={settings.usage_level}
          iconColor={settings.icon_color}
          steamStatus={steamStatus}
          isRefreshingLibrary={isRefreshingLibrary}
          onRefreshLibrary={() => {
            scanCacheRef.current.clear();
            artworkLoadedRef.current.clear();
            onlineArtworkAttemptedRef.current.clear();
            separatedLoadedRef.current.clear();
            separatedOnlineAttemptedRef.current.clear();
            void refreshLibrary(true);
          }}
          onOpenAppFolder={() => {
            const dataRoot = appEnv?.entries.find((e) => e.id === "data_root");
            if (dataRoot) {
              void handleOpenAppLocation(dataRoot.path, false);
            } else {
              setActiveTab("settings");
            }
          }}
        />

        <main className="main-area">
          {activeTab === "games" &&
            (effectiveSelectedGame && !frostOriginRect ? (
              <ScannerView
                game={effectiveSelectedGame}
                localArtwork={selectedGameArtwork}
                scanResult={scanResult}
                isScanning={isScanning}
                isTrimming={isTrimming}
                isLaunching={launchingGameId === effectiveSelectedGame.id}
                settings={settings}
                gameNote={
                  settings.game_details_overrides?.[effectiveSelectedGame.id]?.notes
                }
                platformVariants={selectedGameGroup?.variants}
                estimatesMap={estimatesMap}
                customPlatformIcons={customPlatformIcons}
                onSwitchVariant={handleSwitchSelectedVariant}
                onBack={() => {
                  setSelectedGame(null);
                  setFrostOriginRect(null);
                }}
                onRescan={() => void runScan(effectiveSelectedGame, true)}
                onLaunchGame={() => void handleLaunchGame(effectiveSelectedGame)}
                onRevealPath={(p) => void handleRevealPath(p)}
                onChangeArtwork={() =>
                  void handleChangeGameArtwork(effectiveSelectedGame)
                }
                onEditDetails={() => setEditingGameId(effectiveSelectedGame.id)}
                onSaveGameLaunchOptions={handleSaveGameLaunchOptions}
                onSwitchToFullCustomizability={handleSwitchToFullCustomizability}
                onSaveNexusKey={handleSaveNexusKey}
                onNotify={(msg, isErr) =>
                  showToast(msg, isErr ? { isError: true } : undefined)
                }
                onExecuteTrim={handleExecuteTrim}
              />
            ) : (
              <GameListPanel
                games={games}
                artworkMap={artworkMap}
                separatedArtMap={separatedArtMap}
                floatingTitleMode={settings.floating_tile_logos}
                floatingTitleConfigs={settings.game_floating_titles ?? {}}
                customFloatingLogos={customFloatingLogos}
                estimatesMap={estimatesMap}
                platformOverrides={settings.game_platform_overrides ?? {}}
                customPlatformIcons={customPlatformIcons}
                gameDetailsOverrides={settings.game_details_overrides ?? {}}
                hideCleanGames={Boolean(settings.hide_clean_games)}
                viewMode={libraryViewMode}
                usageLevel={settings.usage_level}
                enable3DFrames={settings.enable_3d_frames}
                isAutoFixingAll={isAutoFixingAll}
                launchingGameId={launchingGameId}
                liftedGameId={
                  frostOriginRect ? effectiveSelectedGame?.id ?? null : null
                }
                activeVariantByGroup={activeVariantByGroup}
                onSelectGroupVariant={handleSelectGroupVariant}
                onChangeViewMode={handleChangeLibraryViewMode}
                onToggleHideClean={handleToggleHideClean}
                onSelectGame={(g, originRect) => {
                  setFrostOriginRect(originRect ?? null);
                  void runScan(g);
                }}
                onLaunchGame={handleLaunchGame}
                onAutoFixAllGames={handleAutoFixAllGames}
                onOpenAddManualGame={() => setAddManualModalOpen(true)}
                onEditGameDetails={(g) => setEditingGameId(g.id)}
                onRemoveCustomFolder={(p) => void handleRemoveCustomFolder(p)}
                onChangeArtwork={(g) => void handleChangeGameArtwork(g)}
                onRevealPath={(p) => void handleRevealPath(p)}
                onSetPlatformOverride={handleSetPlatformOverride}
                onUploadCustomPlatformIcon={(g) => void handleUploadCustomPlatformIcon(g)}
                onResetPlatformIcon={handleResetPlatformIcon}
              />
            ))}

          {activeTab === "optimize" && (
            <OptimizeView
              usageLevel={settings.usage_level}
              optOnboardingCompleted={Boolean(settings.opt_onboarding_completed)}
              optPrefs={{ ...DEFAULT_OPT_PREFS, ...(settings.opt_prefs ?? {}) }}
              appColor={settings.app_color}
              onCompleteOptWizard={handleCompleteOptWizard}
              onChangeOptProfile={handleChangeOptProfile}
              onSwitchToFullCustomizability={handleSwitchToFullCustomizability}
              onOpenLibrary={() => setActiveTab("games")}
              onNotify={(msg, isErr) =>
                showToast(msg, isErr ? { isError: true } : undefined)
              }
            />
          )}

          {activeTab === "quarantine" && (
            <QuarantineView
              batches={quarantineBatches}
              quarantineDir={settings.quarantine_dir}
              busyBatchId={busyBatchId}
              onRestoreBatch={handleRestoreBatch}
              onRestoreFile={handleRestoreFile}
              onPurgeBatch={handlePurgeBatch}
              onPurgeAllBatches={handlePurgeAllBatches}
              onOpenQuarantineDir={() => void handleRevealPath(settings.quarantine_dir)}
            />
          )}

          {activeTab === "profiles" && (
            <ProfilesView
              profiles={profiles}
              onSaveProfile={handleSaveProfile}
              onDeleteProfile={handleDeleteProfile}
            />
          )}

          {activeTab === "faq" && (
            <FaqView
              appEnv={appEnv}
              iconColor={settings.icon_color}
              onNotify={(msg, isErr) =>
                showToast(msg, isErr ? { isError: true } : undefined)
              }
            />
          )}

          {activeTab === "settings" && (
            <SettingsView
              settings={settings}
              languages={languages}
              appEnv={appEnv}
              steamStatus={steamStatus}
              installedPlatforms={installedPlatforms}
              onUpdateSettings={handleUpdateSettings}
              onPickQuarantineDir={handlePickQuarantineDir}
              onReplayBootScreen={handleReplayBootScreen}
              onCreateDesktopShortcut={handleCreateDesktopShortcut}
              onRemoveDesktopShortcut={handleRemoveDesktopShortcut}
              onSaveSteamGridDbKey={handleSaveSteamGridDbKey}
              onSaveNexusKey={handleSaveNexusKey}
              onReplayOptWizard={handleReplayOptWizard}
              onApplyOptProfileFromSettings={handleApplyOptProfileFromSettings}
            />
          )}
        </main>

        {/* Frosted Floating-Tile Fix Overlay (Tiles View) */}
        {activeTab === "games" && effectiveSelectedGame && frostOriginRect && (
          <GameFrostModal
            key={selectedGameGroup?.groupKey ?? effectiveSelectedGame.id}
            game={effectiveSelectedGame}
            groupKey={selectedGameGroup?.groupKey}
            originRect={frostOriginRect}
            localArtwork={selectedGameArtwork}
            separatedArt={selectedGameSeparatedArt}
            floatingTitleConfig={
              settings.game_floating_titles?.[effectiveSelectedGame.id]
            }
            customFloatingLogo={lookupByGameId(
              customFloatingLogos,
              effectiveSelectedGame.id
            )}
            platformId={resolveGamePlatform(
              effectiveSelectedGame,
              settings.game_platform_overrides
            )}
            customPlatformIcon={lookupByGameId(
              customPlatformIcons,
              effectiveSelectedGame.id
            )}
            platformVariants={selectedGameGroup?.variants}
            platformTabs={selectedGroupPlatformTabs}
            estimatesMap={estimatesMap}
            customPlatformIcons={customPlatformIcons}
            onSwitchVariant={handleSwitchSelectedVariant}
            estimate={estimatesMap[effectiveSelectedGame.id]}
            scanResult={scanResult}
            isScanning={isScanning}
            isTrimming={isTrimming}
            isLaunching={launchingGameId === effectiveSelectedGame.id}
            settings={settings}
            gameNote={
              settings.game_details_overrides?.[effectiveSelectedGame.id]?.notes
            }
            onCloseComplete={() => {
              setSelectedGame(null);
              setFrostOriginRect(null);
            }}
            onRescan={() => void runScan(effectiveSelectedGame, true)}
            onLaunchGame={() => void handleLaunchGame(effectiveSelectedGame)}
            onRevealPath={(p) => void handleRevealPath(p)}
            onChangeArtwork={() =>
              void handleChangeGameArtwork(effectiveSelectedGame)
            }
            onEditDetails={() => setEditingGameId(effectiveSelectedGame.id)}
            onSaveGameLaunchOptions={handleSaveGameLaunchOptions}
            onSwitchToFullCustomizability={handleSwitchToFullCustomizability}
            onSaveNexusKey={handleSaveNexusKey}
            onNotify={(msg, isErr) =>
              showToast(msg, isErr ? { isError: true } : undefined)
            }
            onExecuteTrim={handleExecuteTrim}
          />
        )}

        {/* Add Game Manually Modal (from Empty-Space Right-Click or Add Folder button) */}
        {addManualModalOpen && (
          <GameDetailsModal
            mode="add"
            onClose={() => setAddManualModalOpen(false)}
            onAddManualGame={handleAddManualGame}
          />
        )}

        {/* Edit Game Details Modal (available for ALL games) */}
        {editingGame && editingOriginalGame && (
          <GameDetailsModal
            mode="edit"
            usageLevel={settings.usage_level}
            game={editingGame}
            originalGame={editingOriginalGame}
            localArtwork={resolveGroupArtwork(
              editingGame,
              gameGroups.find((grp) =>
                grp.variants.some((v) => v.id === editingGame.id)
              )?.variants ?? [editingGame],
              artworkMap
            )}
            override={settings.game_details_overrides?.[editingGame.id]}
            platformOverride={settings.game_platform_overrides?.[editingGame.id]}
            customPlatformIcon={lookupByGameId(customPlatformIcons, editingGame.id)}
            onClose={() => setEditingGameId(null)}
            onSaveEdit={(payload) =>
              handleSaveGameDetails(editingOriginalGame, payload)
            }
            onResetDefaults={() => handleResetGameDetails(editingOriginalGame)}
            onOpenCoverEditor={() => handleChangeGameArtwork(editingGame)}
            onLaunchGame={() => handleLaunchGame(editingGame)}
            onUploadCustomIcon={() => handleUploadCustomPlatformIcon(editingGame)}
            onResetPlatformIcon={() => handleResetPlatformIcon(editingGame)}
            onRevealPath={(p) => void handleRevealPath(p)}
          />
        )}

        {/* Cover Studio Modal (PC Photo Upload, Studio Photos, SteamGridDB, Draggable Game Logos & Interactable 3D Title) */}
        {coverEditorGame && (
          <CoverEditorModal
            game={coverEditorGame}
            currentArtwork={resolveGroupArtwork(
              coverEditorGame,
              coverEditorGroup?.variants ?? [coverEditorGame],
              artworkMap
            )}
            separatedHeroUri={
              resolveGroupSeparatedArt(
                coverEditorGame,
                coverEditorGroup?.variants ?? [coverEditorGame],
                separatedArtMap
              )?.hero
            }
            separatedLogoUri={
              resolveGroupSeparatedArt(
                coverEditorGame,
                coverEditorGroup?.variants ?? [coverEditorGame],
                separatedArtMap
              )?.logo
            }
            appColor={settings.app_color}
            floatingTitleMode={settings.floating_tile_logos}
            initialFloatingConfig={settings.game_floating_titles?.[coverEditorGame.id]}
            initialCustomFloatingLogo={lookupByGameId(
              customFloatingLogos,
              coverEditorGame.id
            )}
            hasSteamGridDbKey={Boolean(settings.steamgriddb_api_key?.trim())}
            onSaveSteamGridDbKey={handleSaveSteamGridDbKey}
            onOpenSettings={() => {
              setCoverEditorGame(null);
              setSelectedGame(null);
              setFrostOriginRect(null);
              setActiveTab("settings");
            }}
            onClose={() => setCoverEditorGame(null)}
            onSaved={async (result) => {
              const target = coverEditorGame;
              const sanId = sanitizeGameId(target.id);
              if (result.coverDataUri) {
                artworkLoadedRef.current.add(target.id);
                setArtworkMap((prev) => ({ ...prev, [target.id]: result.coverDataUri }));
                setSeparatedArtMap((prev) => ({
                  ...prev,
                  [target.id]: {
                    hero: prev[target.id]?.hero ?? null,
                    logo: prev[target.id]?.logo ?? null,
                    has_custom: true,
                  },
                }));
              }

              if (result.customFloatingLogoUri) {
                const savedLogo = await api.saveCustomFloatingLogo(
                  target.id,
                  result.customFloatingLogoUri
                );
                setCustomFloatingLogos((prev) => ({
                  ...prev,
                  [target.id]: savedLogo,
                  [sanId]: savedLogo,
                }));
              } else if (result.removeCustomFloatingLogo) {
                void api.removeCustomFloatingLogo(target.id).catch(() => {});
                setCustomFloatingLogos((prev) => {
                  if (!(target.id in prev) && !(sanId in prev)) return prev;
                  const copy = { ...prev };
                  delete copy[target.id];
                  delete copy[sanId];
                  return copy;
                });
              }

              const cfg = result.floatingConfig;
              const isDefaultCfg =
                cfg.mode === "auto" &&
                !cfg.text.trim() &&
                !(cfg.subtitle ?? "").trim() &&
                (cfg.font ?? "auto") === "auto" &&
                (cfg.backing ?? "none") === "none" &&
                cfg.color.toLowerCase() === "#ffffff" &&
                Math.abs(cfg.scale - 1) < 0.005 &&
                cfg.bottom_offset === 12 &&
                (cfg.tilt ?? 0) === 0 &&
                (cfg.letter_spacing ?? 0) === 0;

              const nextTitles = { ...(settings.game_floating_titles ?? {}) };
              if (isDefaultCfg) {
                delete nextTitles[target.id];
              } else {
                nextTitles[target.id] = cfg;
              }
              await handleUpdateSettings({
                ...settings,
                game_floating_titles: nextTitles,
              });

              showToast(
                result.coverDataUri
                  ? tr("toast_cover_updated", { name: target.name })
                  : tr("toast_title3d_updated", { name: target.name })
              );
              setCoverEditorGame(null);
            }}
            onResetDefault={async () => {
              const target = coverEditorGame;
              const sanId = sanitizeGameId(target.id);
              const fallback = await api.resetCustomGameArtwork(target);
              void api.removeCustomFloatingLogo(target.id).catch(() => {});
              setCustomFloatingLogos((prev) => {
                if (!(target.id in prev) && !(sanId in prev)) return prev;
                const copy = { ...prev };
                delete copy[target.id];
                delete copy[sanId];
                return copy;
              });
              const nextTitles = { ...(settings.game_floating_titles ?? {}) };
              if (target.id in nextTitles) {
                delete nextTitles[target.id];
                await handleUpdateSettings({
                  ...settings,
                  game_floating_titles: nextTitles,
                });
              }
              artworkLoadedRef.current.add(target.id);
              setArtworkMap((prev) => ({ ...prev, [target.id]: fallback }));
              setSeparatedArtMap((prev) => ({
                ...prev,
                [target.id]: {
                  hero: prev[target.id]?.hero ?? null,
                  logo: prev[target.id]?.logo ?? null,
                  has_custom: false,
                },
              }));
              showToast(tr("toast_cover_reset", { name: target.name }));
              setCoverEditorGame(null);
            }}
          />
        )}

        {/* First-Time Welcome & Control Level Setup Popup (after Boot Screen) */}
        {initialLoaded && !showBoot && showFirstRun && (
          <FirstRunModal
            initialLevel={settings.usage_level}
            initialKeepLanguages={settings.keep_languages}
            initialUiLanguage={settings.ui_language}
            hasSteamGridDbKey={Boolean(settings.steamgriddb_api_key?.trim())}
            languages={languages}
            desktopShortcutExists={appEnv?.desktop_shortcut_exists ?? false}
            appColor={settings.app_color}
            iconColor={settings.icon_color}
            onChangeUiLanguage={(code) => {
              const norm = normalizeUiLang(code);
              saveCachedUiLang(norm);
              setSettings((prev) => ({ ...prev, ui_language: norm }));
            }}
            onSaveSteamGridDbKey={handleSaveSteamGridDbKey}
            onComplete={handleCompleteOnboarding}
          />
        )}

        {toast && (
          <div className={`toast ${toast.isError ? "error" : ""}`}>
            {toast.isError ? (
              <AlertCircle
                size={17}
                style={{ color: "var(--accent-rose)", flexShrink: 0 }}
              />
            ) : (
              <CheckCircle2
                size={17}
                style={{ color: "var(--accent-emerald)", flexShrink: 0 }}
              />
            )}
            <div style={{ flex: 1, fontSize: 13 }}>{toast.text}</div>
            {toast.actionLabel && toast.onAction && (
              <button
                className="btn btn-sm btn-primary"
                onClick={() => {
                  toast.onAction?.();
                  setToast(null);
                }}
              >
                {toast.actionLabel}
              </button>
            )}
            <button
              className="btn btn-ghost btn-icon"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </div>
        )}

        <ControllerHud
          visible={gamepadState.active}
          controllerName={gamepadState.controllerName}
        />
      </div>
    </I18nProvider>
  );
}

export default App;
