import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Info,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import type { GameProfile, GameProfileRule, SafetyLevel, TrimCategory } from "../types";
import { CATEGORY_META, SAFETY_META } from "../utils/format";
import {
  getTranslatedCategoryLabel,
  getTranslatedSafetyLabel,
  translateScanReason,
  useI18n,
} from "../utils/i18n";
import { explainSafety } from "../utils/safetyInfo";
import { InfoTooltip } from "./InfoTooltip";

interface ProfilesViewProps {
  profiles: GameProfile[];
  onSaveProfile: (profile: GameProfile) => Promise<void>;
  onDeleteProfile: (profileId: string) => Promise<void>;
}

const EMPTY_RULE: GameProfileRule = {
  pattern: "**/movies/*bonus*.*",
  category: "optional_videos",
  safety: "safe",
  reason: "Optional bonus video",
  language_code: null,
  recommended_stub: false,
};

export function ProfilesView({
  profiles,
  onSaveProfile,
  onDeleteProfile,
}: ProfilesViewProps) {
  const { lang, t } = useI18n();
  const [expandedId, setExpandedId] = useState<string | null>("tlou-part-1");
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState("");
  const [appIds, setAppIds] = useState("");
  const [keywords, setKeywords] = useState("");
  const [notes, setNotes] = useState("");
  const [rules, setRules] = useState<GameProfileRule[]>([{ ...EMPTY_RULE }]);

  const openNewModal = () => {
    setName("");
    setAppIds("");
    setKeywords("");
    setNotes("");
    setRules([{ ...EMPTY_RULE }]);
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim()) return;
    const validRules = rules.filter((r) => r.pattern.trim().length > 0);
    const profile: GameProfile = {
      id: "",
      name: name.trim(),
      steam_app_ids: appIds
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      folder_keywords: keywords
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      notes: notes.trim(),
      builtin: false,
      rules: validRules,
    };
    await onSaveProfile(profile);
    setModalOpen(false);
  };

  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <div className="page-title">{t("profiles_title")}</div>
          <div className="page-subtitle">{t("profiles_sub")}</div>
        </div>
        <button className="btn btn-primary" onClick={openNewModal}>
          <Plus size={15} />
          <span>{t("new_custom_profile")}</span>
        </button>
      </div>

      <div className="stack-md">
        {profiles.map((profile) => {
          const isOpen = expandedId === profile.id;
          // Deduplicate summary display of patterns so long language lists stay tidy
          const nonLangRules = profile.rules.filter((r) => !r.language_code);
          const langRuleCount = profile.rules.length - nonLangRules.length;

          return (
            <div key={profile.id} className="card">
              <div className="row-between" style={{ flexWrap: "wrap" }}>
                <div
                  className="row"
                  style={{ cursor: "pointer", flex: 1 }}
                  onClick={() => setExpandedId(isOpen ? null : profile.id)}
                >
                  {isOpen ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
                  <div>
                    <div className="row" style={{ gap: 8 }}>
                      <strong style={{ fontSize: 15 }}>{profile.name}</strong>
                      <span
                        className={`pill ${
                          profile.builtin ? "pill-curated" : "pill-custom"
                        }`}
                      >
                        <Sparkles size={10} />
                        <span>{profile.builtin ? t("builtin_badge") : t("custom_badge")}</span>
                      </span>
                      {profile.steam_app_ids.length > 0 && (
                        <span className="pill pill-steam mono">
                          AppID: {profile.steam_app_ids.join(", ")}
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: 12.5,
                        color: "var(--text-secondary)",
                        marginTop: 4,
                      }}
                    >
                      {profile.notes || t("prof_custom_fallback")}
                    </div>
                  </div>
                </div>

                <div className="row">
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {t("rules_count", { n: profile.rules.length })}
                  </span>
                  {!profile.builtin && (
                    <button
                      className="btn btn-danger btn-sm"
                      onClick={() => onDeleteProfile(profile.id)}
                    >
                      <Trash2 size={13} />
                      <span>{t("delete")}</span>
                    </button>
                  )}
                </div>
              </div>

              {isOpen && (
                <div
                  style={{
                    marginTop: 14,
                    paddingTop: 12,
                    borderTop: "1px solid var(--border-subtle)",
                  }}
                >
                  {langRuleCount > 0 && (
                    <div
                      className="banner banner-emerald"
                      style={{ marginBottom: 10, padding: "8px 11px" }}
                    >
                      <div>{t("prof_lang_rules_banner", { n: langRuleCount })}</div>
                    </div>
                  )}

                  {nonLangRules.length > 0 && (
                    <table className="file-table">
                      <thead>
                        <tr>
                          <th>{t("prof_col_glob")}</th>
                          <th style={{ width: 135 }}>{t("prof_col_cat")}</th>
                          <th style={{ width: 85 }}>{t("prof_col_safety")}</th>
                          <th>{t("prof_col_desc")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {nonLangRules.map((rule, i) => (
                          <tr key={i}>
                            <td className="mono" style={{ fontSize: 12 }}>
                              {rule.pattern}
                            </td>
                            <td>
                              <span
                                className={`pill ${
                                  CATEGORY_META[rule.category].colorClass
                                }`}
                              >
                                {getTranslatedCategoryLabel(lang, rule.category, true)}
                              </span>
                            </td>
                            <td>
                              {(() => {
                                const info = explainSafety(
                                  lang,
                                  rule.safety,
                                  rule.category,
                                  rule.reason
                                );
                                return (
                                  <InfoTooltip
                                    title={info.title}
                                    body={info.body}
                                    detail={info.detail}
                                    tip={info.tip}
                                    tone={info.tone}
                                  >
                                    <span
                                      className={`pill pill-explainable ${
                                        SAFETY_META[rule.safety].badgeClass
                                      }`}
                                    >
                                      {rule.safety === "caution" && (
                                        <AlertTriangle size={10} />
                                      )}
                                      {rule.safety === "manual" && <Info size={10} />}
                                      <span>
                                        {getTranslatedSafetyLabel(lang, rule.safety)}
                                      </span>
                                    </span>
                                  </InfoTooltip>
                                );
                              })()}
                            </td>
                            <td style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                              {translateScanReason(lang, rule.reason)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Create Custom Profile Modal */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div
            className="modal-card"
            style={{ maxWidth: 640, maxHeight: "88vh", overflowY: "auto" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-title">{t("prof_create_title")}</div>

            <div className="stack-sm">
              <div>
                <label className="form-label">{t("prof_game_name")}</label>
                <input
                  className="form-input"
                  placeholder={t("prof_game_name_ph")}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="row" style={{ alignItems: "stretch" }}>
                <div style={{ flex: 1 }}>
                  <label className="form-label">{t("prof_steam_appids")}</label>
                  <input
                    className="form-input mono"
                    placeholder="2420110"
                    value={appIds}
                    onChange={(e) => setAppIds(e.target.value)}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="form-label">{t("prof_folder_keywords")}</label>
                  <input
                    className="form-input"
                    placeholder="horizon forbidden west"
                    value={keywords}
                    onChange={(e) => setKeywords(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="form-label">{t("prof_notes")}</label>
                <textarea
                  className="form-textarea"
                  rows={2}
                  placeholder={t("prof_notes_ph")}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <div style={{ marginTop: 6 }}>
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <label className="form-label" style={{ margin: 0 }}>
                    {t("prof_glob_rules")}
                  </label>
                  <button
                    className="btn btn-sm"
                    onClick={() => setRules((r) => [...r, { ...EMPTY_RULE }])}
                  >
                    <Plus size={12} />
                    <span>{t("prof_add_rule")}</span>
                  </button>
                </div>

                <div className="stack-sm">
                  {rules.map((rule, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: 10,
                        borderRadius: 8,
                        background: "var(--bg-card)",
                        border: "1px solid var(--border-subtle)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      <div className="row">
                        <input
                          className="form-input mono"
                          style={{ flex: 2 }}
                          placeholder="**/movies/*trailer*.*"
                          value={rule.pattern}
                          onChange={(e) =>
                            setRules((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, pattern: e.target.value } : item
                              )
                            )
                          }
                        />
                        <select
                          className="form-select"
                          style={{ flex: 1 }}
                          value={rule.category}
                          onChange={(e) =>
                            setRules((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      category: e.target.value as TrimCategory,
                                    }
                                  : item
                              )
                            )
                          }
                        >
                          <option value="languages">
                            {getTranslatedCategoryLabel(lang, "languages", true)}
                          </option>
                          <option value="boot_videos">
                            {getTranslatedCategoryLabel(lang, "boot_videos", true)}
                          </option>
                          <option value="optional_videos">
                            {getTranslatedCategoryLabel(lang, "optional_videos", true)}
                          </option>
                          <option value="redist_bloat">
                            {getTranslatedCategoryLabel(lang, "redist_bloat", true)}
                          </option>
                          <option value="large_media">
                            {getTranslatedCategoryLabel(lang, "large_media", true)}
                          </option>
                        </select>
                        {(() => {
                          const selInfo = explainSafety(
                            lang,
                            rule.safety,
                            rule.category,
                            rule.reason
                          );
                          return (
                            <InfoTooltip
                              title={selInfo.title}
                              body={selInfo.body}
                              tip={selInfo.tip}
                              tone={selInfo.tone}
                            >
                              <select
                                className="form-select"
                                style={{ width: 100 }}
                                value={rule.safety}
                                onChange={(e) =>
                                  setRules((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            safety: e.target.value as SafetyLevel,
                                          }
                                        : item
                                    )
                                  )
                                }
                              >
                                <option value="safe">{t("safety_safe")}</option>
                                <option value="caution">{t("safety_caution")}</option>
                                <option value="manual">{t("safety_manual")}</option>
                              </select>
                            </InfoTooltip>
                          );
                        })()}
                        {rules.length > 1 && (
                          <button
                            className="btn btn-ghost btn-icon"
                            onClick={() =>
                              setRules((prev) => prev.filter((_, i) => i !== idx))
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                      <input
                        className="form-input"
                        placeholder={t("prof_reason_ph")}
                        value={rule.reason}
                        onChange={(e) =>
                          setRules((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, reason: e.target.value } : item
                            )
                          )
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button className="btn" onClick={() => setModalOpen(false)}>
                {t("cancel")}
              </button>
              <button
                className="btn btn-primary"
                disabled={!name.trim()}
                onClick={handleSave}
              >
                {t("prof_save")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
