import {
  AlertTriangle,
  Check,
  ChevronDown,
  ExternalLink,
  Flame,
  FolderOpen,
  Gamepad2,
  Gauge,
  Globe,
  HardDrive,
  KeyRound,
  Languages,
  Layers,
  Loader2,
  MonitorUp,
  Palette,
  Play,
  Plus,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../api";
import type {
  AppEnvironmentInfo,
  AppSettings,
  LanguageOption,
  NexusUserStatus,
  OptimizationProfile,
  OptimizerPreferences,
  RemovalMode,
  SteamLibraryStatus,
  UsageLevel,
} from "../types";
import {
  getTranslatedRemovalMode,
  normalizeUiLang,
  translateLanguageName,
  UI_LANGUAGES,
  useI18n,
} from "../utils/i18n";
import {
  getThemePalette,
  isCustomHexColor,
  normalizeThemeColor,
  THEME_PALETTES,
} from "../utils/themes";
import { AsoRiveLogo } from "./AsoRiveLogo";
import { ControlLevelSlider } from "./ControlLevelSlider";
import { InfoTooltip } from "./InfoTooltip";
import { DISCOVERABLE_PLATFORMS, PlatformSvg } from "./PlatformIcons";

interface SettingsViewProps {
  settings: AppSettings;
  languages: LanguageOption[];
  appEnv: AppEnvironmentInfo | null;
  steamStatus: SteamLibraryStatus | null;
  installedPlatforms?: Record<string, boolean>;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onPickQuarantineDir: () => Promise<void>;
  onReplayBootScreen: () => void;
  onCreateDesktopShortcut: () => Promise<void>;
  onRemoveDesktopShortcut: () => Promise<void>;
  onSaveSteamGridDbKey: (apiKey: string) => Promise<AppSettings>;
  onSaveNexusKey: (apiKey: string) => Promise<NexusUserStatus>;
  onReplayOptWizard: () => void;
  onApplyOptProfileFromSettings: (profile: OptimizationProfile) => Promise<void>;
}

function describeBackupLocation(dirPath: string): {
  tail: string;
  drive: string;
  isDefault: boolean;
} {
  const norm = dirPath.replace(/\//g, "\\").replace(/\\+$/, "");
  const driveMatch = norm.match(/^([A-Za-z]:)/);
  const drive = driveMatch ? driveMatch[1].toUpperCase() : "Local";
  const isDefault = /\\appdata\\local\\(asorive|ludosaku|gametrim)\\quarantine$/i.test(
    norm
  );
  if (isDefault) {
    return {
      tail: "",
      drive,
      isDefault: true,
    };
  }
  const parts = norm.split("\\").filter(Boolean);
  const tail = parts.slice(-2).join("\\") || norm;
  return {
    tail,
    drive,
    isDefault: false,
  };
}

export function SettingsView({
  settings,
  languages,
  appEnv,
  steamStatus,
  installedPlatforms,
  onUpdateSettings,
  onPickQuarantineDir,
  onReplayBootScreen,
  onCreateDesktopShortcut,
  onRemoveDesktopShortcut,
  onSaveSteamGridDbKey,
  onSaveNexusKey,
  onReplayOptWizard,
  onApplyOptProfileFromSettings,
}: SettingsViewProps) {
  const { lang, t } = useI18n();
  const [optDropdownOpen, setOptDropdownOpen] = useState(false);
  const [optProfileBusy, setOptProfileBusy] = useState<OptimizationProfile | null>(null);
  const [newIgnoreTerm, setNewIgnoreTerm] = useState("");
  const [shortcutBusy, setShortcutBusy] = useState(false);
  const [sgdbDraft, setSgdbDraft] = useState(settings.steamgriddb_api_key ?? "");
  const [sgdbBusy, setSgdbBusy] = useState(false);
  const [sgdbError, setSgdbError] = useState<string | null>(null);
  const [nexusDraft, setNexusDraft] = useState(settings.nexus_api_key ?? "");
  const [nexusBusy, setNexusBusy] = useState(false);
  const [nexusError, setNexusError] = useState<string | null>(null);
  const [nexusUsername, setNexusUsername] = useState<string | null>(null);
  const [show3dSgdbWarning, setShow3dSgdbWarning] = useState(false);
  const [warnSgdbDraft, setWarnSgdbDraft] = useState("");
  const [warnSgdbBusy, setWarnSgdbBusy] = useState(false);
  const [warnSgdbError, setWarnSgdbError] = useState<string | null>(null);
  const [floatingPopTick, setFloatingPopTick] = useState(0);
  const floatingToggleRef = useRef<HTMLButtonElement | null>(null);
  const miniTileRef = useRef<HTMLButtonElement | null>(null);
  const miniLogoRef = useRef<HTMLSpanElement | null>(null);
  const miniTileLeaveAnimRef = useRef<Animation | null>(null);
  const miniTileTiltRef = useRef({ rx: 0, ry: 0 });
  const customPickerRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const level = settings.usage_level ?? 2;

  useEffect(() => {
    setSgdbDraft(settings.steamgriddb_api_key ?? "");
  }, [settings.steamgriddb_api_key]);

  useEffect(() => {
    setNexusDraft(settings.nexus_api_key ?? "");
  }, [settings.nexus_api_key]);

  const sgdbConnected = Boolean((settings.steamgriddb_api_key ?? "").trim());
  const nexusConnected = Boolean((settings.nexus_api_key ?? "").trim());

  useEffect(() => {
    if (!show3dSgdbWarning) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !warnSgdbBusy) {
        setShow3dSgdbWarning(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [show3dSgdbWarning, warnSgdbBusy]);

  const handleToggleFloating3d = () => {
    if (settings.floating_tile_logos) {
      setFloatingPopTick((n) => n + 1);
      void onUpdateSettings({
        ...settings,
        floating_tile_logos: false,
      });
      return;
    }
    if (!sgdbConnected) {
      setWarnSgdbDraft("");
      setWarnSgdbError(null);
      setShow3dSgdbWarning(true);
      return;
    }
    setFloatingPopTick((n) => n + 1);
    void onUpdateSettings({
      ...settings,
      floating_tile_logos: true,
    });
  };

  const handlePairAndEnable3d = async () => {
    const trimmed = warnSgdbDraft.trim();
    if (!trimmed) return;
    setWarnSgdbBusy(true);
    setWarnSgdbError(null);
    try {
      const saved = await onSaveSteamGridDbKey(trimmed);
      setFloatingPopTick((n) => n + 1);
      await onUpdateSettings({
        ...saved,
        floating_tile_logos: true,
      });
      setShow3dSgdbWarning(false);
      setWarnSgdbDraft("");
    } catch (err) {
      setWarnSgdbError(String(err));
    } finally {
      setWarnSgdbBusy(false);
    }
  };

  const handleEnable3dAnyway = () => {
    setShow3dSgdbWarning(false);
    setFloatingPopTick((n) => n + 1);
    void onUpdateSettings({
      ...settings,
      floating_tile_logos: true,
    });
  };

  const handleApplySgdbKey = async () => {
    setSgdbBusy(true);
    setSgdbError(null);
    try {
      await onSaveSteamGridDbKey(sgdbDraft.trim());
    } catch (err) {
      setSgdbError(String(err));
    } finally {
      setSgdbBusy(false);
    }
  };

  const handleClearSgdbKey = async () => {
    setSgdbBusy(true);
    setSgdbError(null);
    try {
      await onSaveSteamGridDbKey("");
      setSgdbDraft("");
    } catch (err) {
      setSgdbError(String(err));
    } finally {
      setSgdbBusy(false);
    }
  };

  const handleApplyNexusKey = async () => {
    setNexusBusy(true);
    setNexusError(null);
    try {
      const status = await onSaveNexusKey(nexusDraft.trim());
      setNexusUsername(status.username);
    } catch (err) {
      setNexusError(String(err));
    } finally {
      setNexusBusy(false);
    }
  };

  const handleClearNexusKey = async () => {
    setNexusBusy(true);
    setNexusError(null);
    try {
      await onSaveNexusKey("");
      setNexusDraft("");
      setNexusUsername(null);
    } catch (err) {
      setNexusError(String(err));
    } finally {
      setNexusBusy(false);
    }
  };

  const setUsageLevel = async (nextLevel: UsageLevel) => {
    if (nextLevel === level) return;
    await onUpdateSettings({ ...settings, usage_level: nextLevel });
  };

  const toggleLanguage = async (code: string) => {
    const exists = settings.keep_languages.includes(code);
    let nextLangs: string[];
    if (exists) {
      if (settings.keep_languages.length === 1) return;
      nextLangs = settings.keep_languages.filter((l) => l !== code);
    } else {
      nextLangs = [...settings.keep_languages, code];
    }
    await onUpdateSettings({ ...settings, keep_languages: nextLangs });
  };

  const addIgnorePattern = async () => {
    const clean = newIgnoreTerm.trim().toLowerCase();
    if (!clean) return;
    if (settings.ignore_patterns.includes(clean)) {
      setNewIgnoreTerm("");
      return;
    }
    setNewIgnoreTerm("");
    await onUpdateSettings({
      ...settings,
      ignore_patterns: [...settings.ignore_patterns, clean],
    });
  };

  const removeIgnorePattern = async (term: string) => {
    await onUpdateSettings({
      ...settings,
      ignore_patterns: settings.ignore_patterns.filter((t) => t !== term),
    });
  };

  const togglePlatform = async (platformId: string) => {
    const current = settings.enabled_platforms ?? [];
    const exists = current.includes(platformId);
    const next = exists
      ? current.filter((p) => p !== platformId)
      : [...current, platformId];
    await onUpdateSettings({ ...settings, enabled_platforms: next });
  };

  const activeUiLang = normalizeUiLang(settings.ui_language);

  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <div className="page-title">{t("settings_title")}</div>
          <div className="page-subtitle">{t("settings_sub")}</div>
        </div>
      </div>

      <div className="stack-md" style={{ maxWidth: 880 }}>
        {/* HERO 4-STOP SPRING SLIDER + STICKMAN + CHECKLIST */}
        <div className="card usage-slider-card">
          <ControlLevelSlider
            value={level}
            appColor={settings.app_color}
            onChange={(next) => void setUsageLevel(next)}
          />
        </div>

        {/* Collapsible Dropdown Tab: Optimization Hub Settings */}
        {(() => {
          const optPrefs: OptimizerPreferences = {
            profile: "balanced",
            show_hardware_telemetry: true,
            show_system_tweaks: true,
            show_per_game_optimizer: true,
            default_high_perf_gpu: true,
            default_disable_fso: false,
            default_high_priority: false,
            show_config_finder: true,
            show_vendor_caches: true,
            ...(settings.opt_prefs ?? {}),
          };

          const updateOptPref = (patch: Partial<OptimizerPreferences>) => {
            void onUpdateSettings({
              ...settings,
              opt_prefs: { ...optPrefs, ...patch },
            });
          };

          const profLabel =
            optPrefs.profile === "quality"
              ? t("opt_prof_quality")
              : optPrefs.profile === "performance"
                ? t("opt_prof_performance")
                : t("opt_prof_balanced");

          return (
            <div className={`card settings-opt-dropdown ${optDropdownOpen ? "is-open" : ""}`}>
              <button
                type="button"
                className="settings-opt-dropdown-trigger"
                aria-expanded={optDropdownOpen}
                onClick={() => setOptDropdownOpen((v) => !v)}
              >
                <div className="row" style={{ gap: 10, minWidth: 0, flex: 1 }}>
                  <Gauge size={18} style={{ color: "var(--theme-secondary)", flexShrink: 0 }} />
                  <div style={{ minWidth: 0, textAlign: "left" }}>
                    <div className="row" style={{ gap: 7, flexWrap: "wrap" }}>
                      <span style={{ fontWeight: 700, fontSize: 15 }}>
                        {t("settings_opt_title")}
                      </span>
                      <span className="pill pill-custom" style={{ fontSize: 10.5 }}>
                        {profLabel}
                      </span>
                      {level >= 3 && (
                        <span className="pill pill-curated" style={{ fontSize: 10.5 }}>
                          <Wrench size={10} />
                          <span>{t("opt_expert_badge")}</span>
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}>
                      {t("settings_opt_sub")}
                    </div>
                  </div>
                </div>
                <ChevronDown
                  size={17}
                  className="settings-opt-chevron"
                  style={{
                    transform: optDropdownOpen ? "rotate(180deg)" : undefined,
                  }}
                />
              </button>

              {optDropdownOpen && (
                <div className="settings-opt-dropdown-body stack-md view-animate">
                  {/* Optimization Goal Profile */}
                  <div className="row-between" style={{ gap: 10, flexWrap: "wrap" }}>
                    <div>
                      <label className="form-label" style={{ marginBottom: 6 }}>
                        {t("settings_opt_goal_label")}
                      </label>
                      <div className="mode-segmented">
                        {(["quality", "balanced", "performance"] as OptimizationProfile[]).map(
                          (prof) => {
                            const active = optPrefs.profile === prof;
                            const busy = optProfileBusy === prof;
                            const lbl =
                              prof === "quality"
                                ? t("opt_prof_quality")
                                : prof === "performance"
                                  ? t("opt_prof_performance")
                                  : t("opt_prof_balanced");
                            return (
                              <button
                                key={prof}
                                type="button"
                                className={`mode-btn ${active ? "active" : ""}`}
                                disabled={optProfileBusy !== null}
                                style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
                                onClick={async () => {
                                  setOptProfileBusy(prof);
                                  try {
                                    await onApplyOptProfileFromSettings(prof);
                                  } finally {
                                    setOptProfileBusy(null);
                                  }
                                }}
                              >
                                {busy ? (
                                  <Loader2 size={12} className="spin" />
                                ) : prof === "quality" ? (
                                  <Sparkles size={12} />
                                ) : prof === "performance" ? (
                                  <Flame size={12} />
                                ) : (
                                  <Gauge size={12} />
                                )}
                                <span>{lbl}</span>
                              </button>
                            );
                          }
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={onReplayOptWizard}
                    >
                      <SlidersHorizontal size={13} />
                      <span>{t("settings_opt_reopen_wizard")}</span>
                    </button>
                  </div>

                  {/* Optimize Tab Sections Visibility */}
                  <div className="settings-opt-columns">
                    <div className="stack-sm">
                      <label className="form-label" style={{ marginBottom: 0 }}>
                        {t("settings_opt_sections_label")}
                      </label>
                      <label className="stub-toggle">
                        <input
                          type="checkbox"
                          className="checkbox"
                          checked={optPrefs.show_hardware_telemetry}
                          onChange={(e) =>
                            updateOptPref({ show_hardware_telemetry: e.target.checked })
                          }
                        />
                        <span>{t("settings_opt_show_hw")}</span>
                      </label>
                      <label className="stub-toggle">
                        <input
                          type="checkbox"
                          className="checkbox"
                          checked={optPrefs.show_system_tweaks}
                          onChange={(e) =>
                            updateOptPref({ show_system_tweaks: e.target.checked })
                          }
                        />
                        <span>{t("settings_opt_show_sys")}</span>
                      </label>
                      <label className="stub-toggle">
                        <input
                          type="checkbox"
                          className="checkbox"
                          checked={optPrefs.show_per_game_optimizer}
                          onChange={(e) =>
                            updateOptPref({ show_per_game_optimizer: e.target.checked })
                          }
                        />
                        <span>{t("settings_opt_show_storage")}</span>
                      </label>
                    </div>

                    {/* Default Per-Game Recommendations */}
                    <div className="stack-sm">
                      <label className="form-label" style={{ marginBottom: 0 }}>
                        {t("settings_opt_defaults_label")}
                      </label>
                      <label className="stub-toggle">
                        <input
                          type="checkbox"
                          className="checkbox"
                          checked={optPrefs.default_high_perf_gpu}
                          onChange={(e) =>
                            updateOptPref({ default_high_perf_gpu: e.target.checked })
                          }
                        />
                        <span>{t("settings_opt_def_gpu")}</span>
                      </label>
                      <label className="stub-toggle">
                        <input
                          type="checkbox"
                          className="checkbox"
                          checked={optPrefs.default_disable_fso}
                          onChange={(e) =>
                            updateOptPref({ default_disable_fso: e.target.checked })
                          }
                        />
                        <span>{t("settings_opt_def_fso")}</span>
                      </label>
                      <label className="stub-toggle">
                        <input
                          type="checkbox"
                          className="checkbox"
                          checked={optPrefs.default_high_priority}
                          onChange={(e) =>
                            updateOptPref({ default_high_priority: e.target.checked })
                          }
                        />
                        <span>{t("settings_opt_def_prio")}</span>
                      </label>
                    </div>
                  </div>

                  {/* Full Customizability (Level 3) Expert Modules */}
                  {level >= 3 ? (
                    <div className="settings-opt-expert-box stack-sm">
                      <div className="row" style={{ gap: 7 }}>
                        <Wrench size={14} style={{ color: "var(--accent-violet)" }} />
                        <span style={{ fontWeight: 700, fontSize: 13 }}>
                          {t("settings_opt_expert_tools_label")}
                        </span>
                      </div>
                      <label className="stub-toggle">
                        <input
                          type="checkbox"
                          className="checkbox"
                          checked={optPrefs.show_vendor_caches}
                          onChange={(e) =>
                            updateOptPref({ show_vendor_caches: e.target.checked })
                          }
                        />
                        <span>{t("settings_opt_show_caches")}</span>
                      </label>
                      <label className="stub-toggle">
                        <input
                          type="checkbox"
                          className="checkbox"
                          checked={optPrefs.show_config_finder}
                          onChange={(e) =>
                            updateOptPref({ show_config_finder: e.target.checked })
                          }
                        />
                        <span>{t("settings_opt_show_configs")}</span>
                      </label>
                    </div>
                  ) : (
                    <div className="settings-opt-expert-locked row-between">
                      <div style={{ flex: 1, minWidth: 200 }}>
                        <div style={{ fontWeight: 700, fontSize: 12.8 }}>
                          {t("opt_expert_locked_title")}
                        </div>
                        <div style={{ fontSize: 11.8, color: "var(--text-secondary)", marginTop: 2 }}>
                          {t("opt_expert_locked_desc")}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => void setUsageLevel(3)}
                      >
                        <Wrench size={12} />
                        <span>{t("opt_unlock_expert_btn")}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Always Visible: App Display Language (Universal 10-Language Selector) */}
        <div className="card stack-sm">
          <div className="row" style={{ gap: 9 }}>
            <Globe size={18} style={{ color: "var(--theme-bright)" }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>
                {t("app_lang_title")}
              </div>
              <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                {t("app_lang_sub")}
              </div>
            </div>
          </div>

          <div className="lang-grid" style={{ marginTop: 8 }}>
            {UI_LANGUAGES.map((opt) => {
              const selected = activeUiLang === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  className={`lang-toggle-card ${selected ? "kept" : ""}`}
                  onClick={() => {
                    if (selected) return;
                    void onUpdateSettings({ ...settings, ui_language: opt.code });
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>
                      {opt.nativeName}
                    </div>
                    <div style={{ fontSize: 11.5, opacity: 0.72 }}>
                      {opt.englishName}
                    </div>
                  </div>
                  {selected && (
                    <Check size={16} style={{ color: "var(--theme-secondary)" }} />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Always Visible: Simple Colors & Gem Customization */}
        {(() => {
          const appColor = normalizeThemeColor(settings.app_color);
          const bootColor = normalizeThemeColor(settings.boot_gem_color);
          const iconColor = normalizeThemeColor(settings.icon_color);
          const iconPal = getThemePalette(iconColor);
          const allMatch = appColor === bootColor && appColor === iconColor;

          const setColorField = (
            field: "app_color" | "boot_gem_color" | "icon_color",
            colorValue: string
          ) => {
            if (settings[field] === colorValue) return;
            void onUpdateSettings({ ...settings, [field]: colorValue });
          };

          const matchAllToApp = () => {
            void onUpdateSettings({
              ...settings,
              app_color: appColor,
              boot_gem_color: appColor,
              icon_color: appColor,
            });
          };

          const rows: {
            key: "app_color" | "boot_gem_color" | "icon_color";
            label: string;
            hint: string;
            active: string;
          }[] = [
            {
              key: "app_color",
              label: t("color_app"),
              hint: t("color_app_hint"),
              active: appColor,
            },
            {
              key: "boot_gem_color",
              label: t("color_boot"),
              hint: t("color_boot_hint"),
              active: bootColor,
            },
            {
              key: "icon_color",
              label: t("color_icon"),
              hint: t("color_icon_hint"),
              active: iconColor,
            },
          ];

          return (
            <div className="card stack-md">
              <div className="row-between" style={{ flexWrap: "wrap", gap: 10 }}>
                <div className="row" style={{ gap: 10 }}>
                  <div
                    className="brand-logo"
                    style={{
                      width: 34,
                      height: 34,
                      ["--icon-primary-rgb" as string]: iconPal.primaryRgb,
                      ["--icon-secondary-rgb" as string]: iconPal.secondaryRgb,
                    }}
                  >
                    <AsoRiveLogo size={20} colorId={iconColor} />
                  </div>
                  <div>
                    <div className="row" style={{ gap: 6 }}>
                      <Palette size={15} style={{ color: "var(--theme-secondary)" }} />
                      <span style={{ fontWeight: 700, fontSize: 15 }}>
                        {t("colors_title")}
                      </span>
                    </div>
                    <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                      {t("colors_sub")}
                    </div>
                  </div>
                </div>

                <div className="row" style={{ gap: 6 }}>
                  {!allMatch && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={matchAllToApp}
                      title={t("match_all")}
                    >
                      <span>{t("match_all")}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={onReplayBootScreen}
                    title={t("preview_boot")}
                  >
                    <Play size={13} />
                    <span>{t("preview_boot")}</span>
                  </button>
                </div>
              </div>

              <div className="theme-rows">
                {rows.map((r) => {
                  const isCustom = isCustomHexColor(r.active);
                  const customPal = isCustom ? getThemePalette(r.active) : null;
                  const pickerHex = isCustom
                    ? r.active
                    : getThemePalette(r.active).primary;

                  return (
                    <div key={r.key} className="theme-row">
                      <div className="theme-row-meta">
                        <span className="theme-row-label">{r.label}</span>
                        <span className="theme-row-hint">{r.hint}</span>
                      </div>
                      <div
                        className="theme-swatch-group"
                        role="radiogroup"
                        aria-label={r.label}
                      >
                        {THEME_PALETTES.map((p) => {
                          const isSelected = r.active === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              className={`theme-swatch ${isSelected ? "active" : ""}`}
                              title={p.name}
                              aria-label={`${r.label}: ${p.name}`}
                              style={{
                                background: p.swatch,
                                ["--swatch-rgb" as string]: p.primaryRgb,
                                ["--swatch-deep" as string]: p.deep,
                                color: p.btnText,
                              }}
                              onClick={() => setColorField(r.key, p.id)}
                            >
                              <span className="theme-swatch-icon">
                                {isSelected && <Check size={13} strokeWidth={3} />}
                              </span>
                            </button>
                          );
                        })}

                        {/* Glassy 3D Custom Color Plus Circle */}
                        <div className="theme-custom-wrap">
                          <button
                            type="button"
                            role="radio"
                            aria-checked={isCustom}
                            className={`theme-swatch theme-swatch-custom ${
                              isCustom ? "active has-custom" : ""
                            }`}
                            title={
                              isCustom
                                ? `Custom color (${r.active.toUpperCase()}) · Click to change`
                                : `Pick a custom ${r.label.toLowerCase()}`
                            }
                            aria-label={`${r.label}: Custom color`}
                            style={
                              customPal
                                ? {
                                    background: customPal.swatch,
                                    ["--swatch-rgb" as string]: customPal.primaryRgb,
                                    ["--swatch-deep" as string]: customPal.deep,
                                    color: customPal.btnText,
                                  }
                                : undefined
                            }
                            onClick={() => customPickerRefs.current[r.key]?.click()}
                          >
                            <span className="theme-swatch-icon">
                              <Plus size={14} strokeWidth={2.8} />
                            </span>
                          </button>
                          <input
                            ref={(el) => {
                              customPickerRefs.current[r.key] = el;
                            }}
                            type="color"
                            className="theme-color-native-input"
                            value={pickerHex}
                            aria-label={`Choose custom ${r.label}`}
                            onChange={(e) => setColorField(r.key, e.target.value)}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Always Visible: Game Platforms */}
        {(() => {
          const presenceMap =
            installedPlatforms && Object.keys(installedPlatforms).length > 0
              ? installedPlatforms
              : steamStatus?.installed_platforms ?? null;
          const hasPresence = Boolean(
            presenceMap && Object.keys(presenceMap).length > 0
          );
          const isPlatInstalled = (platId: string, count: number) => {
            if (hasPresence && presenceMap && platId in presenceMap) {
              return Boolean(presenceMap[platId]);
            }
            if (count > 0) return true;
            return !hasPresence;
          };
          const installedCount = DISCOVERABLE_PLATFORMS.filter((p) =>
            isPlatInstalled(p.id, steamStatus?.platform_counts?.[p.id] ?? 0)
          ).length;

          return (
            <div className="card stack-sm">
              <div className="row-between" style={{ gap: 10, flexWrap: "wrap" }}>
                <div className="row" style={{ gap: 9 }}>
                  <Gamepad2 size={18} style={{ color: "var(--theme-secondary)" }} />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>
                      {t("platforms_title")}
                    </div>
                    <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                      {t("platforms_sub")}
                    </div>
                  </div>
                </div>
                {hasPresence && (
                  <span className="platform-live-pill">
                    <span className="platform-live-dot" />
                    <span>
                      {t("platform_live_watch")} · {installedCount}/
                      {DISCOVERABLE_PLATFORMS.length}
                    </span>
                  </span>
                )}
              </div>

              <div className="platform-toggle-grid" style={{ marginTop: 8 }}>
                {DISCOVERABLE_PLATFORMS.map((plat) => {
                  const enabled = (settings.enabled_platforms ?? []).includes(plat.id);
                  const count = steamStatus?.platform_counts?.[plat.id] ?? 0;
                  const installed = isPlatInstalled(plat.id, count);
                  const cardBtn = (
                    <button
                      type="button"
                      disabled={!installed}
                      aria-disabled={!installed}
                      className={`platform-toggle-card ${
                        !installed ? "not-installed" : enabled ? "enabled" : ""
                      }`}
                      onClick={() => {
                        if (!installed) return;
                        void togglePlatform(plat.id);
                      }}
                    >
                      <span
                        className="platform-toggle-icon"
                        style={
                          installed && enabled
                            ? {
                                background: plat.badgeBg,
                                color: plat.badgeFg,
                                borderColor: plat.badgeBorder,
                              }
                            : { color: "var(--text-muted)" }
                        }
                      >
                        <PlatformSvg platform={plat.id} size={16} />
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 600,
                            fontSize: 12.8,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {plat.label}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                          {!installed
                            ? t("platform_not_installed")
                            : count > 0
                              ? count === 1
                                ? t("plat_game_found_one")
                                : t("plat_games_found", { n: count })
                              : enabled
                                ? t("plat_scanning")
                                : t("off")}
                        </div>
                      </div>
                      {installed && enabled && (
                        <Check
                          size={15}
                          style={{ color: "var(--theme-secondary)", flexShrink: 0 }}
                        />
                      )}
                    </button>
                  );

                  if (!installed) {
                    return (
                      <InfoTooltip
                        key={plat.id}
                        title={`${plat.label} — ${t("platform_not_installed")}`}
                        body={t("platform_not_installed_tip")}
                        tone="neutral"
                      >
                        {cardBtn}
                      </InfoTooltip>
                    );
                  }
                  return <div key={plat.id}>{cardBtn}</div>;
                })}
              </div>

          {/* SteamGridDB Artwork Lookup for Non-Steam Platforms */}
          <div className="sgdb-settings-box">
            <div className="row-between" style={{ gap: 10, flexWrap: "wrap" }}>
              <div className="row" style={{ gap: 8 }}>
                <KeyRound size={15} style={{ color: "var(--theme-bright)" }} />
                <div>
                  <div className="row" style={{ gap: 7 }}>
                    <span style={{ fontWeight: 700, fontSize: 13 }}>
                      {t("sgdb_title")}
                    </span>
                    <span
                      className={`pill ${sgdbConnected ? "pill-curated" : "pill-custom"}`}
                      style={{ fontSize: 10.5 }}
                    >
                      {sgdbConnected ? t("sgdb_connected") : t("sgdb_free_key")}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    {t("sgdb_sub")}
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void api.openSteamGridDbApiPage().catch(() => {})}
                title="Open steamgriddb.com/profile/preferences/api in your browser"
              >
                <span>{t("get_free_key")}</span>
                <ExternalLink size={12} />
              </button>
            </div>

            <div className="row" style={{ gap: 8, marginTop: 10 }}>
              <input
                type="password"
                className="form-input"
                placeholder={t("sgdb_paste_key")}
                value={sgdbDraft}
                onChange={(e) => {
                  setSgdbDraft(e.target.value);
                  if (sgdbError) setSgdbError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !sgdbBusy && sgdbDraft.trim()) {
                    void handleApplySgdbKey();
                  }
                }}
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={sgdbBusy || !sgdbDraft.trim()}
                onClick={() => void handleApplySgdbKey()}
              >
                {sgdbBusy ? (
                  <Loader2 size={13} className="spin" />
                ) : (
                  <Check size={13} />
                )}
                <span>{sgdbConnected ? t("update_key") : t("connect")}</span>
              </button>
              {sgdbConnected && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={sgdbBusy}
                  onClick={() => void handleClearSgdbKey()}
                >
                  {t("clear")}
                </button>
              )}
            </div>

            {sgdbError && (
              <div
                style={{
                  marginTop: 7,
                  fontSize: 11.5,
                  color: "var(--accent-rose)",
                }}
              >
                {sgdbError}
              </div>
            )}
          </div>

          {/* Nexus Mods Personal API Key (Optional) */}
          <div className="sgdb-settings-box" style={{ marginTop: 10 }}>
            <div className="row-between" style={{ gap: 10, flexWrap: "wrap" }}>
              <div className="row" style={{ gap: 8 }}>
                <KeyRound size={15} style={{ color: "var(--theme-bright)" }} />
                <div>
                  <div className="row" style={{ gap: 7, flexWrap: "wrap" }}>
                    <span style={{ fontWeight: 700, fontSize: 13 }}>
                      {t("mods_nx_key_title")}
                    </span>
                    <span
                      className={`pill ${nexusConnected ? "pill-curated" : "pill-custom"}`}
                      style={{ fontSize: 10.5 }}
                    >
                      {nexusConnected
                        ? nexusUsername
                          ? t("mods_nx_connected_as", { user: nexusUsername })
                          : t("sgdb_connected")
                        : t("sgdb_free_key")}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    {t("mods_nx_key_desc")}
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void api.openNexusApiPage().catch(() => {})}
                title="Open nexusmods.com/users/myaccount?tab=api+access in your browser"
              >
                <span>{t("mods_nx_get_key")}</span>
                <ExternalLink size={12} />
              </button>
            </div>

            <div className="row" style={{ gap: 8, marginTop: 10 }}>
              <input
                type="password"
                className="form-input"
                placeholder={t("mods_nx_key_placeholder")}
                value={nexusDraft}
                onChange={(e) => {
                  setNexusDraft(e.target.value);
                  if (nexusError) setNexusError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !nexusBusy && nexusDraft.trim()) {
                    void handleApplyNexusKey();
                  }
                }}
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={nexusBusy || !nexusDraft.trim()}
                onClick={() => void handleApplyNexusKey()}
              >
                {nexusBusy ? (
                  <Loader2 size={13} className="spin" />
                ) : (
                  <Check size={13} />
                )}
                <span>{nexusConnected ? t("update_key") : t("connect")}</span>
              </button>
              {nexusConnected && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={nexusBusy}
                  onClick={() => void handleClearNexusKey()}
                >
                  {t("clear")}
                </button>
              )}
            </div>

            {nexusError && (
              <div
                style={{
                  marginTop: 7,
                  fontSize: 11.5,
                  color: "var(--accent-rose)",
                }}
              >
                {nexusError}
              </div>
            )}
          </div>
            </div>
          );
        })()}

        {/* Always Visible: Protected Languages */}
        <div className="card stack-sm">
          <div className="row" style={{ gap: 9 }}>
            <Languages size={18} style={{ color: "var(--accent-cyan)" }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>
                {t("keep_langs_title")}
              </div>
              <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                {t("keep_langs_sub")}
              </div>
            </div>
          </div>

          <div className="lang-grid" style={{ marginTop: 8 }}>
            {languages.map((langOpt) => {
              const kept = settings.keep_languages.includes(langOpt.code);
              return (
                <button
                  key={langOpt.code}
                  className={`lang-toggle-card ${kept ? "kept" : ""}`}
                  onClick={() => toggleLanguage(langOpt.code)}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>
                      {translateLanguageName(lang, langOpt.code) || langOpt.label}
                    </div>
                    <div style={{ fontSize: 11.5, opacity: 0.72 }}>
                      {langOpt.native_name}
                    </div>
                  </div>
                  {kept && (
                    <Check size={16} style={{ color: "var(--theme-secondary)" }} />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Level 1+: Simplified, Friendly Backup & Safety */}
        {level >= 1 && (() => {
          const backupLoc = describeBackupLocation(settings.quarantine_dir);
          const defaultQuarantineFromEnv = appEnv?.entries.find(
            (e) => e.id === "data_root"
          )?.path;
          const defaultBackupPath = defaultQuarantineFromEnv
            ? `${defaultQuarantineFromEnv.replace(/\\+$/, "")}\\Quarantine`
            : "";

          return (
            <div className="card stack-md view-animate">
              <div className="row" style={{ gap: 9 }}>
                <Shield size={18} style={{ color: "var(--accent-emerald)" }} />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>
                    {t("backup_title")}
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                    {t("backup_sub")}
                  </div>
                </div>
              </div>

              <div className="backup-location-box">
                <div className="row" style={{ gap: 11, minWidth: 0, flex: 1 }}>
                  <div className="backup-drive-icon">
                    <HardDrive size={16} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 13.5,
                        color: "var(--text-primary)",
                      }}
                    >
                      {backupLoc.isDefault
                        ? t("backup_default_title", { drive: backupLoc.drive })
                        : t("backup_custom_title", {
                            tail: backupLoc.tail,
                            drive: backupLoc.drive,
                          })}
                    </div>
                    <div
                      className="mono"
                      style={{
                        fontSize: 11,
                        color: "var(--text-muted)",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                      title={settings.quarantine_dir}
                    >
                      {settings.quarantine_dir}
                    </div>
                  </div>
                </div>

                <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                  {!backupLoc.isDefault && defaultBackupPath && (
                    <button
                      className="btn btn-ghost btn-sm"
                      title={t("reset_default_backup_tip")}
                      onClick={() =>
                        void onUpdateSettings({
                          ...settings,
                          quarantine_dir: defaultBackupPath,
                        })
                      }
                    >
                      <RotateCcw size={13} />
                      <span>{t("reset")}</span>
                    </button>
                  )}
                  <button className="btn btn-sm" onClick={onPickQuarantineDir}>
                    <FolderOpen size={13} />
                    <span>{t("change_folder")}</span>
                  </button>
                </div>
              </div>

              {level >= 2 && (
                <>
                  <div className="stack-sm">
                    <label className="form-label" style={{ marginBottom: 0 }}>
                      {t("when_trimming")}
                    </label>
                    <div className="mode-segmented" style={{ alignSelf: "flex-start" }}>
                      {(
                        ["quarantine", "recycle_bin", "permanent"] as RemovalMode[]
                      ).map((mode) => {
                        const modeInfo = getTranslatedRemovalMode(lang, mode);
                        return (
                          <InfoTooltip
                            key={mode}
                            title={modeInfo.label}
                            body={
                              mode === "permanent"
                                ? t("tip_permanent_warn")
                                : modeInfo.hint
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
                                settings.default_removal_mode === mode ? "active" : ""
                              } ${mode === "permanent" ? "danger" : ""}`}
                              onClick={() =>
                                onUpdateSettings({
                                  ...settings,
                                  default_removal_mode: mode,
                                })
                              }
                            >
                              {modeInfo.label}
                            </button>
                          </InfoTooltip>
                        );
                      })}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      {getTranslatedRemovalMode(lang, settings.default_removal_mode).hint}
                    </div>
                  </div>

                  <InfoTooltip
                    title={t("video_stubs_title")}
                    body={t("tip_stub_info")}
                    tone="neutral"
                  >
                    <label className="stub-toggle">
                      <input
                        type="checkbox"
                        className="checkbox"
                        checked={settings.create_video_stubs_by_default}
                        onChange={(e) =>
                          onUpdateSettings({
                            ...settings,
                            create_video_stubs_by_default: e.target.checked,
                          })
                        }
                      />
                      <span>{t("video_stubs_toggle")}</span>
                    </label>
                  </InfoTooltip>
                </>
              )}
            </div>
          );
        })()}

        {/* Always Visible: Interactive Floating 3D Tile Titles */}
        <div className="card floating-3d-setting-card">
          <div className="row-between" style={{ flexWrap: "wrap", gap: 14 }}>
            <div className="row" style={{ gap: 13, flex: 1, minWidth: 240 }}>
              {/* Live Interactable Mini 3D Tile Preview showing Classic vs. Floating 3D Logo */}
              <button
                ref={miniTileRef}
                type="button"
                className={`mini-tile-preview ${
                  settings.floating_tile_logos ? "is-floating" : ""
                }`}
                title={
                  settings.floating_tile_logos
                    ? "Move cursor to tilt in 3D · Click to switch to Classic Tiles"
                    : "Move cursor to tilt · Click to preview & enable Floating 3D Tiles"
                }
                aria-label="Interactive 3D tile preview — click to toggle Floating 3D Game Titles"
                onPointerEnter={() => {
                  miniTileLeaveAnimRef.current?.cancel();
                  miniTileLeaveAnimRef.current = null;
                  miniTileRef.current?.classList.add("tilting");
                }}
                onPointerMove={(e) => {
                  const el = miniTileRef.current;
                  if (!el) return;
                  const r = el.getBoundingClientRect();
                  const px = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
                  const py = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
                  const ry = (px - 0.5) * 34;
                  const rx = (0.5 - py) * 30;
                  miniTileTiltRef.current = { rx, ry };
                  el.style.setProperty("--mx", `${Math.round(px * 100)}%`);
                  el.style.setProperty("--my", `${Math.round(py * 100)}%`);
                  el.style.transform = `perspective(220px) rotateX(${rx.toFixed(1)}deg) rotateY(${ry.toFixed(1)}deg) scale(1.1)`;
                  const logo = miniLogoRef.current;
                  if (logo && settings.floating_tile_logos) {
                    const lx = (ry * 0.22).toFixed(1);
                    const ly = (-5 - rx * 0.16).toFixed(1);
                    logo.style.transform = `translate3d(${lx}px, ${ly}px, 24px) scale(1.26)`;
                  }
                }}
                onPointerLeave={() => {
                  const el = miniTileRef.current;
                  if (!el) return;
                  const { rx, ry } = miniTileTiltRef.current;
                  el.classList.remove("tilting", "pressing");
                  el.style.transform = "";
                  if (miniLogoRef.current) {
                    miniLogoRef.current.style.transform = "";
                  }
                  const restTransform = settings.floating_tile_logos
                    ? "perspective(220px) rotateX(6deg) rotateY(-8deg) scale(1.04)"
                    : "perspective(220px) rotateX(0deg) rotateY(0deg) scale(1)";
                  miniTileLeaveAnimRef.current?.cancel();
                  miniTileLeaveAnimRef.current = el.animate(
                    [
                      {
                        transform: `perspective(220px) rotateX(${rx.toFixed(1)}deg) rotateY(${ry.toFixed(1)}deg) scale(1.09)`,
                        offset: 0,
                      },
                      {
                        transform: `perspective(220px) rotateX(${(-rx * 0.26).toFixed(1)}deg) rotateY(${(-ry * 0.26).toFixed(1)}deg) scale(0.96)`,
                        offset: 0.42,
                      },
                      {
                        transform: restTransform,
                        offset: 1,
                      },
                    ],
                    {
                      duration: 420,
                      easing: "cubic-bezier(0.25, 0.46, 0.45, 0.94)",
                    }
                  );
                }}
                onPointerDown={() => {
                  miniTileRef.current?.classList.add("pressing");
                }}
                onPointerUp={() => {
                  miniTileRef.current?.classList.remove("pressing");
                }}
                onClick={handleToggleFloating3d}
              >
                <span className="mini-tile-bg" />
                <span className="mini-tile-glare" />
                <span className="mini-tile-bar" />
                <span ref={miniLogoRef} className="mini-tile-float-logo">
                  GAME
                </span>
              </button>

              <div>
                <div className="row" style={{ gap: 7 }}>
                  <Layers size={16} style={{ color: "var(--theme-secondary)", flexShrink: 0 }} />
                  <span style={{ fontWeight: 700, fontSize: 15 }}>
                    {t("floating_3d_title")}
                  </span>
                </div>
                <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}>
                  {t("floating_3d_sub")}
                </div>
              </div>
            </div>

            {/* Tactile 3D Interactive Keycap Checkbox Toggle */}
            <button
              ref={floatingToggleRef}
              type="button"
              role="switch"
              aria-checked={Boolean(settings.floating_tile_logos)}
              className={`interactive-3d-check-btn ${
                settings.floating_tile_logos ? "checked" : ""
              }`}
              onPointerMove={(e) => {
                const el = floatingToggleRef.current;
                if (!el) return;
                const r = el.getBoundingClientRect();
                const px = (e.clientX - r.left) / r.width;
                const py = (e.clientY - r.top) / r.height;
                const ry = (px - 0.5) * 18;
                const rx = (0.5 - py) * 16;
                el.style.setProperty("--mx", `${Math.round(px * 100)}%`);
                el.style.setProperty("--my", `${Math.round(py * 100)}%`);
                el.style.transform = `perspective(540px) rotateX(${rx.toFixed(1)}deg) rotateY(${ry.toFixed(1)}deg) translateY(-1.5px) scale(1.03)`;
                el.classList.add("tilting");
              }}
              onPointerLeave={() => {
                const el = floatingToggleRef.current;
                if (!el) return;
                el.classList.remove("tilting", "pressing");
                el.style.transform = "";
              }}
              onPointerDown={() => {
                floatingToggleRef.current?.classList.add("pressing");
              }}
              onPointerUp={() => {
                floatingToggleRef.current?.classList.remove("pressing");
              }}
              onClick={handleToggleFloating3d}
            >
              <span
                key={floatingPopTick}
                className={`interactive-3d-cube ${floatingPopTick > 0 ? "pop" : ""}`}
              >
                <span className="interactive-3d-ripple" />
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M3.2 8.4 L6.6 11.6 L12.8 4.6" />
                </svg>
              </span>
              <span className="interactive-3d-check-text">
                {settings.floating_tile_logos ? t("enabled") : t("enable")}
              </span>
            </button>
          </div>
        </div>

        {/* Always Visible: Startup Splash Screen */}
        <div className="card row-between" style={{ flexWrap: "wrap", gap: 12 }}>
          <div className="row" style={{ gap: 10 }}>
            <Sparkles size={18} style={{ color: "var(--theme-secondary)" }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>
                {t("splash_title")}
              </div>
              <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                {t("splash_sub")}
              </div>
            </div>
          </div>
          <div className="row">
            <label className="stub-toggle">
              <input
                type="checkbox"
                className="checkbox"
                checked={settings.show_boot_screen}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    show_boot_screen: e.target.checked,
                  })
                }
              />
              <span>{settings.show_boot_screen ? t("on") : t("off")}</span>
            </label>
            <button className="btn btn-sm" onClick={onReplayBootScreen}>
              <Play size={13} />
              <span>{t("replay")}</span>
            </button>
          </div>
        </div>

        {/* Level 3 ONLY: "I want ALL customization" Power-User Suite */}
        {level >= 3 && (
          <div className="card stack-md view-animate" style={{ borderColor: "rgba(167, 139, 250, 0.28)" }}>
            <div className="row" style={{ gap: 9 }}>
              <Wrench size={18} style={{ color: "var(--accent-violet)" }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>
                  {t("power_title")}
                </div>
                <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                  {t("power_sub")}
                </div>
              </div>
            </div>

            {/* Global Ignore Patterns */}
            <div>
              <label className="form-label">{t("ignore_keywords_label")}</label>
              <div className="row">
                <input
                  className="form-input mono"
                  placeholder={t("ignore_keywords_ph")}
                  value={newIgnoreTerm}
                  onChange={(e) => setNewIgnoreTerm(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void addIgnorePattern();
                    }
                  }}
                />
                <button
                  className="btn btn-sm"
                  onClick={() => void addIgnorePattern()}
                  disabled={!newIgnoreTerm.trim()}
                >
                  <Plus size={14} />
                  <span>{t("protect_btn")}</span>
                </button>
              </div>
              {settings.ignore_patterns.length > 0 && (
                <div className="row" style={{ flexWrap: "wrap", gap: 6, marginTop: 9 }}>
                  {settings.ignore_patterns.map((term) => (
                    <span
                      key={term}
                      className="pill pill-custom mono"
                      style={{ gap: 6, padding: "3px 8px" }}
                    >
                      <span>{term}</span>
                      <button
                        type="button"
                        onClick={() => void removeIgnorePattern(term)}
                        style={{
                          background: "transparent",
                          border: "none",
                          color: "inherit",
                          cursor: "pointer",
                          padding: 0,
                          display: "grid",
                          placeItems: "center",
                        }}
                        aria-label={`${t("remove_btn")} ${term}`}
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Large Media Threshold */}
            <div>
              <InfoTooltip
                title={t("tip_why_manual")}
                body={t("tip_manual_large")}
                tip={t("tip_caution_tip")}
                tone="manual"
              >
                <label className="form-label" style={{ cursor: "help", display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <span>{t("large_media_threshold_label")}</span>
                  <span className="pill badge-manual" style={{ fontSize: 10, padding: "1px 6px" }}>
                    {t("safety_manual")}
                  </span>
                </label>
              </InfoTooltip>
              <div className="row">
                <input
                  type="range"
                  min={5}
                  max={250}
                  step={5}
                  value={settings.large_media_threshold_mb}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      large_media_threshold_mb: Number(e.target.value),
                    })
                  }
                  style={{ width: 260, accentColor: "var(--accent-violet)" }}
                />
                <strong className="num">{settings.large_media_threshold_mb} MB</strong>
              </div>
            </div>

            <InfoTooltip
              title={t("tip_why_caution")}
              body={t("tip_caution_setting")}
              tip={t("tip_caution_tip")}
              tone="caution"
            >
              <label className="stub-toggle" style={{ cursor: "pointer" }}>
                <input
                  type="checkbox"
                  className="checkbox"
                  checked={settings.auto_select_caution}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      auto_select_caution: e.target.checked,
                    })
                  }
                />
                <span className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                  <span>{t("auto_select_caution_prefix")}</span>
                  <span className="pill pill-explainable badge-caution" style={{ padding: "1px 7px", fontSize: 11 }}>
                    <AlertTriangle size={10} />
                    <span>{t("safety_caution")}</span>
                  </span>
                  <span>{t("auto_select_caution_suffix")}</span>
                </span>
              </label>
            </InfoTooltip>

            <label className="stub-toggle">
              <input
                type="checkbox"
                className="checkbox"
                checked={settings.enable_3d_frames}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    enable_3d_frames: e.target.checked,
                  })
                }
              />
              <span>{t("enable_3d_frames_label")}</span>
            </label>
          </div>
        )}

        {/* Desktop Shortcut */}
        <div className="card row-between" style={{ flexWrap: "wrap", gap: 12 }}>
          <div className="row" style={{ gap: 10 }}>
            <MonitorUp size={18} style={{ color: "var(--accent-emerald)" }} />
            <div>
              <div className="row" style={{ gap: 8 }}>
                <span style={{ fontWeight: 700, fontSize: 15 }}>
                  {t("shortcut_title")}
                </span>
                <span
                  className={`pill ${
                    appEnv?.desktop_shortcut_exists ? "badge-safe" : "badge-manual"
                  }`}
                >
                  {appEnv?.desktop_shortcut_exists
                    ? t("shortcut_added")
                    : t("shortcut_not_added")}
                </span>
              </div>
              <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                {t("shortcut_sub")}
              </div>
            </div>
          </div>

          <div className="row">
            <button
              className={`btn btn-sm ${
                appEnv?.desktop_shortcut_exists ? "" : "btn-primary"
              }`}
              disabled={shortcutBusy}
              onClick={async () => {
                setShortcutBusy(true);
                try {
                  await onCreateDesktopShortcut();
                } finally {
                  setShortcutBusy(false);
                }
              }}
            >
              <MonitorUp size={13} />
              <span>
                {appEnv?.desktop_shortcut_exists
                  ? t("shortcut_refresh")
                  : t("shortcut_add")}
              </span>
            </button>
            {appEnv?.desktop_shortcut_exists && (
              <button
                className="btn btn-danger btn-sm"
                disabled={shortcutBusy}
                onClick={async () => {
                  setShortcutBusy(true);
                  try {
                    await onRemoveDesktopShortcut();
                  } finally {
                    setShortcutBusy(false);
                  }
                }}
              >
                <Trash2 size={13} />
                <span>{t("remove_btn")}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {show3dSgdbWarning &&
        createPortal(
          <div
            className="modal-backdrop"
            onClick={() => {
              if (!warnSgdbBusy) setShow3dSgdbWarning(false);
            }}
          >
            <div
              className="modal-card"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="sgdb-3d-warn-title"
              style={{ maxWidth: 490, gap: 15 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="row-between" style={{ alignItems: "flex-start", gap: 10 }}>
                <div className="row" style={{ gap: 11, alignItems: "flex-start" }}>
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 11,
                      display: "grid",
                      placeItems: "center",
                      flexShrink: 0,
                      background: "rgba(245, 158, 11, 0.14)",
                      border: "1px solid rgba(251, 191, 36, 0.42)",
                      color: "var(--accent-amber)",
                    }}
                  >
                    <AlertTriangle size={19} />
                  </div>
                  <div>
                    <div
                      id="sgdb-3d-warn-title"
                      style={{ fontSize: 16, fontWeight: 800, color: "var(--text-primary)" }}
                    >
                      {t("sgdb_3d_warn_title")}
                    </div>
                    <div
                      style={{
                        fontSize: 12.6,
                        color: "var(--text-secondary)",
                        lineHeight: 1.5,
                        marginTop: 4,
                      }}
                    >
                      {t("sgdb_3d_warn_body")}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  disabled={warnSgdbBusy}
                  onClick={() => setShow3dSgdbWarning(false)}
                  aria-label={t("close")}
                >
                  <X size={15} />
                </button>
              </div>

              <div className="sgdb-inline-connect">
                <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
                  <span
                    className="row"
                    style={{ gap: 6, fontSize: 12, fontWeight: 600, color: "var(--text-primary)" }}
                  >
                    <KeyRound size={13} style={{ color: "var(--theme-bright)" }} />
                    <span>{t("sgdb_3d_warn_quick_label")}</span>
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ padding: "3px 8px", fontSize: 11.5 }}
                    onClick={() => void api.openSteamGridDbApiPage().catch(() => {})}
                  >
                    <span>{t("get_free_key")}</span>
                    <ExternalLink size={11} />
                  </button>
                </div>

                <div className="row" style={{ gap: 7, marginTop: 8 }}>
                  <input
                    type="password"
                    className="form-input"
                    style={{ flex: 1, fontSize: 12, padding: "6px 10px" }}
                    placeholder={t("setup_sgdb_placeholder")}
                    value={warnSgdbDraft}
                    disabled={warnSgdbBusy}
                    onChange={(e) => {
                      setWarnSgdbDraft(e.target.value);
                      if (warnSgdbError) setWarnSgdbError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && warnSgdbDraft.trim() && !warnSgdbBusy) {
                        e.preventDefault();
                        void handlePairAndEnable3d();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!warnSgdbDraft.trim() || warnSgdbBusy}
                    onClick={() => void handlePairAndEnable3d()}
                  >
                    {warnSgdbBusy ? <Loader2 size={12} className="spin" /> : <Check size={12} />}
                    <span>{t("sgdb_3d_warn_pair_enable")}</span>
                  </button>
                </div>

                {warnSgdbError && (
                  <div
                    style={{
                      fontSize: 11.5,
                      color: "var(--accent-rose)",
                      marginTop: 6,
                      fontWeight: 600,
                    }}
                  >
                    {warnSgdbError}
                  </div>
                )}
              </div>

              <div className="row-between" style={{ gap: 8, marginTop: 2 }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={warnSgdbBusy}
                  onClick={() => setShow3dSgdbWarning(false)}
                >
                  {t("cancel")}
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={warnSgdbBusy}
                  onClick={handleEnable3dAnyway}
                >
                  <Layers size={13} />
                  <span>{t("sgdb_3d_warn_enable_anyway")}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
