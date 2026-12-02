import { Gamepad2 } from "lucide-react";
import { useI18n } from "../utils/i18n";

interface ControllerHudProps {
  visible: boolean;
  controllerName: string;
}

function shortControllerLabel(raw: string, fallback: string): string {
  const clean = raw.replace(/\([^)]*\)/g, "").trim();
  if (!clean) return fallback;
  return clean.length > 26 ? `${clean.slice(0, 25)}…` : clean;
}

export function ControllerHud({ visible, controllerName }: ControllerHudProps) {
  const { t } = useI18n();
  if (!visible) return null;

  return (
    <div className="controller-hud" role="status" aria-live="polite">
      <div className="controller-hud-brand">
        <Gamepad2 size={14} />
        <span>{shortControllerLabel(controllerName, t("ctrl_connected"))}</span>
      </div>
      <div className="controller-hud-hints">
        <span className="ctrl-hint">
          <kbd className="ctrl-glyph">D-Pad</kbd>
          <span>{t("ctrl_nav")}</span>
        </span>
        <span className="ctrl-hint">
          <kbd className="ctrl-glyph accent">A</kbd>
          <span>{t("ctrl_select")}</span>
        </span>
        <span className="ctrl-hint">
          <kbd className="ctrl-glyph">B</kbd>
          <span>{t("ctrl_back")}</span>
        </span>
        <span className="ctrl-hint">
          <kbd className="ctrl-glyph">X</kbd>
          <span>{t("ctrl_play")}</span>
        </span>
        <span className="ctrl-hint">
          <kbd className="ctrl-glyph">LB/RB</kbd>
          <span>{t("ctrl_tabs")}</span>
        </span>
        <span className="ctrl-hint">
          <kbd className="ctrl-glyph">RS</kbd>
          <span>{t("ctrl_scroll")}</span>
        </span>
      </div>
    </div>
  );
}
