import type { SafetyLevel, TrimCategory } from "../types";
import { translate, translateScanReason, type UiLangCode } from "./i18n";

export type TooltipTone = "caution" | "manual" | "safe" | "danger" | "neutral";

export interface SafetyExplanation {
  title: string;
  body: string;
  detail?: string;
  tip?: string;
  tone: TooltipTone;
}

/**
 * Produces a tailored, human-friendly explanation for WHY a file, category,
 * or curated rule is marked Caution, Manual, or Safe.
 */
export function explainSafety(
  lang: UiLangCode,
  safety: SafetyLevel,
  category?: TrimCategory,
  reason?: string
): SafetyExplanation {
  const lower = (reason ?? "").toLowerCase();
  const translatedDetail = reason?.trim()
    ? translateScanReason(lang, reason.trim())
    : undefined;

  if (safety === "caution") {
    let bodyKey: "tip_caution_credits" | "tip_caution_intro" | "tip_caution_general" =
      "tip_caution_general";

    if (
      category === "optional_videos" ||
      lower.includes("credit") ||
      lower.includes("recap") ||
      lower.includes("staff_roll") ||
      lower.includes("previously")
    ) {
      bodyKey = "tip_caution_credits";
    } else if (
      category === "boot_videos" ||
      lower.includes("intro") ||
      lower.includes("startup") ||
      lower.includes("opening") ||
      lower.includes("boot")
    ) {
      bodyKey = "tip_caution_intro";
    }

    return {
      title: translate(lang, "tip_why_caution"),
      body: translate(lang, bodyKey),
      detail: translatedDetail,
      tip: translate(lang, "tip_caution_tip"),
      tone: "caution",
    };
  }

  if (safety === "manual") {
    return {
      title: translate(lang, "tip_why_manual"),
      body: translate(lang, "tip_manual_large"),
      detail: translatedDetail,
      tip: translate(lang, "tip_caution_tip"),
      tone: "manual",
    };
  }

  return {
    title: translate(lang, "tip_why_safe"),
    body: translate(lang, "tip_safe_general"),
    detail: translatedDetail,
    tone: "safe",
  };
}
