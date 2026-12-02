import {
  Check,
  Cpu,
  FileCode2,
  FolderOpen,
  Gauge,
  Loader2,
  Monitor,
  RefreshCw,
  Sparkles,
  Terminal,
  Wrench,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import type {
  AppSettings,
  GameInfo,
  GameOptimizationState,
} from "../types";
import { formatDateTime } from "../utils/format";
import { useI18n } from "../utils/i18n";

export interface GameLaunchOptionsPatch {
  launchExe?: string;
  launchArgs?: string;
  priorityClass?: "normal" | "above_normal" | "high";
  cpuAffinity?: string;
  envVars?: string;
}

interface GameOptimizeTabProps {
  game: GameInfo;
  settings: AppSettings;
  onSaveGameLaunchOptions: (game: GameInfo, patch: GameLaunchOptionsPatch) => Promise<void>;
  onSwitchToFullCustomizability: () => Promise<void>;
  onRevealPath: (path: string) => void;
  onNotify: (text: string, isError?: boolean) => void;
}

function basenameOfPath(rawPath: string): string {
  const cleaned = rawPath.replace(/[\\/]+$/, "");
  const parts = cleaned.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? rawPath;
}

export function GameOptimizeTab({
  game,
  settings,
  onSaveGameLaunchOptions,
  onSwitchToFullCustomizability,
  onRevealPath,
  onNotify,
}: GameOptimizeTabProps) {
  const { lang, t } = useI18n();
  const usageLevel = settings.usage_level ?? 2;
  const isExpert = usageLevel >= 3;
  const ov = settings.game_details_overrides?.[game.id];
  const optPrefs = settings.opt_prefs;

  const [optState, setOptState] = useState<GameOptimizationState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [logicalCores, setLogicalCores] = useState<number>(8);

  const [launchExe, setLaunchExe] = useState<string>(ov?.launch_exe ?? "");
  const [launchArgs, setLaunchArgs] = useState<string>(ov?.launch_args ?? "");
  const [priorityClass, setPriorityClass] = useState<"normal" | "above_normal" | "high">(
    ov?.priority_class ?? (ov?.high_priority_launch ? "above_normal" : "normal")
  );
  const [affinityPreset, setAffinityPreset] = useState<"all" | "physical" | "custom">(() => {
    const a = (ov?.cpu_affinity ?? "all").trim().toLowerCase();
    return a === "all" || !a ? "all" : a === "physical" ? "physical" : "custom";
  });
  const [customAffinity, setCustomAffinity] = useState<string>(
    ov?.cpu_affinity &&
      ov.cpu_affinity.toLowerCase() !== "all" &&
      ov.cpu_affinity.toLowerCase() !== "physical"
      ? ov.cpu_affinity
      : "0x55"
  );
  const [envVars, setEnvVars] = useState<string>(ov?.env_vars ?? "");

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const st = await api.inspectGameOptimization(game);
      setOptState(st);
    } catch (err) {
      onNotify(t("toast_opt_failed", { err: String(err) }), true);
    } finally {
      setLoading(false);
    }
  }, [game, onNotify, t]);

  useEffect(() => {
    void loadState();
  }, [loadState, ov?.launch_exe, ov?.launch_args, ov?.priority_class, ov?.high_priority_launch, ov?.cpu_affinity, ov?.env_vars]);

  useEffect(() => {
    setLaunchExe(ov?.launch_exe ?? "");
    setLaunchArgs(ov?.launch_args ?? "");
    setPriorityClass(
      ov?.priority_class ?? (ov?.high_priority_launch ? "above_normal" : "normal")
    );
    const a = (ov?.cpu_affinity ?? "all").trim().toLowerCase();
    setAffinityPreset(a === "all" || !a ? "all" : a === "physical" ? "physical" : "custom");
    if (a && a !== "all" && a !== "physical") {
      setCustomAffinity(ov?.cpu_affinity ?? "0x55");
    }
    setEnvVars(ov?.env_vars ?? "");
  }, [game.id, ov]);

  useEffect(() => {
    if (!isExpert) return;
    let alive = true;
    void api
      .getSystemOptimizationStatus()
      .then((s) => {
        if (alive && s.cpu_logical_cores > 0) setLogicalCores(s.cpu_logical_cores);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isExpert]);

  const effectiveExe = launchExe.trim() || optState?.effective_exe || optState?.detected_exe || null;

  const handlePickExe = async () => {
    try {
      const picked = await api.pickExecutableFile(t("field_launch_exe"));
      if (!picked) return;
      setLaunchExe(picked);
      setBusyKey("exe");
      await onSaveGameLaunchOptions(game, { launchExe: picked });
      await loadState();
      onNotify(t("toast_opt_applied"));
    } catch (err) {
      onNotify(t("toast_opt_failed", { err: String(err) }), true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleSetGpuMode = async (mode: 0 | 1 | 2) => {
    if (!effectiveExe) {
      onNotify(t("opt_needs_exe_hint"), true);
      return;
    }
    setBusyKey("gpu");
    try {
      await api.setGameGpuPreferenceMode(effectiveExe, mode);
      setOptState((prev) =>
        prev ? { ...prev, gpu_preference: mode, high_perf_gpu: mode === 2 } : prev
      );
      onNotify(t("toast_opt_applied"));
    } catch (err) {
      onNotify(t("toast_opt_failed", { err: String(err) }), true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleFso = async () => {
    if (!effectiveExe || !optState) {
      onNotify(t("opt_needs_exe_hint"), true);
      return;
    }
    setBusyKey("fso");
    try {
      const next = !optState.disable_fullscreen_opt;
      await api.setGameFullscreenOpt(effectiveExe, next);
      setOptState((prev) => (prev ? { ...prev, disable_fullscreen_opt: next } : prev));
      onNotify(t("toast_opt_applied"));
    } catch (err) {
      onNotify(t("toast_opt_failed", { err: String(err) }), true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleHighDpi = async () => {
    if (!effectiveExe || !optState) {
      onNotify(t("opt_needs_exe_hint"), true);
      return;
    }
    setBusyKey("dpi");
    try {
      const next = !optState.high_dpi_override;
      await api.setGameHighDpiOverride(effectiveExe, next);
      setOptState((prev) => (prev ? { ...prev, high_dpi_override: next } : prev));
      onNotify(t("toast_opt_applied"));
    } catch (err) {
      onNotify(t("toast_opt_failed", { err: String(err) }), true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleSetPriority = async (nextClass: "normal" | "above_normal" | "high") => {
    setBusyKey("prio");
    try {
      setPriorityClass(nextClass);
      await onSaveGameLaunchOptions(game, { priorityClass: nextClass });
      setOptState((prev) =>
        prev
          ? {
              ...prev,
              priority_class: nextClass,
              high_priority_launch: nextClass !== "normal",
            }
          : prev
      );
      onNotify(t("toast_opt_applied"));
    } catch (err) {
      onNotify(t("toast_opt_failed", { err: String(err) }), true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleQuickOptimize = async () => {
    setBusyKey("quick");
    try {
      const prof = optPrefs?.profile ?? "balanced";
      const wantGpu = optPrefs ? optPrefs.default_high_perf_gpu : prof !== "quality";
      const wantFso = optPrefs ? optPrefs.default_disable_fso : prof === "performance";
      const wantPrio = optPrefs ? optPrefs.default_high_priority : prof === "performance";

      if (effectiveExe) {
        await api.setGameGpuPreferenceMode(effectiveExe, wantGpu ? 2 : 0);
        await api.setGameFullscreenOpt(effectiveExe, wantFso);
      }
      await onSaveGameLaunchOptions(game, {
        priorityClass: wantPrio ? "above_normal" : "normal",
      });
      await loadState();
      onNotify(t("toast_opt_applied"));
    } catch (err) {
      onNotify(t("toast_opt_failed", { err: String(err) }), true);
    } finally {
      setBusyKey(null);
    }
  };

  const toggleArgChip = (flag: string) => {
    const parts = launchArgs.trim() ? launchArgs.trim().split(/\s+/) : [];
    const exists = parts.some((p) => p.toLowerCase() === flag.toLowerCase());
    if (exists) {
      setLaunchArgs(parts.filter((p) => p.toLowerCase() !== flag.toLowerCase()).join(" "));
    } else {
      setLaunchArgs([...parts, flag].join(" "));
    }
  };

  const handleSaveLaunchArgs = async () => {
    setBusyKey("args");
    try {
      await onSaveGameLaunchOptions(game, {
        launchExe: launchExe.trim(),
        launchArgs: launchArgs.trim(),
      });
      onNotify(t("toast_opt_applied"));
    } catch (err) {
      onNotify(t("toast_opt_failed", { err: String(err) }), true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveExpertControls = async () => {
    setBusyKey("expert");
    try {
      const aff =
        affinityPreset === "custom" ? customAffinity.trim() || "all" : affinityPreset;
      await onSaveGameLaunchOptions(game, {
        priorityClass,
        cpuAffinity: aff,
        envVars: envVars.trim(),
      });
      onNotify(t("toast_opt_applied"));
    } catch (err) {
      onNotify(t("toast_opt_failed", { err: String(err) }), true);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="game-opt-tab-scroll view-animate">
      {/* Top Executable + Engine + 1-Click Quick Optimize Bar */}
      <div className="card game-opt-summary-card">
        <div className="row-between" style={{ gap: 12, flexWrap: "wrap" }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <Gauge size={16} style={{ color: "var(--theme-secondary)" }} />
              <span style={{ fontWeight: 700, fontSize: 14 }}>
                {t("game_opt_exe_label")}
              </span>
              {optState?.engine_hint && (
                <span className="pill pill-custom" style={{ fontSize: 10.5 }}>
                  {optState.engine_hint}
                </span>
              )}
              {ov?.last_played_at && (
                <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                  {t("last_played_label", {
                    date: formatDateTime(ov.last_played_at, lang),
                  })}
                </span>
              )}
            </div>
            <div
              className="mono"
              style={{
                fontSize: 11.5,
                color: "var(--text-secondary)",
                marginTop: 4,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
              title={effectiveExe ?? game.install_path}
            >
              {effectiveExe ? basenameOfPath(effectiveExe) : t("opt_needs_exe_hint")}
              {effectiveExe && (
                <span style={{ opacity: 0.55, marginLeft: 8 }}>{effectiveExe}</span>
              )}
            </div>
          </div>

          <div className="row" style={{ gap: 7, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busyKey !== null}
              onClick={() => void handlePickExe()}
            >
              <FolderOpen size={13} />
              <span>{t("pick_exe_btn")}</span>
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busyKey !== null || loading}
              onClick={() => void handleQuickOptimize()}
            >
              {busyKey === "quick" ? (
                <Loader2 size={13} className="spin" />
              ) : (
                <Zap size={13} />
              )}
              <span>{t("game_opt_quick_btn")}</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-icon btn-sm"
              disabled={loading}
              onClick={() => void loadState()}
              title={t("refresh")}
            >
              <RefreshCw size={13} className={loading ? "spin" : ""} />
            </button>
          </div>
        </div>
      </div>

      {/* Core Per-Game Optimization Cards */}
      <div className="opt-tweak-grid">
        {/* 1. High-Performance GPU Routing */}
        <div
          className={`card opt-tweak-card ${
            !effectiveExe ? "is-unsupported" : optState?.high_perf_gpu ? "is-good" : ""
          }`}
        >
          <div className="row-between" style={{ gap: 8 }}>
            <div className="row" style={{ gap: 8 }}>
              <Monitor size={15} style={{ color: "var(--accent-emerald)" }} />
              <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                {t("opt_high_perf_gpu")}
              </span>
            </div>
            <span
              className={`pill ${
                optState?.high_perf_gpu ? "badge-safe" : "badge-manual"
              }`}
            >
              {optState?.gpu_preference === 2
                ? t("opt_configured")
                : optState?.gpu_preference === 1
                  ? t("opt_gpu_power_saving")
                  : t("off")}
            </span>
          </div>
          <div className="opt-tweak-desc">
            {effectiveExe ? t("opt_high_perf_gpu_desc") : t("opt_needs_exe_hint")}
          </div>
          <div className="row" style={{ justifyContent: "flex-end", marginTop: "auto" }}>
            {isExpert ? (
              <select
                className="form-select"
                style={{ fontSize: 12, padding: "5px 8px" }}
                disabled={!effectiveExe || busyKey !== null}
                value={optState?.gpu_preference ?? 0}
                onChange={(e) =>
                  void handleSetGpuMode(Number(e.target.value) as 0 | 1 | 2)
                }
              >
                <option value={0}>{t("opt_gpu_default")}</option>
                <option value={1}>{t("opt_gpu_power_saving")}</option>
                <option value={2}>{t("opt_gpu_high_perf")}</option>
              </select>
            ) : (
              <button
                type="button"
                className={`btn btn-sm ${optState?.high_perf_gpu ? "" : "btn-primary"}`}
                disabled={!effectiveExe || busyKey !== null}
                onClick={() => void handleSetGpuMode(optState?.high_perf_gpu ? 0 : 2)}
              >
                {busyKey === "gpu" && <Loader2 size={12} className="spin" />}
                <span>
                  {optState?.high_perf_gpu ? t("opt_revert_btn") : t("opt_apply_btn")}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* 2. Disable Fullscreen Optimizations (FSO) */}
        <div
          className={`card opt-tweak-card ${
            !effectiveExe
              ? "is-unsupported"
              : optState?.disable_fullscreen_opt
                ? "is-good"
                : ""
          }`}
        >
          <div className="row-between" style={{ gap: 8 }}>
            <div className="row" style={{ gap: 8 }}>
              <Sparkles size={15} style={{ color: "var(--accent-cyan)" }} />
              <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                {t("opt_disable_fso")}
              </span>
            </div>
            <span
              className={`pill ${
                optState?.disable_fullscreen_opt ? "badge-safe" : "badge-manual"
              }`}
            >
              {optState?.disable_fullscreen_opt ? t("opt_configured") : t("off")}
            </span>
          </div>
          <div className="opt-tweak-desc">
            {effectiveExe ? t("opt_disable_fso_desc") : t("opt_needs_exe_hint")}
          </div>
          <div className="row" style={{ justifyContent: "flex-end", marginTop: "auto" }}>
            <button
              type="button"
              className={`btn btn-sm ${
                optState?.disable_fullscreen_opt ? "" : "btn-primary"
              }`}
              disabled={!effectiveExe || busyKey !== null}
              onClick={() => void handleToggleFso()}
            >
              {busyKey === "fso" && <Loader2 size={12} className="spin" />}
              <span>
                {optState?.disable_fullscreen_opt
                  ? t("opt_revert_btn")
                  : t("opt_apply_btn")}
              </span>
            </button>
          </div>
        </div>

        {/* 3. Launch CPU Priority */}
        <div
          className={`card opt-tweak-card ${priorityClass !== "normal" ? "is-good" : ""}`}
        >
          <div className="row-between" style={{ gap: 8 }}>
            <div className="row" style={{ gap: 8 }}>
              <Cpu size={15} style={{ color: "var(--accent-amber)" }} />
              <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                {isExpert ? t("opt_priority_label") : t("opt_high_priority")}
              </span>
            </div>
            <span
              className={`pill ${
                priorityClass !== "normal" ? "badge-safe" : "badge-manual"
              }`}
            >
              {priorityClass === "high"
                ? t("opt_prio_high")
                : priorityClass === "above_normal"
                  ? t("opt_prio_above")
                  : t("opt_prio_normal")}
            </span>
          </div>
          <div className="opt-tweak-desc">{t("opt_high_priority_desc")}</div>
          <div className="row" style={{ justifyContent: "flex-end", marginTop: "auto" }}>
            {isExpert ? (
              <select
                className="form-select"
                style={{ fontSize: 12, padding: "5px 8px" }}
                disabled={busyKey !== null}
                value={priorityClass}
                onChange={(e) =>
                  void handleSetPriority(
                    e.target.value as "normal" | "above_normal" | "high"
                  )
                }
              >
                <option value="normal">{t("opt_prio_normal")}</option>
                <option value="above_normal">{t("opt_prio_above")}</option>
                <option value="high">{t("opt_prio_high")}</option>
              </select>
            ) : (
              <button
                type="button"
                className={`btn btn-sm ${
                  priorityClass !== "normal" ? "" : "btn-primary"
                }`}
                disabled={busyKey !== null}
                onClick={() =>
                  void handleSetPriority(
                    priorityClass !== "normal" ? "normal" : "above_normal"
                  )
                }
              >
                {busyKey === "prio" && <Loader2 size={12} className="spin" />}
                <span>
                  {priorityClass !== "normal"
                    ? t("opt_revert_btn")
                    : t("opt_apply_btn")}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* 4. Override High-DPI Scaling (Expert Mode) */}
        {isExpert && (
          <div
            className={`card opt-tweak-card ${
              !effectiveExe
                ? "is-unsupported"
                : optState?.high_dpi_override
                  ? "is-good"
                  : ""
            }`}
          >
            <div className="row-between" style={{ gap: 8 }}>
              <div className="row" style={{ gap: 8 }}>
                <Wrench size={15} style={{ color: "var(--accent-violet)" }} />
                <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                  {t("opt_high_dpi_label")}
                </span>
              </div>
              <span
                className={`pill ${
                  optState?.high_dpi_override ? "badge-safe" : "badge-manual"
                }`}
              >
                {optState?.high_dpi_override ? t("opt_configured") : t("off")}
              </span>
            </div>
            <div className="opt-tweak-desc">
              {effectiveExe ? t("opt_high_dpi_desc") : t("opt_needs_exe_hint")}
            </div>
            <div className="row" style={{ justifyContent: "flex-end", marginTop: "auto" }}>
              <button
                type="button"
                className={`btn btn-sm ${
                  optState?.high_dpi_override ? "" : "btn-primary"
                }`}
                disabled={!effectiveExe || busyKey !== null}
                onClick={() => void handleToggleHighDpi()}
              >
                {busyKey === "dpi" && <Loader2 size={12} className="spin" />}
                <span>
                  {optState?.high_dpi_override
                    ? t("opt_revert_btn")
                    : t("opt_apply_btn")}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Launch Arguments & Engine-Aware Presets */}
      <div className="card stack-sm">
        <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
          <span
            className="row"
            style={{ gap: 7, fontWeight: 700, fontSize: 13.5 }}
          >
            <Terminal size={14} style={{ color: "var(--theme-secondary)" }} />
            <span>{t("field_launch_args")}</span>
          </span>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busyKey !== null}
            onClick={() => void handleSaveLaunchArgs()}
          >
            {busyKey === "args" ? (
              <Loader2 size={12} className="spin" />
            ) : (
              <Check size={12} />
            )}
            <span>{t("game_opt_save_args")}</span>
          </button>
        </div>

        <input
          type="text"
          className="form-input mono"
          style={{ fontSize: 12 }}
          placeholder={t("field_launch_args_ph")}
          value={launchArgs}
          onChange={(e) => setLaunchArgs(e.target.value)}
        />

        <div className="row" style={{ gap: 5, flexWrap: "wrap" }}>
          {(optState?.recommended_args ?? ["-novid", "-dx12", "-dx11", "-windowed"]).map(
            (flag) => {
              const active = launchArgs
                .trim()
                .split(/\s+/)
                .some((p) => p.toLowerCase() === flag.toLowerCase());
              return (
                <button
                  key={flag}
                  type="button"
                  className={`sgdb-filter-pill mono ${active ? "active" : ""}`}
                  onClick={() => toggleArgChip(flag)}
                >
                  {flag}
                </button>
              );
            }
          )}
        </div>
      </div>

      {/* Full Customizability (Level 3) Expert Controls OR Unlock Invite */}
      {isExpert ? (
        <div className="card opt-expert-panel stack-md">
          <div className="row-between" style={{ gap: 8, flexWrap: "wrap" }}>
            <div className="row" style={{ gap: 8 }}>
              <Wrench size={15} style={{ color: "var(--accent-violet)" }} />
              <span style={{ fontWeight: 700, fontSize: 14 }}>
                {t("opt_expert_title")}
              </span>
              <span className="pill pill-curated" style={{ fontSize: 10.5 }}>
                {t("opt_expert_badge")}
              </span>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busyKey !== null}
              onClick={() => void handleSaveExpertControls()}
            >
              {busyKey === "expert" ? (
                <Loader2 size={12} className="spin" />
              ) : (
                <Check size={12} />
              )}
              <span>{t("opt_save_expert_btn")}</span>
            </button>
          </div>

          <div className="opt-expert-fields-grid">
            {/* CPU Core Affinity */}
            <div>
              <label className="form-label">{t("opt_affinity_label")}</label>
              <div className="row" style={{ gap: 6 }}>
                <select
                  className="form-select"
                  style={{ flex: 1 }}
                  value={affinityPreset}
                  onChange={(e) =>
                    setAffinityPreset(e.target.value as "all" | "physical" | "custom")
                  }
                >
                  <option value="all">
                    {t("opt_affinity_all", { n: logicalCores })}
                  </option>
                  <option value="physical">{t("opt_affinity_physical")}</option>
                  <option value="custom">{t("opt_affinity_custom_ph")}</option>
                </select>
                {affinityPreset === "custom" && (
                  <input
                    type="text"
                    className="form-input mono"
                    style={{ width: 96, fontSize: 12 }}
                    placeholder={t("opt_affinity_custom_ph")}
                    value={customAffinity}
                    onChange={(e) => setCustomAffinity(e.target.value)}
                  />
                )}
              </div>
            </div>

            {/* Custom Environment Variables */}
            <div>
              <label className="form-label">{t("opt_env_vars_label")}</label>
              <input
                type="text"
                className="form-input mono"
                style={{ fontSize: 12 }}
                placeholder={t("opt_env_vars_ph")}
                value={envVars}
                onChange={(e) => setEnvVars(e.target.value)}
              />
            </div>
          </div>

          {/* Detected Game Config Files (.ini / .cfg) */}
          {optPrefs?.show_config_finder !== false && (
            <div>
              <label className="form-label">{t("opt_config_files_label")}</label>
              {optState && optState.config_files.length > 0 ? (
                <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                  {optState.config_files.map((cf) => (
                    <button
                      key={cf.path}
                      type="button"
                      className="opt-cfg-pill mono"
                      title={cf.path}
                      onClick={() => onRevealPath(cf.path)}
                    >
                      <FileCode2 size={12} />
                      <span>{cf.name}</span>
                      <span style={{ opacity: 0.6 }}>({cf.source})</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                  {t("opt_no_config_files")}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="card opt-expert-teaser">
          <div className="row-between" style={{ gap: 12, flexWrap: "wrap" }}>
            <div className="row" style={{ gap: 10, flex: 1, minWidth: 220 }}>
              <Wrench size={16} style={{ color: "var(--accent-violet)", flexShrink: 0 }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 13 }}>
                  {t("opt_expert_locked_title")}
                </div>
                <div style={{ fontSize: 11.8, color: "var(--text-secondary)", marginTop: 2 }}>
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
    </div>
  );
}
