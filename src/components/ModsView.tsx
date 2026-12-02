import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  FolderUp,
  KeyRound,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  Package,
  Power,
  Puzzle,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import type {
  GameInfo,
  InstalledModRecord,
  ModCommunityMapping,
  NexusUserStatus,
  RemoteModPackage,
} from "../types";
import { formatBytes } from "../utils/format";
import { useI18n } from "../utils/i18n";

interface ModsViewProps {
  games: GameInfo[];
  /** When embedded inside a game's detail tabs (Clean & Trim | Optimize | Mods), lock to this game. */
  lockedGame?: GameInfo | null;
  /** Compact embedded mode inside ScannerView / GameFrostModal. */
  embedded?: boolean;
  /** Respect user's 3D tiles preference (defaults to true). */
  enable3DFrames?: boolean;
  hasNexusApiKey: boolean;
  onSaveNexusKey: (apiKey: string) => Promise<NexusUserStatus>;
  onRevealPath: (targetPath: string) => void;
  onNotify: (text: string, isError?: boolean) => void;
}

type ModSubTab = "installed" | "thunderstore" | "nexus";
type ModPlatform = "thunderstore" | "nexus";
type NexusBrowseMode = "trending" | "latest_added" | "latest_updated";
type ModViewLayout = "tiles" | "list";

const PAGE_SIZE = 20;

function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function hashHue(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) {
    h = (h * 31 + text.charCodeAt(i)) % 360;
  }
  return h;
}

interface ModTile3DFrameProps {
  className?: string;
  enable3D: boolean;
  children: React.ReactNode;
}

/**
 * Interactive 3D poster tile shell mirroring GameFrame3D's exact spring physics,
 * cursor-tracking glare, media zoom, and cushioned hover-off bounce.
 */
const ModTile3DFrame = memo(function ModTile3DFrame({
  className = "",
  enable3D,
  children,
}: ModTile3DFrameProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const glareRef = useRef<HTMLDivElement | null>(null);
  const hoveredRef = useRef(false);
  const pressedRef = useRef(false);
  const targetRef = useRef({ rx: 0, ry: 0, gx: 50, gy: 50 });
  const springRef = useRef({
    rx: 0,
    vrx: 0,
    ry: 0,
    vry: 0,
    scale: 1,
    vScale: 0,
    ty: 0,
    vTy: 0,
    gx: 50,
    gy: 50,
  });
  const rafRef = useRef(0);
  const lastTimeRef = useRef(0);

  const paint = useCallback(() => {
    const el = cardRef.current;
    if (!el) return;
    const s = springRef.current;
    el.style.transform = `perspective(900px) rotateX(${s.rx.toFixed(2)}deg) rotateY(${s.ry.toFixed(2)}deg) translateY(${s.ty.toFixed(2)}px) scale(${s.scale.toFixed(4)})`;
    if (glareRef.current) {
      glareRef.current.style.setProperty("--mx", `${s.gx.toFixed(1)}%`);
      glareRef.current.style.setProperty("--my", `${s.gy.toFixed(1)}%`);
    }
  }, []);

  const step = useCallback(
    (now: number) => {
      rafRef.current = 0;
      const prev = lastTimeRef.current || now;
      lastTimeRef.current = now;
      const rawDt = Math.min(0.036, Math.max(0.001, (now - prev) / 1000));
      const subSteps = rawDt > 0.018 ? 2 : 1;
      const dt = rawDt / subSteps;

      const s = springRef.current;
      const t = targetRef.current;
      const isHov = hoveredRef.current;
      const isPrs = pressedRef.current;

      const targetRx = isHov ? t.rx : 0;
      const targetRy = isHov ? t.ry : 0;
      const targetScale = isPrs ? 0.978 : isHov ? 1.032 : 1;
      const targetTy = isPrs ? 1.5 : isHov ? -4 : 0;

      // Exact GameFrame3D hover tracking + soft underdamped hover-off settle bounce
      const k = isHov ? 275 : 175;
      const c = isHov ? 27 : 12.2;

      for (let i = 0; i < subSteps; i++) {
        s.vrx += ((targetRx - s.rx) * k - s.vrx * c) * dt;
        s.rx += s.vrx * dt;
        s.vry += ((targetRy - s.ry) * k - s.vry * c) * dt;
        s.ry += s.vry * dt;
        s.vScale += ((targetScale - s.scale) * k - s.vScale * c) * dt;
        s.scale += s.vScale * dt;
        s.vTy += ((targetTy - s.ty) * k - s.vTy * c) * dt;
        s.ty += s.vTy * dt;

        const gAlpha = Math.min(1, 14 * dt);
        s.gx += (t.gx - s.gx) * gAlpha;
        s.gy += (t.gy - s.gy) * gAlpha;
      }

      const settled =
        Math.abs(targetRx - s.rx) < 0.02 &&
        Math.abs(s.vrx) < 0.04 &&
        Math.abs(targetRy - s.ry) < 0.02 &&
        Math.abs(s.vry) < 0.04 &&
        Math.abs(targetScale - s.scale) < 0.0004 &&
        Math.abs(s.vScale) < 0.002 &&
        Math.abs(targetTy - s.ty) < 0.02 &&
        Math.abs(s.vTy) < 0.04;

      if (settled) {
        s.rx = targetRx;
        s.vrx = 0;
        s.ry = targetRy;
        s.vry = 0;
        s.scale = targetScale;
        s.vScale = 0;
        s.ty = targetTy;
        s.vTy = 0;
        s.gx = t.gx;
        s.gy = t.gy;
        paint();
        lastTimeRef.current = 0;
        return;
      }

      paint();
      rafRef.current = requestAnimationFrame(step);
    },
    [paint]
  );

  const wake = useCallback(() => {
    if (!enable3D) return;
    if (!rafRef.current) {
      lastTimeRef.current = performance.now();
      rafRef.current = requestAnimationFrame(step);
    }
  }, [enable3D, step]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!enable3D || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    targetRef.current = {
      rx: (0.5 - py) * 12,
      ry: (px - 0.5) * 14,
      gx: px * 100,
      gy: py * 100,
    };
    hoveredRef.current = true;
    wake();
  };

  const handleLeave = () => {
    hoveredRef.current = false;
    pressedRef.current = false;
    targetRef.current = { rx: 0, ry: 0, gx: 50, gy: 50 };
    wake();
  };

  return (
    <div
      ref={cardRef}
      className={`mod-poster-tile ${className}`}
      tabIndex={0}
      onMouseMove={handleMove}
      onMouseEnter={handleMove}
      onMouseLeave={handleLeave}
      onMouseDown={() => {
        pressedRef.current = true;
        wake();
      }}
      onMouseUp={() => {
        pressedRef.current = false;
        wake();
      }}
    >
      {children}
      <div ref={glareRef} className="mod-poster-glare" aria-hidden="true" />
      <div className="mod-poster-rim" aria-hidden="true" />
    </div>
  );
});

export function ModsView({
  games,
  lockedGame = null,
  embedded = false,
  enable3DFrames = true,
  hasNexusApiKey,
  onSaveNexusKey,
  onRevealPath,
  onNotify,
}: ModsViewProps) {
  const { t } = useI18n();
  const [selectedGameId, setSelectedGameId] = useState<string>(
    () => lockedGame?.id ?? games[0]?.id ?? ""
  );
  const [preferredPlatform, setPreferredPlatform] = useState<ModPlatform>("thunderstore");
  const [tsModCount, setTsModCount] = useState<number | null>(null);
  const [nxModCount, setNxModCount] = useState<number | null>(null);
  const [subTab, setSubTab] = useState<ModSubTab>("thunderstore");
  const [layout, setLayout] = useState<ModViewLayout>("tiles");
  const [searchQuery, setSearchQuery] = useState("");
  const [showSlugConfig, setShowSlugConfig] = useState(false);
  const [showNexusKeyBox, setShowNexusKeyBox] = useState(false);
  const [discoveringSources, setDiscoveringSources] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const userManuallyPickedTabRef = useRef(false);
  const activeGameLoadIdRef = useRef(0);
  const tsReqSeqRef = useRef(0);
  const nxReqSeqRef = useRef(0);
  const tsNextOffsetRef = useRef(0);
  const nxNextOffsetRef = useRef(0);

  const [mapping, setMapping] = useState<ModCommunityMapping | null>(null);
  const [installedMods, setInstalledMods] = useState<InstalledModRecord[]>([]);
  const [installedVisibleCount, setInstalledVisibleCount] = useState(PAGE_SIZE);
  const [loadingInstalled, setLoadingInstalled] = useState(false);

  // Thunderstore paginated state
  const [tsCommunity, setTsCommunity] = useState("");
  const [tsPackages, setTsPackages] = useState<RemoteModPackage[]>([]);
  const [tsTotal, setTsTotal] = useState(0);
  const [tsHasMore, setTsHasMore] = useState(false);
  const [loadingTs, setLoadingTs] = useState(false);
  const [loadingMoreTs, setLoadingMoreTs] = useState(false);
  const [tsError, setTsError] = useState<string | null>(null);
  const [installingId, setInstallingId] = useState<string | null>(null);

  // Nexus Mods paginated state
  const [nxDomain, setNxDomain] = useState("");
  const [nxMode, setNxMode] = useState<NexusBrowseMode>("trending");
  const [nxPackages, setNxPackages] = useState<RemoteModPackage[]>([]);
  const [nxTotal, setNxTotal] = useState(0);
  const [nxHasMore, setNxHasMore] = useState(false);
  const [loadingNx, setLoadingNx] = useState(false);
  const [loadingMoreNx, setLoadingMoreNx] = useState(false);
  const [nxError, setNxError] = useState<string | null>(null);
  const [nxStatus, setNxStatus] = useState<NexusUserStatus | null>(null);
  const [nxKeyDraft, setNxKeyDraft] = useState("");
  const [connectingNx, setConnectingNx] = useState(false);

  const [busyModId, setBusyModId] = useState<string | null>(null);
  const [importingZip, setImportingZip] = useState(false);

  const selectedGame = useMemo(() => {
    if (lockedGame) return lockedGame;
    return games.find((g) => g.id === selectedGameId) ?? games[0] ?? null;
  }, [lockedGame, games, selectedGameId]);

  useEffect(() => {
    if (lockedGame) {
      setSelectedGameId(lockedGame.id);
    } else if (!selectedGame && games.length > 0) {
      setSelectedGameId(games[0].id);
    }
  }, [lockedGame, games, selectedGame]);

  const installedKeySet = useMemo(() => {
    const s = new Set<string>();
    for (const m of installedMods) {
      s.add(`${m.author.toLowerCase()}::${m.name.toLowerCase()}`);
      s.add(m.name.toLowerCase());
    }
    return s;
  }, [installedMods]);

  const refreshInstalledAndMapping = useCallback(
    async (game: GameInfo) => {
      const loadId = ++activeGameLoadIdRef.current;
      userManuallyPickedTabRef.current = false;
      setLoadingInstalled(true);
      setDiscoveringSources(true);
      setSearchQuery("");
      setShowSlugConfig(false);
      setInstalledVisibleCount(PAGE_SIZE);

      try {
        const [map, list] = await Promise.all([
          api.resolveGameModMapping(game),
          api.listInstalledMods(game),
        ]);
        if (activeGameLoadIdRef.current !== loadId) return;

        setMapping(map);
        setInstalledMods(list);
        setTsCommunity(map.thunderstore_community ?? "");
        setNxDomain(map.nexus_domain ?? "");
        setTsModCount(map.thunderstore_mod_count);
        setNxModCount(map.nexus_mod_count);
        setTsPackages([]);
        setTsTotal(0);
        setTsHasMore(false);
        setTsError(null);
        setNxPackages([]);
        setNxTotal(0);
        setNxHasMore(false);
        setNxError(null);

        const initialPrimary: ModPlatform =
          map.preferred_platform === "nexus" ? "nexus" : "thunderstore";
        setPreferredPlatform(initialPrimary);
        setSubTab(initialPrimary);

        // Dynamically discover across ALL 389 Thunderstore communities + ALL 3,000+ Nexus games
        void api
          .discoverGameModMapping(game)
          .then((liveMap) => {
            if (activeGameLoadIdRef.current !== loadId) return;
            setMapping(liveMap);
            setTsCommunity((cur) => cur || (liveMap.thunderstore_community ?? ""));
            setNxDomain((cur) => cur || (liveMap.nexus_domain ?? ""));
            setTsModCount(liveMap.thunderstore_mod_count);
            setNxModCount(liveMap.nexus_mod_count);
            const livePrimary: ModPlatform =
              liveMap.preferred_platform === "nexus" ? "nexus" : "thunderstore";
            setPreferredPlatform(livePrimary);
            if (!userManuallyPickedTabRef.current) {
              setSubTab(livePrimary);
            }
          })
          .catch(() => {})
          .finally(() => {
            if (activeGameLoadIdRef.current === loadId) {
              setDiscoveringSources(false);
            }
          });
      } catch (err) {
        onNotify(String(err), true);
        if (activeGameLoadIdRef.current === loadId) {
          setDiscoveringSources(false);
        }
      } finally {
        if (activeGameLoadIdRef.current === loadId) {
          setLoadingInstalled(false);
        }
      }
    },
    [onNotify]
  );

  useEffect(() => {
    if (selectedGame) {
      void refreshInstalledAndMapping(selectedGame);
    }
  }, [selectedGame, refreshInstalledAndMapping]);

  useEffect(() => {
    if (!hasNexusApiKey) {
      setNxStatus({
        connected: false,
        username: null,
        is_premium: false,
        is_supporter: false,
      });
      return;
    }
    void api
      .getNexusAccountStatus()
      .then(setNxStatus)
      .catch(() =>
        setNxStatus({
          connected: false,
          username: null,
          is_premium: false,
          is_supporter: false,
        })
      );
  }, [hasNexusApiKey]);

  const fetchThunderstorePage = useCallback(
    async (slugOverride?: string, queryOverride?: string, append = false) => {
      const slug = (slugOverride ?? tsCommunity).trim();
      const q = (queryOverride ?? searchQuery).trim();
      if (!slug) {
        setTsPackages([]);
        setTsTotal(0);
        setTsHasMore(false);
        setTsError(null);
        return;
      }

      const reqSeq = ++tsReqSeqRef.current;
      const offset = append ? tsNextOffsetRef.current : 0;
      if (append) setLoadingMoreTs(true);
      else {
        tsNextOffsetRef.current = 0;
        setLoadingTs(true);
      }
      setTsError(null);

      try {
        const page = await api.searchThunderstoreMods(slug, q, offset, PAGE_SIZE);
        if (tsReqSeqRef.current !== reqSeq) return;
        tsNextOffsetRef.current = offset + PAGE_SIZE;
        setTsTotal(page.total);
        setTsHasMore(page.has_more);
        if (append) {
          setTsPackages((prev) => {
            const seen = new Set(prev.map((x) => x.id));
            const extra = page.items.filter((x) => !seen.has(x.id));
            return [...prev, ...extra];
          });
        } else {
          setTsPackages(page.items);
        }
      } catch (err) {
        if (tsReqSeqRef.current !== reqSeq) return;
        if (!append) {
          setTsPackages([]);
          setTsTotal(0);
          setTsHasMore(false);
        }
        setTsError(String(err));
      } finally {
        if (tsReqSeqRef.current === reqSeq) {
          setLoadingTs(false);
          setLoadingMoreTs(false);
        }
      }
    },
    [tsCommunity, searchQuery]
  );

  const fetchNexusPage = useCallback(
    async (
      domOverride?: string,
      modeOverride?: NexusBrowseMode,
      queryOverride?: string,
      append = false
    ) => {
      const dom = (domOverride ?? nxDomain).trim();
      const mode = modeOverride ?? nxMode;
      const q = (queryOverride ?? searchQuery).trim();
      if (!dom) {
        setNxPackages([]);
        setNxTotal(0);
        setNxHasMore(false);
        setNxError(null);
        return;
      }

      const reqSeq = ++nxReqSeqRef.current;
      const offset = append ? nxNextOffsetRef.current : 0;
      if (append) setLoadingMoreNx(true);
      else {
        nxNextOffsetRef.current = 0;
        setLoadingNx(true);
      }
      setNxError(null);

      try {
        const page = await api.browseNexusMods(dom, mode, q, offset, PAGE_SIZE);
        if (nxReqSeqRef.current !== reqSeq) return;
        nxNextOffsetRef.current = offset + page.items.length;
        setNxTotal(page.total);
        setNxHasMore(page.has_more);
        if (append) {
          setNxPackages((prev) => {
            const seen = new Set(prev.map((x) => x.id));
            const extra = page.items.filter((x) => !seen.has(x.id));
            return [...prev, ...extra];
          });
        } else {
          setNxPackages(page.items);
        }
      } catch (err) {
        if (nxReqSeqRef.current !== reqSeq) return;
        if (!append) {
          setNxPackages([]);
          setNxTotal(0);
          setNxHasMore(false);
        }
        setNxError(String(err));
      } finally {
        if (nxReqSeqRef.current === reqSeq) {
          setLoadingNx(false);
          setLoadingMoreNx(false);
        }
      }
    },
    [nxDomain, nxMode, searchQuery]
  );

  // Initial / search-debounced load for Thunderstore (page 0)
  useEffect(() => {
    if (subTab !== "thunderstore") return;
    if (!tsCommunity.trim()) return;
    const delay = searchQuery.trim() ? 220 : 0;
    const timer = window.setTimeout(() => {
      void fetchThunderstorePage(tsCommunity, searchQuery, false);
    }, delay);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab, tsCommunity, searchQuery]);

  // Initial / search-debounced load for Nexus Mods (page 0 — public GraphQL v2, NO API key needed!)
  useEffect(() => {
    if (subTab !== "nexus") return;
    if (!nxDomain.trim()) return;
    const delay = searchQuery.trim() ? 220 : 0;
    const timer = window.setTimeout(() => {
      void fetchNexusPage(nxDomain, nxMode, searchQuery, false);
    }, delay);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab, nxDomain, nxMode, searchQuery]);

  const filteredInstalledMods = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return installedMods;
    const terms = q.split(/\s+/);
    return installedMods.filter((m) => {
      const hay = `${m.name} ${m.author} ${m.source} ${m.version}`.toLowerCase();
      return terms.every((term) => hay.includes(term));
    });
  }, [installedMods, searchQuery]);

  useEffect(() => {
    setInstalledVisibleCount(PAGE_SIZE);
  }, [searchQuery, subTab]);

  const loadMoreIfNeeded = useCallback(() => {
    if (subTab === "thunderstore") {
      if (tsHasMore && !loadingTs && !loadingMoreTs && tsCommunity.trim()) {
        void fetchThunderstorePage(tsCommunity, searchQuery, true);
      }
    } else if (subTab === "nexus") {
      if (nxHasMore && !loadingNx && !loadingMoreNx && nxDomain.trim()) {
        void fetchNexusPage(nxDomain, nxMode, searchQuery, true);
      }
    } else if (subTab === "installed") {
      if (installedVisibleCount < filteredInstalledMods.length) {
        setInstalledVisibleCount((c) => c + PAGE_SIZE);
      }
    }
  }, [
    subTab,
    tsHasMore,
    loadingTs,
    loadingMoreTs,
    tsCommunity,
    searchQuery,
    fetchThunderstorePage,
    nxHasMore,
    loadingNx,
    loadingMoreNx,
    nxDomain,
    nxMode,
    fetchNexusPage,
    installedVisibleCount,
    filteredInstalledMods.length,
  ]);

  // Infinite Scroll via IntersectionObserver on the active scroll container
  useEffect(() => {
    const sentinel = sentinelRef.current;
    const root = scrollContainerRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          loadMoreIfNeeded();
        }
      },
      {
        root: root ?? null,
        rootMargin: "320px 0px",
        threshold: 0.01,
      }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadMoreIfNeeded]);

  // Also trigger on direct container scroll near bottom (bulletproof fallback)
  const handleContainerScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 340) {
      loadMoreIfNeeded();
    }
  };

  const handleSelectSubTab = (tab: ModSubTab) => {
    userManuallyPickedTabRef.current = true;
    setSubTab(tab);
  };

  const handleInstallThunderstore = async (pkg: RemoteModPackage) => {
    if (!selectedGame) return;
    setInstallingId(pkg.id);
    try {
      const result = await api.installThunderstoreMod(selectedGame, pkg);
      onNotify(
        t("mods_toast_installed", {
          name: result.record.name,
          count: result.extracted_files,
        })
      );
      const updated = await api.listInstalledMods(selectedGame);
      setInstalledMods(updated);
      const nextMap = await api.resolveGameModMapping(selectedGame);
      setMapping(nextMap);
    } catch (err) {
      onNotify(String(err), true);
    } finally {
      setInstallingId(null);
    }
  };

  const handleImportLocalZip = async () => {
    if (!selectedGame) return;
    setImportingZip(true);
    try {
      const zipPath = await api.pickModArchive(t("mods_install_zip_btn"));
      if (!zipPath) return;
      const source: "nexus" | "local" = subTab === "nexus" ? "nexus" : "local";
      const result = await api.installLocalModArchive(selectedGame, zipPath, source);
      onNotify(
        t("mods_toast_installed", {
          name: result.record.name,
          count: result.extracted_files,
        })
      );
      const updated = await api.listInstalledMods(selectedGame);
      setInstalledMods(updated);
      userManuallyPickedTabRef.current = true;
      setSubTab("installed");
    } catch (err) {
      onNotify(String(err), true);
    } finally {
      setImportingZip(false);
    }
  };

  const handleToggleMod = async (mod: InstalledModRecord) => {
    if (!selectedGame || !mod.managed) return;
    setBusyModId(mod.id);
    try {
      const updated = await api.toggleInstalledMod(
        selectedGame.id,
        mod.id,
        !mod.enabled
      );
      setInstalledMods((prev) =>
        prev.map((m) => (m.id === updated.id ? updated : m))
      );
      onNotify(
        updated.enabled
          ? t("mods_toast_toggled_on", { name: updated.name })
          : t("mods_toast_toggled_off", { name: updated.name })
      );
    } catch (err) {
      onNotify(String(err), true);
    } finally {
      setBusyModId(null);
    }
  };

  const handleUninstallMod = async (mod: InstalledModRecord) => {
    if (!selectedGame || !mod.managed) return;
    setBusyModId(mod.id);
    try {
      await api.uninstallInstalledMod(selectedGame.id, mod.id);
      setInstalledMods((prev) => prev.filter((m) => m.id !== mod.id));
      onNotify(t("mods_toast_uninstalled", { name: mod.name }));
    } catch (err) {
      onNotify(String(err), true);
    } finally {
      setBusyModId(null);
    }
  };

  const handleConnectNexus = async () => {
    const trimmed = nxKeyDraft.trim();
    if (!trimmed) return;
    setConnectingNx(true);
    try {
      const status = await onSaveNexusKey(trimmed);
      setNxStatus(status);
      setNxKeyDraft("");
      if (nxDomain.trim()) {
        void fetchNexusPage(nxDomain, nxMode, searchQuery, false);
      }
    } catch (err) {
      onNotify(String(err), true);
    } finally {
      setConnectingNx(false);
    }
  };

  const handleDisconnectNexus = async () => {
    setConnectingNx(true);
    try {
      const status = await onSaveNexusKey("");
      setNxStatus(status);
      setNxPackages([]);
      setNxTotal(0);
      setNxHasMore(false);
    } catch (err) {
      onNotify(String(err), true);
    } finally {
      setConnectingNx(false);
    }
  };

  // Order platform tabs dynamically: whichever platform has MORE mods for this game appears FIRST!
  const orderedPlatformTabs: ModPlatform[] =
    preferredPlatform === "nexus"
      ? ["nexus", "thunderstore"]
      : ["thunderstore", "nexus"];

  const renderRemoteModItem = (pkg: RemoteModPackage) => {
    const isInstalling = installingId === pkg.id;
    const isThunderstore = pkg.source === "thunderstore";
    const alreadyInstalled =
      installedKeySet.has(`${pkg.author.toLowerCase()}::${pkg.name.toLowerCase()}`) ||
      installedKeySet.has(pkg.name.toLowerCase());
    const hue = hashHue(`${pkg.author}-${pkg.name}`);

    if (layout === "list") {
      return (
        <div key={pkg.id} className="card mod-installed-row">
          <div className="row" style={{ gap: 12, flex: 1, minWidth: 0 }}>
            {pkg.icon_url ? (
              <img
                src={pkg.icon_url}
                alt=""
                className="mod-pkg-icon"
                loading="lazy"
              />
            ) : (
              <div
                className="mod-pkg-icon mod-pkg-icon-fallback"
                style={{
                  background: `linear-gradient(135deg, hsla(${hue}, 65%, 42%, 0.38), hsla(${(hue + 48) % 360}, 65%, 24%, 0.55))`,
                }}
              >
                {isThunderstore ? <Sparkles size={18} /> : <Puzzle size={18} />}
              </div>
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="row" style={{ gap: 7, flexWrap: "wrap" }}>
                <span style={{ fontWeight: 700, fontSize: 13.5 }}>{pkg.name}</span>
                <span className="pill badge-manual mono" style={{ fontSize: 10.5 }}>
                  v{pkg.version}
                </span>
                {alreadyInstalled && (
                  <span className="pill badge-safe" style={{ fontSize: 10.5 }}>
                    <CheckCircle2 size={10} />
                    <span>{t("mods_installed_badge")}</span>
                  </span>
                )}
              </div>
              <div
                className="row"
                style={{
                  gap: 8,
                  fontSize: 11.5,
                  color: "var(--text-secondary)",
                  marginTop: 2,
                }}
              >
                <span>{pkg.author}</span>
                <span>·</span>
                <span className="num">
                  {isThunderstore
                    ? `↓ ${formatCompactCount(pkg.downloads)}`
                    : `★ ${formatCompactCount(pkg.endorsements)}`}
                </span>
                {pkg.summary && (
                  <>
                    <span>·</span>
                    <span
                      style={{
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {pkg.summary}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="row" style={{ gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className="btn btn-sm btn-ghost btn-icon"
              title={pkg.website_url}
              onClick={() => void api.openModStorePage(pkg.website_url).catch(() => {})}
            >
              <ExternalLink size={13} />
            </button>
            {isThunderstore ? (
              <button
                type="button"
                className={`btn btn-sm ${alreadyInstalled ? "" : "btn-primary"}`}
                disabled={!pkg.download_url || installingId !== null}
                onClick={() => void handleInstallThunderstore(pkg)}
              >
                {isInstalling ? (
                  <Loader2 size={12} className="spin" />
                ) : (
                  <Download size={12} />
                )}
                <span>
                  {isInstalling
                    ? t("mods_ts_installing")
                    : alreadyInstalled
                      ? t("mods_installed_badge")
                      : t("mods_ts_install_btn")}
                </span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => void api.openModStorePage(pkg.website_url).catch(() => {})}
              >
                <ExternalLink size={12} />
                <span>{t("mods_nx_download_page")}</span>
              </button>
            )}
          </div>
        </div>
      );
    }

    // True Game-Library-style 3D Poster Tile!
    return (
      <ModTile3DFrame
        key={pkg.id}
        enable3D={enable3DFrames}
        className={alreadyInstalled ? "is-installed" : ""}
      >
        {/* Full-bleed poster cover artwork */}
        <div
          className="mod-poster-media"
          style={
            !pkg.icon_url
              ? {
                  background: `radial-gradient(circle at 26% 18%, hsla(${hue}, 78%, 56%, 0.48), transparent 64%), linear-gradient(155deg, hsla(${hue}, 60%, 24%, 0.98), hsla(${(hue + 52) % 360}, 62%, 10%, 0.99))`,
                }
              : undefined
          }
        >
          {pkg.icon_url ? (
            <img
              src={pkg.icon_url}
              alt={pkg.name}
              className="mod-poster-cover-img"
              loading="lazy"
            />
          ) : (
            <div className="mod-poster-fallback-icon">
              {isThunderstore ? <Sparkles size={42} /> : <Puzzle size={42} />}
            </div>
          )}
        </div>

        {/* Top floating badges (same layout as GameFrame3D tiles) */}
        <div className="mod-poster-top-bar">
          <span className="mod-lib-stat-pill num">
            {isThunderstore
              ? `↓ ${formatCompactCount(pkg.downloads)}`
              : `★ ${formatCompactCount(pkg.endorsements)}`}
          </span>
          {alreadyInstalled ? (
            <span className="mod-lib-installed-pill">
              <CheckCircle2 size={11} />
              <span>{t("mods_installed_badge")}</span>
            </span>
          ) : (
            <span className="mod-lib-ver-pill mono">v{pkg.version}</span>
          )}
        </div>

        {/* Bottom cinematic gradient scrim + Title + Actions overlaid inside the tile */}
        <div className="mod-poster-overlay">
          <div className="mod-poster-title" title={pkg.name}>
            {pkg.name}
          </div>
          <div className="mod-poster-author">{pkg.author}</div>
          {pkg.summary && <div className="mod-poster-desc">{pkg.summary}</div>}

          <div className="mod-poster-actions">
            {isThunderstore ? (
              <button
                type="button"
                className={`btn btn-sm ${alreadyInstalled ? "" : "btn-primary"}`}
                style={{ flex: 1 }}
                disabled={!pkg.download_url || installingId !== null}
                onClick={(e) => {
                  e.stopPropagation();
                  void handleInstallThunderstore(pkg);
                }}
              >
                {isInstalling ? (
                  <Loader2 size={12} className="spin" />
                ) : alreadyInstalled ? (
                  <CheckCircle2 size={12} />
                ) : (
                  <Download size={12} />
                )}
                <span>
                  {isInstalling
                    ? t("mods_ts_installing")
                    : alreadyInstalled
                      ? t("mods_installed_badge")
                      : t("mods_ts_install_btn")}
                </span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                style={{ flex: 1 }}
                onClick={(e) => {
                  e.stopPropagation();
                  void api.openModStorePage(pkg.website_url).catch(() => {});
                }}
              >
                <ExternalLink size={12} />
                <span>{t("mods_nx_download_page")}</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm btn-icon mod-poster-web-btn"
              title={pkg.website_url}
              onClick={(e) => {
                e.stopPropagation();
                void api.openModStorePage(pkg.website_url).catch(() => {});
              }}
            >
              <ExternalLink size={12} />
            </button>
          </div>
        </div>
      </ModTile3DFrame>
    );
  };

  const renderInstalledModItem = (mod: InstalledModRecord) => {
    const busy = busyModId === mod.id;
    const hue = hashHue(`${mod.author}-${mod.name}`);

    if (layout === "list") {
      return (
        <div
          key={mod.id}
          className={`card mod-installed-row ${!mod.enabled ? "is-disabled" : ""}`}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 700, fontSize: 14 }}>{mod.name}</span>
              <span className="pill badge-manual mono" style={{ fontSize: 10.5 }}>
                v{mod.version}
              </span>
              <span
                className={`pill ${mod.enabled ? "badge-safe" : "badge-caution"}`}
                style={{ fontSize: 10.5 }}
              >
                {mod.enabled ? t("mods_status_enabled") : t("mods_status_disabled")}
              </span>
              <span className="pill" style={{ fontSize: 10.5 }}>
                {mod.managed ? t("mods_managed_badge") : t("mods_detected_badge")}
              </span>
            </div>
            <div
              className="row"
              style={{
                gap: 10,
                fontSize: 12,
                color: "var(--text-secondary)",
                marginTop: 4,
                flexWrap: "wrap",
              }}
            >
              <span>{mod.author}</span>
              <span>·</span>
              <span>{t("mods_files_count", { count: mod.files.length })}</span>
              <span>·</span>
              <span className="num">{formatBytes(mod.total_bytes)}</span>
            </div>
          </div>

          <div className="row" style={{ gap: 6, flexShrink: 0 }}>
            {mod.website_url && (
              <button
                type="button"
                className="btn btn-sm btn-icon"
                title={mod.website_url}
                onClick={() => void api.openModStorePage(mod.website_url!).catch(() => {})}
              >
                <ExternalLink size={13} />
              </button>
            )}
            {mod.managed && (
              <>
                <button
                  type="button"
                  className={`btn btn-sm ${mod.enabled ? "" : "btn-primary"}`}
                  disabled={busy}
                  onClick={() => void handleToggleMod(mod)}
                >
                  {busy ? <Loader2 size={12} className="spin" /> : <Power size={12} />}
                  <span>
                    {mod.enabled ? t("mods_disable_btn") : t("mods_enable_btn")}
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  disabled={busy}
                  onClick={() => void handleUninstallMod(mod)}
                >
                  <Trash2 size={12} />
                  <span>{t("mods_uninstall_btn")}</span>
                </button>
              </>
            )}
          </div>
        </div>
      );
    }

    return (
      <ModTile3DFrame
        key={mod.id}
        enable3D={enable3DFrames}
        className={!mod.enabled ? "is-disabled" : "is-installed"}
      >
        <div
          className="mod-poster-media"
          style={{
            background: `radial-gradient(circle at 26% 18%, hsla(${hue}, 74%, 52%, 0.45), transparent 64%), linear-gradient(155deg, hsla(${hue}, 56%, 22%, 0.98), hsla(${(hue + 52) % 360}, 60%, 10%, 0.99))`,
          }}
        >
          <div className="mod-poster-fallback-icon">
            <Package size={42} />
          </div>
        </div>

        <div className="mod-poster-top-bar">
          <span
            className={`mod-lib-stat-pill ${mod.enabled ? "is-enabled" : "is-off"}`}
          >
            {mod.enabled ? t("mods_status_enabled") : t("mods_status_disabled")}
          </span>
          <span className="mod-lib-ver-pill mono">v{mod.version}</span>
        </div>

        <div className="mod-poster-overlay">
          <div className="mod-poster-title" title={mod.name}>
            {mod.name}
          </div>
          <div className="mod-poster-author">
            {mod.author} · {mod.managed ? t("mods_managed_badge") : t("mods_detected_badge")}
          </div>
          <div className="mod-poster-desc num">
            {t("mods_files_count", { count: mod.files.length })} ·{" "}
            {formatBytes(mod.total_bytes)}
          </div>

          <div className="mod-poster-actions">
            {mod.managed ? (
              <>
                <button
                  type="button"
                  className={`btn btn-sm ${mod.enabled ? "" : "btn-primary"}`}
                  style={{ flex: 1 }}
                  disabled={busy}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleToggleMod(mod);
                  }}
                >
                  {busy ? <Loader2 size={12} className="spin" /> : <Power size={12} />}
                  <span>
                    {mod.enabled ? t("mods_disable_btn") : t("mods_enable_btn")}
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger btn-icon"
                  disabled={busy}
                  title={t("mods_uninstall_btn")}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleUninstallMod(mod);
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </>
            ) : (
              <span
                className="pill badge-manual"
                style={{ width: "100%", justifyContent: "center" }}
              >
                {t("mods_detected_badge")}
              </span>
            )}
            {mod.website_url && (
              <button
                type="button"
                className="btn btn-sm btn-icon mod-poster-web-btn"
                title={mod.website_url}
                onClick={(e) => {
                  e.stopPropagation();
                  void api.openModStorePage(mod.website_url!).catch(() => {});
                }}
              >
                <ExternalLink size={12} />
              </button>
            )}
          </div>
        </div>
      </ModTile3DFrame>
    );
  };

  if (!selectedGame) {
    return (
      <div className={embedded ? "game-opt-tab-scroll view-animate" : "page-scroll view-animate"}>
        {!embedded && (
          <div className="page-header">
            <div>
              <div className="page-title">{t("mods_title")}</div>
              <div className="page-subtitle">{t("mods_subtitle")}</div>
            </div>
          </div>
        )}
        <div className="card" style={{ textAlign: "center", padding: "48px 24px" }}>
          <Puzzle size={36} style={{ color: "var(--theme-secondary)", marginBottom: 12 }} />
          <div style={{ fontWeight: 700, fontSize: 15 }}>{t("mods_no_games")}</div>
        </div>
      </div>
    );
  }

  const visibleInstalled = filteredInstalledMods.slice(0, installedVisibleCount);
  const installedHasMore = installedVisibleCount < filteredInstalledMods.length;

  return (
    <div
      ref={scrollContainerRef}
      onScroll={handleContainerScroll}
      className={embedded ? "game-opt-tab-scroll view-animate" : "page-scroll view-animate"}
    >
      {/* Standalone Header */}
      {!embedded && (
        <div className="page-header" style={{ flexWrap: "wrap", gap: 12 }}>
          <div>
            <div className="row" style={{ gap: 9 }}>
              <div className="page-title">{t("mods_title")}</div>
              <span className="pill badge-safe" style={{ fontSize: 11 }}>
                Thunderstore · Nexus Mods
              </span>
            </div>
            <div className="page-subtitle">{t("mods_subtitle")}</div>
          </div>

          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={importingZip}
              onClick={() => void handleImportLocalZip()}
            >
              {importingZip ? <Loader2 size={13} className="spin" /> : <FolderUp size={13} />}
              <span>{t("mods_install_zip_btn")}</span>
            </button>
            {mapping && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onRevealPath(selectedGame.install_path)}
              >
                <FolderOpen size={13} />
                <span>{t("mods_open_folder_btn")}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Target Game Bar / Compact Action Strip */}
      <div className="card mods-target-card">
        <div className="row-between" style={{ gap: 12, flexWrap: "wrap" }}>
          {!embedded ? (
            <div className="row" style={{ gap: 10, flex: 1, minWidth: 230 }}>
              <label
                htmlFor="mods-game-select"
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: "var(--text-secondary)",
                  whiteSpace: "nowrap",
                }}
              >
                {t("mods_select_game")}
              </label>
              <select
                id="mods-game-select"
                className="form-select"
                style={{ flex: 1, maxWidth: 380 }}
                value={selectedGame.id}
                onChange={(e) => setSelectedGameId(e.target.value)}
              >
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <span
                className={`pill ${mapping?.mod_loader_detected ? "badge-safe" : "badge-manual"}`}
              >
                <Layers size={11} />
                <span>
                  {mapping?.mod_loader_detected
                    ? t("mods_loader_detected", { loader: mapping.mod_loader_detected })
                    : t("mods_loader_none")}
                </span>
              </span>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={importingZip}
                onClick={() => void handleImportLocalZip()}
              >
                {importingZip ? <Loader2 size={12} className="spin" /> : <FolderUp size={12} />}
                <span>{t("mods_install_zip_btn")}</span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onRevealPath(selectedGame.install_path)}
              >
                <FolderOpen size={12} />
                <span>{t("mods_open_folder_btn")}</span>
              </button>
            </div>
          )}

          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            {!embedded && (
              <span
                className={`pill ${mapping?.mod_loader_detected ? "badge-safe" : "badge-manual"}`}
              >
                <Layers size={11} />
                <span>
                  {mapping?.mod_loader_detected
                    ? t("mods_loader_detected", { loader: mapping.mod_loader_detected })
                    : t("mods_loader_none")}
                </span>
              </span>
            )}
            <button
              type="button"
              className={`btn btn-sm ${showSlugConfig ? "btn-primary" : ""}`}
              onClick={() => setShowSlugConfig((v) => !v)}
              title={t("mods_source_settings")}
            >
              <SlidersHorizontal size={12} />
              <span>{t("mods_source_settings")}</span>
            </button>
            <button
              type="button"
              className="btn btn-sm btn-icon"
              disabled={loadingInstalled}
              title={t("refresh")}
              onClick={() => void refreshInstalledAndMapping(selectedGame)}
            >
              <RefreshCw size={12} className={loadingInstalled ? "spin" : ""} />
            </button>
          </div>
        </div>

        {/* Collapsible Community Slug & Nexus Domain Override */}
        {showSlugConfig && (
          <div className="mods-slug-drawer">
            <div className="mods-search-grid">
              <div style={{ flex: 1, minWidth: 180 }}>
                <label className="form-label">{t("mods_ts_community_label")}</label>
                <input
                  type="text"
                  className="form-input"
                  value={tsCommunity}
                  placeholder="lethal-company"
                  onChange={(e) => setTsCommunity(e.target.value)}
                />
              </div>
              <div style={{ flex: 1, minWidth: 180 }}>
                <label className="form-label">{t("mods_nx_domain_label")}</label>
                <input
                  type="text"
                  className="form-input"
                  value={nxDomain}
                  placeholder="skyrimspecialedition"
                  onChange={(e) => setNxDomain(e.target.value)}
                />
              </div>
            </div>
          </div>
        )}

        {selectedGame.anti_cheat && (
          <div className="mods-anticheat-banner">
            <ShieldAlert size={15} style={{ flexShrink: 0 }} />
            <span>{t("mods_anticheat_warn", { ac: selectedGame.anti_cheat })}</span>
          </div>
        )}
      </div>

      {/* Dynamic Platform Tabs (Most Mods First!) + Unified Search Bar + Tiles/List Toggle */}
      <div className="mods-controls-bar">
        <div className="mods-tabs-row" role="tablist" style={{ margin: 0 }}>
          {orderedPlatformTabs.map((plat, idx) => {
            const isTs = plat === "thunderstore";
            const count = isTs ? tsModCount : nxModCount;
            const isPrimary = idx === 0 && (tsModCount !== null || nxModCount !== null);
            return (
              <button
                key={plat}
                type="button"
                role="tab"
                aria-selected={subTab === plat}
                className={`mods-tab-btn ${subTab === plat ? "active" : ""}`}
                onClick={() => handleSelectSubTab(plat)}
              >
                {isTs ? <Sparkles size={14} /> : <Puzzle size={14} />}
                <span>
                  {isTs ? t("mods_tab_thunderstore") : t("mods_tab_nexus")}
                </span>
                {count !== null && count > 0 && (
                  <span className="mods-tab-count num">
                    {formatCompactCount(count)}
                  </span>
                )}
                {isPrimary && (
                  <span className="mods-primary-chip">
                    {t("mods_more_mods_badge")}
                  </span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            role="tab"
            aria-selected={subTab === "installed"}
            className={`mods-tab-btn ${subTab === "installed" ? "active" : ""}`}
            onClick={() => handleSelectSubTab("installed")}
          >
            <Package size={14} />
            <span>{t("mods_tab_installed", { count: installedMods.length })}</span>
          </button>
        </div>

        {/* Always-Available Mod Search Bar + Tiles/List Toggle */}
        <div className="mods-search-bar-row">
          <div className="mods-search-input-wrap">
            <Search size={14} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
            <input
              type="text"
              className="mods-search-input"
              value={searchQuery}
              placeholder={
                subTab === "installed"
                  ? t("mods_search_installed_placeholder")
                  : t("mods_search_all_placeholder")
              }
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  if (subTab === "thunderstore")
                    void fetchThunderstorePage(tsCommunity, searchQuery, false);
                  if (subTab === "nexus")
                    void fetchNexusPage(nxDomain, nxMode, searchQuery, false);
                }
              }}
            />
            {searchQuery && (
              <button
                type="button"
                className="mods-search-clear"
                title={t("mods_clear_search")}
                onClick={() => setSearchQuery("")}
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="mode-segmented" role="group" aria-label="Mod layout">
            <button
              type="button"
              className={`mode-btn ${layout === "tiles" ? "active" : ""}`}
              onClick={() => setLayout("tiles")}
              title={t("mods_view_tiles")}
              style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
            >
              <LayoutGrid size={13} />
              <span>{t("mods_view_tiles")}</span>
            </button>
            <button
              type="button"
              className={`mode-btn ${layout === "list" ? "active" : ""}`}
              onClick={() => setLayout("list")}
              title={t("mods_view_list")}
              style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
            >
              <List size={13} />
              <span>{t("mods_view_list")}</span>
            </button>
          </div>
        </div>
      </div>

      {/* THUNDERSTORE TAB */}
      {subTab === "thunderstore" && (
        <div className="stack-sm">
          <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              {tsCommunity.trim() ? (
                <>
                  <strong>Thunderstore</strong> ·{" "}
                  <span className="mono">{tsCommunity.trim()}</span>
                  {tsTotal > 0 && (
                    <>
                      {" "}
                      ·{" "}
                      <span className="num">
                        {t("mods_showing_count", {
                          shown: tsPackages.length.toLocaleString(),
                          total: tsTotal.toLocaleString(),
                        })}
                      </span>
                    </>
                  )}
                </>
              ) : (
                t("mods_ts_no_match")
              )}
            </div>
            <div className="row" style={{ gap: 6 }}>
              {!tsCommunity.trim() && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setShowSlugConfig(true)}
                >
                  <SlidersHorizontal size={12} />
                  <span>{t("mods_ts_community_label")}</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  void api
                    .openModStorePage(
                      tsCommunity.trim()
                        ? `https://thunderstore.io/c/${tsCommunity.trim()}/`
                        : "https://thunderstore.io/"
                    )
                    .catch(() => {})
                }
              >
                <ExternalLink size={12} />
                <span>{t("mods_ts_open_store")}</span>
              </button>
            </div>
          </div>

          {tsError && (
            <div className="card" style={{ borderColor: "rgba(244,63,94,0.4)", color: "#fda4af" }}>
              <div className="row" style={{ gap: 8 }}>
                <AlertTriangle size={15} />
                <span style={{ fontSize: 12.5 }}>{tsError}</span>
              </div>
            </div>
          )}

          {loadingTs || (discoveringSources && !tsCommunity.trim()) ? (
            <div className="card" style={{ padding: 40, textAlign: "center" }}>
              <Loader2 size={24} className="spin" />
            </div>
          ) : tsPackages.length === 0 && tsCommunity.trim() && !tsError ? (
            <div className="card" style={{ padding: 32, textAlign: "center", color: "var(--text-secondary)" }}>
              {t("mods_ts_empty")}
            </div>
          ) : (
            <div className={layout === "tiles" ? "mods-poster-grid" : "mods-list"}>
              {tsPackages.map(renderRemoteModItem)}
            </div>
          )}
        </div>
      )}

      {/* NEXUS MODS TAB */}
      {subTab === "nexus" && (
        <div className="stack-sm">
          <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <div className="mode-segmented">
                {(
                  [
                    ["trending", "mods_nx_mode_trending"],
                    ["latest_added", "mods_nx_mode_latest"],
                    ["latest_updated", "mods_nx_mode_updated"],
                  ] as const
                ).map(([m, labelKey]) => (
                  <button
                    key={m}
                    type="button"
                    className={`mode-btn ${nxMode === m ? "active" : ""}`}
                    onClick={() => setNxMode(m)}
                  >
                    {t(labelKey)}
                  </button>
                ))}
              </div>
              {nxDomain.trim() && (nxTotal > 0 || nxModCount !== null) && (
                <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                  <span className="mono">{nxDomain.trim()}</span> ·{" "}
                  <span className="num">
                    {nxTotal > 0
                      ? t("mods_showing_count", {
                          shown: nxPackages.length.toLocaleString(),
                          total: nxTotal.toLocaleString(),
                        })
                      : t("mods_count_short", { count: (nxModCount ?? 0).toLocaleString() })}
                  </span>
                </span>
              )}
            </div>

            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              {searchQuery.trim() && nxDomain.trim() && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() =>
                    void api
                      .openModStorePage(
                        `https://www.nexusmods.com/${nxDomain.trim()}/search/?gsearch=${encodeURIComponent(
                          searchQuery.trim()
                        )}`
                      )
                      .catch(() => {})
                  }
                >
                  <Search size={12} />
                  <span>{t("mods_search_web_nexus", { query: searchQuery.trim() })}</span>
                  <ExternalLink size={11} />
                </button>
              )}
              <button
                type="button"
                className={`btn btn-sm ${showNexusKeyBox ? "btn-primary" : ""}`}
                onClick={() => setShowNexusKeyBox((v) => !v)}
              >
                <KeyRound size={12} />
                <span>
                  {nxStatus?.connected
                    ? nxStatus.username || "Nexus"
                    : t("mods_nx_key_title")}
                </span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  void api
                    .openModStorePage(
                      nxDomain.trim()
                        ? `https://www.nexusmods.com/${nxDomain.trim()}`
                        : mapping?.nexus_url ?? "https://www.nexusmods.com/games"
                    )
                    .catch(() => {})
                }
              >
                <ExternalLink size={12} />
                <span>{t("mods_nx_open_store")}</span>
              </button>
            </div>
          </div>

          {/* Optional Nexus API Key Pairing Drawer (Browsing & Search work WITHOUT any key!) */}
          {showNexusKeyBox && (
            <div className="card mods-nexus-key-card">
              <div className="row-between" style={{ gap: 12, flexWrap: "wrap" }}>
                <div className="row" style={{ gap: 10, flex: 1, minWidth: 230 }}>
                  <div className="icon-badge-soft">
                    <KeyRound size={15} />
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>
                      {nxStatus?.connected
                        ? t("mods_nx_connected_as", { user: nxStatus.username || "Nexus Mods" })
                        : t("mods_nx_key_title")}
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginTop: 2 }}>
                      {nxStatus?.connected ? t("mods_nx_import_hint") : t("mods_nx_key_desc")}
                    </div>
                  </div>
                </div>

                {nxStatus?.connected ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={connectingNx}
                    onClick={() => void handleDisconnectNexus()}
                  >
                    <Unlink size={12} />
                    <span>{t("mods_nx_disconnect_btn")}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void api.openNexusApiPage().catch(() => {})}
                  >
                    <ExternalLink size={12} />
                    <span>{t("mods_nx_get_key")}</span>
                  </button>
                )}
              </div>

              {!nxStatus?.connected && (
                <div className="row" style={{ gap: 8, marginTop: 10 }}>
                  <input
                    type="password"
                    className="form-input"
                    style={{ flex: 1 }}
                    value={nxKeyDraft}
                    placeholder={t("mods_nx_key_placeholder")}
                    onChange={(e) => setNxKeyDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleConnectNexus();
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={connectingNx || !nxKeyDraft.trim()}
                    onClick={() => void handleConnectNexus()}
                  >
                    {connectingNx ? <Loader2 size={13} className="spin" /> : <KeyRound size={13} />}
                    <span>{t("mods_nx_connect_btn")}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {nxError && (
            <div className="card" style={{ borderColor: "rgba(244,63,94,0.4)", color: "#fda4af" }}>
              <div className="row" style={{ gap: 8 }}>
                <AlertTriangle size={15} />
                <span style={{ fontSize: 12.5 }}>{nxError}</span>
              </div>
            </div>
          )}

          {loadingNx || (discoveringSources && !nxDomain.trim()) ? (
            <div className="card" style={{ padding: 40, textAlign: "center" }}>
              <Loader2 size={24} className="spin" />
            </div>
          ) : nxPackages.length > 0 ? (
            <div className={layout === "tiles" ? "mods-poster-grid" : "mods-list"}>
              {nxPackages.map(renderRemoteModItem)}
            </div>
          ) : !nxDomain.trim() ? (
            <div className="card" style={{ padding: 32, textAlign: "center", color: "var(--text-secondary)" }}>
              <div>{t("mods_nx_import_hint")}</div>
              <button
                type="button"
                className="btn btn-sm"
                style={{ marginTop: 12 }}
                onClick={() => setShowSlugConfig(true)}
              >
                <SlidersHorizontal size={12} />
                <span>{t("mods_nx_domain_label")}</span>
              </button>
            </div>
          ) : (
            <div className="card" style={{ padding: 32, textAlign: "center", color: "var(--text-secondary)" }}>
              {t("mods_ts_empty")}
            </div>
          )}
        </div>
      )}

      {/* INSTALLED TAB */}
      {subTab === "installed" && (
        <div className="stack-sm">
          {loadingInstalled ? (
            <div className="card" style={{ padding: 36, textAlign: "center" }}>
              <Loader2 size={22} className="spin" />
            </div>
          ) : installedMods.length === 0 ? (
            <div className="card" style={{ padding: "36px 24px", textAlign: "center" }}>
              <Package size={32} style={{ color: "var(--theme-secondary)", marginBottom: 10 }} />
              <div style={{ fontWeight: 700, fontSize: 15 }}>
                {t("mods_installed_empty_title", { game: selectedGame.name })}
              </div>
              <div
                style={{
                  fontSize: 12.5,
                  color: "var(--text-secondary)",
                  maxWidth: 460,
                  margin: "6px auto 16px",
                }}
              >
                {t("mods_installed_empty_desc")}
              </div>
              <div className="row" style={{ justifyContent: "center", gap: 8, flexWrap: "wrap" }}>
                {orderedPlatformTabs.map((plat, idx) => (
                  <button
                    key={plat}
                    type="button"
                    className={`btn btn-sm ${idx === 0 ? "btn-primary" : ""}`}
                    onClick={() => handleSelectSubTab(plat)}
                  >
                    {plat === "thunderstore" ? <Sparkles size={13} /> : <Puzzle size={13} />}
                    <span>
                      {plat === "thunderstore"
                        ? t("mods_tab_thunderstore")
                        : t("mods_tab_nexus")}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : visibleInstalled.length === 0 ? (
            <div className="card" style={{ padding: 32, textAlign: "center", color: "var(--text-secondary)" }}>
              {t("mods_no_installed_matches", { query: searchQuery.trim() })}
            </div>
          ) : (
            <div className={layout === "tiles" ? "mods-poster-grid" : "mods-list"}>
              {visibleInstalled.map(renderInstalledModItem)}
            </div>
          )}
        </div>
      )}

      {/* Infinite Scroll Sentinel & Clickable Load-More Fallback */}
      <div ref={sentinelRef} className="mods-scroll-sentinel">
        {(subTab === "thunderstore" && (loadingMoreTs || tsHasMore)) ||
        (subTab === "nexus" && (loadingMoreNx || nxHasMore)) ||
        (subTab === "installed" && installedHasMore) ? (
          <button
            type="button"
            className="mods-scroll-status"
            style={{ cursor: "pointer" }}
            disabled={loadingMoreTs || loadingMoreNx}
            onClick={loadMoreIfNeeded}
          >
            <Loader2
              size={15}
              className={loadingMoreTs || loadingMoreNx ? "spin" : ""}
            />
            <span>
              {loadingMoreTs || loadingMoreNx
                ? t("mods_loading_more")
                : t("mods_scroll_for_more")}
            </span>
          </button>
        ) : subTab === "thunderstore" && tsPackages.length > 0 && !tsHasMore ? (
          <div className="mods-scroll-status is-done">
            <span>{t("mods_end_of_list", { total: tsTotal.toLocaleString() })}</span>
          </div>
        ) : subTab === "nexus" && nxPackages.length > 0 && !nxHasMore ? (
          <div className="mods-scroll-status is-done">
            <span>{t("mods_end_of_list", { total: nxTotal.toLocaleString() })}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
