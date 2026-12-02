import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type {
  AppSettings,
  FloatingTitleConfig,
  GameInfo,
  NexusUserStatus,
  RemovalMode,
  ScanResult,
  SeparatedTileArt,
} from "../types";
import { useI18n } from "../utils/i18n";
import { AsoRiveLogo } from "./AsoRiveLogo";
import {
  GameFrame3D,
  type ReclaimEstimate,
  type TilePlatformTab,
} from "./GameFrame3D";
import type { PlatformId } from "./PlatformIcons";
import type { GameLaunchOptionsPatch } from "./GameOptimizeTab";
import { ScannerView } from "./ScannerView";

export interface TileOriginRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface GameFrostModalProps {
  game: GameInfo;
  groupKey?: string;
  originRect: TileOriginRect;
  localArtwork: string | null | undefined;
  separatedArt?: SeparatedTileArt | null;
  floatingTitleConfig?: FloatingTitleConfig | null;
  customFloatingLogo?: string | null;
  platformId?: PlatformId;
  customPlatformIcon?: string | null;
  platformVariants?: GameInfo[];
  platformTabs?: TilePlatformTab[];
  estimatesMap?: Record<string, ReclaimEstimate>;
  customPlatformIcons?: Record<string, string>;
  onSwitchVariant?: (game: GameInfo) => void;
  estimate?: ReclaimEstimate;
  scanResult: ScanResult | null;
  isScanning: boolean;
  isTrimming: boolean;
  isLaunching?: boolean;
  settings: AppSettings;
  gameNote?: string | null;
  onCloseComplete: () => void;
  onRescan: () => void;
  onRevealPath: (path: string) => void;
  onChangeArtwork: () => void;
  onEditDetails?: () => void;
  onLaunchGame?: () => void;
  onSaveGameLaunchOptions?: (
    game: GameInfo,
    patch: GameLaunchOptionsPatch
  ) => Promise<void>;
  onSwitchToFullCustomizability?: () => Promise<void>;
  onSaveNexusKey?: (apiKey: string) => Promise<NexusUserStatus>;
  onNotify?: (text: string, isError?: boolean) => void;
  onExecuteTrim: (
    selectedIds: string[],
    mode: RemovalMode,
    createVideoStubs: boolean
  ) => Promise<void>;
}

type ModalStage = "floating" | "unfolding" | "open" | "closing";

export function GameFrostModal({
  game,
  groupKey,
  originRect,
  localArtwork,
  separatedArt,
  floatingTitleConfig,
  customFloatingLogo,
  platformId,
  customPlatformIcon,
  platformVariants,
  platformTabs,
  estimatesMap,
  customPlatformIcons,
  onSwitchVariant,
  estimate,
  scanResult,
  isScanning,
  isTrimming,
  isLaunching = false,
  settings,
  gameNote,
  onCloseComplete,
  onRescan,
  onRevealPath,
  onChangeArtwork,
  onEditDetails,
  onLaunchGame,
  onSaveGameLaunchOptions,
  onSwitchToFullCustomizability,
  onSaveNexusKey,
  onNotify,
  onExecuteTrim,
}: GameFrostModalProps) {
  const { t } = useI18n();
  const [stage, setStage] = useState<ModalStage>("floating");
  const flyerRef = useRef<HTMLDivElement | null>(null);
  const spinCardRef = useRef<HTMLDivElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const closingRef = useRef(false);

  const clearTimers = useCallback(() => {
    for (const t of timersRef.current) window.clearTimeout(t);
    timersRef.current = [];
  }, []);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  // Target rect for the floating card in the dead center of the viewport
  const getCenterRect = useCallback((): TileOriginRect => {
    const scale = Math.min(
      1.26,
      (window.innerHeight * 0.42) / Math.max(1, originRect.height)
    );
    const width = originRect.width * scale;
    const height = originRect.height * scale;
    return {
      left: (window.innerWidth - width) / 2,
      top: (window.innerHeight - height) / 2,
      width,
      height,
    };
  }, [originRect.height, originRect.width]);

  const requestClose = useCallback(() => {
    if (closingRef.current || isTrimming) return;
    closingRef.current = true;
    clearTimers();
    setStage("closing");
  }, [clearTimers, isTrimming]);

  // Close cleanly on Escape (unless a portaled child confirmation/showcase modal is open)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (document.querySelector(".modal-backdrop")) return;
      e.preventDefault();
      requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requestClose]);

  // Stage 1: Tile lifts off the grid, floats into center, and smoothly spins 180° onto its back
  useLayoutEffect(() => {
    if (stage !== "floating") return;
    const flyer = flyerRef.current;
    const card = spinCardRef.current;
    if (!flyer || !card) return;

    const target = getCenterRect();
    const fromCenterX = originRect.left + originRect.width / 2;
    const fromCenterY = originRect.top + originRect.height / 2;
    const toCenterX = target.left + target.width / 2;
    const toCenterY = target.top + target.height / 2;
    const dx = fromCenterX - toCenterX;
    const dy = fromCenterY - toCenterY;
    const sx = originRect.width / Math.max(1, target.width);
    const sy = originRect.height / Math.max(1, target.height);

    flyer.style.left = `${target.left}px`;
    flyer.style.top = `${target.top}px`;
    flyer.style.width = `${target.width}px`;
    flyer.style.height = `${target.height}px`;

    flyer.getAnimations().forEach((a) => a.cancel());
    flyer.animate(
      [
        {
          transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`,
          opacity: 1,
        },
        {
          transform: "translate3d(0, -10px, 0) scale(1.04)",
          opacity: 1,
          offset: 0.68,
        },
        {
          transform: "translate3d(0, 0, 0) scale(1)",
          opacity: 1,
        },
      ],
      {
        duration: 440,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "forwards",
      }
    );

    // Smooth 3D Y-axis spin onto the back of the tile
    card.getAnimations().forEach((a) => a.cancel());
    card.animate(
      [
        { transform: "rotateY(0deg) rotateX(0deg)" },
        { transform: "rotateY(96deg) rotateX(5deg)", offset: 0.48 },
        { transform: "rotateY(180deg) rotateX(0deg)" },
      ],
      {
        duration: 460,
        easing: "cubic-bezier(0.25, 0.9, 0.3, 1)",
        fill: "forwards",
      }
    );

    schedule(() => {
      if (!closingRef.current) setStage("unfolding");
    }, 450);
  }, [getCenterRect, originRect, schedule, stage]);

  // Stage 2: Spun card back smoothly expands & crossfades directly into the Frosted Fix Screen
  useLayoutEffect(() => {
    if (stage !== "unfolding") return;
    const flyer = flyerRef.current;
    if (flyer) {
      flyer.getAnimations().forEach((a) => a.cancel());
      flyer.animate(
        [
          { transform: "translate3d(0, 0, 0) scale(1)", opacity: 1 },
          { transform: "translate3d(0, 0, 0) scale(1.18)", opacity: 0 },
        ],
        {
          duration: 260,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "forwards",
        }
      );
    }

    schedule(() => {
      if (!closingRef.current) setStage("open");
    }, 280);
  }, [schedule, stage]);

  // Stage 3: Closing — tile spins smoothly from its back back to its front cover while gliding into its live grid slot
  useLayoutEffect(() => {
    if (stage !== "closing") return;
    const flyer = flyerRef.current;
    const card = spinCardRef.current;
    if (!flyer || !card) {
      onCloseComplete();
      return;
    }

    const fromRect = getCenterRect();
    const liveSlot =
      (groupKey
        ? document.querySelector<HTMLElement>(
            `[data-game-group-key="${CSS.escape(groupKey)}"]`
          )
        : null) ??
      document.querySelector<HTMLElement>(
        `[data-game-tile-id="${CSS.escape(game.id)}"]`
      );
    const destRect = liveSlot
      ? (() => {
          const r = liveSlot.getBoundingClientRect();
          return { left: r.left, top: r.top, width: r.width, height: r.height };
        })()
      : originRect;

    const fromCenterX = fromRect.left + fromRect.width / 2;
    const fromCenterY = fromRect.top + fromRect.height / 2;
    const toCenterX = destRect.left + destRect.width / 2;
    const toCenterY = destRect.top + destRect.height / 2;
    const dx = fromCenterX - toCenterX;
    const dy = fromCenterY - toCenterY;
    const sx = fromRect.width / Math.max(1, destRect.width);
    const sy = fromRect.height / Math.max(1, destRect.height);

    flyer.style.left = `${destRect.left}px`;
    flyer.style.top = `${destRect.top}px`;
    flyer.style.width = `${destRect.width}px`;
    flyer.style.height = `${destRect.height}px`;

    flyer.getAnimations().forEach((a) => a.cancel());
    flyer.animate(
      [
        {
          transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`,
          opacity: 1,
        },
        {
          transform: "translate3d(0, 0, 0) scale(1)",
          opacity: 1,
        },
      ],
      {
        duration: 360,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "forwards",
      }
    );

    // Spin smoothly back from the card back (180deg) to the front cover (0deg)
    card.getAnimations().forEach((a) => a.cancel());
    card.animate(
      [
        { transform: "rotateY(180deg) rotateX(0deg)" },
        { transform: "rotateY(84deg) rotateX(-4deg)", offset: 0.45 },
        { transform: "rotateY(0deg) rotateX(0deg)" },
      ],
      {
        duration: 360,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "forwards",
      }
    );

    schedule(onCloseComplete, 370);
  }, [game.id, getCenterRect, groupKey, onCloseComplete, originRect, schedule, stage]);

  const showSheet = stage === "unfolding" || stage === "open";
  const showFlyer = stage !== "open";

  return (
    <div
      className={`frost-overlay ${stage === "closing" ? "is-closing" : "is-active"}`}
      onClick={requestClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${game.name} cleaner`}
    >
      {/* Frosted glass backdrop over the live Games Library */}
      <div className="frost-backdrop" />

      {/* Centered Frosted Fix / Scanner Sheet (unfolds from the spun back of the tile) */}
      <div
        className={`frost-fix-sheet ${showSheet ? "is-visible" : ""} ${
          stage === "closing" ? "is-closing" : ""
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <ScannerView
          game={game}
          localArtwork={localArtwork}
          scanResult={scanResult}
          isScanning={isScanning}
          isTrimming={isTrimming}
          isLaunching={isLaunching}
          settings={settings}
          gameNote={gameNote}
          platformVariants={platformVariants}
          estimatesMap={estimatesMap}
          customPlatformIcons={customPlatformIcons}
          onSwitchVariant={onSwitchVariant}
          isFrostedModal
          onBack={requestClose}
          onRescan={onRescan}
          onRevealPath={onRevealPath}
          onChangeArtwork={onChangeArtwork}
          onEditDetails={onEditDetails}
          onLaunchGame={onLaunchGame}
          onSaveGameLaunchOptions={onSaveGameLaunchOptions}
          onSwitchToFullCustomizability={onSwitchToFullCustomizability}
          onSaveNexusKey={onSaveNexusKey}
          onNotify={onNotify}
          onExecuteTrim={onExecuteTrim}
        />
      </div>

      {/* 3D Two-Sided Spinning Tile Flyer */}
      {showFlyer && (
        <div
          ref={flyerRef}
          className={`frost-flying-tile ${stage === "floating" ? "is-centered" : ""}`}
          onClick={(e) => e.stopPropagation()}
          aria-hidden="true"
        >
          <div ref={spinCardRef} className="frost-spin-card">
            <div className="frost-spin-face frost-spin-front">
              <GameFrame3D
                game={game}
                localArtwork={localArtwork}
                separatedArt={separatedArt}
                floatingTitleMode={settings.floating_tile_logos}
                floatingTitleConfig={floatingTitleConfig}
                customFloatingLogo={customFloatingLogo}
                estimate={estimate}
                platformId={platformId}
                customPlatformIcon={customPlatformIcon}
                platformTabs={platformTabs}
                disable3D
                variant="tile"
              />
            </div>

            <div className="frost-spin-face frost-spin-back">
              <div className="frost-back-glow" />
              <div className="frost-back-sheen" />
              <div className="frost-back-crest">
                <AsoRiveLogo size={42} colorId={settings.icon_color} />
              </div>
              <div className="frost-back-title">{game.name}</div>
              <div className="frost-back-sub">{t("opening_cleaner")}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
