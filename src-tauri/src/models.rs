use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum GameSource {
    Steam,
    Epic,
    Ea,
    Ubisoft,
    Gog,
    Xbox,
    Battlenet,
    Riot,
    Rockstar,
    Custom,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameInfo {
    pub id: String,
    pub name: String,
    pub install_path: String,
    pub source: GameSource,
    pub steam_app_id: Option<String>,
    pub size_bytes: u64,
    pub matched_profile: Option<String>,
    pub anti_cheat: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum TrimCategory {
    Languages,
    BootVideos,
    OptionalVideos,
    RedistBloat,
    LargeMedia,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SafetyLevel {
    Safe,
    Caution,
    Manual,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrimCandidate {
    pub id: String,
    pub relative_path: String,
    pub full_path: String,
    pub file_name: String,
    pub size_bytes: u64,
    pub category: TrimCategory,
    pub safety: SafetyLevel,
    pub reason: String,
    pub matched_by: String,
    pub detected_language: Option<String>,
    pub is_video: bool,
    pub recommended_selected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CategorySummary {
    pub category: TrimCategory,
    pub file_count: usize,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanResult {
    pub game: GameInfo,
    pub total_game_bytes: u64,
    pub total_files_scanned: usize,
    pub reclaimable_safe_bytes: u64,
    pub reclaimable_total_bytes: u64,
    pub scan_duration_ms: u64,
    pub matched_profile_name: Option<String>,
    pub matched_profile_notes: Option<String>,
    pub candidates: Vec<TrimCandidate>,
    pub category_summaries: Vec<CategorySummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RemovalMode {
    Quarantine,
    RecycleBin,
    Permanent,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrimFileInput {
    pub full_path: String,
    pub relative_path: String,
    pub category: String,
    pub is_video: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrimRequest {
    pub game_id: String,
    pub game_name: String,
    pub game_path: String,
    pub files: Vec<TrimFileInput>,
    pub mode: RemovalMode,
    pub create_video_stubs: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrimReport {
    pub batch_id: Option<String>,
    pub mode: RemovalMode,
    pub processed_count: usize,
    pub failed_count: usize,
    pub bytes_reclaimed: u64,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuarantineEntry {
    pub original_path: String,
    pub relative_path: String,
    pub quarantine_path: String,
    pub size_bytes: u64,
    pub category: String,
    pub stub_created: bool,
    pub restored: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuarantineBatch {
    pub batch_id: String,
    pub game_id: String,
    pub game_name: String,
    pub game_path: String,
    pub created_at: String,
    pub total_bytes: u64,
    pub entries: Vec<QuarantineEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RestoreReport {
    pub restored_count: usize,
    pub failed_count: usize,
    pub bytes_restored: u64,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PurgeAllReport {
    pub purged_batches: usize,
    pub failed_count: usize,
    pub freed_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameProfileRule {
    pub pattern: String,
    pub category: TrimCategory,
    pub safety: SafetyLevel,
    pub reason: String,
    pub language_code: Option<String>,
    #[serde(default)]
    pub recommended_stub: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameProfile {
    pub id: String,
    pub name: String,
    pub steam_app_ids: Vec<String>,
    pub folder_keywords: Vec<String>,
    pub notes: String,
    #[serde(default)]
    pub builtin: bool,
    pub rules: Vec<GameProfileRule>,
}

fn default_true() -> bool {
    true
}

fn default_usage_level() -> u8 {
    2
}

fn default_theme_color() -> String {
    "amethyst".to_string()
}

fn default_floating_style() -> String {
    "cinematic".to_string()
}

fn default_auto_font() -> String {
    "auto".to_string()
}

fn default_none_str() -> String {
    "none".to_string()
}

fn default_glow_f32() -> f32 {
    0.72
}

fn default_white_hex() -> String {
    "#ffffff".to_string()
}

fn default_one_f32() -> f32 {
    1.0
}

fn default_bottom_offset() -> i32 {
    12
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FloatingTitleConfig {
    /// "auto" | "official" | "custom_png" | "text" | "none"
    pub mode: String,
    #[serde(default = "default_floating_style")]
    pub style: String,
    #[serde(default)]
    pub text: String,
    #[serde(default)]
    pub subtitle: String,
    #[serde(default = "default_auto_font")]
    pub font: String,
    #[serde(default = "default_none_str")]
    pub backing: String,
    #[serde(default = "default_white_hex")]
    pub color: String,
    #[serde(default = "default_one_f32")]
    pub scale: f32,
    #[serde(default = "default_bottom_offset")]
    pub bottom_offset: i32,
    #[serde(default)]
    pub letter_spacing: i32,
    #[serde(default = "default_glow_f32")]
    pub glow: f32,
    #[serde(default)]
    pub tilt: i32,
}

pub fn default_enabled_platforms() -> Vec<String> {
    vec![
        "steam".into(),
        "epic".into(),
        "ea".into(),
        "ubisoft".into(),
        "gog".into(),
        "xbox".into(),
        "battlenet".into(),
        "riot".into(),
        "rockstar".into(),
    ]
}

fn default_ui_language() -> String {
    "en".to_string()
}

fn default_opt_profile() -> String {
    "balanced".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct OptimizerPreferences {
    /// "quality" | "balanced" | "performance"
    #[serde(default = "default_opt_profile")]
    pub profile: String,
    #[serde(default = "default_true")]
    pub show_hardware_telemetry: bool,
    #[serde(default = "default_true")]
    pub show_system_tweaks: bool,
    #[serde(default = "default_true")]
    pub show_per_game_optimizer: bool,
    #[serde(default = "default_true")]
    pub default_high_perf_gpu: bool,
    #[serde(default)]
    pub default_disable_fso: bool,
    #[serde(default)]
    pub default_high_priority: bool,
    #[serde(default = "default_true")]
    pub show_config_finder: bool,
    #[serde(default = "default_true")]
    pub show_vendor_caches: bool,
}

impl Default for OptimizerPreferences {
    fn default() -> Self {
        Self {
            profile: default_opt_profile(),
            show_hardware_telemetry: true,
            show_system_tweaks: true,
            show_per_game_optimizer: true,
            default_high_perf_gpu: true,
            default_disable_fso: false,
            default_high_priority: false,
            show_config_finder: true,
            show_vendor_caches: true,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct GameDetailsOverride {
    pub display_name: Option<String>,
    pub notes: Option<String>,
    pub steam_app_id: Option<String>,
    pub launch_exe: Option<String>,
    pub launch_args: Option<String>,
    pub high_priority_launch: bool,
    /// Expert mode: "normal" | "above_normal" | "high"
    pub priority_class: Option<String>,
    /// Expert mode: "all" | "physical" | hex bitmask like "0x55"
    pub cpu_affinity: Option<String>,
    /// Expert mode: newline or semicolon separated KEY=VALUE environment overrides
    pub env_vars: Option<String>,
    pub last_played_at: Option<String>,
    pub launch_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LaunchPlan {
    pub method: String,
    pub target: Option<String>,
    pub detected_exe: Option<String>,
    pub working_dir: String,
    pub engine_hint: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LaunchResult {
    pub launched: bool,
    pub method: String,
    pub target: String,
    pub high_priority_applied: bool,
    pub last_played_at: String,
    pub launch_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PowerPlanInfo {
    pub guid: String,
    pub name: String,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CacheLocationInfo {
    pub id: String,
    pub label: String,
    pub bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DriveSpaceInfo {
    pub letter: String,
    pub total_bytes: u64,
    pub free_bytes: u64,
    pub used_percent: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameConfigFileInfo {
    pub name: String,
    pub path: String,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemOptimizationStatus {
    pub cpu_name: String,
    pub cpu_logical_cores: u32,
    pub gpu_names: Vec<String>,
    pub total_ram_mb: u64,
    pub available_ram_mb: u64,
    pub os_build: u32,
    pub game_mode_enabled: bool,
    pub game_dvr_enabled: bool,
    pub hags_supported: bool,
    pub hags_enabled: bool,
    pub hags_unsupported_reason: Option<String>,
    pub windowed_opt_supported: bool,
    pub windowed_opt_enabled: bool,
    pub mouse_accel_disabled: bool,
    pub visual_effects_reduced: bool,
    pub background_apps_disabled: bool,
    pub sticky_keys_disabled: bool,
    pub game_bar_popup_disabled: bool,
    pub notifications_silenced: bool,
    pub active_power_plan_guid: String,
    pub active_power_plan_name: String,
    pub is_high_perf_power: bool,
    pub has_high_perf_plan: bool,
    pub has_ultimate_perf_plan: bool,
    pub power_plans: Vec<PowerPlanInfo>,
    pub shader_cache_bytes: u64,
    pub temp_cache_bytes: u64,
    pub cache_breakdown: Vec<CacheLocationInfo>,
    pub drives: Vec<DriveSpaceInfo>,
    pub readiness_score: u8,
    pub readiness_max: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameOptimizationState {
    pub game_id: String,
    pub detected_exe: Option<String>,
    pub effective_exe: Option<String>,
    pub launch_method: String,
    pub engine_hint: Option<String>,
    pub high_perf_gpu: bool,
    /// 0 = System Default, 1 = Power Saving, 2 = High Performance
    pub gpu_preference: u8,
    pub disable_fullscreen_opt: bool,
    pub high_dpi_override: bool,
    pub high_priority_launch: bool,
    /// "normal" | "above_normal" | "high"
    pub priority_class: String,
    /// "all" | "physical" | custom hex mask
    pub cpu_affinity: String,
    pub env_vars: String,
    pub launch_args: String,
    pub recommended_args: Vec<String>,
    pub config_files: Vec<GameConfigFileInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CacheCleanupReport {
    pub removed_files: usize,
    pub skipped_files: usize,
    pub freed_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppSettings {
    pub keep_languages: Vec<String>,
    pub quarantine_dir: String,
    pub default_removal_mode: RemovalMode,
    pub create_video_stubs_by_default: bool,
    pub large_media_threshold_mb: u64,
    pub custom_game_paths: Vec<String>,
    pub total_lifetime_saved_bytes: u64,
    #[serde(default = "default_true")]
    pub show_boot_screen: bool,
    /// 0 = Ugh fix my computer already, 1 = Customize some things + do the rest,
    /// 2 = Customize some stuff, 3 = ALL customization
    #[serde(default = "default_usage_level")]
    pub usage_level: u8,
    #[serde(default)]
    pub ignore_patterns: Vec<String>,
    #[serde(default = "default_true")]
    pub enable_3d_frames: bool,
    #[serde(default)]
    pub auto_select_caution: bool,
    #[serde(default)]
    pub onboarding_completed: bool,
    #[serde(default = "default_theme_color")]
    pub app_color: String,
    #[serde(default = "default_theme_color")]
    pub boot_gem_color: String,
    #[serde(default = "default_theme_color")]
    pub icon_color: String,
    #[serde(default)]
    pub game_platform_overrides: HashMap<String, String>,
    #[serde(default = "default_enabled_platforms")]
    pub enabled_platforms: Vec<String>,
    #[serde(default)]
    pub steamgriddb_api_key: String,
    #[serde(default)]
    pub nexus_api_key: String,
    #[serde(default)]
    pub floating_tile_logos: bool,
    #[serde(default)]
    pub game_floating_titles: HashMap<String, FloatingTitleConfig>,
    #[serde(default = "default_ui_language")]
    pub ui_language: String,
    #[serde(default)]
    pub game_details_overrides: HashMap<String, GameDetailsOverride>,
    #[serde(default)]
    pub hide_clean_games: bool,
    #[serde(default)]
    pub opt_onboarding_completed: bool,
    #[serde(default)]
    pub opt_prefs: OptimizerPreferences,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LanguageOption {
    pub code: String,
    pub label: String,
    pub native_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SteamLibraryStatus {
    pub steam_found: bool,
    pub steam_root: Option<String>,
    pub library_folders: Vec<String>,
    pub game_count: usize,
    #[serde(default)]
    pub platform_counts: HashMap<String, usize>,
    #[serde(default)]
    pub detected_platforms: Vec<String>,
    #[serde(default)]
    pub installed_platforms: HashMap<String, bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModCommunityMapping {
    pub game_id: String,
    pub thunderstore_community: Option<String>,
    pub thunderstore_url: Option<String>,
    pub nexus_domain: Option<String>,
    pub nexus_url: String,
    pub preferred_platform: String,
    pub thunderstore_mod_count: Option<u64>,
    pub nexus_mod_count: Option<u64>,
    pub mod_loader_detected: Option<String>,
    pub mods_folder_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModPlatformCounts {
    pub thunderstore_count: Option<u64>,
    pub nexus_count: Option<u64>,
    pub preferred_platform: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModSearchPage {
    pub items: Vec<RemoteModPackage>,
    pub total: usize,
    pub has_more: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RemoteModPackage {
    pub id: String,
    pub source: String,
    pub name: String,
    pub author: String,
    pub version: String,
    pub summary: String,
    pub icon_url: Option<String>,
    pub downloads: u64,
    pub endorsements: u64,
    pub website_url: String,
    pub download_url: Option<String>,
    pub dependencies: Vec<String>,
    pub categories: Vec<String>,
    pub updated_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledModRecord {
    pub id: String,
    pub game_id: String,
    pub game_path: String,
    pub name: String,
    pub author: String,
    pub version: String,
    pub source: String,
    pub enabled: bool,
    pub installed_at: String,
    pub website_url: Option<String>,
    pub files: Vec<String>,
    pub total_bytes: u64,
    pub managed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModInstallResult {
    pub record: InstalledModRecord,
    pub extracted_files: usize,
    pub install_root: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NexusUserStatus {
    pub connected: bool,
    pub username: Option<String>,
    pub is_premium: bool,
    pub is_supporter: bool,
}
