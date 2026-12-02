use crate::models::{AppSettings, GameInfo, GameProfile, GameSource, SteamLibraryStatus};
use crate::platforms::{detect_installed_platforms, discover_other_platform_games};
use crate::profiles::match_profile;
use once_cell::sync::Lazy;
use rayon::prelude::*;
use regex::Regex;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

static RE_VDF_PATH: Lazy<Regex> =
    Lazy::new(|| Regex::new(r#"(?i)"path"\s+"([^"]+)""#).unwrap());
static RE_VDF_LEGACY_PATH: Lazy<Regex> =
    Lazy::new(|| Regex::new(r#"(?i)"\d+"\s+"([A-Za-z]:\\[^"]+)""#).unwrap());
static RE_ACF_KV: Lazy<Regex> =
    Lazy::new(|| Regex::new(r#""([^"]+)"\s+"([^"]*)""#).unwrap());

const IGNORED_STEAM_APP_IDS: &[&str] = &[
    "228980", // Steamworks Common Redistributables
    "1070560", // Steam Linux Runtime
    "1391110", // Steam Linux Runtime - Soldier
    "1628350", // Steam Linux Runtime - Sniper
    "1493710", // Proton Experimental
];

/// Live Steam root lookup (uncached so installing/uninstalling Steam updates in real time).
pub fn find_steam_root() -> Option<PathBuf> {
    detect_steam_root_uncached()
}

fn is_valid_steam_root(p: &Path) -> bool {
    p.exists() && (p.join("steam.exe").exists() || p.join("steamapps").exists())
}

fn detect_steam_root_uncached() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        use winreg::enums::*;
        use winreg::RegKey;

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        if let Ok(key) = hkcu.open_subkey("Software\\Valve\\Steam") {
            if let Ok(val) = key.get_value::<String, _>("SteamPath") {
                let p = PathBuf::from(val.replace('/', "\\"));
                if is_valid_steam_root(&p) {
                    return Some(p);
                }
            }
        }

        let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
        for sub in [
            "SOFTWARE\\WOW6432Node\\Valve\\Steam",
            "SOFTWARE\\Valve\\Steam",
        ] {
            if let Ok(key) = hklm.open_subkey(sub) {
                if let Ok(val) = key.get_value::<String, _>("InstallPath") {
                    let p = PathBuf::from(val);
                    if is_valid_steam_root(&p) {
                        return Some(p);
                    }
                }
            }
        }
    }

    let fallbacks = [
        "C:\\Program Files (x86)\\Steam",
        "C:\\Program Files\\Steam",
        "D:\\Steam",
        "E:\\Steam",
    ];
    for candidate in fallbacks {
        let p = PathBuf::from(candidate);
        if is_valid_steam_root(&p) {
            return Some(p);
        }
    }
    None
}

pub fn discover_steam_libraries(steam_root: &Path) -> Vec<PathBuf> {
    let mut libs: Vec<PathBuf> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    let mut add_lib = |p: PathBuf| {
        let norm = p.to_string_lossy().to_lowercase().trim_end_matches('\\').to_string();
        if !norm.is_empty() && seen.insert(norm) && p.join("steamapps").exists() {
            libs.push(p);
        }
    };

    add_lib(steam_root.to_path_buf());

    let vdf_paths = [
        steam_root.join("steamapps").join("libraryfolders.vdf"),
        steam_root.join("config").join("libraryfolders.vdf"),
    ];

    for vdf_path in vdf_paths {
        if let Ok(content) = fs::read_to_string(&vdf_path) {
            for cap in RE_VDF_PATH.captures_iter(&content) {
                if let Some(m) = cap.get(1) {
                    let unescaped = m.as_str().replace("\\\\", "\\");
                    add_lib(PathBuf::from(unescaped));
                }
            }
            for cap in RE_VDF_LEGACY_PATH.captures_iter(&content) {
                if let Some(m) = cap.get(1) {
                    let unescaped = m.as_str().replace("\\\\", "\\");
                    add_lib(PathBuf::from(unescaped));
                }
            }
        }
    }

    libs
}

pub fn detect_anti_cheat(game_dir: &Path) -> Option<String> {
    // Anti-cheat folders/binaries live in top 2 levels; bounding depth & count avoids walking
    // tens of thousands of asset files during initial library discovery.
    for entry in WalkDir::new(game_dir)
        .max_depth(2)
        .into_iter()
        .flatten()
        .take(300)
    {
        let name = entry.file_name().to_string_lossy().to_lowercase();
        if name.contains("easyanticheat") || name == "eac_launcher.exe" {
            return Some("Easy Anti-Cheat".into());
        }
        if name == "battleye" || name.contains("beservice") || name.contains("beclient") {
            return Some("BattlEye".into());
        }
        if name == "vgk.sys" || name == "vgc.exe" {
            return Some("Riot Vanguard".into());
        }
        if name.contains("eaanticheat") {
            return Some("EA Anticheat".into());
        }
        if name.contains("ricochet") {
            return Some("RICOCHET Anti-Cheat".into());
        }
        if name.contains("gameguard") || name.contains("nprotect") {
            return Some("nProtect GameGuard".into());
        }
        if name.contains("xigncode") {
            return Some("XIGNCODE3".into());
        }
    }
    None
}

pub fn quick_dir_size(path: &Path) -> u64 {
    WalkDir::new(path)
        .max_depth(16)
        .into_iter()
        .flatten()
        .filter(|e| e.file_type().is_file())
        .take(250_000)
        .map(|e| e.metadata().map(|m| m.len()).unwrap_or(0))
        .fold(0u64, |acc, v| acc.saturating_add(v))
}

pub fn stable_id(prefix: &str, path: &str) -> String {
    let mut hash: u64 = 14695981039346656037;
    for b in path.to_lowercase().as_bytes() {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(1099511628211);
    }
    format!("{prefix}_{hash:016x}")
}

fn parse_acf_manifest(
    acf_path: &Path,
    steamapps_dir: &Path,
    profiles: &[GameProfile],
) -> Option<GameInfo> {
    let content = fs::read_to_string(acf_path).ok()?;
    let mut app_id = String::new();
    let mut name = String::new();
    let mut install_dir = String::new();
    let mut size_on_disk: u64 = 0;

    for cap in RE_ACF_KV.captures_iter(&content) {
        let key = cap.get(1)?.as_str().to_lowercase();
        let val = cap.get(2)?.as_str();
        match key.as_str() {
            "appid" if app_id.is_empty() => app_id = val.to_string(),
            "name" if name.is_empty() => name = val.to_string(),
            "installdir" if install_dir.is_empty() => install_dir = val.to_string(),
            "sizeondisk" if size_on_disk == 0 => {
                size_on_disk = val.parse::<u64>().unwrap_or(0);
            }
            _ => {}
        }
    }

    if app_id.is_empty() || install_dir.is_empty() {
        return None;
    }
    if IGNORED_STEAM_APP_IDS.contains(&app_id.as_str()) {
        return None;
    }

    let lower_name = name.to_lowercase();
    if lower_name.contains("proton ") || lower_name.contains("steamworks common redistributables") {
        return None;
    }

    let full_path = steamapps_dir.join("common").join(&install_dir);
    if !full_path.exists() || !full_path.is_dir() {
        return None;
    }

    let path_str = full_path.to_string_lossy().to_string();
    let display_name = if name.is_empty() {
        install_dir.clone()
    } else {
        name
    };
    let matched = match_profile(Some(&app_id), &display_name, &path_str, profiles)
        .map(|p| p.name.clone());
    let anti_cheat = detect_anti_cheat(&full_path);

    Some(GameInfo {
        id: format!("steam_{app_id}"),
        name: display_name,
        install_path: path_str,
        source: GameSource::Steam,
        steam_app_id: Some(app_id),
        size_bytes: size_on_disk,
        matched_profile: matched,
        anti_cheat,
    })
}

pub fn discover_games(
    settings: &AppSettings,
    profiles: &[GameProfile],
) -> (Vec<GameInfo>, SteamLibraryStatus) {
    let mut games: Vec<GameInfo> = Vec::new();
    let mut seen_paths: HashSet<String> = HashSet::new();
    let enabled_set: HashSet<String> = settings
        .enabled_platforms
        .iter()
        .map(|s| s.to_lowercase())
        .collect();

    let steam_root = find_steam_root();
    let mut library_folders_str = Vec::new();
    let mut steam_game_count = 0usize;

    if enabled_set.contains("steam") {
        if let Some(ref root) = steam_root {
            let libs = discover_steam_libraries(root);
            let mut acf_jobs: Vec<(PathBuf, PathBuf)> = Vec::new();
            for lib in &libs {
                library_folders_str.push(lib.to_string_lossy().to_string());
                let steamapps = lib.join("steamapps");
                if let Ok(entries) = fs::read_dir(&steamapps) {
                    for entry in entries.flatten() {
                        let p = entry.path();
                        let fname = p
                            .file_name()
                            .and_then(|s| s.to_str())
                            .unwrap_or("")
                            .to_lowercase();
                        if fname.starts_with("appmanifest_") && fname.ends_with(".acf") {
                            acf_jobs.push((p, steamapps.clone()));
                        }
                    }
                }
            }

            let discovered_steam: Vec<GameInfo> = acf_jobs
                .par_iter()
                .filter_map(|(acf, steamapps)| parse_acf_manifest(acf, steamapps, profiles))
                .collect();

            for game in discovered_steam {
                let norm = game.install_path.to_lowercase();
                if seen_paths.insert(norm) {
                    steam_game_count += 1;
                    games.push(game);
                }
            }
        }
    }

    // Discover Epic Games, EA/Origin, Ubisoft Connect, GOG Galaxy, Xbox/Game Pass, Battle.net, Riot, Rockstar
    for game in discover_other_platform_games(&enabled_set, profiles) {
        let norm = game.install_path.to_lowercase();
        if seen_paths.insert(norm) {
            games.push(game);
        }
    }

    // Add user-configured custom game folders in parallel
    let custom_discovered: Vec<GameInfo> = settings
        .custom_game_paths
        .par_iter()
        .filter_map(|raw_path| {
            let p = PathBuf::from(raw_path);
            if !p.exists() || !p.is_dir() {
                return None;
            }
            let folder_name = p
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("Custom Game")
                .to_string();
            let path_str = p.to_string_lossy().to_string();
            let matched =
                match_profile(None, &folder_name, &path_str, profiles).map(|pr| pr.name.clone());
            let anti_cheat = detect_anti_cheat(&p);
            let size = quick_dir_size(&p);

            Some(GameInfo {
                id: stable_id("custom", &path_str),
                name: folder_name,
                install_path: path_str,
                source: GameSource::Custom,
                steam_app_id: None,
                size_bytes: size,
                matched_profile: matched,
                anti_cheat,
            })
        })
        .collect();

    for game in custom_discovered {
        let norm = game.install_path.to_lowercase();
        if seen_paths.insert(norm) {
            games.push(game);
        }
    }

    games.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes).then_with(|| a.name.cmp(&b.name)));

    let mut platform_counts: HashMap<String, usize> = HashMap::new();
    for g in &games {
        let key = match g.source {
            GameSource::Steam => "steam",
            GameSource::Epic => "epic",
            GameSource::Ea => "ea",
            GameSource::Ubisoft => "ubisoft",
            GameSource::Gog => "gog",
            GameSource::Xbox => "xbox",
            GameSource::Battlenet => "battlenet",
            GameSource::Riot => "riot",
            GameSource::Rockstar => "rockstar",
            GameSource::Custom => "custom",
        };
        *platform_counts.entry(key.to_string()).or_insert(0) += 1;
    }

    let order = [
        "steam",
        "epic",
        "ea",
        "ubisoft",
        "gog",
        "xbox",
        "battlenet",
        "riot",
        "rockstar",
        "custom",
    ];
    let detected_platforms: Vec<String> = order
        .iter()
        .filter(|&&k| platform_counts.get(k).copied().unwrap_or(0) > 0)
        .map(|s| s.to_string())
        .collect();

    let mut installed_platforms = detect_installed_platforms();
    // Any platform that has discovered games is guaranteed installed
    for (plat_id, &cnt) in &platform_counts {
        if cnt > 0 && plat_id != "custom" {
            installed_platforms.insert(plat_id.clone(), true);
        }
    }

    let status = SteamLibraryStatus {
        steam_found: steam_root.is_some(),
        steam_root: steam_root.map(|p| p.to_string_lossy().to_string()),
        library_folders: library_folders_str,
        game_count: steam_game_count,
        platform_counts,
        detected_platforms,
        installed_platforms,
    };

    (games, status)
}
