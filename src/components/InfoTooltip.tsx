import { AlertTriangle, CheckCircle2, Eye, Info, ShieldAlert } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { TooltipTone } from "../utils/safetyInfo";

interface InfoTooltipProps {
  title: string;
  body: string;
  detail?: string;
  tip?: string;
  tone?: TooltipTone;
  disabled?: boolean;
  inline?: boolean;
  children: ReactNode;
}

export function InfoTooltip({
  title,
  body,
  detail,
  tip,
  tone = "neutral",
  disabled = false,
  inline = true,
  children,
}: InfoTooltipProps) {
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    left: number;
    top: number;
    placement: "top" | "bottom";
  } | null>(null);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const tipRect = tipRef.current?.getBoundingClientRect();
    const tipW = tipRect?.width ?? 286;
    const tipH = tipRect?.height ?? 110;
    const pad = 12;

    const spaceAbove = rect.top;
    const spaceBelow = window.innerHeight - rect.bottom;
    const placement: "top" | "bottom" =
      spaceAbove >= tipH + 14 || spaceAbove >= spaceBelow ? "top" : "bottom";

    const rawCenter = rect.left + rect.width / 2;
    const minLeft = pad + tipW / 2;
    const maxLeft = Math.max(minLeft, window.innerWidth - pad - tipW / 2);
    const clampedCenter = Math.max(minLeft, Math.min(maxLeft, rawCenter));

    const top =
      placement === "top"
        ? Math.max(pad, rect.top - tipH - 10)
        : Math.min(window.innerHeight - pad - tipH, rect.bottom + 10);

    setCoords({ left: clampedCenter, top, placement });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, title, body, detail, tip, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onScrollOrResize = () => setOpen(false);
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [open]);

  const handleOpen = useCallback(() => {
    if (disabled) return;
    setOpen(true);
  }, [disabled]);

  const handleClose = useCallback(() => {
    setOpen(false);
  }, []);

  const icon =
    tone === "caution" ? (
      <AlertTriangle size={13} className="asorive-tooltip-ico" />
    ) : tone === "danger" ? (
      <ShieldAlert size={13} className="asorive-tooltip-ico" />
    ) : tone === "manual" ? (
      <Eye size={13} className="asorive-tooltip-ico" />
    ) : tone === "safe" ? (
      <CheckCircle2 size={13} className="asorive-tooltip-ico" />
    ) : (
      <Info size={13} className="asorive-tooltip-ico" />
    );

  return (
    <span
      ref={triggerRef}
      className={inline ? "asorive-tooltip-trigger" : "asorive-tooltip-trigger block"}
      onMouseEnter={handleOpen}
      onMouseLeave={handleClose}
      onFocus={handleOpen}
      onBlur={handleClose}
    >
      {children}
      {open &&
        !disabled &&
        createPortal(
          <div
            ref={tipRef}
            role="tooltip"
            className={`asorive-tooltip tone-${tone} place-${coords?.placement ?? "top"}`}
            style={
              coords
                ? {
                    left: `${Math.round(coords.left)}px`,
                    top: `${Math.round(coords.top)}px`,
                    opacity: 1,
                  }
                : {
                    left: "-9999px",
                    top: "-9999px",
                    opacity: 0,
                  }
            }
          >
            <div className="asorive-tooltip-head">
              {icon}
              <span>{title}</span>
            </div>
            <div className="asorive-tooltip-body">{body}</div>
            {detail && <div className="asorive-tooltip-detail">{detail}</div>}
            {tip && <div className="asorive-tooltip-tip">{tip}</div>}
          </div>,
          document.body
        )}
    </span>
  );
}
