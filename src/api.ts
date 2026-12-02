import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  AppEnvironmentInfo,
  AppSettings,
  CacheCleanupReport,
  DiscoveryResponse,
  GameInfo,
  GameOptimizationState,
  GamePhotoAssets,
  GameProfile,
  InstalledModRecord,
  LanguageOption,
  LaunchPlan,
  LaunchResult,
  ModCommunityMapping,
  ModInstallResult,
  ModPlatformCounts,
  ModSearchPage,
  NexusUserStatus,
  PurgeAllReport,
  QuarantineBatch,
  RemoteModPackage,
  RestoreReport,
  ScanResult,
  SeparatedTileArt,
  SteamGridDbAssetsResponse,
  SystemOptimizationStatus,
  TrimReport,
  TrimRequest,
} from "./types";

export const api = {
  getSettings: () => invoke<AppSettings>("get_settings"),

  updateSettings: (newSettings: AppSettings) =>
    invoke<AppSettings>("update_settings", { newSettings }),

  getSupportedLanguages: () => invoke<LanguageOption[]>("get_supported_languages"),

  discoverLibrary: () => invoke<DiscoveryResponse>("discover_library"),

  checkInstalledPlatforms: () =>
    invoke<Record<string, boolean>>("check_installed_platforms"),

  addCustomGameFolder: (folderPath: string) =>
    invoke<AppSettings>("add_custom_game_folder", { folderPath }),

  removeCustomGameFolder: (folderPath: string) =>
    invoke<AppSettings>("remove_custom_game_folder", { folderPath }),

  replaceCustomGameFolder: (oldPath: string, newPath: string) =>
    invoke<AppSettings>("replace_custom_game_folder", { oldPath, newPath }),

  scanGameFolder: (game: GameInfo) => invoke<ScanResult>("scan_game_folder", { game }),

  trimGameFiles: (request: TrimRequest) => invoke<TrimReport>("trim_game_files", { request }),

  getQuarantineBatches: () => invoke<QuarantineBatch[]>("get_quarantine_batches"),

  restoreQuarantineBatch: (batchId: string) =>
    invoke<RestoreReport>("restore_quarantine_batch", { batchId }),

  restoreQuarantineFile: (batchId: string, relativePath: string) =>
    invoke<RestoreReport>("restore_quarantine_file", { batchId, relativePath }),

  purgeQuarantineBatch: (batchId: string) =>
    invoke<number>("purge_quarantine_batch", { batchId }),

  purgeAllQuarantineBatches: () =>
    invoke<PurgeAllReport>("purge_all_quarantine_batches"),

  getProfiles: () => invoke<GameProfile[]>("get_profiles"),

  saveProfile: (profile: GameProfile) => invoke<GameProfile>("save_profile", { profile }),

  deleteProfile: (profileId: string) => invoke<void>("delete_profile", { profileId }),

  revealInExplorer: (targetPath: string) =>
    invoke<void>("reveal_in_explorer", { targetPath }),

  getGameArtwork: (game: GameInfo) =>
    invoke<string | null>("get_game_artwork", { game }),

  getGamesArtworkBatch: (games: GameInfo[]) =>
    invoke<Record<string, string | null>>("get_games_artwork_batch", { games }),

  setCustomGameArtwork: (gameId: string, imagePath: string) =>
    invoke<string>("set_custom_game_artwork", { gameId, imagePath }),

  saveCraftedGameArtwork: (gameId: string, pngDataUri: string) =>
    invoke<string>("save_crafted_game_artwork", { gameId, pngDataUri }),

  resetCustomGameArtwork: (game: GameInfo) =>
    invoke<string | null>("reset_custom_game_artwork", { game }),

  getGamePhotoAssets: (game: GameInfo) =>
    invoke<GamePhotoAssets>("get_game_photo_assets", { game }),

  readImageAsDataUri: (imagePath: string) =>
    invoke<string>("read_image_as_data_uri", { imagePath }),

  fetchOnlineArtworkBatch: (games: GameInfo[]) =>
    invoke<Record<string, string>>("fetch_online_artwork_batch", { games }),

  getSeparatedTileArtBatch: (games: GameInfo[]) =>
    invoke<Record<string, SeparatedTileArt>>("get_separated_tile_art_batch", { games }),

  fetchSeparatedOnlineArtBatch: (games: GameInfo[]) =>
    invoke<Record<string, SeparatedTileArt>>("fetch_separated_online_art_batch", {
      games,
    }),

  searchSteamGridDbAssets: (game: GameInfo, customQuery?: string) =>
    invoke<SteamGridDbAssetsResponse>("search_steamgriddb_assets", {
      game,
      customQuery: customQuery?.trim() ? customQuery.trim() : null,
    }),

  fetchRemoteImageAsDataUri: (url: string) =>
    invoke<string>("fetch_remote_image_as_data_uri", { url }),

  testAndSaveSteamGridDbKey: (apiKey: string) =>
    invoke<AppSettings>("test_and_save_steamgriddb_key", { apiKey }),

  openSteamGridDbApiPage: () => invoke<void>("open_steamgriddb_api_page"),

  getCustomPlatformIcons: () =>
    invoke<Record<string, string>>("get_custom_platform_icons"),

  setCustomPlatformIcon: (gameId: string, imagePath: string) =>
    invoke<string>("set_custom_platform_icon", { gameId, imagePath }),

  removeCustomPlatformIcon: (gameId: string) =>
    invoke<void>("remove_custom_platform_icon", { gameId }),

  getCustomFloatingLogos: () =>
    invoke<Record<string, string>>("get_custom_floating_logos"),

  saveCustomFloatingLogo: (gameId: string, dataUri: string) =>
    invoke<string>("save_custom_floating_logo", { gameId, dataUri }),

  removeCustomFloatingLogo: (gameId: string) =>
    invoke<void>("remove_custom_floating_logo", { gameId }),

  getAppEnvironment: () => invoke<AppEnvironmentInfo>("get_app_environment"),

  createDesktopShortcut: () => invoke<string>("create_desktop_shortcut"),

  removeDesktopShortcut: () => invoke<void>("remove_desktop_shortcut"),

  openAppLocation: (targetPath: string, isFile: boolean) =>
    invoke<void>("open_app_location", { targetPath, isFile }),

  resolveGameLaunchPlan: (game: GameInfo) =>
    invoke<LaunchPlan>("resolve_game_launch_plan", { game }),

  launchGame: (game: GameInfo) => invoke<LaunchResult>("launch_game", { game }),

  getSystemOptimizationStatus: () =>
    invoke<SystemOptimizationStatus>("get_system_optimization_status"),

  setWindowsGameMode: (enabled: boolean) =>
    invoke<SystemOptimizationStatus>("set_windows_game_mode", { enabled }),

  setGameDvrDisabled: (disabled: boolean) =>
    invoke<SystemOptimizationStatus>("set_game_dvr_disabled", { disabled }),

  setPowerPlanMode: (highPerf: boolean) =>
    invoke<SystemOptimizationStatus>("set_power_plan_mode", { highPerf }),

  setWindowedOptimizations: (enabled: boolean) =>
    invoke<SystemOptimizationStatus>("set_windowed_optimizations", { enabled }),

  setMouseAccelerationDisabled: (disabled: boolean) =>
    invoke<SystemOptimizationStatus>("set_mouse_acceleration_disabled", { disabled }),

  setVisualEffectsReduced: (reduced: boolean) =>
    invoke<SystemOptimizationStatus>("set_visual_effects_reduced", { reduced }),

  setBackgroundAppsDisabled: (disabled: boolean) =>
    invoke<SystemOptimizationStatus>("set_background_apps_disabled", { disabled }),

  setStickyKeysDisabled: (disabled: boolean) =>
    invoke<SystemOptimizationStatus>("set_sticky_keys_disabled", { disabled }),

  setGameBarPopupDisabled: (disabled: boolean) =>
    invoke<SystemOptimizationStatus>("set_game_bar_popup_disabled", { disabled }),

  setNotificationsSilenced: (silenced: boolean) =>
    invoke<SystemOptimizationStatus>("set_notifications_silenced", { silenced }),

  activatePowerPlanGuid: (guid: string) =>
    invoke<SystemOptimizationStatus>("activate_power_plan_guid", { guid }),

  unlockUltimatePerformancePlan: () =>
    invoke<SystemOptimizationStatus>("unlock_ultimate_performance_plan"),

  applyOptimizationProfile: (profile: "quality" | "balanced" | "performance") =>
    invoke<SystemOptimizationStatus>("apply_optimization_profile", { profile }),

  openWindowsGraphicsSettings: () => invoke<void>("open_windows_graphics_settings"),

  openWindowsTool: (
    toolId:
      | "graphics"
      | "gamemode"
      | "display"
      | "startup"
      | "power"
      | "storage"
      | "sound"
      | "appsfeatures"
  ) => invoke<void>("open_windows_tool", { toolId }),

  flushDnsCache: () => invoke<void>("flush_dns_cache"),

  cleanShaderAndTempCaches: () =>
    invoke<CacheCleanupReport>("clean_shader_and_temp_caches"),

  cleanCacheTarget: (targetId: "all" | "d3d" | "nvidia" | "amd" | "temp") =>
    invoke<CacheCleanupReport>("clean_cache_target", { targetId }),

  inspectGameOptimization: (game: GameInfo) =>
    invoke<GameOptimizationState>("inspect_game_optimization", { game }),

  inspectGamesOptimizationBatch: (games: GameInfo[]) =>
    invoke<GameOptimizationState[]>("inspect_games_optimization_batch", { games }),

  setGameGpuPreference: (exePath: string, highPerf: boolean) =>
    invoke<void>("set_game_gpu_preference", { exePath, highPerf }),

  setGameGpuPreferenceMode: (exePath: string, mode: 0 | 1 | 2) =>
    invoke<void>("set_game_gpu_preference_mode", { exePath, mode }),

  setGameFullscreenOpt: (exePath: string, disableFso: boolean) =>
    invoke<void>("set_game_fullscreen_opt", { exePath, disableFso }),

  setGameHighDpiOverride: (exePath: string, enabled: boolean) =>
    invoke<void>("set_game_high_dpi_override", { exePath, enabled }),

  pickExecutableFile: async (title: string): Promise<string | null> => {
    const selected = await open({
      directory: false,
      multiple: false,
      title,
      filters: [
        {
          name: "Executables",
          extensions: ["exe", "bat", "cmd"],
        },
      ],
    });
    return typeof selected === "string" ? selected : null;
  },

  pickFolder: async (title: string): Promise<string | null> => {
    const selected = await open({
      directory: true,
      multiple: false,
      title,
    });
    return typeof selected === "string" ? selected : null;
  },

  pickImageFile: async (title: string): Promise<string | null> => {
    const selected = await open({
      directory: false,
      multiple: false,
      title,
      filters: [
        {
          name: "Images",
          extensions: ["png", "jpg", "jpeg", "webp"],
        },
      ],
    });
    return typeof selected === "string" ? selected : null;
  },

  pickModArchive: async (title: string): Promise<string | null> => {
    const selected = await open({
      directory: false,
      multiple: false,
      title,
      filters: [
        {
          name: "Mod Archives (.zip)",
          extensions: ["zip"],
        },
      ],
    });
    return typeof selected === "string" ? selected : null;
  },

  resolveGameModMapping: (game: GameInfo) =>
    invoke<ModCommunityMapping>("resolve_game_mod_mapping", { game }),

  discoverGameModMapping: (game: GameInfo) =>
    invoke<ModCommunityMapping>("discover_game_mod_mapping", { game }),

  getModPlatformCounts: (
    thunderstoreCommunity: string | null,
    nexusDomain: string | null,
    fallbackTs: number | null,
    fallbackNx: number | null
  ) =>
    invoke<ModPlatformCounts>("get_mod_platform_counts", {
      thunderstoreCommunity,
      nexusDomain,
      fallbackTs,
      fallbackNx,
    }),

  searchThunderstoreMods: (
    community: string,
    query: string,
    offset = 0,
    limit = 24
  ) =>
    invoke<ModSearchPage>("search_thunderstore_mods", {
      community,
      query,
      offset,
      limit,
    }),

  testAndSaveNexusKey: (apiKey: string) =>
    invoke<[AppSettings, NexusUserStatus]>("test_and_save_nexus_key", { apiKey }),

  getNexusAccountStatus: () =>
    invoke<NexusUserStatus>("get_nexus_account_status"),

  browseNexusMods: (
    domain: string,
    mode: "trending" | "latest_added" | "latest_updated",
    query: string,
    offset = 0,
    limit = 24
  ) =>
    invoke<ModSearchPage>("browse_nexus_mods", {
      domain,
      mode,
      query,
      offset,
      limit,
    }),

  openModStorePage: (url: string) => invoke<void>("open_mod_store_page", { url }),

  openNexusApiPage: () => invoke<void>("open_nexus_api_page"),

  installThunderstoreMod: (game: GameInfo, pkg: RemoteModPackage) =>
    invoke<ModInstallResult>("install_thunderstore_mod", { game, pkg }),

  installLocalModArchive: (game: GameInfo, zipPath: string, source: "nexus" | "local") =>
    invoke<ModInstallResult>("install_local_mod_archive", { game, zipPath, source }),

  listInstalledMods: (game: GameInfo) =>
    invoke<InstalledModRecord[]>("list_installed_mods", { game }),

  toggleInstalledMod: (gameId: string, modId: string, enabled: boolean) =>
    invoke<InstalledModRecord>("toggle_installed_mod", { gameId, modId, enabled }),

  uninstallInstalledMod: (gameId: string, modId: string) =>
    invoke<void>("uninstall_installed_mod", { gameId, modId }),
};
