import { useEffect, useRef, useState } from "react";

interface UseGamepadNavigationOptions {
  enabled?: boolean;
  onCycleMainTab?: (delta: -1 | 1) => void;
  onBack?: () => void;
}

export interface GamepadState {
  connected: boolean;
  active: boolean;
  controllerName: string;
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled]):not([aria-hidden="true"])',
  '[role="button"]:not([aria-disabled="true"])',
  '[role="tab"]:not([disabled])',
  '[role="slider"]',
  'a[href]',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"]):not([disabled])',
].join(",");

function isVisibleElement(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width < 4 || rect.height < 4) return false;
  const style = window.getComputedStyle(el);
  if (style.visibility === "hidden" || style.display === "none" || style.opacity === "0") {
    return false;
  }
  return true;
}

function getActiveScopeRoot(): HTMLElement {
  const modals = Array.from(
    document.querySelectorAll<HTMLElement>(
      ".modal-backdrop, .frost-overlay, .showcase-overlay"
    )
  ).filter(isVisibleElement);
  if (modals.length > 0) {
    return modals[modals.length - 1];
  }
  return document.body;
}

function getFocusableElements(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    isVisibleElement
  );
}

function moveSpatialFocus(dir: "up" | "down" | "left" | "right"): void {
  const root = getActiveScopeRoot();
  const candidates = getFocusableElements(root);
  if (candidates.length === 0) return;

  const active = document.activeElement as HTMLElement | null;
  if (!active || !root.contains(active) || !isVisibleElement(active)) {
    candidates[0].focus({ preventScroll: false });
    candidates[0].scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
    return;
  }

  // If currently focused on a slider, Left/Right adjusts the slider directly
  if (
    (dir === "left" || dir === "right") &&
    (active.getAttribute("role") === "slider" ||
      (active instanceof HTMLInputElement && active.type === "range"))
  ) {
    const key = dir === "right" ? "ArrowRight" : "ArrowLeft";
    active.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    return;
  }

  const from = active.getBoundingClientRect();
  const fx = from.left + from.width / 2;
  const fy = from.top + from.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    if (el === active) continue;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const dx = cx - fx;
    const dy = cy - fy;

    if (dir === "up" && dy >= -6) continue;
    if (dir === "down" && dy <= 6) continue;
    if (dir === "left" && dx >= -6) continue;
    if (dir === "right" && dx <= 6) continue;

    const primary = dir === "up" || dir === "down" ? Math.abs(dy) : Math.abs(dx);
    const cross = dir === "up" || dir === "down" ? Math.abs(dx) : Math.abs(dy);
    // Favor elements well-aligned on the navigation axis
    const score = primary + cross * 2.4;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  if (best) {
    best.focus({ preventScroll: false });
    best.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }
}

function cycleVisibleSubTabs(delta: -1 | 1): void {
  const root = getActiveScopeRoot();
  const tabs = Array.from(root.querySelectorAll<HTMLElement>('[role="tab"]')).filter(
    isVisibleElement
  );
  if (tabs.length < 2) return;
  const idx = tabs.findIndex(
    (t) => t.getAttribute("aria-selected") === "true" || t.classList.contains("active")
  );
  const nextIdx = ((idx >= 0 ? idx : 0) + delta + tabs.length) % tabs.length;
  tabs[nextIdx].click();
  tabs[nextIdx].focus();
}

function scrollActiveContainer(dy: number): void {
  const root = getActiveScopeRoot();
  const active = document.activeElement as HTMLElement | null;

  let scroller: HTMLElement | null = active;
  while (scroller && scroller !== document.body) {
    if (
      scroller.scrollHeight > scroller.clientHeight + 8 &&
      /(auto|scroll)/.test(window.getComputedStyle(scroller).overflowY)
    ) {
      scroller.scrollTop += dy;
      return;
    }
    scroller = scroller.parentElement;
  }

  const fallback = root.querySelector<HTMLElement>(
    ".library-scroll, .page-scroll, .candidates-scroll, .game-opt-tab-scroll, .modal-body"
  );
  if (fallback) {
    fallback.scrollTop += dy;
  }
}

export function useGamepadNavigation({
  enabled = true,
  onCycleMainTab,
  onBack,
}: UseGamepadNavigationOptions): GamepadState {
  const [state, setState] = useState<GamepadState>({
    connected: false,
    active: false,
    controllerName: "",
  });

  const cycleMainTabRef = useRef(onCycleMainTab);
  const onBackRef = useRef(onBack);
  cycleMainTabRef.current = onCycleMainTab;
  onBackRef.current = onBack;

  useEffect(() => {
    if (!enabled || typeof navigator === "undefined" || !navigator.getGamepads) {
      return;
    }

    let rafId = 0;
    let mounted = true;
    const prevButtons: Record<number, boolean> = {};
    let holdDir: "up" | "down" | "left" | "right" | null = null;
    let nextRepeatAt = 0;

    const markGamepadActive = (name: string) => {
      document.body.classList.add("gamepad-active");
      setState((prev) =>
        prev.connected && prev.active && prev.controllerName === name
          ? prev
          : { connected: true, active: true, controllerName: name }
      );
    };

    const handleMouseMove = () => {
      if (document.body.classList.contains("gamepad-active")) {
        document.body.classList.remove("gamepad-active");
        setState((prev) => (prev.active ? { ...prev, active: false } : prev));
      }
    };

    const getPrimaryPad = (): Gamepad | null => {
      try {
        const pads = navigator.getGamepads();
        for (const p of pads) {
          if (p && p.connected) return p;
        }
      } catch {
        // Ignore gamepad read errors
      }
      return null;
    };

    const isWindowInteractive = () => !document.hidden && document.hasFocus();

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const loop = (now: number) => {
      if (!mounted) return;
      if (!isWindowInteractive()) {
        rafId = 0;
        holdDir = null;
        return;
      }
      const pad = getPrimaryPad();
      if (!pad) {
        rafId = 0;
        document.body.classList.remove("gamepad-active");
        setState({ connected: false, active: false, controllerName: "" });
        return;
      }

      const btn = (i: number) => Boolean(pad.buttons[i]?.pressed);
      const justPressed = (i: number) => {
        const cur = btn(i);
        const was = Boolean(prevButtons[i]);
        prevButtons[i] = cur;
        return cur && !was;
      };

      const lx = pad.axes[0] ?? 0;
      const ly = pad.axes[1] ?? 0;
      const rx = pad.axes[2] ?? 0;
      const ry = pad.axes[3] ?? 0;
      const deadzone = 0.48;

      let dir: "up" | "down" | "left" | "right" | null = null;
      if (btn(12) || ly < -deadzone) dir = "up";
      else if (btn(13) || ly > deadzone) dir = "down";
      else if (btn(14) || lx < -deadzone) dir = "left";
      else if (btn(15) || lx > deadzone) dir = "right";

      if (dir) {
        markGamepadActive(pad.id);
        if (dir !== holdDir) {
          holdDir = dir;
          moveSpatialFocus(dir);
          nextRepeatAt = now + 320;
        } else if (now >= nextRepeatAt) {
          moveSpatialFocus(dir);
          nextRepeatAt = now + 110;
        }
      } else {
        holdDir = null;
      }

      // Right stick vertical scrolling
      if (Math.abs(ry) > 0.28 || Math.abs(rx) > 0.55) {
        if (Math.abs(ry) > 0.28) {
          markGamepadActive(pad.id);
          scrollActiveContainer(ry * 16);
        }
      }

      // A (0): Confirm / Click focused element
      if (justPressed(0)) {
        markGamepadActive(pad.id);
        const root = getActiveScopeRoot();
        const active = document.activeElement as HTMLElement | null;
        if (active && root.contains(active) && isVisibleElement(active)) {
          active.click();
        } else {
          const list = getFocusableElements(root);
          list[0]?.focus();
        }
      }

      // B (1): Back / Close active modal
      if (justPressed(1)) {
        markGamepadActive(pad.id);
        const hasModal =
          document.querySelector(".modal-backdrop, .frost-overlay, .showcase-overlay") !== null;
        if (hasModal) {
          window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        } else if (onBackRef.current) {
          onBackRef.current();
        }
      }

      // X (2): Quick Play focused game tile (if a play trigger is inside focused card)
      if (justPressed(2)) {
        markGamepadActive(pad.id);
        const active = document.activeElement as HTMLElement | null;
        const card = active?.closest(".game-frame-card, .list-game-row, .frost-card");
        const playBtn = card?.querySelector<HTMLElement>(
          ".frame-play-btn, .list-play-btn, [data-gamepad-play]"
        );
        playBtn?.click();
      }

      // LB (4) / RB (5): Switch main sidebar tabs (when no modal is open)
      const lb = justPressed(4);
      const rb = justPressed(5);
      if (lb || rb) {
        markGamepadActive(pad.id);
        const hasModal =
          document.querySelector(".modal-backdrop, .frost-overlay, .showcase-overlay") !== null;
        if (!hasModal && cycleMainTabRef.current) {
          cycleMainTabRef.current(rb ? 1 : -1);
        }
      }

      // LT (6) / RT (7): Switch sub-tabs inside current view
      const lt = justPressed(6);
      const rt = justPressed(7);
      if (lt || rt) {
        markGamepadActive(pad.id);
        cycleVisibleSubTabs(rt ? 1 : -1);
      }

      rafId = requestAnimationFrame(loop);
    };

    const startIfConnected = () => {
      const pad = getPrimaryPad();
      if (pad) {
        setState((prev) =>
          prev.connected ? prev : { connected: true, active: false, controllerName: pad.id }
        );
        if (!rafId && isWindowInteractive()) {
          rafId = requestAnimationFrame(loop);
        }
      }
    };

    const onConnect = () => startIfConnected();
    const onDisconnect = () => {
      if (!getPrimaryPad()) {
        stopLoop();
        document.body.classList.remove("gamepad-active");
        setState({ connected: false, active: false, controllerName: "" });
      }
    };
    const onWindowBlur = () => {
      stopLoop();
      holdDir = null;
    };
    const onWindowFocus = () => {
      startIfConnected();
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        onWindowBlur();
      } else {
        startIfConnected();
      }
    };

    window.addEventListener("gamepadconnected", onConnect);
    window.addEventListener("gamepaddisconnected", onDisconnect);
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("focus", onWindowFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    startIfConnected();

    return () => {
      mounted = false;
      stopLoop();
      window.removeEventListener("gamepadconnected", onConnect);
      window.removeEventListener("gamepaddisconnected", onDisconnect);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("focus", onWindowFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("mousemove", handleMouseMove);
      document.body.classList.remove("gamepad-active");
    };
  }, [enabled]);

  return state;
}
