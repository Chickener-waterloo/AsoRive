import { ArrowRight, Check, ExternalLink, Globe, KeyRound } from "lucide-react";
import { useState } from "react";
import { api } from "../api";
import type { AppSettings, LanguageOption, UsageLevel } from "../types";
import { normalizeUiLang, UI_LANGUAGES, useI18n } from "../utils/i18n";
import { AsoRiveLogo } from "./AsoRiveLogo";
import { ControlLevelSlider } from "./ControlLevelSlider";

interface FirstRunModalProps {
  initialLevel: UsageLevel;
  initialKeepLanguages: string[];
  initialUiLanguage: string;
  hasSteamGridDbKey: boolean;
  languages: LanguageOption[];
  desktopShortcutExists: boolean;
  appColor?: string;
  iconColor?: string;
  onChangeUiLanguage: (langCode: string) => void;
  onSaveSteamGridDbKey: (apiKey: string) => Promise<AppSettings>;
  onComplete: (
    level: UsageLevel,
    keepLanguages: string[],
    addDesktopShortcut: boolean,
    uiLanguage: string,
    pairedSteamGridDbKey?: string
  ) => Promise<void>;
}

const QUICK_LANG_CODES = ["en", "es", "fr", "de", "ja", "ko", "zh", "pt", "ru"];

export function FirstRunModal({
  initialLevel,
  initialKeepLanguages,
  initialUiLanguage,
  hasSteamGridDbKey,
  languages,
  desktopShortcutExists,
  appColor = "amethyst",
  iconColor = "amethyst",
  onChangeUiLanguage,
  onSaveSteamGridDbKey,
  onComplete,
}: FirstRunModalProps) {
  const { t } = useI18n();
  const [level, setLevel] = useState<UsageLevel>(initialLevel);
  const [uiLang, setUiLang] = useState<string>(normalizeUiLang(initialUiLanguage));
  const [keepLangs, setKeepLangs] = useState<string[]>(
    initialKeepLanguages.length > 0 ? initialKeepLanguages : ["en"]
  );
  const [addDesktopShortcut, setAddDesktopShortcut] = useState<boolean>(
    !desktopShortcutExists
  );
  const [sgdbPaired, setSgdbPaired] = useState<boolean>(hasSteamGridDbKey);
  const [sgdbPairedKey, setSgdbPairedKey] = useState<string | undefined>(undefined);
  const [editingSgdb, setEditingSgdb] = useState<boolean>(!hasSteamGridDbKey);
  const [sgdbDraft, setSgdbDraft] = useState<string>("");
  const [sgdbPairing, setSgdbPairing] = useState<boolean>(false);
  const [sgdbError, setSgdbError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const quickLangs =
    languages.length > 0
      ? languages.filter((l) => QUICK_LANG_CODES.includes(l.code))
        : UI_LANGUAGES.filter((l) => QUICK_LANG_CODES.includes(l.code)).map((l) => ({
            code: l.code,
            label: l.englishName,
            native_name: l.nativeName,
          }));

  const toggleLang = (code: string) => {
    setKeepLangs((prev) => {
      if (prev.includes(code)) {
        if (prev.length === 1) return prev;
        return prev.filter((c) => c !== code);
      }
      return [...prev, code];
    });
  };

  const handleSelectUiLang = (nextCode: string) => {
    const norm = normalizeUiLang(nextCode);
    setUiLang(norm);
    onChangeUiLanguage(norm);
    // Automatically ensure the user's chosen UI language is also protected in games
    if (QUICK_LANG_CODES.includes(norm) && !keepLangs.includes(norm)) {
      setKeepLangs((prev) => [...prev, norm]);
    }
  };

  const handlePairSgdb = async (): Promise<string | undefined | null> => {
    const trimmed = sgdbDraft.trim();
    if (!trimmed) return undefined;
    setSgdbPairing(true);
    setSgdbError(null);
    try {
      const saved = await onSaveSteamGridDbKey(trimmed);
      setSgdbPaired(Boolean(saved.steamgriddb_api_key.trim()));
      setSgdbPairedKey(saved.steamgriddb_api_key);
      setSgdbDraft("");
      setEditingSgdb(false);
      return saved.steamgriddb_api_key;
    } catch (err) {
      setSgdbError(String(err));
      return null;
    } finally {
      setSgdbPairing(false);
    }
  };

  const handleContinue = async () => {
    setSaving(true);
    try {
      let latestKey = sgdbPairedKey;
      if (editingSgdb && sgdbDraft.trim()) {
        const res = await handlePairSgdb();
        if (res === null) {
          return;
        }
        latestKey = res;
      }
      await onComplete(level, keepLangs, addDesktopShortcut, uiLang, latestKey);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div
        className="modal-card onboarding-modal"
        style={{ maxHeight: "92vh", overflowY: "auto" }}
      >
        <div className="onboarding-header">
          <div className="row-between" style={{ gap: 12, flexWrap: "wrap", alignItems: "center" }}>
            <div className="onboarding-brand-row" style={{ marginBottom: 0 }}>
              <div className="brand-logo" style={{ width: 40, height: 40 }}>
                <AsoRiveLogo size={24} colorId={iconColor} />
              </div>
              <div>
                <div className="onboarding-wordmark">
                  Aso<span>Rive</span>
                </div>
                <div className="onboarding-etymology">{t("setup_subtitle")}</div>
              </div>
            </div>

            {/* App Display Language Picker right inside Setup */}
            <label className="setup-lang-pill" title={t("setup_app_lang")}>
              <Globe size={14} style={{ color: "var(--theme-bright)", flexShrink: 0 }} />
              <select
                value={uiLang}
                aria-label={t("setup_app_lang")}
                onChange={(e) => handleSelectUiLang(e.target.value)}
              >
                {UI_LANGUAGES.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.nativeName}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="onboarding-question" style={{ marginTop: 6 }}>
            {t("setup_question")}
          </div>
          <div className="onboarding-sub">{t("setup_slider_hint")}</div>
        </div>

        {/* Smooth Spring Slider + Purple Stickman + What-It-Will-Do Checklist */}
        <div className="onboarding-slider-panel">
          <ControlLevelSlider
            value={level}
            onChange={setLevel}
            appColor={appColor}
            compact
          />
        </div>

        {/* Quick Protected Language Confirmation */}
        {quickLangs.length > 0 && (
          <div className="onboarding-lang-strip">
            <div
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: "var(--text-secondary)",
              }}
            >
              {t("setup_keep_langs")}
            </div>
            <div className="row" style={{ flexWrap: "wrap", gap: 6, marginTop: 6 }}>
              {quickLangs.map((lang) => {
                const kept = keepLangs.includes(lang.code);
                return (
                  <button
                    key={lang.code}
                    type="button"
                    className={`lang-chip ${kept ? "all-selected" : ""}`}
                    onClick={() => toggleLang(lang.code)}
                  >
                    {kept && <Check size={11} />}
                    <span>{lang.native_name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Optional SteamGridDB Account Pairing */}
        <div
          className="onboarding-lang-strip"
          style={
            sgdbPaired && !editingSgdb
              ? {
                  borderColor: "rgba(52, 211, 153, 0.36)",
                  background: "rgba(16, 185, 129, 0.06)",
                }
              : undefined
          }
        >
          <div
            className="row-between"
            style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}
          >
            <div className="row" style={{ gap: 7, minWidth: 0 }}>
              <KeyRound
                size={14}
                style={{
                  color:
                    sgdbPaired && !editingSgdb
                      ? "var(--accent-emerald)"
                      : "var(--theme-bright)",
                  flexShrink: 0,
                }}
              />
              <span style={{ fontSize: 12.2, fontWeight: 700, color: "var(--text-primary)" }}>
                {t("setup_sgdb_title")}
              </span>
              <span
                className={`badge ${sgdbPaired && !editingSgdb ? "badge-safe" : ""}`}
                style={{ fontSize: 10.5, padding: "2px 7px" }}
              >
                {sgdbPaired && !editingSgdb
                  ? `${t("sgdb_connected")} ✓`
                  : t("setup_sgdb_optional")}
              </span>
            </div>

            {sgdbPaired && !editingSgdb ? (
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "4px 9px", fontSize: 11.5 }}
                onClick={() => {
                  setEditingSgdb(true);
                  setSgdbError(null);
                }}
              >
                {t("setup_sgdb_change")}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "4px 9px", fontSize: 11.5 }}
                onClick={() => void api.openSteamGridDbApiPage().catch(() => {})}
              >
                <ExternalLink size={12} />
                <span>{t("get_free_key")}</span>
              </button>
            )}
          </div>

          {sgdbPaired && !editingSgdb ? (
            <div
              style={{
                fontSize: 11.5,
                color: "var(--accent-emerald)",
                marginTop: 5,
                fontWeight: 500,
              }}
            >
              {t("setup_sgdb_paired_desc")}
            </div>
          ) : (
            <>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 4 }}>
                {t("setup_sgdb_hint")}
              </div>
              <div className="row" style={{ gap: 7, marginTop: 7 }}>
                <input
                  type="password"
                  className="input"
                  style={{ flex: 1, fontSize: 12, padding: "6px 10px" }}
                  placeholder={t("setup_sgdb_placeholder")}
                  value={sgdbDraft}
                  disabled={sgdbPairing || saving}
                  onChange={(e) => {
                    setSgdbDraft(e.target.value);
                    if (sgdbError) setSgdbError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && sgdbDraft.trim() && !sgdbPairing) {
                      e.preventDefault();
                      void handlePairSgdb();
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: "6px 12px", fontSize: 12 }}
                  disabled={!sgdbDraft.trim() || sgdbPairing || saving}
                  onClick={() => void handlePairSgdb()}
                >
                  {sgdbPairing ? t("setup_sgdb_pairing") : t("setup_sgdb_pair")}
                </button>
              </div>
              {sgdbError && (
                <div
                  style={{
                    fontSize: 11.5,
                    color: "var(--accent-rose)",
                    marginTop: 5,
                    fontWeight: 600,
                  }}
                >
                  {sgdbError}
                </div>
              )}
            </>
          )}
        </div>

        <div
          className="row-between"
          style={{ marginTop: 4, flexWrap: "wrap", gap: 10 }}
        >
          {!desktopShortcutExists ? (
            <label className="stub-toggle">
              <input
                type="checkbox"
                className="checkbox"
                checked={addDesktopShortcut}
                onChange={(e) => setAddDesktopShortcut(e.target.checked)}
              />
              <span>{t("setup_add_shortcut")}</span>
            </label>
          ) : (
            <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
              {t("setup_safe_quarantine")}
            </div>
          )}
          <button
            className="btn btn-primary"
            style={{ padding: "10px 20px", fontSize: 13.5 }}
            disabled={saving || sgdbPairing}
            onClick={() => void handleContinue()}
          >
            <span>{saving ? t("setup_saving") : t("setup_enter")}</span>
            <ArrowRight size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
