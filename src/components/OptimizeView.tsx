import {
  AlertTriangle,
  AppWindow,
  BellOff,
  Check,
  Cpu,
  ExternalLink,
  Flame,
  Gamepad2,
  Gauge,
  HardDrive,
  Keyboard,
  Layers,
  Loader2,
  MemoryStick,
  Monitor,
  MousePointerClick,
  PauseCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  VideoOff,
  Wifi,
  Wrench,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import type {
  OptimizationProfile,
  OptimizerPreferences,
  SystemOptimizationStatus,
  UsageLevel,
} from "../types";
import { formatBytes } from "../utils/format";
import { useI18n } from "../utils/i18n";
import { OptGoalSlider } from "./OptGoalSlider";

interface OptimizeViewProps {
  usageLevel: UsageLevel;
  optOnboardingCompleted: boolean;
  optPrefs: OptimizerPreferences;
  appColor?: string;
  onCompleteOptWizard: (profile: OptimizationProfile, applied: boolean) => Promise<void>;
  onChangeOptProfile: (profile: OptimizationProfile, applyNow: boolean) => Promise<void>;
  onSwitchToFullCustomizability: () => Promise<void>;
  onOpenLibrary: () => void;
  onNotify: (text: string, isError?: boolean) => void;
}

function formatRamGb(mb: number): string {
  if (!mb || mb <= 0) return "—";
  return `${(mb / 1024).toFixed(1)} GB`;
}

export function OptimizeView({
  usageLevel,
  optOnboardingCompleted,
  optPrefs,
  appColor = "amethyst",
  onCompleteOptWizard,
  onChangeOptProfile,
  onSwitchToFullCustomizability,
  onOpenLibrary,
  onNotify,
}: OptimizeViewProps) {
  const { t } = useI18n();
  const isExpert = usageLevel >= 3;
  const [sysStatus, setSysStatus] = useState<SystemOptimizationStatus | null>(null);
  const [loadingSys, setLoadingSys] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(!optOnboardingCompleted);
  const [wizardProfile, setWizardProfile] = useState<OptimizationProfile>(
    optPrefs.profile || "balanced"
  );
  const [wizardApplying, setWizardApplying] = useState(false);

  useEffect(() => {
    if (!optOnboardingCompleted) {
      setWizardOpen(true);
    }
  }, [optOnboardingCompleted]);

  useEffect(() => {
    setWizardProfile(optPrefs.profile || "balanced");
  }, [optPrefs.profile]);

  const refreshSystem = useCallback(async () => {
    setLoadingSys(true);
    try {
      const st = await api.getSystemOptimizationStatus();
      setSysStatus(st);
    } catch (err) {
      onNotify(t("toast_opt_failed", { err: String(err) }), true);
    } finally {
      setLoadingSys(false);
    }
  }, [onNotify, t]);

  useEffect(() => {
    void refreshSystem();
  }, [refreshSystem]);

  const profileLabel = useCallback(
    (p: OptimizationProfile): string => {
      if (p === "quality") return t("opt_prof_quality");
      if (p === "performance") return t("opt_prof_performance");
      return t("opt_prof_balanced");
    },
    [t]
  );

  const runSystemAction = async (
    key: string,
    fn: () => Promise<SystemOptimizationStatus>,
    successMsg?: string
  ) => {
    setBusyAction(key);
    try {
      const updated = await fn();
      setSysStatus(updated);
      onNotify(successMsg ?? t("toast_opt_applied"));
    } catch (err) {
      onNotify(t("toast_opt_failed", { err: String(err) }), true);
    } finally {
      setBusyAction(null);
    }
  };

  const handleWizardApply = async () => {
    setWizardApplying(true);
    try {
      const updated = await api.applyOptimizationProfile(wizardProfile);
      setSysStatus(updated);
      await onCompleteOptWizard(wizardProfile, true);
      setWizardOpen(false);
      onNotify(t("opt_profile_applied", { profile: profileLabel(wizardProfile) }));
    } catch (err) {
      onNotify(t("toast_opt_failed", { err: String(err) }), true);
    } finally {
      setWizardApplying(false);
    }
  };

  const handleWizardSkip = async () => {
    setWizardApplying(true);
    try {
      await onCompleteOptWizard(wizardProfile, false);
      setWizardOpen(false);
    } finally {
      setWizardApplying(false);
    }
  };

  const handleQuickProfileSwitch = async (nextProfile: OptimizationProfile) => {
    setBusyAction(`profile:${nextProfile}`);
    try {
      const updated = await api.applyOptimizationProfile(nextProfile);
      setSysStatus(updated);
      await onChangeOptProfile(nextProfile, true);
      onNotify(t("opt_profile_applied", { profile: profileLabel(nextProfile) }));
    } catch (err) {
      onNotify(t("toast_opt_failed", { err: String(err) }), true);
    } finally {
      setBusyAction(null);
    }
  };

  const handleCleanCacheTarget = async (
    targetId: "all" | "d3d" | "nvidia" | "amd" | "temp"
  ) => {
    setBusyAction(`clean_${targetId}`);
    try {
      const report =
        targetId === "all"
          ? await api.cleanShaderAndTempCaches()
          : await api.cleanCacheTarget(targetId);
      onNotify(
        t("toast_cache_cleaned", {
          n: report.removed_files,
          size: formatBytes(report.freed_bytes),
        })
      );
      await refreshSystem();
    } catch (err) {
      onNotify(t("toast_opt_failed", { err: String(err) }), true);
    } finally {
      setBusyAction(null);
    }
  };

  const handleFlushDns = async () => {
    setBusyAction("dns_flush");
    try {
      await api.flushDnsCache();
      onNotify(t("opt_dns_flushed"));
    } catch (err) {
      onNotify(t("toast_opt_failed", { err: String(err) }), true);
    } finally {
      setBusyAction(null);
    }
  };

  const totalCacheBytes =
    (sysStatus?.shader_cache_bytes ?? 0) + (sysStatus?.temp_cache_bytes ?? 0);
  const scorePct = sysStatus
    ? Math.round((sysStatus.readiness_score / Math.max(1, sysStatus.readiness_max)) * 100)
    : 0;
  const ramUsedPct =
    sysStatus && sysStatus.total_ram_mb > 0
      ? Math.round(
          ((sysStatus.total_ram_mb - sysStatus.available_ram_mb) /
            sysStatus.total_ram_mb) *
            100
        )
      : 0;

  const hagsUnsupportedMessage = useMemo(() => {
    if (!sysStatus || sysStatus.hags_supported) return t("opt_hags_desc");
    if (sysStatus.hags_unsupported_reason === "os_too_old") {
      return t("opt_hags_unsupported_os");
    }
    if (sysStatus.hags_unsupported_reason === "no_compatible_gpu") {
      return t("opt_hags_unsupported_none");
    }
    return t("opt_hags_unsupported_gpu");
  }, [sysStatus, t]);

  // First-Time Optimization Goal Stickman Slider View
  if (wizardOpen) {
    return (
      <div className="page-scroll view-animate">
        <div className="opt-wizard-shell">
          <div className="card opt-wizard-card">
            <div className="opt-wizard-header">
              <div className="opt-wizard-icon">
                {wizardProfile === "quality" ? (
                  <Sparkles size={24} />
                ) : wizardProfile === "performance" ? (
                  <Flame size={24} />
                ) : (
                  <Gauge size={24} />
                )}
              </div>
              <div className="opt-wizard-title">{t("opt_wizard_title")}</div>
              <div className="opt-wizard-sub">{t("opt_wizard_sub")}</div>
            </div>

            <OptGoalSlider
              value={wizardProfile}
              onChange={setWizardProfile}
              appColor={appColor}
            />

            <div className="opt-wizard-actions">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={wizardApplying}
                onClick={() => void handleWizardSkip()}
              >
                {t("opt_wizard_skip")}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={wizardApplying}
                onClick={() => void handleWizardApply()}
              >
                {wizardApplying ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Check size={14} />
                )}
                <span>{t("opt_wizard_apply")}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const activeSavedProfile: OptimizationProfile = optPrefs.profile || "balanced";
  const isProfileDirty = wizardProfile !== activeSavedProfile;

  return (
    <div className="page-scroll view-animate">
      <div className="page-header" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <div className="row" style={{ gap: 9, flexWrap: "wrap" }}>
            <div className="page-title">{t("opt_pc_title")}</div>
            {isExpert && (
              <span className="pill pill-curated" style={{ fontSize: 11 }}>
                <Wrench size={11} />
                <span>{t("opt_expert_badge")}</span>
              </span>
            )}
          </div>
          <div className="page-subtitle">{t("opt_pc_sub")}</div>
        </div>

        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-sm"
            disabled={loadingSys}
            onClick={() => void refreshSystem()}
          >
            <RefreshCw size={13} className={loadingSys ? "spin" : ""} />
            <span>{loadingSys ? t("refreshing") : t("refresh")}</span>
          </button>
        </div>
      </div>

      {/* Featured Stickman Visual Quality ↔ Max Performance Slider Card */}
      <div className="card opt-stickman-hero-card">
        <div className="row-between" style={{ gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 800, fontSize: 16 }}>
                {t("opt_goal_card_title")}
              </span>
              <span className="pill badge-safe">
                {t("opt_goal_applied_badge")}: {profileLabel(activeSavedProfile)}
              </span>
            </div>
            <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 3 }}>
              {t("opt_goal_card_desc")}
            </div>
          </div>
          <button
            type="button"
            className={`btn btn-sm ${isProfileDirty ? "btn-primary" : ""}`}
            disabled={busyAction !== null}
            onClick={() => void handleQuickProfileSwitch(wizardProfile)}
          >
            {busyAction === `profile:${wizardProfile}` ? (
              <Loader2 size={13} className="spin" />
            ) : (
              <Check size={13} />
            )}
            <span>
              {t("opt_goal_apply_btn", { profile: profileLabel(wizardProfile) })}
            </span>
          </button>
        </div>

        <OptGoalSlider
          value={wizardProfile}
          onChange={setWizardProfile}
          appColor={appColor}
        />
      </div>

      {/* Hardware & Readiness Hero Card */}
      {optPrefs.show_hardware_telemetry !== false && (
        <div className="card opt-hero-card" style={{ marginTop: 14 }}>
          <div className="opt-hero-top">
            <div className="row" style={{ gap: 14, minWidth: 0 }}>
              <div className="opt-score-ring">
                <Gauge size={22} />
                <span className="num">
                  {sysStatus
                    ? `${sysStatus.readiness_score}/${sysStatus.readiness_max}`
                    : "…"}
                </span>
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 800, fontSize: 16 }}>
                    {t("opt_readiness")}
                  </span>
                  {sysStatus && (
                    <span className="pill badge-safe">
                      {t("opt_score_of", {
                        score: sysStatus.readiness_score,
                        max: sysStatus.readiness_max,
                      })}
                    </span>
                  )}
                </div>
                <div className="opt-hw-strip">
                  <span className="opt-hw-chip">
                    <Cpu size={12} />
                    <span>
                      {sysStatus?.cpu_name || "…"}
                      {sysStatus?.cpu_logical_cores
                        ? ` (${sysStatus.cpu_logical_cores}T)`
                        : ""}
                    </span>
                  </span>
                  {sysStatus?.gpu_names?.[0] && (
                    <span className="opt-hw-chip">
                      <Monitor size={12} />
                      <span>{sysStatus.gpu_names[0]}</span>
                    </span>
                  )}
                  {sysStatus && sysStatus.total_ram_mb > 0 && (
                    <span className="opt-hw-chip num">
                      <MemoryStick size={12} />
                      <span>
                        RAM: {formatRamGb(sysStatus.available_ram_mb)} /{" "}
                        {formatRamGb(sysStatus.total_ram_mb)}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="opt-score-bar-track">
            <div className="opt-score-bar-fill" style={{ width: `${scorePct}%` }} />
          </div>
        </div>
      )}

      {/* Section 1: Graphics, Display & Input */}
      {optPrefs.show_system_tweaks !== false && (
        <>
          <div className="stack-sm" style={{ marginTop: 18 }}>
            <div className="row" style={{ gap: 8 }}>
              <Monitor size={17} style={{ color: "var(--theme-secondary)" }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>
                  {t("opt_sec_graphics_input")}
                </div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                  {t("opt_sec_graphics_input_sub")}
                </div>
              </div>
            </div>

            <div className="opt-tweak-grid">
              {/* Windows Game Mode */}
              <div className={`card opt-tweak-card ${sysStatus?.game_mode_enabled ? "is-good" : ""}`}>
                <div className="row-between" style={{ gap: 8 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <Sparkles size={15} style={{ color: "var(--theme-secondary)" }} />
                    <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {t("opt_game_mode")}
                    </span>
                  </div>
                  <span
                    className={`pill ${
                      sysStatus?.game_mode_enabled ? "badge-safe" : "badge-caution"
                    }`}
                  >
                    {sysStatus?.game_mode_enabled ? t("opt_configured") : t("off")}
                  </span>
                </div>
                <div className="opt-tweak-desc">{t("opt_game_mode_desc")}</div>
                <div className="row" style={{ justifyContent: "flex-end", marginTop: "auto" }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      sysStatus?.game_mode_enabled ? "" : "btn-primary"
                    }`}
                    disabled={!sysStatus || busyAction !== null}
                    onClick={() =>
                      sysStatus &&
                      void runSystemAction("game_mode", () =>
                        api.setWindowsGameMode(!sysStatus.game_mode_enabled)
                      )
                    }
                  >
                    {busyAction === "game_mode" && <Loader2 size={12} className="spin" />}
                    <span>
                      {sysStatus?.game_mode_enabled
                        ? t("opt_revert_btn")
                        : t("opt_apply_btn")}
                    </span>
                  </button>
                </div>
              </div>

              {/* Hardware-Accelerated GPU Scheduling (HAGS) — Real GPU Support Check */}
              <div
                className={`card opt-tweak-card ${
                  sysStatus && !sysStatus.hags_supported
                    ? "is-unsupported"
                    : sysStatus?.hags_enabled
                      ? "is-good"
                      : ""
                }`}
                title={hagsUnsupportedMessage}
              >
                <div className="row-between" style={{ gap: 8 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <Zap
                      size={15}
                      style={{
                        color:
                          sysStatus && !sysStatus.hags_supported
                            ? "var(--text-muted)"
                            : "var(--accent-emerald)",
                      }}
                    />
                    <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {t("opt_hags")}
                    </span>
                  </div>
                  <span
                    className={`pill ${
                      sysStatus && !sysStatus.hags_supported
                        ? "pill-unsupported"
                        : sysStatus?.hags_enabled
                          ? "badge-safe"
                          : "badge-manual"
                    }`}
                  >
                    {sysStatus && !sysStatus.hags_supported
                      ? t("opt_not_supported")
                      : sysStatus?.hags_enabled
                        ? t("enabled")
                        : t("off")}
                  </span>
                </div>
                <div className="opt-tweak-desc">{hagsUnsupportedMessage}</div>
                <div className="row" style={{ justifyContent: "flex-end", marginTop: "auto" }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!sysStatus || !sysStatus.hags_supported}
                    onClick={() => void api.openWindowsGraphicsSettings().catch(() => {})}
                  >
                    <span>
                      {sysStatus && !sysStatus.hags_supported
                        ? t("opt_not_supported")
                        : t("opt_open_win_gfx")}
                    </span>
                    {(!sysStatus || sysStatus.hags_supported) && <ExternalLink size={12} />}
                  </button>
                </div>
              </div>

              {/* Windowed Game Optimizations (Win11 Flip Model / VRR) */}
              <div
                className={`card opt-tweak-card ${
                  sysStatus && !sysStatus.windowed_opt_supported
                    ? "is-unsupported"
                    : sysStatus?.windowed_opt_enabled
                      ? "is-good"
                      : ""
                }`}
              >
                <div className="row-between" style={{ gap: 8 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <AppWindow
                      size={15}
                      style={{
                        color:
                          sysStatus && !sysStatus.windowed_opt_supported
                            ? "var(--text-muted)"
                            : "var(--theme-bright)",
                      }}
                    />
                    <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {t("opt_windowed_opt")}
                    </span>
                  </div>
                  <span
                    className={`pill ${
                      sysStatus && !sysStatus.windowed_opt_supported
                        ? "pill-unsupported"
                        : sysStatus?.windowed_opt_enabled
                          ? "badge-safe"
                          : "badge-manual"
                    }`}
                  >
                    {sysStatus && !sysStatus.windowed_opt_supported
                      ? t("opt_not_supported")
                      : sysStatus?.windowed_opt_enabled
                        ? t("opt_configured")
                        : t("off")}
                  </span>
                </div>
                <div className="opt-tweak-desc">
                  {sysStatus && !sysStatus.windowed_opt_supported
                    ? t("opt_windowed_opt_win11")
                    : t("opt_windowed_opt_desc")}
                </div>
                <div className="row" style={{ justifyContent: "flex-end", marginTop: "auto" }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      sysStatus?.windowed_opt_supported && !sysStatus.windowed_opt_enabled
                        ? "btn-primary"
                        : ""
                    }`}
                    disabled={
                      !sysStatus ||
                      !sysStatus.windowed_opt_supported ||
                      busyAction !== null
                    }
                    onClick={() =>
                      sysStatus &&
                      void runSystemAction("windowed_opt", () =>
                        api.setWindowedOptimizations(!sysStatus.windowed_opt_enabled)
                      )
                    }
                  >
                    {busyAction === "windowed_opt" && <Loader2 size={12} className="spin" />}
                    <span>
                      {sysStatus && !sysStatus.windowed_opt_supported
                        ? t("opt_not_supported")
                        : sysStatus?.windowed_opt_enabled
                          ? t("opt_revert_btn")
                          : t("opt_apply_btn")}
                    </span>
                  </button>
                </div>
              </div>

              {/* 1:1 Raw Mouse Input */}
              <div className={`card opt-tweak-card ${sysStatus?.mouse_accel_disabled ? "is-good" : ""}`}>
                <div className="row-between" style={{ gap: 8 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <MousePointerClick size={15} style={{ color: "var(--accent-cyan)" }} />
                    <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {t("opt_mouse_accel")}
                    </span>
                  </div>
                  <span
                    className={`pill ${
                      sysStatus?.mouse_accel_disabled ? "badge-safe" : "badge-manual"
                    }`}
                  >
                    {sysStatus?.mouse_accel_disabled ? t("opt_configured") : t("off")}
                  </span>
                </div>
                <div className="opt-tweak-desc">{t("opt_mouse_accel_desc")}</div>
                <div className="row" style={{ justifyContent: "flex-end", marginTop: "auto" }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      sysStatus?.mouse_accel_disabled ? "" : "btn-primary"
                    }`}
                    disabled={!sysStatus || busyAction !== null}
                    onClick={() =>
                      sysStatus &&
                      void runSystemAction("mouse_accel", () =>
                        api.setMouseAccelerationDisabled(!sysStatus.mouse_accel_disabled)
                      )
                    }
                  >
                    {busyAction === "mouse_accel" && <Loader2 size={12} className="spin" />}
                    <span>
                      {sysStatus?.mouse_accel_disabled
                        ? t("opt_revert_btn")
                        : t("opt_apply_btn")}
                    </span>
                  </button>
                </div>
              </div>

              {/* Reduce Desktop Visual Overhead */}
              <div
                className={`card opt-tweak-card ${
                  sysStatus?.visual_effects_reduced ? "is-good" : ""
                }`}
              >
                <div className="row-between" style={{ gap: 8 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <Layers size={15} style={{ color: "var(--theme-secondary)" }} />
                    <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {t("opt_visual_fx")}
                    </span>
                  </div>
                  <span
                    className={`pill ${
                      sysStatus?.visual_effects_reduced ? "badge-safe" : "badge-manual"
                    }`}
                  >
                    {sysStatus?.visual_effects_reduced ? t("opt_configured") : t("off")}
                  </span>
                </div>
                <div className="opt-tweak-desc">{t("opt_visual_fx_desc")}</div>
                <div className="row" style={{ justifyContent: "flex-end", marginTop: "auto" }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      sysStatus?.visual_effects_reduced ? "" : "btn-primary"
                    }`}
                    disabled={!sysStatus || busyAction !== null}
                    onClick={() =>
                      sysStatus &&
                      void runSystemAction("visual_fx", () =>
                        api.setVisualEffectsReduced(!sysStatus.visual_effects_reduced)
                      )
                    }
                  >
                    {busyAction === "visual_fx" && <Loader2 size={12} className="spin" />}
                    <span>
                      {sysStatus?.visual_effects_reduced
                        ? t("opt_revert_btn")
                        : t("opt_apply_btn")}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Power, Focus & Anti-Interruption */}
          <div className="stack-sm" style={{ marginTop: 22 }}>
            <div className="row" style={{ gap: 8 }}>
              <ShieldCheck size={17} style={{ color: "var(--accent-emerald)" }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>
                  {t("opt_sec_power_interruptions")}
                </div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                  {t("opt_sec_power_interruptions_sub")}
                </div>
              </div>
            </div>

            <div className="opt-tweak-grid">
              {/* High-Performance Power Plan */}
              <div className={`card opt-tweak-card ${sysStatus?.is_high_perf_power ? "is-good" : ""}`}>
                <div className="row-between" style={{ gap: 8 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <Flame size={15} style={{ color: "var(--accent-amber)" }} />
                    <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {t("opt_power_plan")}
                    </span>
                  </div>
                  <span
                    className={`pill ${
                      sysStatus?.is_high_perf_power ? "badge-safe" : "badge-manual"
                    }`}
                  >
                    {sysStatus?.is_high_perf_power
                      ? t("opt_configured")
                      : sysStatus?.active_power_plan_name || "…"}
                  </span>
                </div>
                <div className="opt-tweak-desc">
                  {t("opt_power_plan_desc", {
                    plan: sysStatus?.active_power_plan_name ?? "—",
                  })}
                </div>
                <div className="row" style={{ justifyContent: "flex-end", marginTop: "auto" }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      sysStatus?.is_high_perf_power ? "" : "btn-primary"
                    }`}
                    disabled={!sysStatus || busyAction !== null}
                    onClick={() =>
                      sysStatus &&
                      void runSystemAction("power_plan", () =>
                        api.setPowerPlanMode(!sysStatus.is_high_perf_power)
                      )
                    }
                  >
                    {busyAction === "power_plan" && <Loader2 size={12} className="spin" />}
                    <span>
                      {sysStatus?.is_high_perf_power
                        ? t("opt_balanced_btn")
                        : t("opt_apply_btn")}
                    </span>
                  </button>
                </div>
              </div>

              {/* Disable Background Game DVR */}
              <div
                className={`card opt-tweak-card ${
                  sysStatus && !sysStatus.game_dvr_enabled ? "is-good" : ""
                }`}
              >
                <div className="row-between" style={{ gap: 8 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <VideoOff size={15} style={{ color: "var(--accent-cyan)" }} />
                    <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {t("opt_game_dvr")}
                    </span>
                  </div>
                  <span
                    className={`pill ${
                      sysStatus && !sysStatus.game_dvr_enabled
                        ? "badge-safe"
                        : "badge-caution"
                    }`}
                  >
                    {sysStatus && !sysStatus.game_dvr_enabled
                      ? t("opt_configured")
                      : t("on")}
                  </span>
                </div>
                <div className="opt-tweak-desc">{t("opt_game_dvr_desc")}</div>
                <div className="row" style={{ justifyContent: "flex-end", marginTop: "auto" }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      sysStatus?.game_dvr_enabled ? "btn-primary" : ""
                    }`}
                    disabled={!sysStatus || busyAction !== null}
                    onClick={() =>
                      sysStatus &&
                      void runSystemAction("game_dvr", () =>
                        api.setGameDvrDisabled(sysStatus.game_dvr_enabled)
                      )
                    }
                  >
                    {busyAction === "game_dvr" && <Loader2 size={12} className="spin" />}
                    <span>
                      {sysStatus?.game_dvr_enabled
                        ? t("opt_apply_btn")
                        : t("opt_revert_btn")}
                    </span>
                  </button>
                </div>
              </div>

              {/* Pause Background Apps */}
              <div
                className={`card opt-tweak-card ${
                  sysStatus?.background_apps_disabled ? "is-good" : ""
                }`}
              >
                <div className="row-between" style={{ gap: 8 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <PauseCircle size={15} style={{ color: "var(--accent-amber)" }} />
                    <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {t("opt_bg_apps")}
                    </span>
                  </div>
                  <span
                    className={`pill ${
                      sysStatus?.background_apps_disabled ? "badge-safe" : "badge-manual"
                    }`}
                  >
                    {sysStatus?.background_apps_disabled ? t("opt_configured") : t("off")}
                  </span>
                </div>
                <div className="opt-tweak-desc">{t("opt_bg_apps_desc")}</div>
                <div className="row" style={{ justifyContent: "flex-end", marginTop: "auto" }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      sysStatus?.background_apps_disabled ? "" : "btn-primary"
                    }`}
                    disabled={!sysStatus || busyAction !== null}
                    onClick={() =>
                      sysStatus &&
                      void runSystemAction("bg_apps", () =>
                        api.setBackgroundAppsDisabled(!sysStatus.background_apps_disabled)
                      )
                    }
                  >
                    {busyAction === "bg_apps" && <Loader2 size={12} className="spin" />}
                    <span>
                      {sysStatus?.background_apps_disabled
                        ? t("opt_revert_btn")
                        : t("opt_apply_btn")}
                    </span>
                  </button>
                </div>
              </div>

              {/* Disable Sticky Keys Popup (Shift x5) */}
              <div
                className={`card opt-tweak-card ${
                  sysStatus?.sticky_keys_disabled ? "is-good" : ""
                }`}
              >
                <div className="row-between" style={{ gap: 8 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <Keyboard size={15} style={{ color: "var(--accent-emerald)" }} />
                    <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {t("opt_sticky_keys")}
                    </span>
                  </div>
                  <span
                    className={`pill ${
                      sysStatus?.sticky_keys_disabled ? "badge-safe" : "badge-manual"
                    }`}
                  >
                    {sysStatus?.sticky_keys_disabled ? t("opt_configured") : t("off")}
                  </span>
                </div>
                <div className="opt-tweak-desc">{t("opt_sticky_keys_desc")}</div>
                <div className="row" style={{ justifyContent: "flex-end", marginTop: "auto" }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      sysStatus?.sticky_keys_disabled ? "" : "btn-primary"
                    }`}
                    disabled={!sysStatus || busyAction !== null}
                    onClick={() =>
                      sysStatus &&
                      void runSystemAction("sticky_keys", () =>
                        api.setStickyKeysDisabled(!sysStatus.sticky_keys_disabled)
                      )
                    }
                  >
                    {busyAction === "sticky_keys" && <Loader2 size={12} className="spin" />}
                    <span>
                      {sysStatus?.sticky_keys_disabled
                        ? t("opt_revert_btn")
                        : t("opt_apply_btn")}
                    </span>
                  </button>
                </div>
              </div>

              {/* Disable Game Bar Overlay Popups */}
              <div
                className={`card opt-tweak-card ${
                  sysStatus?.game_bar_popup_disabled ? "is-good" : ""
                }`}
              >
                <div className="row-between" style={{ gap: 8 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <Gamepad2 size={15} style={{ color: "var(--theme-bright)" }} />
                    <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {t("opt_game_bar_popup")}
                    </span>
                  </div>
                  <span
                    className={`pill ${
                      sysStatus?.game_bar_popup_disabled ? "badge-safe" : "badge-manual"
                    }`}
                  >
                    {sysStatus?.game_bar_popup_disabled ? t("opt_configured") : t("off")}
                  </span>
                </div>
                <div className="opt-tweak-desc">{t("opt_game_bar_popup_desc")}</div>
                <div className="row" style={{ justifyContent: "flex-end", marginTop: "auto" }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      sysStatus?.game_bar_popup_disabled ? "" : "btn-primary"
                    }`}
                    disabled={!sysStatus || busyAction !== null}
                    onClick={() =>
                      sysStatus &&
                      void runSystemAction("game_bar_popup", () =>
                        api.setGameBarPopupDisabled(!sysStatus.game_bar_popup_disabled)
                      )
                    }
                  >
                    {busyAction === "game_bar_popup" && (
                      <Loader2 size={12} className="spin" />
                    )}
                    <span>
                      {sysStatus?.game_bar_popup_disabled
                        ? t("opt_revert_btn")
                        : t("opt_apply_btn")}
                    </span>
                  </button>
                </div>
              </div>

              {/* Silence Desktop Notifications (Gaming Do-Not-Disturb) */}
              <div
                className={`card opt-tweak-card ${
                  sysStatus?.notifications_silenced ? "is-good" : ""
                }`}
              >
                <div className="row-between" style={{ gap: 8 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <BellOff size={15} style={{ color: "var(--accent-violet)" }} />
                    <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {t("opt_notif_silence")}
                    </span>
                  </div>
                  <span
                    className={`pill ${
                      sysStatus?.notifications_silenced ? "badge-safe" : "badge-manual"
                    }`}
                  >
                    {sysStatus?.notifications_silenced ? t("opt_configured") : t("off")}
                  </span>
                </div>
                <div className="opt-tweak-desc">{t("opt_notif_silence_desc")}</div>
                <div className="row" style={{ justifyContent: "flex-end", marginTop: "auto" }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      sysStatus?.notifications_silenced ? "" : "btn-primary"
                    }`}
                    disabled={!sysStatus || busyAction !== null}
                    onClick={() =>
                      sysStatus &&
                      void runSystemAction("notif_silence", () =>
                        api.setNotificationsSilenced(!sysStatus.notifications_silenced)
                      )
                    }
                  >
                    {busyAction === "notif_silence" && (
                      <Loader2 size={12} className="spin" />
                    )}
                    <span>
                      {sysStatus?.notifications_silenced
                        ? t("opt_revert_btn")
                        : t("opt_apply_btn")}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Section 3: PC Storage Drives, Memory & Network */}
      {optPrefs.show_per_game_optimizer !== false && (
        <div className="stack-sm" style={{ marginTop: 22 }}>
          <div className="row" style={{ gap: 8 }}>
            <HardDrive size={17} style={{ color: "var(--accent-cyan)" }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>
                {t("opt_sec_storage_ram")}
              </div>
              <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                {t("opt_sec_storage_ram_sub")}
              </div>
            </div>
          </div>

          <div className="opt-tweak-grid">
            {/* GPU Shader & Temp Cache Cleanup */}
            <div
              className={`card opt-tweak-card ${
                totalCacheBytes < 500_000_000 ? "is-good" : ""
              }`}
            >
              <div className="row-between" style={{ gap: 8 }}>
                <div className="row" style={{ gap: 8 }}>
                  <Trash2 size={15} style={{ color: "var(--accent-violet)" }} />
                  <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                    {t("opt_shader_cache")}
                  </span>
                </div>
                <span className="pill pill-custom num">
                  {formatBytes(totalCacheBytes)}
                </span>
              </div>
              <div className="opt-tweak-desc">{t("opt_shader_cache_desc")}</div>
              <div className="row" style={{ justifyContent: "flex-end", marginTop: "auto" }}>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={busyAction !== null || totalCacheBytes === 0}
                  onClick={() => void handleCleanCacheTarget("all")}
                >
                  {busyAction === "clean_all" ? (
                    <Loader2 size={12} className="spin" />
                  ) : (
                    <Trash2 size={12} />
                  )}
                  <span>
                    {busyAction === "clean_all"
                      ? t("opt_cleaning")
                      : t("opt_clean_cache_btn", {
                          size: formatBytes(totalCacheBytes),
                        })}
                  </span>
                </button>
              </div>
            </div>

            {/* Live RAM Headroom + DNS Flush */}
            <div className={`card opt-tweak-card ${ramUsedPct < 80 ? "is-good" : ""}`}>
              <div className="row-between" style={{ gap: 8 }}>
                <div className="row" style={{ gap: 8 }}>
                  <MemoryStick size={15} style={{ color: "var(--accent-emerald)" }} />
                  <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                    {t("opt_ram_headroom")}
                  </span>
                </div>
                <span
                  className={`pill num ${
                    ramUsedPct >= 85 ? "badge-caution" : "badge-safe"
                  }`}
                >
                  {ramUsedPct}%
                </span>
              </div>
              <div className="opt-tweak-desc">
                {t("opt_ram_headroom_desc", {
                  avail: formatRamGb(sysStatus?.available_ram_mb ?? 0),
                  total: formatRamGb(sysStatus?.total_ram_mb ?? 0),
                  pct: ramUsedPct,
                })}
              </div>
              <div className="opt-mini-bar-track">
                <div
                  className={`opt-mini-bar-fill ${ramUsedPct >= 85 ? "is-warn" : ""}`}
                  style={{ width: `${Math.min(100, Math.max(0, ramUsedPct))}%` }}
                />
              </div>
              <div className="row" style={{ justifyContent: "flex-end", marginTop: "auto" }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busyAction !== null}
                  onClick={() => void handleFlushDns()}
                >
                  {busyAction === "dns_flush" ? (
                    <Loader2 size={12} className="spin" />
                  ) : (
                    <Wifi size={12} />
                  )}
                  <span>{t("opt_dns_flush_btn")}</span>
                </button>
              </div>
            </div>

            {/* Fixed Local Drives Health Cards */}
            {(sysStatus?.drives ?? []).map((drv) => {
              const isLow = drv.used_percent >= 85;
              return (
                <div
                  key={drv.letter}
                  className={`card opt-tweak-card ${isLow ? "" : "is-good"}`}
                >
                  <div className="row-between" style={{ gap: 8 }}>
                    <div className="row" style={{ gap: 8 }}>
                      <HardDrive
                        size={15}
                        style={{
                          color: isLow ? "var(--accent-amber)" : "var(--accent-cyan)",
                        }}
                      />
                      <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                        {drv.letter}
                      </span>
                    </div>
                    <span
                      className={`pill num ${isLow ? "badge-caution" : "badge-safe"}`}
                    >
                      {drv.used_percent}%
                    </span>
                  </div>
                  <div className="opt-tweak-desc num">
                    {t("opt_drive_free", {
                      free: formatBytes(drv.free_bytes),
                      total: formatBytes(drv.total_bytes),
                    })}
                  </div>
                  <div className="opt-mini-bar-track">
                    <div
                      className={`opt-mini-bar-fill ${isLow ? "is-warn" : ""}`}
                      style={{ width: `${drv.used_percent}%` }}
                    />
                  </div>
                  <div
                    className="row"
                    style={{
                      gap: 5,
                      fontSize: 11.5,
                      color: isLow ? "var(--accent-amber)" : "var(--text-muted)",
                      marginTop: "auto",
                    }}
                  >
                    {isLow && <AlertTriangle size={12} />}
                    <span>
                      {isLow ? t("opt_drive_low_warn") : t("opt_drive_healthy")}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Full Customizability (Level 3) Pro / Enthusiast PC Suite OR Unlock Callout */}
      {isExpert ? (
        <div className="card opt-expert-panel stack-md" style={{ marginTop: 22 }}>
          <div className="row-between" style={{ gap: 10, flexWrap: "wrap" }}>
            <div className="row" style={{ gap: 9 }}>
              <Wrench size={18} style={{ color: "var(--accent-violet)" }} />
              <div>
                <div className="row" style={{ gap: 8 }}>
                  <span style={{ fontWeight: 800, fontSize: 15 }}>
                    {t("opt_expert_title")}
                  </span>
                  <span className="pill pill-curated" style={{ fontSize: 10.5 }}>
                    {t("opt_expert_badge")}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                  {t("opt_expert_sub")}
                </div>
              </div>
            </div>
          </div>

          {/* Direct Windows Power Scheme Selector + Ultimate Performance Unlock */}
          <div className="opt-expert-row">
            <div style={{ flex: 1, minWidth: 220 }}>
              <label className="form-label">{t("opt_power_select_label")}</label>
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <select
                  className="form-select"
                  style={{ flex: 1, minWidth: 200 }}
                  value={sysStatus?.active_power_plan_guid ?? ""}
                  disabled={!sysStatus || busyAction !== null}
                  onChange={(e) => {
                    const guid = e.target.value;
                    if (!guid) return;
                    void runSystemAction("power_guid", () =>
                      api.activatePowerPlanGuid(guid)
                    );
                  }}
                >
                  {(sysStatus?.power_plans ?? []).map((pl) => (
                    <option key={pl.guid} value={pl.guid}>
                      {pl.name}
                    </option>
                  ))}
                </select>
                {sysStatus && !sysStatus.has_ultimate_perf_plan && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void runSystemAction("ultimate_power", () =>
                        api.unlockUltimatePerformancePlan()
                      )
                    }
                  >
                    {busyAction === "ultimate_power" ? (
                      <Loader2 size={12} className="spin" />
                    ) : (
                      <Flame size={12} />
                    )}
                    <span>{t("opt_unlock_ultimate_btn")}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Per-Vendor Shader & Temp Cache Breakdown */}
          {optPrefs.show_vendor_caches !== false &&
            sysStatus &&
            sysStatus.cache_breakdown.length > 0 && (
              <div>
                <label className="form-label">{t("opt_cache_breakdown_title")}</label>
                <div className="opt-cache-grid">
                  {sysStatus.cache_breakdown.map((item) => {
                    const target = item.id as "d3d" | "nvidia" | "amd" | "temp";
                    const busy = busyAction === `clean_${target}`;
                    return (
                      <div key={item.id} className="opt-cache-tile">
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                            {item.label}
                          </div>
                          <div
                            className="num"
                            style={{ fontSize: 11.5, color: "var(--text-muted)" }}
                          >
                            {formatBytes(item.bytes)}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busyAction !== null || item.bytes === 0}
                          onClick={() => void handleCleanCacheTarget(target)}
                        >
                          {busy ? (
                            <Loader2 size={11} className="spin" />
                          ) : (
                            <Trash2 size={11} />
                          )}
                          <span>{t("opt_clean_one_btn")}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

          {/* Windows Pro Shortcuts Bar */}
          <div>
            <label className="form-label">{t("opt_win_tools_title")}</label>
            <div className="row" style={{ gap: 7, flexWrap: "wrap" }}>
              {(
                [
                  ["graphics", "opt_tool_graphics"],
                  ["gamemode", "opt_tool_gamemode"],
                  ["display", "opt_tool_display"],
                  ["startup", "opt_tool_startup"],
                  ["power", "opt_tool_power"],
                  ["storage", "opt_tool_storage"],
                  ["sound", "opt_tool_sound"],
                ] as const
              ).map(([toolId, labelKey]) => (
                <button
                  key={toolId}
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void api.openWindowsTool(toolId).catch(() => {})}
                >
                  <span>{t(labelKey)}</span>
                  <ExternalLink size={11} />
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="card opt-expert-teaser" style={{ marginTop: 20 }}>
          <div className="row-between" style={{ gap: 12, flexWrap: "wrap" }}>
            <div className="row" style={{ gap: 10, flex: 1, minWidth: 240 }}>
              <Wrench size={17} style={{ color: "var(--accent-violet)", flexShrink: 0 }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                  {t("opt_expert_locked_title")}
                </div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
                  {t("opt_expert_locked_desc")}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => void onSwitchToFullCustomizability()}
            >
              <Wrench size={12} />
              <span>{t("opt_unlock_expert_btn")}</span>
            </button>
          </div>
        </div>
      )}

      {/* Subtle Pointer to Per-Game Optimize Tab inside Game Library */}
      <div className="card opt-library-pointer" style={{ marginTop: 18 }}>
        <div className="row-between" style={{ gap: 12, flexWrap: "wrap" }}>
          <div className="row" style={{ gap: 9, flex: 1, minWidth: 220 }}>
            <Gamepad2 size={16} style={{ color: "var(--theme-secondary)", flexShrink: 0 }} />
            <span style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
              {t("opt_per_game_tip")}
            </span>
          </div>
          <button type="button" className="btn btn-sm" onClick={onOpenLibrary}>
            <span>{t("nav_games")}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
