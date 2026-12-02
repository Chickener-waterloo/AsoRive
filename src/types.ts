export type GameSource =
  | "steam"
  | "epic"
  | "ea"
  | "ubisoft"
  | "gog"
  | "xbox"
  | "battlenet"
  | "riot"
  | "rockstar"
  | "custom";

export interface GameInfo {
  id: string;
  name: string;
  install_path: string;
  source: GameSource;
  steam_app_id: string | null;
  size_bytes: number;
  matched_profile: string | null;
  anti_cheat: string | null;
}

export type TrimCategory =
  | "languages"
  | "boot_videos"
  | "optional_videos"
  | "redist_bloat"
  | "large_media";

export type SafetyLevel = "safe" | "caution" | "manual";

export interface TrimCandidate {
  id: string;
  relative_path: string;
  full_path: string;
  file_name: string;
  size_bytes: number;
  category: TrimCategory;
  safety: SafetyLevel;
  reason: string;
  matched_by: "curated" | "heuristic" | string;
  detected_language: string | null;
  is_video: boolean;
  recommended_selected: boolean;
}

export interface CategorySummary {
  category: TrimCategory;
  file_count: number;
  total_bytes: number;
}

export interface ScanResult {
  game: GameInfo;
  total_game_bytes: number;
  total_files_scanned: number;
  reclaimable_safe_bytes: number;
  reclaimable_total_bytes: number;
  scan_duration_ms: number;
  matched_profile_name: string | null;
  matched_profile_notes: string | null;
  candidates: TrimCandidate[];
  category_summaries: CategorySummary[];
}

export type RemovalMode = "quarantine" | "recycle_bin" | "permanent";

export interface TrimFileInput {
  full_path: string;
  relative_path: string;
  category: string;
  is_video: boolean;
}

export interface TrimRequest {
  game_id: string;
  game_name: string;
  game_path: string;
  files: TrimFileInput[];
  mode: RemovalMode;
  create_video_stubs: boolean;
}

export interface TrimReport {
  batch_id: string | null;
  mode: RemovalMode;
  processed_count: number;
  failed_count: number;
  bytes_reclaimed: number;
  errors: string[];
}

export interface QuarantineEntry {
  original_path: string;
  relative_path: string;
  quarantine_path: string;
  size_bytes: number;
  category: string;
  stub_created: boolean;
  restored: boolean;
}

export interface QuarantineBatch {
  batch_id: string;
  game_id: string;
  game_name: string;
  game_path: string;
  created_at: string;
  total_bytes: number;
  entries: QuarantineEntry[];
}

export interface RestoreReport {
  restored_count: number;
  failed_count: number;
  bytes_restored: number;
  errors: string[];
}

export interface PurgeAllReport {
  purged_batches: number;
  failed_count: number;
  freed_bytes: number;
}

export interface GameProfileRule {
  pattern: string;
  category: TrimCategory;
  safety: SafetyLevel;
  reason: string;
  language_code: string | null;
  recommended_stub: boolean;
}

export interface GameProfile {
  id: string;
  name: string;
  steam_app_ids: string[];
  folder_keywords: string[];
  notes: string;
  builtin: boolean;
  rules: GameProfileRule[];
}

export type UsageLevel = 0 | 1 | 2 | 3;

export type FloatingTitleMode = "auto" | "official" | "custom_png" | "text" | "none";

export type FloatingTitleStyleId =
  | "cinematic"
  | "neon"
  | "arcade3d"
  | "glass_crest"
  | "epic_serif"
  | "cyber_slash"
  | "tactical_stencil"
  | "retro_chrome"
  | "minimal_art"
  | "comic_pop"
  | "metallic"
  | "gold_serif"
  | "cyber"
  | "glass_pill"
  | "minimal";

export interface FloatingTitleConfig {
  mode: FloatingTitleMode;
  style: FloatingTitleStyleId;
  text: string;
  subtitle?: string;
  font?: string;
  backing?: string;
  color: string;
  scale: number;
  bottom_offset: number;
  letter_spacing?: number;
  glow?: number;
  tilt?: number;
}

export type OptimizationProfile = "quality" | "balanced" | "performance";

export interface OptimizerPreferences {
  profile: OptimizationProfile;
  show_hardware_telemetry: boolean;
  show_system_tweaks: boolean;
  show_per_game_optimizer: boolean;
  default_high_perf_gpu: boolean;
  default_disable_fso: boolean;
  default_high_priority: boolean;
  show_config_finder: boolean;
  show_vendor_caches: boolean;
}

export interface GameDetailsOverride {
  display_name?: string | null;
  notes?: string | null;
  steam_app_id?: string | null;
  launch_exe?: string | null;
  launch_args?: string | null;
  high_priority_launch?: boolean;
  priority_class?: "normal" | "above_normal" | "high" | null;
  cpu_affinity?: string | null;
  env_vars?: string | null;
  last_played_at?: string | null;
  launch_count?: number;
}

export interface LaunchPlan {
  method: string;
  target: string | null;
  detected_exe: string | null;
  working_dir: string;
  engine_hint: string | null;
}

export interface LaunchResult {
  launched: boolean;
  method: string;
  target: string;
  high_priority_applied: boolean;
  last_played_at: string;
  launch_count: number;
}

export interface PowerPlanInfo {
  guid: string;
  name: string;
  is_active: boolean;
}

export interface CacheLocationInfo {
  id: string;
  label: string;
  bytes: number;
}

export interface DriveSpaceInfo {
  letter: string;
  total_bytes: number;
  free_bytes: number;
  used_percent: number;
}

export interface GameConfigFileInfo {
  name: string;
  path: string;
  source: string;
}

export interface SystemOptimizationStatus {
  cpu_name: string;
  cpu_logical_cores: number;
  gpu_names: string[];
  total_ram_mb: number;
  available_ram_mb: number;
  os_build: number;
  game_mode_enabled: boolean;
  game_dvr_enabled: boolean;
  hags_supported: boolean;
  hags_enabled: boolean;
  hags_unsupported_reason: string | null;
  windowed_opt_supported: boolean;
  windowed_opt_enabled: boolean;
  mouse_accel_disabled: boolean;
  visual_effects_reduced: boolean;
  background_apps_disabled: boolean;
  sticky_keys_disabled: boolean;
  game_bar_popup_disabled: boolean;
  notifications_silenced: boolean;
  active_power_plan_guid: string;
  active_power_plan_name: string;
  is_high_perf_power: boolean;
  has_high_perf_plan: boolean;
  has_ultimate_perf_plan: boolean;
  power_plans: PowerPlanInfo[];
  shader_cache_bytes: number;
  temp_cache_bytes: number;
  cache_breakdown: CacheLocationInfo[];
  drives: DriveSpaceInfo[];
  readiness_score: number;
  readiness_max: number;
}

export interface GameOptimizationState {
  game_id: string;
  detected_exe: string | null;
  effective_exe: string | null;
  launch_method: string;
  engine_hint: string | null;
  high_perf_gpu: boolean;
  gpu_preference: 0 | 1 | 2;
  disable_fullscreen_opt: boolean;
  high_dpi_override: boolean;
  high_priority_launch: boolean;
  priority_class: "normal" | "above_normal" | "high";
  cpu_affinity: string;
  env_vars: string;
  launch_args: string;
  recommended_args: string[];
  config_files: GameConfigFileInfo[];
}

export interface CacheCleanupReport {
  removed_files: number;
  skipped_files: number;
  freed_bytes: number;
}

export interface AppSettings {
  keep_languages: string[];
  quarantine_dir: string;
  default_removal_mode: RemovalMode;
  create_video_stubs_by_default: boolean;
  large_media_threshold_mb: number;
  custom_game_paths: string[];
  total_lifetime_saved_bytes: number;
  show_boot_screen: boolean;
  usage_level: UsageLevel;
  ignore_patterns: string[];
  enable_3d_frames: boolean;
  auto_select_caution: boolean;
  onboarding_completed: boolean;
  app_color: string;
  boot_gem_color: string;
  icon_color: string;
  game_platform_overrides: Record<string, string>;
  enabled_platforms: string[];
  steamgriddb_api_key: string;
  nexus_api_key?: string;
  floating_tile_logos: boolean;
  game_floating_titles: Record<string, FloatingTitleConfig>;
  ui_language: string;
  game_details_overrides?: Record<string, GameDetailsOverride>;
  hide_clean_games?: boolean;
  opt_onboarding_completed?: boolean;
  opt_prefs?: OptimizerPreferences;
}

export interface LanguageOption {
  code: string;
  label: string;
  native_name: string;
}

export interface SteamLibraryStatus {
  steam_found: boolean;
  steam_root: string | null;
  library_folders: string[];
  game_count: number;
  platform_counts?: Record<string, number>;
  detected_platforms?: string[];
  installed_platforms?: Record<string, boolean>;
}

export interface DiscoveryResponse {
  games: GameInfo[];
  steam_status: SteamLibraryStatus;
}

export interface AppFileEntry {
  id: string;
  label: string;
  description: string;
  path: string;
  is_file: boolean;
  exists: boolean;
}

export interface AppEnvironmentInfo {
  exe_path: string;
  desktop_shortcut_exists: boolean;
  desktop_shortcut_path: string;
  entries: AppFileEntry[];
}

export interface GamePhotoCandidate {
  id: string;
  label: string;
  data_uri: string;
}

export interface GamePhotoAssets {
  photos: GamePhotoCandidate[];
  logos: GamePhotoCandidate[];
  has_custom_saved: boolean;
}

export interface SeparatedTileArt {
  hero: string | null;
  logo: string | null;
  has_custom: boolean;
}

export interface RemoteArtItem {
  id: string;
  label: string;
  thumb_url: string;
  full_url: string;
  width: number;
  height: number;
  style: string;
}

export interface SteamGridDbAssetsResponse {
  has_api_key: boolean;
  source: string;
  matched_game_name: string | null;
  matched_game_id: number | null;
  grids: RemoteArtItem[];
  heroes: RemoteArtItem[];
  logos: RemoteArtItem[];
  error: string | null;
}

export interface ModCommunityMapping {
  game_id: string;
  thunderstore_community: string | null;
  thunderstore_url: string | null;
  nexus_domain: string | null;
  nexus_url: string;
  preferred_platform: "thunderstore" | "nexus" | string;
  thunderstore_mod_count: number | null;
  nexus_mod_count: number | null;
  mod_loader_detected: string | null;
  mods_folder_path: string;
}

export interface ModPlatformCounts {
  thunderstore_count: number | null;
  nexus_count: number | null;
  preferred_platform: "thunderstore" | "nexus" | string;
}

export interface ModSearchPage {
  items: RemoteModPackage[];
  total: number;
  has_more: boolean;
}

export interface RemoteModPackage {
  id: string;
  source: "thunderstore" | "nexus" | string;
  name: string;
  author: string;
  version: string;
  summary: string;
  icon_url: string | null;
  downloads: number;
  endorsements: number;
  website_url: string;
  download_url: string | null;
  dependencies: string[];
  categories: string[];
  updated_at: string | null;
}

export interface InstalledModRecord {
  id: string;
  game_id: string;
  game_path: string;
  name: string;
  author: string;
  version: string;
  source: string;
  enabled: boolean;
  installed_at: string;
  website_url: string | null;
  files: string[];
  total_bytes: number;
  managed: boolean;
}

export interface ModInstallResult {
  record: InstalledModRecord;
  extracted_files: number;
  install_root: string;
}

export interface NexusUserStatus {
  connected: boolean;
  username: string | null;
  is_premium: boolean;
  is_supporter: boolean;
}
