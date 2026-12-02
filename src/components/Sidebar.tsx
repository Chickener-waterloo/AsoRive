import {
  ArchiveRestore,
  FolderOpen,
  FolderSearch,
  Gauge,
  RefreshCw,
  Settings,
  Sparkles,
} from "lucide-react";
import { memo, useMemo } from "react";
import { useAnimatedNumber } from "../hooks/useAnimatedNumber";
import type { QuarantineBatch, SteamLibraryStatus, UsageLevel } from "../types";
import { formatBytes } from "../utils/format";
import { useI18n } from "../utils/i18n";
import { getThemePalette } from "../utils/themes";
import { AsoRiveLogo } from "./AsoRiveLogo";
import {
  getPlatformLabel,
  PLATFORM_OPTIONS,
  type PlatformId,
  PlatformSvg,
  SteamLogoSvg,
} from "./PlatformIcons";

export type NavTab =
  | "games"
  | "optimize"
  | "quarantine"
  | "profiles"
  | "faq"
  | "settings";

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  gameCount: number;
  quarantineBatches: QuarantineBatch[];
  profileCount: number;
  lifetimeSavedBytes: number;
  usageLevel: UsageLevel;
  iconColor?: string;
  steamStatus: SteamLibraryStatus | null;
  isRefreshingLibrary: boolean;
  onRefreshLibrary: () => void;
  onOpenAppFolder: () => void;
}

export const Sidebar = memo(function Sidebar({
  activeTab,
  onSelectTab,
  gameCount,
  quarantineBatches,
  profileCount,
  lifetimeSavedBytes,
  usageLevel,
  iconColor = "amethyst",
  steamStatus,
  isRefreshingLibrary,
  onRefreshLibrary,
  onOpenAppFolder,
}: SidebarProps) {
  const { t } = useI18n();
  const animatedLifetime = useAnimatedNumber(lifetimeSavedBytes, 520);
  const iconPalette = getThemePalette(iconColor);

  const activeQuarantineBytes = useMemo(
    () =>
      quarantineBatches.reduce(
        (sum, b) =>
          sum +
          b.entries
            .filter((e) => !e.restored)
            .reduce((acc, e) => acc + e.size_bytes, 0),
        0
      ),
    [quarantineBatches]
  );

  return (
    <aside className="sidebar">
      <button
        type="button"
        className={`brand-header brand-header-btn ${activeTab === "faq" ? "active" : ""}`}
        onClick={() => onSelectTab("faq")}
        title={t("brand_faq_tooltip")}
        aria-label={t("brand_faq_tooltip")}
      >
        <div
          className="brand-logo"
          aria-hidden="true"
          style={{
            ["--icon-primary-rgb" as string]: iconPalette.primaryRgb,
            ["--icon-secondary-rgb" as string]: iconPalette.secondaryRgb,
          }}
        >
          <AsoRiveLogo size={21} colorId={iconColor} />
        </div>
        <div style={{ textAlign: "left", minWidth: 0 }}>
          <div className="brand-title">
            Aso<span style={{ color: "var(--theme-secondary)" }}>Rive</span>
          </div>
          <div className="brand-sub">
            <span className="mono">v0.0.1</span> ·{" "}
            <span className="brand-faq-link">{t("brand_faq_hint")}</span>
          </div>
        </div>
      </button>

      <div className="savings-hero">
        <div className="savings-hero-label">{t("space_reclaimed")}</div>
        <div className="savings-hero-value num">
          {formatBytes(Math.round(animatedLifetime))}
        </div>
        <div className="savings-hero-sub">
          {activeQuarantineBytes > 0
            ? t("safe_in_backup", { size: formatBytes(activeQuarantineBytes) })
            : t("one_click_trims")}
        </div>
      </div>

      <nav className="nav-list">
        <button
          className={`nav-item ${activeTab === "games" ? "active" : ""}`}
          onClick={() => onSelectTab("games")}
        >
          <span className="nav-item-left">
            <FolderSearch size={17} />
            <span>{t("nav_games")}</span>
          </span>
          <span className="nav-badge num">{gameCount}</span>
        </button>

        <button
          className={`nav-item ${activeTab === "optimize" ? "active" : ""}`}
          onClick={() => onSelectTab("optimize")}
        >
          <span className="nav-item-left">
            <Gauge size={17} />
            <span>{t("nav_optimize")}</span>
          </span>
        </button>

        <button
          className={`nav-item ${activeTab === "quarantine" ? "active" : ""}`}
          onClick={() => onSelectTab("quarantine")}
        >
          <span className="nav-item-left">
            <ArchiveRestore size={17} />
            <span>{t("nav_quarantine")}</span>
          </span>
          <span
            className={`nav-badge num ${quarantineBatches.length > 0 ? "amber" : ""}`}
          >
            {quarantineBatches.length}
          </span>
        </button>

        {usageLevel >= 2 && (
          <button
            className={`nav-item ${activeTab === "profiles" ? "active" : ""}`}
            onClick={() => onSelectTab("profiles")}
          >
            <span className="nav-item-left">
              <Sparkles size={17} />
              <span>{t("nav_profiles")}</span>
            </span>
            <span className="nav-badge emerald num">{profileCount}</span>
          </button>
        )}

        <button
          className={`nav-item ${activeTab === "settings" ? "active" : ""}`}
          onClick={() => onSelectTab("settings")}
        >
          <span className="nav-item-left">
            <Settings size={17} />
            <span>{t("nav_settings")}</span>
          </span>
        </button>
      </nav>

      <div className="sidebar-footer">
        <div className="steam-status-row">
          {(() => {
            const detected = (steamStatus?.detected_platforms ?? []).filter(
              (p): p is Exclude<PlatformId, "custom"> =>
                PLATFORM_OPTIONS.some((opt) => opt.id === p)
            );
            const hasAny = detected.length > 0 || Boolean(steamStatus?.steam_found);
            return (
              <>
                <span className={`status-dot ${hasAny ? "" : "offline"}`} />
                <span
                  className="row"
                  style={{ flex: 1, gap: 6, flexWrap: "wrap", color: "var(--text-secondary)" }}
                >
                  {detected.length > 0 ? (
                    <>
                      <span className="row" style={{ gap: 5 }}>
                        {detected.slice(0, 5).map((plat) => {
                          const meta = PLATFORM_OPTIONS.find((o) => o.id === plat);
                          const cnt = steamStatus?.platform_counts?.[plat] ?? 0;
                          return (
                            <span
                              key={plat}
                              style={{
                                width: 18,
                                height: 18,
                                borderRadius: 999,
                                background: meta?.badgeBg,
                                color: meta?.badgeFg,
                                border: `1px solid ${meta?.badgeBorder ?? "rgba(255,255,255,0.22)"}`,
                                display: "inline-grid",
                                placeItems: "center",
                                boxShadow: "0 1px 4px rgba(0,0,0,0.4)",
                              }}
                              title={`${getPlatformLabel(plat)} (${cnt})`}
                            >
                              <PlatformSvg platform={plat} size={10} />
                            </span>
                          );
                        })}
                        {detected.length > 5 && (
                          <span style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                            +{detected.length - 5}
                          </span>
                        )}
                      </span>
                      <span style={{ fontSize: 11.5 }}>
                        ·{" "}
                        {gameCount === 1
                          ? t("game_word_one")
                          : t("games_word", { n: gameCount })}
                      </span>
                    </>
                  ) : (
                    <>
                      <SteamLogoSvg size={13} />
                      <span>
                        {steamStatus?.steam_found
                          ? `· ${steamStatus.library_folders.length}`
                          : t("no_launchers")}
                      </span>
                    </>
                  )}
                </span>
              </>
            );
          })()}
        </div>
        <div className="row" style={{ gap: 6 }}>
          <button
            className="btn btn-sm"
            onClick={onRefreshLibrary}
            disabled={isRefreshingLibrary}
            style={{ flex: 1 }}
          >
            <RefreshCw size={13} className={isRefreshingLibrary ? "spin" : ""} />
            <span>{isRefreshingLibrary ? t("refreshing") : t("refresh")}</span>
          </button>
          <button
            className="btn btn-sm btn-icon"
            onClick={onOpenAppFolder}
            title={t("open_app_folder")}
          >
            <FolderOpen size={14} />
          </button>
        </div>
      </div>
    </aside>
  );
});
