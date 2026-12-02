import {
  ChevronDown,
  ExternalLink,
  FolderOpen,
  Gamepad2,
  Globe,
  HelpCircle,
  LifeBuoy,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { api } from "../api";
import type { AppEnvironmentInfo } from "../types";
import { type AnyI18nKey, useI18n } from "../utils/i18n";
import { AsoRiveLogo } from "./AsoRiveLogo";

interface FaqViewProps {
  appEnv: AppEnvironmentInfo | null;
  iconColor?: string;
  onNotify: (text: string, isError?: boolean) => void;
}

type FaqCategory = "all" | "uninstall" | "safety" | "features" | "troubleshooting";

interface FaqEntry {
  id: string;
  category: Exclude<FaqCategory, "all">;
  qKey: AnyI18nKey;
  aKey: AnyI18nKey;
}

const FAQ_ENTRIES: FaqEntry[] = [
  { id: "smartscreen", category: "safety", qKey: "faq_q1", aKey: "faq_a1" },
  { id: "anticheat", category: "safety", qKey: "faq_q2", aKey: "faq_a2" },
  { id: "slider", category: "features", qKey: "faq_q3", aKey: "faq_a3" },
  { id: "mods", category: "features", qKey: "faq_q4", aKey: "faq_a4" },
  { id: "controller", category: "features", qKey: "faq_q5", aKey: "faq_a5" },
  { id: "crashes", category: "troubleshooting", qKey: "faq_q6", aKey: "faq_a6" },
];

export function FaqView({ appEnv, iconColor = "amethyst", onNotify }: FaqViewProps) {
  const { t } = useI18n();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<FaqCategory>("all");
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({
    smartscreen: true,
    crashes: true,
  });

  const toggleItem = (id: string) => {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const installFolder = useMemo(() => {
    const exe = appEnv?.exe_path ?? "";
    const idx = Math.max(exe.lastIndexOf("\\"), exe.lastIndexOf("/"));
    return idx > 0 ? exe.slice(0, idx) : "";
  }, [appEnv]);

  const dataFolder = useMemo(() => {
    const entry = appEnv?.entries?.find((e) => e.id === "data_dir" || e.id === "settings");
    if (!entry) return "";
    if (!entry.is_file) return entry.path;
    const idx = Math.max(entry.path.lastIndexOf("\\"), entry.path.lastIndexOf("/"));
    return idx > 0 ? entry.path.slice(0, idx) : entry.path;
  }, [appEnv]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return FAQ_ENTRIES.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (!q) return true;
      const hay = `${t(item.qKey)} ${t(item.aKey)}`.toLowerCase();
      return q.split(/\s+/).every((term) => hay.includes(term));
    });
  }, [category, search, t]);

  const showUninstallBanner =
    category === "all" ||
    category === "uninstall" ||
    (search.trim().length > 0 &&
      `${t("faq_uninstall_banner_title")} ${t("faq_uninstall_step_1")} ${t("faq_uninstall_step_3")}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()));

  return (
    <div className="page-scroll view-animate">
      <div className="page-header" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <div className="row" style={{ gap: 9 }}>
            <div className="page-title">{t("faq_title")}</div>
            <span className="pill badge-manual mono" style={{ fontSize: 11 }}>
              AsoRive v0.0.1
            </span>
          </div>
          <div className="page-subtitle">{t("faq_subtitle")}</div>
        </div>
      </div>

      {/* About AsoRive: Meaning, Etymology & Craft */}
      <div className="card about-asorive-card" style={{ marginBottom: 14 }}>
        <div className="about-asorive-top">
          <div className="about-crystal-orb" aria-hidden="true">
            <AsoRiveLogo size={46} colorId={iconColor} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 800, fontSize: 17 }}>
                {t("about_title")}
              </span>
              <span className="pill badge-safe">{t("about_pill_local")}</span>
              <span className="pill badge-manual">
                <Globe size={10} />
                <span>{t("about_pill_langs")}</span>
              </span>
              <span className="pill mono">{t("about_pill_publisher")}</span>
            </div>
            <p className="about-story-text">{t("about_story_body")}</p>
          </div>
        </div>

        <div className="about-etymology-grid">
          <div className="about-etymology-tile">
            <div className="about-etymology-word">{t("about_etymology_aso_word")}</div>
            <div className="about-etymology-desc">{t("about_etymology_aso_desc")}</div>
          </div>
          <div className="about-etymology-tile">
            <div className="about-etymology-word">{t("about_etymology_rive_word")}</div>
            <div className="about-etymology-desc">{t("about_etymology_rive_desc")}</div>
          </div>
        </div>
      </div>

      {/* Search & Category Filter */}
      <div className="card faq-filter-card">
        <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          <div className="faq-search-box" style={{ flex: 1, minWidth: 240 }}>
            <Search size={15} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
            <input
              type="text"
              className="faq-search-input"
              value={search}
              placeholder={t("faq_search_placeholder")}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="row" style={{ gap: 6, flexWrap: "wrap" }} role="tablist">
            {(
              [
                ["all", "faq_cat_all", HelpCircle],
                ["uninstall", "faq_cat_uninstall", Trash2],
                ["safety", "faq_cat_safety", ShieldCheck],
                ["features", "faq_cat_features", Sparkles],
                ["troubleshooting", "faq_cat_troubleshooting", LifeBuoy],
              ] as const
            ).map(([id, labelKey, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={category === id}
                className={`btn btn-sm ${category === id ? "btn-primary" : ""}`}
                onClick={() => setCategory(id)}
              >
                <Icon size={12} />
                <span>{t(labelKey)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Featured Step-by-Step Uninstall Guide */}
      {showUninstallBanner && (
        <div className="card faq-uninstall-card" style={{ marginTop: 14 }}>
          <div className="row" style={{ gap: 12, alignItems: "flex-start" }}>
            <div className="faq-uninstall-icon">
              <Trash2 size={20} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 16 }}>
                {t("faq_uninstall_banner_title")}
              </div>
              <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 4 }}>
                {t("faq_uninstall_banner_desc")}
              </div>

              <ol className="faq-uninstall-steps">
                <li>
                  <span className="faq-step-num">1</span>
                  <span>{t("faq_uninstall_step_1")}</span>
                </li>
                <li>
                  <span className="faq-step-num">2</span>
                  <span>{t("faq_uninstall_step_2")}</span>
                </li>
                <li>
                  <span className="faq-step-num">3</span>
                  <span>{t("faq_uninstall_step_3")}</span>
                </li>
              </ol>

              <div className="row" style={{ gap: 8, marginTop: 14, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() =>
                    void api
                      .openWindowsTool("appsfeatures")
                      .catch((e) => onNotify(String(e), true))
                  }
                >
                  <ExternalLink size={13} />
                  <span>{t("faq_open_apps_settings")}</span>
                </button>
                {installFolder && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      void api
                        .openAppLocation(installFolder, false)
                        .catch((e) => onNotify(String(e), true))
                    }
                  >
                    <FolderOpen size={13} />
                    <span>{t("faq_open_install_folder")}</span>
                  </button>
                )}
                {dataFolder && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      void api
                        .openAppLocation(dataFolder, false)
                        .catch((e) => onNotify(String(e), true))
                    }
                  >
                    <LifeBuoy size={13} />
                    <span>{t("faq_open_data_folder")}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Expandable Q&A Accordion */}
      <div className="stack-sm" style={{ marginTop: 16 }}>
        {filteredEntries.length === 0 && !showUninstallBanner ? (
          <div className="card" style={{ padding: 36, textAlign: "center", color: "var(--text-secondary)" }}>
            {t("faq_no_results")}
          </div>
        ) : (
          filteredEntries.map((item) => {
            const isOpen = Boolean(openIds[item.id]);
            return (
              <div
                key={item.id}
                className={`card faq-accordion-item ${isOpen ? "is-open" : ""}`}
              >
                <button
                  type="button"
                  className="faq-accordion-trigger"
                  aria-expanded={isOpen}
                  onClick={() => toggleItem(item.id)}
                >
                  <div className="row" style={{ gap: 10, minWidth: 0 }}>
                    <span className="faq-q-icon">
                      {item.id === "controller" ? (
                        <Gamepad2 size={15} />
                      ) : item.category === "safety" ? (
                        <ShieldCheck size={15} />
                      ) : item.category === "troubleshooting" ? (
                        <LifeBuoy size={15} />
                      ) : (
                        <HelpCircle size={15} />
                      )}
                    </span>
                    <span className="faq-q-text">{t(item.qKey)}</span>
                  </div>
                  <ChevronDown
                    size={16}
                    className={`faq-chevron ${isOpen ? "rotated" : ""}`}
                  />
                </button>
                {isOpen && <div className="faq-accordion-body">{t(item.aKey)}</div>}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
