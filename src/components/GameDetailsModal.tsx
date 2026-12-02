import {
  Check,
  FolderOpen,
  FolderPlus,
  Gauge,
  ImagePlus,
  Loader2,
  Pencil,
  Play,
  RotateCcw,
  Tag,
  Terminal,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../api";
import type {
  GameDetailsOverride,
  GameInfo,
  GameOptimizationState,
  UsageLevel,
} from "../types";
import { useI18n } from "../utils/i18n";
import { GameFrame3D } from "./GameFrame3D";
import {
  PLATFORM_OPTIONS,
  type PlatformId,
  PlatformSvg,
  resolveGamePlatform,
} from "./PlatformIcons";

export interface ManualGamePayload {
  folderPath: string;
  displayName: string;
  platform: Exclude<PlatformId, "custom"> | null;
  notes: string;
  steamAppId: string;
  launchExe?: string;
  launchArgs?: string;
}

export interface EditGameDetailsPayload {
  displayName: string;
  platform: PlatformId | null;
  notes: string;
  steamAppId: string;
  launchExe: string;
  launchArgs: string;
  highPriorityLaunch: boolean;
  priorityClass?: "normal" | "above_normal" | "high";
  cpuAffinity?: string;
  envVars?: string;
  highPerfGpu?: boolean;
  disableFullscreenOpt?: boolean;
  highDpiOverride?: boolean;
  effectiveExeForOpt?: string | null;
  newFolderPath?: string;
}

interface GameDetailsModalProps {
  mode: "add" | "edit";
  usageLevel?: UsageLevel;
  game?: GameInfo;
  originalGame?: GameInfo;
  localArtwork?: string | null;
  override?: GameDetailsOverride;
  platformOverride?: string;
  customPlatformIcon?: string | null;
  onClose: () => void;
  onAddManualGame?: (payload: ManualGamePayload) => Promise<void>;
  onSaveEdit?: (payload: EditGameDetailsPayload) => Promise<void>;
  onResetDefaults?: () => Promise<void>;
  onOpenCoverEditor?: () => void;
  onLaunchGame?: () => Promise<void>;
  onUploadCustomIcon?: () => Promise<void>;
  onResetPlatformIcon?: () => void;
  onRevealPath?: (path: string) => void;
}

function basenameOfPath(rawPath: string): string {
  const cleaned = rawPath.replace(/[\\/]+$/, "");
  const parts = cleaned.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? "";
}

export function GameDetailsModal({
  mode,
  usageLevel = 2,
  game,
  originalGame,
  localArtwork,
  override,
  platformOverride,
  customPlatformIcon,
  onClose,
  onAddManualGame,
  onSaveEdit,
  onResetDefaults,
  onOpenCoverEditor,
  onLaunchGame,
  onUploadCustomIcon,
  onResetPlatformIcon,
  onRevealPath,
}: GameDetailsModalProps) {
  const { t } = useI18n();
  const detectedName = originalGame?.name ?? game?.name ?? "";
  const detectedAppId = originalGame?.steam_app_id ?? game?.steam_app_id ?? "";
  const detectedPlatform = useMemo<PlatformId>(() => {
    if (!game) return "pc";
    return resolveGamePlatform(game, {});
  }, [game]);

  const [folderPath, setFolderPath] = useState<string>(game?.install_path ?? "");
  const [displayName, setDisplayName] = useState<string>(
    mode === "edit" ? (override?.display_name?.trim() || game?.name || "") : ""
  );
  const [autoFilledName, setAutoFilledName] = useState<string>("");
  const [platform, setPlatform] = useState<PlatformId>(() => {
    if (mode === "edit" && game) {
      return resolveGamePlatform(
        game,
        platformOverride ? { [game.id]: platformOverride } : {}
      );
    }
    return "pc";
  });
  const [notes, setNotes] = useState<string>(override?.notes ?? "");
  const [steamAppId, setSteamAppId] = useState<string>(
    mode === "edit"
      ? (override?.steam_app_id?.trim() || detectedAppId || "")
      : ""
  );
  const [launchExe, setLaunchExe] = useState<string>(override?.launch_exe ?? "");
  const [launchArgs, setLaunchArgs] = useState<string>(override?.launch_args ?? "");
  const isExpert = usageLevel >= 3;
  const [highPriorityLaunch, setHighPriorityLaunch] = useState<boolean>(
    Boolean(override?.high_priority_launch)
  );
  const [priorityClass, setPriorityClass] = useState<"normal" | "above_normal" | "high">(
    override?.priority_class ?? (override?.high_priority_launch ? "above_normal" : "normal")
  );
  const [cpuAffinity, setCpuAffinity] = useState<string>(override?.cpu_affinity ?? "all");
  const [envVars, setEnvVars] = useState<string>(override?.env_vars ?? "");
  const [optState, setOptState] = useState<GameOptimizationState | null>(null);
  const [highPerfGpu, setHighPerfGpu] = useState<boolean>(false);
  const [disableFso, setDisableFso] = useState<boolean>(false);
  const [highDpiOverride, setHighDpiOverride] = useState<boolean>(false);
  const [optTouched, setOptTouched] = useState<boolean>(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== "edit" || !game) return;
    let alive = true;
    void api
      .inspectGameOptimization(game)
      .then((st) => {
        if (!alive) return;
        setOptState(st);
        setHighPerfGpu(st.high_perf_gpu);
        setDisableFso(st.disable_fullscreen_opt);
        setHighDpiOverride(st.high_dpi_override);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [game, mode]);

  useEffect(() => {
    if (mode === "edit" && game && platformOverride) {
      setPlatform(resolveGamePlatform(game, { [game.id]: platformOverride }));
    }
  }, [game, mode, platformOverride]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  const handleBrowseFolder = async () => {
    try {
      const picked = await api.pickFolder(t("browse_game_folder"));
      if (!picked) return;
      setFolderPath(picked);
      setErrorMsg(null);
      if (mode === "add") {
        const base = basenameOfPath(picked);
        if (!displayName.trim() || displayName.trim() === autoFilledName) {
          setDisplayName(base);
          setAutoFilledName(base);
        }
      }
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const handlePickExe = async () => {
    try {
      const picked = await api.pickExecutableFile(t("field_launch_exe"));
      if (picked) setLaunchExe(picked);
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const toggleLaunchArgChip = (flag: string) => {
    const parts = launchArgs.trim() ? launchArgs.trim().split(/\s+/) : [];
    const exists = parts.some((p) => p.toLowerCase() === flag.toLowerCase());
    if (exists) {
      setLaunchArgs(
        parts.filter((p) => p.toLowerCase() !== flag.toLowerCase()).join(" ")
      );
    } else {
      setLaunchArgs([...parts, flag].join(" "));
    }
  };

  const effectiveExeForOpt =
    launchExe.trim() || optState?.effective_exe || optState?.detected_exe || null;

  const hasAnyOverride =
    mode === "edit" &&
    Boolean(
      (override?.display_name && override.display_name.trim()) ||
        (override?.notes && override.notes.trim()) ||
        (override?.steam_app_id && override.steam_app_id.trim()) ||
        (override?.launch_exe && override.launch_exe.trim()) ||
        (override?.launch_args && override.launch_args.trim()) ||
        override?.high_priority_launch ||
        (override?.priority_class && override.priority_class !== "normal") ||
        (override?.cpu_affinity && override.cpu_affinity !== "all") ||
        (override?.env_vars && override.env_vars.trim()) ||
        platformOverride
    );

  const canSubmit =
    mode === "add"
      ? Boolean(folderPath.trim()) && !saving
      : Boolean(displayName.trim() || detectedName) && !saving;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      if (mode === "add" && onAddManualGame) {
        const chosenName = displayName.trim() || basenameOfPath(folderPath.trim());
        await onAddManualGame({
          folderPath: folderPath.trim(),
          displayName: chosenName,
          platform: platform === "custom" ? "pc" : platform,
          notes: notes.trim(),
          steamAppId: steamAppId.replace(/[^0-9]/g, "").trim(),
          launchExe: launchExe.trim() || undefined,
          launchArgs: launchArgs.trim() || undefined,
        });
        onClose();
      } else if (mode === "edit" && onSaveEdit && game) {
        await onSaveEdit({
          displayName: displayName.trim(),
          platform: platform === detectedPlatform && !platformOverride ? null : platform,
          notes: notes.trim(),
          steamAppId: steamAppId.replace(/[^0-9]/g, "").trim(),
          launchExe: launchExe.trim(),
          launchArgs: launchArgs.trim(),
          highPriorityLaunch: isExpert ? priorityClass !== "normal" : highPriorityLaunch,
          ...(isExpert
            ? {
                priorityClass,
                cpuAffinity: cpuAffinity.trim() || "all",
                envVars: envVars.trim(),
              }
            : {}),
          ...(optTouched
            ? {
                highPerfGpu,
                disableFullscreenOpt: disableFso,
                highDpiOverride,
                effectiveExeForOpt,
              }
            : {}),
          newFolderPath:
            game.source === "custom" &&
            folderPath.trim() &&
            folderPath.trim().toLowerCase() !== game.install_path.toLowerCase()
              ? folderPath.trim()
              : undefined,
        });
        onClose();
      }
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="modal-backdrop"
      onClick={() => !saving && onClose()}
      onContextMenu={(e) => e.stopPropagation()}
    >
      <form
        className="modal-card game-details-modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => void handleSubmit(e)}
      >
        {/* Header */}
        <div className="row-between" style={{ gap: 12, alignItems: "flex-start" }}>
          <div className="row" style={{ gap: 11, minWidth: 0 }}>
            <div className="game-details-header-ico">
              {mode === "add" ? <FolderPlus size={18} /> : <Pencil size={17} />}
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="modal-title" style={{ margin: 0 }}>
                {mode === "add" ? t("add_manual_title") : t("edit_game_title")}
              </div>
              <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}>
                {mode === "add" ? t("add_manual_sub") : t("edit_game_sub")}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            disabled={saving}
            aria-label={t("close")}
          >
            <X size={16} />
          </button>
        </div>

        {/* Edit Mode Live Summary Strip with Cover Thumbnail & Quick Cover Editor Jump */}
        {mode === "edit" && game && (
          <div className="game-details-preview-bar">
            <GameFrame3D game={game} localArtwork={localArtwork} variant="thumb" />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 700,
                  fontSize: 14,
                  color: "var(--text-primary)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {displayName.trim() || detectedName}
              </div>
              <div
                className="mono"
                style={{
                  fontSize: 11,
                  color: "var(--text-muted)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  marginTop: 2,
                }}
                title={game.install_path}
              >
                {game.install_path}
              </div>
            </div>
            <div className="row" style={{ gap: 6, flexShrink: 0 }}>
              {onLaunchGame && (
                <button
                  type="button"
                  className="btn btn-play btn-sm"
                  onClick={() => void onLaunchGame()}
                >
                  <Play size={12} fill="currentColor" />
                  <span>{t("play_game")}</span>
                </button>
              )}
              {onOpenCoverEditor && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    onClose();
                    onOpenCoverEditor();
                  }}
                >
                  <ImagePlus size={13} />
                  <span>{t("edit_cover")}</span>
                </button>
              )}
              {onRevealPath && (
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-sm"
                  title={t("open_folder")}
                  onClick={() => onRevealPath(game.install_path)}
                >
                  <FolderOpen size={14} />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Folder Picker (Required for Add Mode; Editable for Custom Games in Edit Mode) */}
        {(mode === "add" || game?.source === "custom") && (
          <div>
            <label className="form-label">{t("field_game_folder")}</label>
            <div className="row" style={{ gap: 8 }}>
              <input
                type="text"
                className="form-input mono"
                style={{ flex: 1, fontSize: 12 }}
                placeholder={t("field_game_folder_ph")}
                value={folderPath}
                onChange={(e) => {
                  setFolderPath(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void handleBrowseFolder()}
              >
                <FolderOpen size={13} />
                <span>{t("browse_btn")}</span>
              </button>
            </div>
          </div>
        )}

        {/* Display Name */}
        <div>
          <div className="row-between" style={{ marginBottom: 5 }}>
            <label className="form-label" style={{ margin: 0 }}>
              {t("field_display_name")}
            </label>
            {mode === "edit" &&
              detectedName &&
              displayName.trim() !== detectedName && (
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {t("detected_name_hint", { name: detectedName })}
                </span>
              )}
          </div>
          <input
            type="text"
            className="form-input"
            placeholder={detectedName || t("field_display_name_ph")}
            value={displayName}
            maxLength={120}
            autoFocus={mode === "edit"}
            onChange={(e) => setDisplayName(e.target.value)}
          />
        </div>

        {/* Platform / Launcher Picker */}
        <div>
          <div className="row-between" style={{ marginBottom: 6 }}>
            <label className="form-label" style={{ margin: 0 }}>
              {t("field_platform")}
            </label>
            {mode === "edit" && onUploadCustomIcon && (
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: "3px 8px", fontSize: 11 }}
                  onClick={() => void onUploadCustomIcon()}
                >
                  <Upload size={11} />
                  <span>{t("ctx_upload_icon")}</span>
                </button>
                {platform === "custom" && customPlatformIcon && onResetPlatformIcon && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ padding: "3px 8px", fontSize: 11 }}
                    onClick={() => {
                      onResetPlatformIcon();
                      setPlatform(detectedPlatform);
                    }}
                  >
                    <RotateCcw size={11} />
                    <span>{t("reset")}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="game-details-plat-grid">
            {PLATFORM_OPTIONS.map((p) => {
              const active = platform === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`tile-ctx-plat-btn ${active ? "active" : ""}`}
                  title={p.label}
                  onClick={() => setPlatform(p.id)}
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
        </div>

        {/* Optional Notes / Tag + Steam AppID side by side */}
        <div className="row" style={{ gap: 10, alignItems: "flex-start" }}>
          <div style={{ flex: 1.4 }}>
            <label className="form-label" style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <Tag size={11} />
              <span>{t("field_notes")}</span>
            </label>
            <input
              type="text"
              className="form-input"
              placeholder={t("field_notes_ph")}
              value={notes}
              maxLength={100}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div style={{ flex: 1 }}>
            <label className="form-label">{t("field_steam_appid")}</label>
            <input
              type="text"
              className="form-input mono"
              placeholder={detectedAppId || "e.g., 1091500"}
              value={steamAppId}
              maxLength={16}
              onChange={(e) => setSteamAppId(e.target.value.replace(/[^0-9]/g, ""))}
            />
          </div>
        </div>

        <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: -8 }}>
          {t("field_steam_appid_hint")}
        </div>

        {/* Launch & Performance Section */}
        <div className="game-details-opt-section">
          <div className="row-between" style={{ gap: 8 }}>
            <span
              className="row"
              style={{ gap: 6, fontWeight: 700, fontSize: 12.5, color: "var(--text-primary)" }}
            >
              <Gauge size={14} style={{ color: "var(--theme-secondary)" }} />
              <span>{t("section_launch_opt")}</span>
            </span>
            {optState?.engine_hint && (
              <span className="pill pill-custom" style={{ fontSize: 10.5 }}>
                {optState.engine_hint}
              </span>
            )}
          </div>

          <div>
            <div className="row-between" style={{ marginBottom: 4 }}>
              <label className="form-label" style={{ margin: 0 }}>
                {t("field_launch_exe")}
              </label>
              {optState?.detected_exe && !launchExe.trim() && (
                <span
                  className="mono"
                  style={{ fontSize: 10.5, color: "var(--text-muted)" }}
                  title={optState.detected_exe}
                >
                  {t("auto_detected_exe_hint", {
                    exe: basenameOfPath(optState.detected_exe),
                  })}
                </span>
              )}
            </div>
            <div className="row" style={{ gap: 8 }}>
              <input
                type="text"
                className="form-input mono"
                style={{ flex: 1, fontSize: 12 }}
                placeholder={t("field_launch_exe_ph")}
                value={launchExe}
                onChange={(e) => setLaunchExe(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void handlePickExe()}
              >
                <span>{t("pick_exe_btn")}</span>
              </button>
            </div>
          </div>

          <div>
            <label
              className="form-label"
              style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
            >
              <Terminal size={11} />
              <span>{t("field_launch_args")}</span>
            </label>
            <input
              type="text"
              className="form-input mono"
              style={{ fontSize: 12 }}
              placeholder={t("field_launch_args_ph")}
              value={launchArgs}
              onChange={(e) => setLaunchArgs(e.target.value)}
            />
            <div className="row" style={{ gap: 5, flexWrap: "wrap", marginTop: 6 }}>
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
                      onClick={() => toggleLaunchArgChip(flag)}
                    >
                      {flag}
                    </button>
                  );
                }
              )}
            </div>
          </div>

          {mode === "edit" && (
            <div className="stack-sm" style={{ marginTop: 2 }}>
              <label
                className={`stub-toggle ${!effectiveExeForOpt ? "is-disabled" : ""}`}
                title={
                  effectiveExeForOpt
                    ? t("opt_high_perf_gpu_desc")
                    : t("opt_needs_exe_hint")
                }
              >
                <input
                  type="checkbox"
                  className="checkbox"
                  disabled={!effectiveExeForOpt}
                  checked={highPerfGpu}
                  onChange={(e) => {
                    setOptTouched(true);
                    setHighPerfGpu(e.target.checked);
                  }}
                />
                <span>
                  <strong style={{ color: "var(--text-primary)" }}>
                    {t("opt_high_perf_gpu")}
                  </strong>{" "}
                  — <span style={{ opacity: 0.78 }}>{t("opt_high_perf_gpu_desc")}</span>
                </span>
              </label>

              <label
                className={`stub-toggle ${!effectiveExeForOpt ? "is-disabled" : ""}`}
                title={
                  effectiveExeForOpt
                    ? t("opt_disable_fso_desc")
                    : t("opt_needs_exe_hint")
                }
              >
                <input
                  type="checkbox"
                  className="checkbox"
                  disabled={!effectiveExeForOpt}
                  checked={disableFso}
                  onChange={(e) => {
                    setOptTouched(true);
                    setDisableFso(e.target.checked);
                  }}
                />
                <span>
                  <strong style={{ color: "var(--text-primary)" }}>
                    {t("opt_disable_fso")}
                  </strong>{" "}
                  — <span style={{ opacity: 0.78 }}>{t("opt_disable_fso_desc")}</span>
                </span>
              </label>

              {!isExpert ? (
                <label className="stub-toggle" title={t("opt_high_priority_desc")}>
                  <input
                    type="checkbox"
                    className="checkbox"
                    checked={highPriorityLaunch}
                    onChange={(e) => setHighPriorityLaunch(e.target.checked)}
                  />
                  <span>
                    <strong style={{ color: "var(--text-primary)" }}>
                      {t("opt_high_priority")}
                    </strong>{" "}
                    — <span style={{ opacity: 0.78 }}>{t("opt_high_priority_desc")}</span>
                  </span>
                </label>
              ) : (
                <>
                  <label
                    className={`stub-toggle ${!effectiveExeForOpt ? "is-disabled" : ""}`}
                    title={
                      effectiveExeForOpt ? t("opt_high_dpi_desc") : t("opt_needs_exe_hint")
                    }
                  >
                    <input
                      type="checkbox"
                      className="checkbox"
                      disabled={!effectiveExeForOpt}
                      checked={highDpiOverride}
                      onChange={(e) => {
                        setOptTouched(true);
                        setHighDpiOverride(e.target.checked);
                      }}
                    />
                    <span>
                      <strong style={{ color: "var(--text-primary)" }}>
                        {t("opt_high_dpi_label")}
                      </strong>{" "}
                      — <span style={{ opacity: 0.78 }}>{t("opt_high_dpi_desc")}</span>
                    </span>
                  </label>

                  <div className="row" style={{ gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                    <div style={{ flex: 1, minWidth: 150 }}>
                      <label className="form-label">{t("opt_priority_label")}</label>
                      <select
                        className="form-select"
                        value={priorityClass}
                        onChange={(e) =>
                          setPriorityClass(
                            e.target.value as "normal" | "above_normal" | "high"
                          )
                        }
                      >
                        <option value="normal">{t("opt_prio_normal")}</option>
                        <option value="above_normal">{t("opt_prio_above")}</option>
                        <option value="high">{t("opt_prio_high")}</option>
                      </select>
                    </div>
                    <div style={{ flex: 1, minWidth: 160 }}>
                      <label className="form-label">{t("opt_affinity_label")}</label>
                      <input
                        type="text"
                        className="form-input mono"
                        style={{ fontSize: 12 }}
                        placeholder="all | physical | 0x55"
                        value={cpuAffinity}
                        onChange={(e) => setCpuAffinity(e.target.value)}
                      />
                    </div>
                  </div>

                  <div style={{ marginTop: 4 }}>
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
                </>
              )}
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="banner banner-rose" style={{ fontSize: 12.5 }}>
            {errorMsg}
          </div>
        )}

        {/* Footer */}
        <div className="row-between" style={{ marginTop: 4, gap: 10, flexWrap: "wrap" }}>
          <div>
            {hasAnyOverride && onResetDefaults && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await onResetDefaults();
                    onClose();
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                <RotateCcw size={13} />
                <span>{t("reset_game_defaults")}</span>
              </button>
            )}
          </div>

          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn"
              onClick={onClose}
              disabled={saving}
            >
              {t("cancel")}
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!canSubmit}
            >
              {saving ? (
                <Loader2 size={14} className="spin" />
              ) : mode === "add" ? (
                <FolderPlus size={14} />
              ) : (
                <Check size={14} />
              )}
              <span>
                {mode === "add" ? t("add_manual_submit") : t("save_changes")}
              </span>
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body
  );
}
