import {
  AlertTriangle,
  ArchiveRestore,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import type { QuarantineBatch } from "../types";
import { formatBytes, formatDateTime } from "../utils/format";
import { useI18n } from "../utils/i18n";
import { InfoTooltip } from "./InfoTooltip";

interface QuarantineViewProps {
  batches: QuarantineBatch[];
  quarantineDir: string;
  busyBatchId: string | null;
  onRestoreBatch: (batchId: string) => Promise<void>;
  onRestoreFile: (batchId: string, relativePath: string) => Promise<void>;
  onPurgeBatch: (batchId: string) => Promise<void>;
  onPurgeAllBatches: () => Promise<void>;
  onOpenQuarantineDir: () => void;
}

export function QuarantineView({
  batches,
  quarantineDir,
  busyBatchId,
  onRestoreBatch,
  onRestoreFile,
  onPurgeBatch,
  onPurgeAllBatches,
  onOpenQuarantineDir,
}: QuarantineViewProps) {
  const { lang, t } = useI18n();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [confirmPurgeId, setConfirmPurgeId] = useState<string | null>(null);
  const [confirmPurgeAll, setConfirmPurgeAll] = useState(false);
  const isPurgingAll = busyBatchId === "__ALL__";

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const totalQuarantineBytes = batches.reduce(
    (sum, b) =>
      sum +
      b.entries
        .filter((e) => !e.restored)
        .reduce((acc, e) => acc + e.size_bytes, 0),
    0
  );

  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <div className="page-title">{t("quarantine_title")}</div>
          <div className="page-subtitle">
            <strong style={{ color: "var(--accent-amber)" }} className="num">
              {formatBytes(totalQuarantineBytes)}
            </strong>{" "}
            · {batches.length}
          </div>
        </div>

        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          {batches.length > 0 && (
            <button
              type="button"
              className="btn btn-danger"
              disabled={busyBatchId !== null}
              onClick={() => setConfirmPurgeAll(true)}
            >
              {isPurgingAll ? (
                <Loader2 size={14} className="spin" />
              ) : (
                <Trash2 size={14} />
              )}
              <span>
                {isPurgingAll ? t("quar_purging_all") : t("quar_purge_all_btn")}
              </span>
            </button>
          )}
          <button className="btn" onClick={onOpenQuarantineDir}>
            <FolderOpen size={14} />
            <span>{t("open_quarantine_folder")}</span>
          </button>
        </div>
      </div>

      <div className="banner banner-emerald" style={{ marginBottom: 18 }}>
        <ShieldCheck size={17} style={{ flexShrink: 0, marginTop: 1 }} />
        <div>
          <strong>{t("quar_workflow_title")}</strong> {t("quar_workflow_body")}
          <div className="mono" style={{ marginTop: 4, fontSize: 11.5, opacity: 0.8 }}>
            {t("quar_backup_loc", { dir: quarantineDir })}
          </div>
        </div>
      </div>

      {batches.length === 0 ? (
        <div className="card">
          <div className="empty-state" style={{ padding: "36px 20px" }}>
            <div className="empty-icon">
              <ArchiveRestore size={24} />
            </div>
            <div style={{ fontWeight: 700, color: "var(--text-primary)", fontSize: 16 }}>
              {t("quarantine_empty_title")}
            </div>
            <div style={{ maxWidth: 420 }}>
              {t("quarantine_empty_desc")}
            </div>
          </div>
        </div>
      ) : (
        <div className="stack-md">
          {batches.map((batch) => {
            const isOpen = expanded.has(batch.batch_id);
            const activeEntries = batch.entries.filter((e) => !e.restored);
            const activeBytes = activeEntries.reduce(
              (acc, e) => acc + e.size_bytes,
              0
            );
            const isBusy = busyBatchId === batch.batch_id || isPurgingAll;

            return (
              <div key={batch.batch_id} className="card">
                <div className="row-between" style={{ flexWrap: "wrap" }}>
                  <div
                    className="row"
                    style={{ cursor: "pointer", flex: 1 }}
                    onClick={() => toggleExpand(batch.batch_id)}
                  >
                    {isOpen ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 15 }}>
                        {batch.game_name}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {t("quar_trimmed_meta", {
                          date: formatDateTime(batch.created_at, lang),
                          files:
                            activeEntries.length === 1
                              ? t("file_one")
                              : t("files_count", { n: activeEntries.length }),
                        })}{" "}
                        ·{" "}
                        <span
                          className="num"
                          style={{ color: "var(--accent-emerald)", fontWeight: 600 }}
                        >
                          {formatBytes(activeBytes)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="row">
                    <button
                      className="btn btn-primary btn-sm"
                      disabled={isBusy}
                      onClick={() => onRestoreBatch(batch.batch_id)}
                    >
                      <RotateCcw size={13} />
                      <span>{isBusy ? t("restoring") : t("restore_all")}</span>
                    </button>
                    <button
                      className="btn btn-danger btn-sm"
                      disabled={isBusy}
                      onClick={() => setConfirmPurgeId(batch.batch_id)}
                    >
                      <Trash2 size={13} />
                      <span>{t("purge_permanently")}</span>
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div
                    style={{
                      marginTop: 14,
                      borderTop: "1px solid var(--border-subtle)",
                      paddingTop: 10,
                    }}
                  >
                    <table className="file-table">
                      <thead>
                        <tr>
                          <th>{t("col_path")}</th>
                          <th style={{ width: 100 }}>{t("col_stub")}</th>
                          <th style={{ width: 95, textAlign: "right" }}>{t("col_size")}</th>
                          <th style={{ width: 110, textAlign: "right" }}>{t("col_action")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeEntries.map((entry) => (
                          <tr key={entry.relative_path}>
                            <td className="mono" style={{ fontSize: 12 }}>
                              {entry.relative_path}
                            </td>
                            <td>
                              {entry.stub_created ? (
                                <InfoTooltip
                                  title={t("video_stub_one_title")}
                                  body={t("tip_stub_info")}
                                  tone="caution"
                                >
                                  <span className="pill pill-explainable badge-caution">
                                    <AlertTriangle size={10} />
                                    <span>0-byte</span>
                                  </span>
                                </InfoTooltip>
                              ) : (
                                <span style={{ color: "var(--text-muted)", fontSize: 12 }}>
                                  {t("removed_label")}
                                </span>
                              )}
                            </td>
                            <td style={{ textAlign: "right" }} className="num">
                              {formatBytes(entry.size_bytes)}
                            </td>
                            <td style={{ textAlign: "right" }}>
                              <button
                                className="btn btn-sm"
                                disabled={isBusy}
                                onClick={() =>
                                  onRestoreFile(batch.batch_id, entry.relative_path)
                                }
                              >
                                <RotateCcw size={12} />
                                <span>{t("restore_file")}</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {confirmPurgeId && (
        <div className="modal-backdrop" onClick={() => setConfirmPurgeId(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{t("quar_purge_title")}</div>
            <div style={{ color: "var(--text-secondary)", fontSize: 13 }}>
              {t("quar_purge_body")}
            </div>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button className="btn" onClick={() => setConfirmPurgeId(null)}>
                {t("cancel")}
              </button>
              <button
                className="btn btn-danger"
                onClick={async () => {
                  const id = confirmPurgeId;
                  setConfirmPurgeId(null);
                  await onPurgeBatch(id);
                }}
              >
                <Trash2 size={14} />
                <span>{t("purge_permanently")}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {confirmPurgeAll && (
        <div className="modal-backdrop" onClick={() => setConfirmPurgeAll(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{t("quar_purge_all_title")}</div>
            <div style={{ color: "var(--text-secondary)", fontSize: 13 }}>
              {t("quar_purge_all_body", {
                count: batches.length,
                size: formatBytes(totalQuarantineBytes),
              })}
            </div>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button className="btn" onClick={() => setConfirmPurgeAll(false)}>
                {t("cancel")}
              </button>
              <button
                className="btn btn-danger"
                onClick={async () => {
                  setConfirmPurgeAll(false);
                  await onPurgeAllBatches();
                }}
              >
                <Trash2 size={14} />
                <span>{t("quar_purge_all_btn")}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
