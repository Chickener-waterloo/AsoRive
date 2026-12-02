mod app_files;
mod artwork;
mod launcher;
mod models;
mod mods;
mod optimizer;
mod platforms;
mod profiles;
mod quarantine;
mod scanner;
mod settings;
mod steam;
mod steamgriddb;
mod theme_icon;

use models::{
    AppSettings, CacheCleanupReport, GameInfo, GameOptimizationState, GameProfile,
    InstalledModRecord, LanguageOption, LaunchPlan, LaunchResult, ModCommunityMapping,
    ModInstallResult, ModPlatformCounts, ModSearchPage, NexusUserStatus, PurgeAllReport,
    QuarantineBatch, RemoteModPackage, RestoreReport, ScanResult, SteamLibraryStatus,
    SystemOptimizationStatus, TrimReport, TrimRequest,
};
use serde::Serialize;
use std::path::Path;
use std::process::Command;

#[derive(Debug, Serialize)]
struct DiscoveryResponse {
    games: Vec<GameInfo>,
    steam_status: SteamLibraryStatus,
}

#[tauri::command]
fn get_settings() -> AppSettings {
    settings::load_settings()
}

#[tauri::command]
fn update_settings(
    app: tauri::AppHandle,
    new_settings: AppSettings,
) -> Result<AppSettings, String> {
    let prev = settings::load_settings();
    settings::save_settings(&new_settings)?;

    if prev.icon_color != new_settings.icon_color {
        theme_icon::apply_window_icon(&app, &new_settings.icon_color);
        let next_icon = new_settings.icon_color.clone();
        std::thread::spawn(move || {
            app_files::sync_existing_shortcut_icons(&next_icon);
        });
    }

    Ok(new_settings)
}

#[tauri::command]
fn get_supported_languages() -> Vec<LanguageOption> {
    settings::supported_languages()
}

#[tauri::command]
async fn discover_library() -> Result<DiscoveryResponse, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let cfg = settings::load_settings();
        let profs = profiles::load_all_profiles();
        let (games, steam_status) = steam::discover_games(&cfg, &profs);
        DiscoveryResponse {
            games,
            steam_status,
        }
    })
    .await
    .map_err(|e| format!("Library discovery worker error: {e}"))
}

#[tauri::command]
async fn check_installed_platforms() -> Result<std::collections::HashMap<String, bool>, String> {
    tauri::async_runtime::spawn_blocking(platforms::detect_installed_platforms)
        .await
        .map_err(|e| format!("Platform check worker error: {e}"))
}

#[tauri::command]
fn add_custom_game_folder(folder_path: String) -> Result<AppSettings, String> {
    let p = Path::new(&folder_path);
    if !p.exists() || !p.is_dir() {
        return Err("Selected path is not a valid directory.".into());
    }
    let mut cfg = settings::load_settings();
    let lower = folder_path.to_lowercase();
    if !cfg
        .custom_game_paths
        .iter()
        .any(|existing| existing.to_lowercase() == lower)
    {
        cfg.custom_game_paths.push(folder_path);
        settings::save_settings(&cfg)?;
    }
    Ok(cfg)
}

#[tauri::command]
fn remove_custom_game_folder(folder_path: String) -> Result<AppSettings, String> {
    let mut cfg = settings::load_settings();
    let lower = folder_path.to_lowercase();
    cfg.custom_game_paths
        .retain(|existing| existing.to_lowercase() != lower);
    settings::save_settings(&cfg)?;
    Ok(cfg)
}

#[tauri::command]
fn replace_custom_game_folder(
    old_path: String,
    new_path: String,
) -> Result<AppSettings, String> {
    let p = Path::new(&new_path);
    if !p.exists() || !p.is_dir() {
        return Err("Selected path is not a valid directory.".into());
    }
    let mut cfg = settings::load_settings();
    let old_lower = old_path.to_lowercase();
    let new_lower = new_path.to_lowercase();
    if old_lower == new_lower {
        return Ok(cfg);
    }

    let mut replaced = false;
    let mut next_paths = Vec::with_capacity(cfg.custom_game_paths.len());
    for existing in cfg.custom_game_paths.drain(..) {
        let ex_low = existing.to_lowercase();
        if ex_low == old_lower {
            if !replaced && !next_paths.iter().any(|x: &String| x.to_lowercase() == new_lower) {
                next_paths.push(new_path.clone());
                replaced = true;
            }
        } else if ex_low != new_lower || !replaced {
            next_paths.push(existing);
        }
    }
    if !replaced && !next_paths.iter().any(|x| x.to_lowercase() == new_lower) {
        next_paths.push(new_path.clone());
    }
    cfg.custom_game_paths = next_paths;

    let old_id = steam::stable_id("custom", &old_path);
    let new_id = steam::stable_id("custom", &new_path);
    if old_id != new_id {
        if let Some(ov) = cfg.game_details_overrides.remove(&old_id) {
            cfg.game_details_overrides.insert(new_id.clone(), ov);
        }
        if let Some(plat) = cfg.game_platform_overrides.remove(&old_id) {
            cfg.game_platform_overrides.insert(new_id.clone(), plat);
        }
        if let Some(fl) = cfg.game_floating_titles.remove(&old_id) {
            cfg.game_floating_titles.insert(new_id, fl);
        }
    }

    settings::save_settings(&cfg)?;
    Ok(cfg)
}

#[tauri::command]
async fn scan_game_folder(game: GameInfo) -> Result<ScanResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cfg = settings::load_settings();
        let profs = profiles::load_all_profiles();
        scanner::scan_game(&game, &cfg, &profs)
    })
    .await
    .map_err(|e| format!("Scanner worker error: {e}"))?
}

#[tauri::command]
async fn trim_game_files(request: TrimRequest) -> Result<TrimReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut cfg = settings::load_settings();
        quarantine::execute_trim(&request, &mut cfg)
    })
    .await
    .map_err(|e| format!("Trim worker error: {e}"))?
}

#[tauri::command]
async fn get_quarantine_batches() -> Result<Vec<QuarantineBatch>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let cfg = settings::load_settings();
        quarantine::list_quarantine_batches(&cfg)
    })
    .await
    .map_err(|e| format!("Quarantine worker error: {e}"))
}

#[tauri::command]
async fn restore_quarantine_batch(batch_id: String) -> Result<RestoreReport, String> {
    tauri::async_runtime::spawn_blocking(move || quarantine::restore_quarantine(&batch_id, None))
        .await
        .map_err(|e| format!("Restore worker error: {e}"))?
}

#[tauri::command]
async fn restore_quarantine_file(
    batch_id: String,
    relative_path: String,
) -> Result<RestoreReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        quarantine::restore_quarantine(&batch_id, Some(&relative_path))
    })
    .await
    .map_err(|e| format!("Restore worker error: {e}"))?
}

#[tauri::command]
async fn purge_quarantine_batch(batch_id: String) -> Result<u64, String> {
    tauri::async_runtime::spawn_blocking(move || quarantine::purge_quarantine_batch(&batch_id))
        .await
        .map_err(|e| format!("Purge worker error: {e}"))?
}

#[tauri::command]
async fn purge_all_quarantine_batches() -> Result<PurgeAllReport, String> {
    tauri::async_runtime::spawn_blocking(quarantine::purge_all_quarantine_batches)
        .await
        .map_err(|e| format!("Purge all worker error: {e}"))?
}

#[tauri::command]
fn get_profiles() -> Vec<GameProfile> {
    profiles::load_all_profiles()
}

#[tauri::command]
fn save_profile(profile: GameProfile) -> Result<GameProfile, String> {
    profiles::save_custom_profile(profile)
}

#[tauri::command]
fn delete_profile(profile_id: String) -> Result<(), String> {
    profiles::delete_custom_profile(&profile_id)
}

#[tauri::command]
async fn get_game_artwork(game: GameInfo) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || artwork::resolve_local_artwork(&game))
        .await
        .map_err(|e| format!("Artwork worker error: {e}"))
}

#[tauri::command]
async fn get_games_artwork_batch(
    games: Vec<GameInfo>,
) -> Result<std::collections::HashMap<String, Option<String>>, String> {
    tauri::async_runtime::spawn_blocking(move || artwork::resolve_artwork_batch(&games))
        .await
        .map_err(|e| format!("Artwork batch worker error: {e}"))
}

#[tauri::command]
async fn set_custom_game_artwork(
    game_id: String,
    image_path: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        artwork::save_custom_artwork(&game_id, &image_path)
    })
    .await
    .map_err(|e| format!("Artwork worker error: {e}"))?
}

#[tauri::command]
async fn save_crafted_game_artwork(
    game_id: String,
    png_data_uri: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        artwork::save_custom_artwork_png_base64(&game_id, &png_data_uri)
    })
    .await
    .map_err(|e| format!("Artwork save worker error: {e}"))?
}

#[tauri::command]
async fn reset_custom_game_artwork(game: GameInfo) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || artwork::reset_custom_artwork(&game))
        .await
        .map_err(|e| format!("Artwork reset worker error: {e}"))
}

#[tauri::command]
async fn get_game_photo_assets(game: GameInfo) -> Result<artwork::GamePhotoAssets, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cfg = settings::load_settings();
        artwork::list_game_photo_assets(&game, cfg.floating_tile_logos)
    })
    .await
    .map_err(|e| format!("Photo assets worker error: {e}"))
}

#[tauri::command]
async fn read_image_as_data_uri(image_path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || artwork::read_image_file_data_uri(&image_path))
        .await
        .map_err(|e| format!("Image read worker error: {e}"))?
}

#[tauri::command]
async fn fetch_online_artwork_batch(
    games: Vec<GameInfo>,
) -> Result<std::collections::HashMap<String, String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cfg = settings::load_settings();
        steamgriddb::fetch_online_artwork_batch(&games, &cfg.steamgriddb_api_key)
    })
    .await
    .map_err(|e| format!("SteamGridDB batch worker error: {e}"))
}

#[tauri::command]
async fn get_separated_tile_art_batch(
    games: Vec<GameInfo>,
) -> Result<std::collections::HashMap<String, artwork::SeparatedTileArt>, String> {
    tauri::async_runtime::spawn_blocking(move || artwork::resolve_separated_art_batch(&games))
        .await
        .map_err(|e| format!("Separated art worker error: {e}"))
}

#[tauri::command]
async fn fetch_separated_online_art_batch(
    games: Vec<GameInfo>,
) -> Result<std::collections::HashMap<String, artwork::SeparatedTileArt>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cfg = settings::load_settings();
        steamgriddb::fetch_separated_online_art_batch(&games, &cfg.steamgriddb_api_key)
    })
    .await
    .map_err(|e| format!("Online separated art worker error: {e}"))
}

#[tauri::command]
async fn search_steamgriddb_assets(
    game: GameInfo,
    custom_query: Option<String>,
) -> Result<steamgriddb::SteamGridDbAssetsResponse, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cfg = settings::load_settings();
        steamgriddb::search_steamgriddb_assets(
            &game,
            custom_query.as_deref(),
            &cfg.steamgriddb_api_key,
            cfg.floating_tile_logos,
        )
    })
    .await
    .map_err(|e| format!("SteamGridDB search worker error: {e}"))
}

#[tauri::command]
async fn fetch_remote_image_as_data_uri(url: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || steamgriddb::fetch_remote_image_data_uri(&url))
        .await
        .map_err(|e| format!("Remote image worker error: {e}"))?
}

#[tauri::command]
async fn test_and_save_steamgriddb_key(api_key: String) -> Result<AppSettings, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let trimmed = api_key.trim().to_string();
        if !trimmed.is_empty() {
            steamgriddb::validate_api_key(&trimmed)?;
        }
        let mut cfg = settings::load_settings();
        cfg.steamgriddb_api_key = trimmed;
        settings::save_settings(&cfg)?;
        Ok(cfg)
    })
    .await
    .map_err(|e| format!("SteamGridDB key worker error: {e}"))?
}

#[tauri::command]
fn open_steamgriddb_api_page() -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        Command::new("cmd")
            .args([
                "/C",
                "start",
                "",
                "https://www.steamgriddb.com/profile/preferences/api",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to open browser: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
async fn get_custom_platform_icons() -> Result<std::collections::HashMap<String, String>, String> {
    tauri::async_runtime::spawn_blocking(artwork::load_all_custom_platform_icons)
        .await
        .map_err(|e| format!("Platform icon worker error: {e}"))
}

#[tauri::command]
async fn set_custom_platform_icon(
    game_id: String,
    image_path: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        artwork::save_custom_platform_icon(&game_id, &image_path)
    })
    .await
    .map_err(|e| format!("Platform icon worker error: {e}"))?
}

#[tauri::command]
fn remove_custom_platform_icon(game_id: String) {
    artwork::remove_custom_platform_icon(&game_id);
}

#[tauri::command]
async fn get_custom_floating_logos() -> Result<std::collections::HashMap<String, String>, String> {
    tauri::async_runtime::spawn_blocking(artwork::load_all_custom_floating_logos)
        .await
        .map_err(|e| format!("Floating logo worker error: {e}"))
}

#[tauri::command]
async fn save_custom_floating_logo(
    game_id: String,
    data_uri: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        artwork::save_custom_floating_logo_data_uri(&game_id, &data_uri)
    })
    .await
    .map_err(|e| format!("Floating logo save worker error: {e}"))?
}

#[tauri::command]
fn remove_custom_floating_logo(game_id: String) {
    artwork::remove_custom_floating_logo(&game_id);
}

#[tauri::command]
fn get_app_environment() -> app_files::AppEnvironmentInfo {
    app_files::get_app_environment_info()
}

#[tauri::command]
async fn create_desktop_shortcut() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(app_files::create_desktop_shortcut)
        .await
        .map_err(|e| format!("Shortcut worker error: {e}"))?
}

#[tauri::command]
fn remove_desktop_shortcut() -> Result<(), String> {
    app_files::remove_desktop_shortcut()
}

#[tauri::command]
fn open_app_location(target_path: String, is_file: bool) -> Result<(), String> {
    app_files::open_app_location(&target_path, is_file)
}

#[tauri::command]
async fn resolve_game_launch_plan(game: GameInfo) -> Result<LaunchPlan, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cfg = settings::load_settings();
        launcher::resolve_launch_plan(&game, &cfg)
    })
    .await
    .map_err(|e| format!("Launch plan worker error: {e}"))
}

#[tauri::command]
async fn launch_game(game: GameInfo) -> Result<LaunchResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut cfg = settings::load_settings();
        launcher::launch_game(&game, &mut cfg)
    })
    .await
    .map_err(|e| format!("Launch worker error: {e}"))?
}

#[tauri::command]
async fn get_system_optimization_status() -> Result<SystemOptimizationStatus, String> {
    tauri::async_runtime::spawn_blocking(optimizer::get_system_optimization_status)
        .await
        .map_err(|e| format!("System optimization status error: {e}"))
}

#[tauri::command]
async fn set_windows_game_mode(enabled: bool) -> Result<SystemOptimizationStatus, String> {
    tauri::async_runtime::spawn_blocking(move || optimizer::set_windows_game_mode(enabled))
        .await
        .map_err(|e| format!("Game Mode worker error: {e}"))?
}

#[tauri::command]
async fn set_game_dvr_disabled(disabled: bool) -> Result<SystemOptimizationStatus, String> {
    tauri::async_runtime::spawn_blocking(move || optimizer::set_game_dvr_disabled(disabled))
        .await
        .map_err(|e| format!("Game DVR worker error: {e}"))?
}

#[tauri::command]
async fn set_power_plan_mode(high_perf: bool) -> Result<SystemOptimizationStatus, String> {
    tauri::async_runtime::spawn_blocking(move || optimizer::set_power_plan_mode(high_perf))
        .await
        .map_err(|e| format!("Power plan worker error: {e}"))?
}

#[tauri::command]
async fn set_windowed_optimizations(enabled: bool) -> Result<SystemOptimizationStatus, String> {
    tauri::async_runtime::spawn_blocking(move || optimizer::set_windowed_optimizations(enabled))
        .await
        .map_err(|e| format!("Windowed optimizations worker error: {e}"))?
}

#[tauri::command]
async fn set_mouse_acceleration_disabled(
    disabled: bool,
) -> Result<SystemOptimizationStatus, String> {
    tauri::async_runtime::spawn_blocking(move || {
        optimizer::set_mouse_acceleration_disabled(disabled)
    })
    .await
    .map_err(|e| format!("Mouse acceleration worker error: {e}"))?
}

#[tauri::command]
async fn set_visual_effects_reduced(reduced: bool) -> Result<SystemOptimizationStatus, String> {
    tauri::async_runtime::spawn_blocking(move || optimizer::set_visual_effects_reduced(reduced))
        .await
        .map_err(|e| format!("Visual effects worker error: {e}"))?
}

#[tauri::command]
async fn set_background_apps_disabled(
    disabled: bool,
) -> Result<SystemOptimizationStatus, String> {
    tauri::async_runtime::spawn_blocking(move || optimizer::set_background_apps_disabled(disabled))
        .await
        .map_err(|e| format!("Background apps worker error: {e}"))?
}

#[tauri::command]
async fn set_sticky_keys_disabled(disabled: bool) -> Result<SystemOptimizationStatus, String> {
    tauri::async_runtime::spawn_blocking(move || optimizer::set_sticky_keys_disabled(disabled))
        .await
        .map_err(|e| format!("Sticky keys worker error: {e}"))?
}

#[tauri::command]
async fn set_game_bar_popup_disabled(disabled: bool) -> Result<SystemOptimizationStatus, String> {
    tauri::async_runtime::spawn_blocking(move || optimizer::set_game_bar_popup_disabled(disabled))
        .await
        .map_err(|e| format!("Game Bar popup worker error: {e}"))?
}

#[tauri::command]
async fn set_notifications_silenced(silenced: bool) -> Result<SystemOptimizationStatus, String> {
    tauri::async_runtime::spawn_blocking(move || optimizer::set_notifications_silenced(silenced))
        .await
        .map_err(|e| format!("Notifications worker error: {e}"))?
}

#[tauri::command]
async fn activate_power_plan_guid(guid: String) -> Result<SystemOptimizationStatus, String> {
    tauri::async_runtime::spawn_blocking(move || optimizer::activate_power_plan_guid(&guid))
        .await
        .map_err(|e| format!("Power plan GUID worker error: {e}"))?
}

#[tauri::command]
async fn unlock_ultimate_performance_plan() -> Result<SystemOptimizationStatus, String> {
    tauri::async_runtime::spawn_blocking(optimizer::unlock_ultimate_performance_plan)
        .await
        .map_err(|e| format!("Ultimate power plan worker error: {e}"))?
}

#[tauri::command]
async fn apply_optimization_profile(profile: String) -> Result<SystemOptimizationStatus, String> {
    tauri::async_runtime::spawn_blocking(move || optimizer::apply_optimization_profile(&profile))
        .await
        .map_err(|e| format!("Optimization profile worker error: {e}"))?
}

#[tauri::command]
fn open_windows_graphics_settings() -> Result<(), String> {
    optimizer::open_windows_graphics_settings()
}

#[tauri::command]
fn open_windows_tool(tool_id: String) -> Result<(), String> {
    optimizer::open_windows_tool(&tool_id)
}

#[tauri::command]
async fn flush_dns_cache() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(optimizer::flush_dns_cache)
        .await
        .map_err(|e| format!("DNS flush worker error: {e}"))?
}

#[tauri::command]
async fn clean_shader_and_temp_caches() -> Result<CacheCleanupReport, String> {
    tauri::async_runtime::spawn_blocking(optimizer::clean_shader_and_temp_caches)
        .await
        .map_err(|e| format!("Cache cleanup worker error: {e}"))
}

#[tauri::command]
async fn clean_cache_target(target_id: String) -> Result<CacheCleanupReport, String> {
    tauri::async_runtime::spawn_blocking(move || optimizer::clean_cache_target(&target_id))
        .await
        .map_err(|e| format!("Cache cleanup worker error: {e}"))
}

#[tauri::command]
async fn inspect_game_optimization(game: GameInfo) -> Result<GameOptimizationState, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cfg = settings::load_settings();
        optimizer::inspect_game_optimization(&game, &cfg)
    })
    .await
    .map_err(|e| format!("Game optimization inspect error: {e}"))
}

#[tauri::command]
async fn inspect_games_optimization_batch(
    games: Vec<GameInfo>,
) -> Result<Vec<GameOptimizationState>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cfg = settings::load_settings();
        optimizer::inspect_games_optimization_batch(&games, &cfg)
    })
    .await
    .map_err(|e| format!("Game optimization batch error: {e}"))
}

#[tauri::command]
fn set_game_gpu_preference(exe_path: String, high_perf: bool) -> Result<(), String> {
    optimizer::set_game_gpu_preference(&exe_path, high_perf)
}

#[tauri::command]
fn set_game_gpu_preference_mode(exe_path: String, mode: u8) -> Result<(), String> {
    optimizer::set_game_gpu_preference_mode(&exe_path, mode)
}

#[tauri::command]
fn set_game_fullscreen_opt(exe_path: String, disable_fso: bool) -> Result<(), String> {
    optimizer::set_game_fullscreen_opt(&exe_path, disable_fso)
}

#[tauri::command]
fn set_game_high_dpi_override(exe_path: String, enabled: bool) -> Result<(), String> {
    optimizer::set_game_high_dpi_override(&exe_path, enabled)
}

#[tauri::command]
fn reveal_in_explorer(target_path: String) -> Result<(), String> {
    let p = Path::new(&target_path);
    if !p.exists() {
        let cfg = settings::load_settings();
        if target_path.eq_ignore_ascii_case(&cfg.quarantine_dir) {
            std::fs::create_dir_all(p)
                .map_err(|e| format!("Failed to create quarantine folder: {e}"))?;
        } else {
            return Err("Path no longer exists on disk.".into());
        }
    }
    #[cfg(windows)]
    {
        if p.is_file() {
            Command::new("explorer.exe")
                .args(["/select,", &target_path])
                .spawn()
                .map_err(|e| format!("Failed to open Windows Explorer: {e}"))?;
        } else {
            Command::new("explorer.exe")
                .arg(&target_path)
                .spawn()
                .map_err(|e| format!("Failed to open Windows Explorer: {e}"))?;
        }
    }
    Ok(())
}

#[tauri::command]
fn resolve_game_mod_mapping(game: GameInfo) -> ModCommunityMapping {
    mods::resolve_game_mod_mapping(&game)
}

#[tauri::command]
async fn discover_game_mod_mapping(game: GameInfo) -> Result<ModCommunityMapping, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cfg = settings::load_settings();
        mods::discover_game_mod_mapping(&game, &cfg.nexus_api_key)
    })
    .await
    .map_err(|e| format!("Mod discovery worker error: {e}"))
}

#[tauri::command]
async fn get_mod_platform_counts(
    thunderstore_community: Option<String>,
    nexus_domain: Option<String>,
    fallback_ts: Option<u64>,
    fallback_nx: Option<u64>,
) -> Result<ModPlatformCounts, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cfg = settings::load_settings();
        mods::get_mod_platform_counts(
            thunderstore_community.as_deref(),
            nexus_domain.as_deref(),
            fallback_ts,
            fallback_nx,
            &cfg.nexus_api_key,
        )
    })
    .await
    .map_err(|e| format!("Mod platform counts worker error: {e}"))
}

#[tauri::command]
async fn search_thunderstore_mods(
    community: String,
    query: String,
    offset: Option<usize>,
    limit: Option<usize>,
) -> Result<ModSearchPage, String> {
    tauri::async_runtime::spawn_blocking(move || {
        mods::search_thunderstore_mods(
            &community,
            &query,
            offset.unwrap_or(0),
            limit.unwrap_or(24),
        )
    })
    .await
    .map_err(|e| format!("Thunderstore search worker error: {e}"))?
}

#[tauri::command]
async fn test_and_save_nexus_key(api_key: String) -> Result<(AppSettings, NexusUserStatus), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let trimmed = api_key.trim().to_string();
        let status = mods::validate_nexus_api_key(&trimmed)?;
        let mut cfg = settings::load_settings();
        cfg.nexus_api_key = trimmed;
        settings::save_settings(&cfg)?;
        Ok((cfg, status))
    })
    .await
    .map_err(|e| format!("Nexus key worker error: {e}"))?
}

#[tauri::command]
async fn get_nexus_account_status() -> Result<NexusUserStatus, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let cfg = settings::load_settings();
        mods::validate_nexus_api_key(&cfg.nexus_api_key)
    })
    .await
    .map_err(|e| format!("Nexus account status worker error: {e}"))?
}

#[tauri::command]
async fn browse_nexus_mods(
    domain: String,
    mode: String,
    query: String,
    offset: Option<usize>,
    limit: Option<usize>,
) -> Result<ModSearchPage, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cfg = settings::load_settings();
        mods::browse_nexus_mods(
            &domain,
            &mode,
            &query,
            offset.unwrap_or(0),
            limit.unwrap_or(24),
            &cfg.nexus_api_key,
        )
    })
    .await
    .map_err(|e| format!("Nexus Mods worker error: {e}"))?
}

#[tauri::command]
fn open_mod_store_page(url: String) -> Result<(), String> {
    mods::open_mod_store_page(&url)
}

#[tauri::command]
fn open_nexus_api_page() -> Result<(), String> {
    mods::open_mod_store_page("https://www.nexusmods.com/users/myaccount?tab=api+access")
}

#[tauri::command]
async fn install_thunderstore_mod(
    game: GameInfo,
    pkg: RemoteModPackage,
) -> Result<ModInstallResult, String> {
    tauri::async_runtime::spawn_blocking(move || mods::install_thunderstore_mod(&game, &pkg))
        .await
        .map_err(|e| format!("Thunderstore install worker error: {e}"))?
}

#[tauri::command]
async fn install_local_mod_archive(
    game: GameInfo,
    zip_path: String,
    source: String,
) -> Result<ModInstallResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        mods::install_local_mod_archive(&game, &zip_path, &source)
    })
    .await
    .map_err(|e| format!("Mod archive install worker error: {e}"))?
}

#[tauri::command]
async fn list_installed_mods(game: GameInfo) -> Result<Vec<InstalledModRecord>, String> {
    tauri::async_runtime::spawn_blocking(move || mods::list_installed_mods(&game))
        .await
        .map_err(|e| format!("Installed mods worker error: {e}"))
}

#[tauri::command]
async fn toggle_installed_mod(
    game_id: String,
    mod_id: String,
    enabled: bool,
) -> Result<InstalledModRecord, String> {
    tauri::async_runtime::spawn_blocking(move || {
        mods::toggle_installed_mod(&game_id, &mod_id, enabled)
    })
    .await
    .map_err(|e| format!("Mod toggle worker error: {e}"))?
}

#[tauri::command]
async fn uninstall_installed_mod(game_id: String, mod_id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || mods::uninstall_installed_mod(&game_id, &mod_id))
        .await
        .map_err(|e| format!("Mod uninstall worker error: {e}"))?
}

fn install_panic_logger() {
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let log_dir = settings::app_data_root();
        if std::fs::create_dir_all(&log_dir).is_ok() {
            let log_path = log_dir.join("crash.log");
            let entry = format!(
                "[{}] PANIC: {}\n",
                chrono::Utc::now().to_rfc3339(),
                info
            );
            let _ = std::fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(&log_path)
                .and_then(|mut f| std::io::Write::write_all(&mut f, entry.as_bytes()));
        }
        default_hook(info);
    }));
}

fn configure_pc_friendly_thread_pool() {
    // Cap Rayon worker threads to half the machine's logical cores (2..=4) so AsoRive scans
    // never peg 100% CPU or stutter games, Discord, or streams running alongside it.
    let cores = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4);
    let friendly_threads = (cores / 2).clamp(2, 4);
    let _ = rayon::ThreadPoolBuilder::new()
        .num_threads(friendly_threads)
        .thread_name(|idx| format!("asorive-worker-{idx}"))
        .build_global();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    install_panic_logger();
    configure_pc_friendly_thread_pool();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let cfg = settings::load_settings();
            theme_icon::apply_window_icon(app.handle(), &cfg.icon_color);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            update_settings,
            get_supported_languages,
            discover_library,
            check_installed_platforms,
            add_custom_game_folder,
            remove_custom_game_folder,
            replace_custom_game_folder,
            scan_game_folder,
            trim_game_files,
            get_quarantine_batches,
            restore_quarantine_batch,
            restore_quarantine_file,
            purge_quarantine_batch,
            purge_all_quarantine_batches,
            get_profiles,
            save_profile,
            delete_profile,
            get_game_artwork,
            get_games_artwork_batch,
            set_custom_game_artwork,
            save_crafted_game_artwork,
            reset_custom_game_artwork,
            get_game_photo_assets,
            read_image_as_data_uri,
            fetch_online_artwork_batch,
            get_separated_tile_art_batch,
            fetch_separated_online_art_batch,
            search_steamgriddb_assets,
            fetch_remote_image_as_data_uri,
            test_and_save_steamgriddb_key,
            open_steamgriddb_api_page,
            get_custom_platform_icons,
            set_custom_platform_icon,
            remove_custom_platform_icon,
            get_custom_floating_logos,
            save_custom_floating_logo,
            remove_custom_floating_logo,
            get_app_environment,
            create_desktop_shortcut,
            remove_desktop_shortcut,
            open_app_location,
            resolve_game_launch_plan,
            launch_game,
            get_system_optimization_status,
            set_windows_game_mode,
            set_game_dvr_disabled,
            set_power_plan_mode,
            set_windowed_optimizations,
            set_mouse_acceleration_disabled,
            set_visual_effects_reduced,
            set_background_apps_disabled,
            set_sticky_keys_disabled,
            set_game_bar_popup_disabled,
            set_notifications_silenced,
            activate_power_plan_guid,
            unlock_ultimate_performance_plan,
            apply_optimization_profile,
            open_windows_graphics_settings,
            open_windows_tool,
            flush_dns_cache,
            clean_shader_and_temp_caches,
            clean_cache_target,
            inspect_game_optimization,
            inspect_games_optimization_batch,
            set_game_gpu_preference,
            set_game_gpu_preference_mode,
            set_game_fullscreen_opt,
            set_game_high_dpi_override,
            reveal_in_explorer,
            resolve_game_mod_mapping,
            discover_game_mod_mapping,
            get_mod_platform_counts,
            search_thunderstore_mods,
            test_and_save_nexus_key,
            get_nexus_account_status,
            browse_nexus_mods,
            open_mod_store_page,
            open_nexus_api_page,
            install_thunderstore_mod,
            install_local_mod_archive,
            list_installed_mods,
            toggle_installed_mod,
            uninstall_installed_mod,
        ])
        .run(tauri::generate_context!())
        .expect("error while running AsoRive");
}
