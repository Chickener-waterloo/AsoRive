use crate::models::{GameInfo, GameProfile, GameSource};
use crate::profiles::match_profile;
use crate::steam::{detect_anti_cheat, stable_id};
use once_cell::sync::Lazy;
use regex::Regex;
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

static RE_XML_DISPLAY_NAME: Lazy<Regex> =
    Lazy::new(|| Regex::new(r#"(?i)DefaultDisplayName="([^"]+)""#).unwrap());

#[derive(Debug, Deserialize)]
struct EpicManifest {
    #[serde(rename = "DisplayName", default)]
    display_name: String,
    #[serde(rename = "InstallLocation", default)]
    install_location: String,
    #[serde(rename = "InstallSize", default)]
    install_size: u64,
    #[serde(rename = "AppName", default)]
    app_name: String,
    #[serde(rename = "MainGameAppName", default)]
    main_game_app_name: String,
    #[serde(rename = "LaunchExecutable", default)]
    launch_executable: String,
    #[serde(rename = "bIsIncompleteInstall", default)]
    is_incomplete: bool,
}

fn clean_path_str(raw: &str) -> PathBuf {
    let trimmed = raw.trim().trim_matches('"').trim_end_matches(['\\', '/']);
    PathBuf::from(trimmed.replace('/', "\\"))
}

fn build_game_info(
    prefix: &str,
    source: GameSource,
    name: String,
    install_dir: PathBuf,
    size_bytes: u64,
    profiles: &[GameProfile],
) -> Option<GameInfo> {
    if !install_dir.exists() || !install_dir.is_dir() {
        return None;
    }
    let clean_name = name.trim().to_string();
    if clean_name.is_empty() {
        return None;
    }
    let path_str = install_dir.to_string_lossy().to_string();
    let matched = match_profile(None, &clean_name, &path_str, profiles).map(|p| p.name.clone());
    let anti_cheat = detect_anti_cheat(&install_dir);

    Some(GameInfo {
        id: stable_id(prefix, &path_str),
        name: clean_name,
        install_path: path_str,
        source,
        steam_app_id: None,
        size_bytes,
        matched_profile: matched,
        anti_cheat,
    })
}

fn parse_epic_manifest_str(raw: &str, profiles: &[GameProfile]) -> Option<GameInfo> {
    let m: EpicManifest = serde_json::from_str(raw).ok()?;
    if m.is_incomplete || m.display_name.trim().is_empty() || m.install_location.trim().is_empty() {
        return None;
    }
    // Skip DLC/add-on sub-manifests that aren't the main game
    if !m.main_game_app_name.is_empty()
        && !m.app_name.is_empty()
        && m.main_game_app_name != m.app_name
    {
        return None;
    }
    if m.launch_executable.trim().is_empty() {
        return None;
    }
    let lower = m.display_name.to_lowercase();
    if lower.starts_with("unreal engine")
        || lower.contains("epic online services")
        || lower.contains("launcher")
    {
        return None;
    }

    build_game_info(
        "epic",
        GameSource::Epic,
        m.display_name,
        clean_path_str(&m.install_location),
        m.install_size,
        profiles,
    )
}

/// Discovers Epic Games Store installs from `C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests\*.item`.
pub fn discover_epic_games(profiles: &[GameProfile]) -> Vec<GameInfo> {
    let mut out = Vec::new();
    let prog_data = std::env::var_os("ProgramData")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\ProgramData"));
    let manifests_dir = prog_data
        .join("Epic")
        .join("EpicGamesLauncher")
        .join("Data")
        .join("Manifests");

    let Ok(entries) = fs::read_dir(&manifests_dir) else {
        return out;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if p.extension().and_then(|e| e.to_str()) != Some("item") {
            continue;
        }
        if let Ok(raw) = fs::read_to_string(&p) {
            if let Some(info) = parse_epic_manifest_str(&raw, profiles) {
                out.push(info);
            }
        }
    }
    out
}

/// Discovers GOG Galaxy games from Windows Registry (`GOG.com\Games\*`).
pub fn discover_gog_games(profiles: &[GameProfile]) -> Vec<GameInfo> {
    let mut out = Vec::new();
    #[cfg(windows)]
    {
        use winreg::enums::*;
        use winreg::RegKey;

        let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
        for sub in [r"SOFTWARE\WOW6432Node\GOG.com\Games", r"SOFTWARE\GOG.com\Games"] {
            let Ok(root) = hklm.open_subkey(sub) else {
                continue;
            };
            for key_name in root.enum_keys().flatten() {
                let Ok(game_key) = root.open_subkey(&key_name) else {
                    continue;
                };
                let name = game_key
                    .get_value::<String, _>("gameName")
                    .or_else(|_| game_key.get_value::<String, _>("GAMENAME"))
                    .unwrap_or_default();
                let path = game_key
                    .get_value::<String, _>("path")
                    .or_else(|_| game_key.get_value::<String, _>("PATH"))
                    .unwrap_or_default();
                if name.is_empty() || path.is_empty() {
                    continue;
                }
                if let Some(info) = build_game_info(
                    "gog",
                    GameSource::Gog,
                    name,
                    clean_path_str(&path),
                    0,
                    profiles,
                ) {
                    out.push(info);
                }
            }
        }
    }
    #[cfg(not(windows))]
    let _ = profiles;
    out
}

/// Discovers Ubisoft Connect / Uplay games from Windows Registry.
pub fn discover_ubisoft_games(profiles: &[GameProfile]) -> Vec<GameInfo> {
    let mut out = Vec::new();
    #[cfg(windows)]
    {
        use winreg::enums::*;
        use winreg::RegKey;

        let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);

        // Map Uplay Install ID -> DisplayName + EstimatedSize from Uninstall keys
        let mut uninstall_names: HashMap<String, (String, u64)> = HashMap::new();
        for uninst_path in [
            r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
            r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
        ] {
            if let Ok(uninst_root) = hklm.open_subkey(uninst_path) {
                for key_name in uninst_root.enum_keys().flatten() {
                    if let Some(id_part) = key_name.strip_prefix("Uplay Install ") {
                        if let Ok(k) = uninst_root.open_subkey(&key_name) {
                            let display = k.get_value::<String, _>("DisplayName").unwrap_or_default();
                            let est_kb = k.get_value::<u32, _>("EstimatedSize").unwrap_or(0) as u64;
                            if !display.is_empty() {
                                uninstall_names.insert(id_part.to_string(), (display, est_kb * 1024));
                            }
                        }
                    }
                }
            }
        }

        for sub in [
            r"SOFTWARE\WOW6432Node\Ubisoft\Launcher\Installs",
            r"SOFTWARE\Ubisoft\Launcher\Installs",
        ] {
            let Ok(root) = hklm.open_subkey(sub) else {
                continue;
            };
            for id_key in root.enum_keys().flatten() {
                let Ok(game_key) = root.open_subkey(&id_key) else {
                    continue;
                };
                let Ok(dir_str) = game_key.get_value::<String, _>("InstallDir") else {
                    continue;
                };
                let dir = clean_path_str(&dir_str);
                let (name, est_bytes) = uninstall_names.get(&id_key).cloned().unwrap_or_else(|| {
                    let fallback = dir
                        .file_name()
                        .and_then(|s| s.to_str())
                        .unwrap_or("Ubisoft Game")
                        .to_string();
                    (fallback, 0)
                });
                if name.to_lowercase().contains("ubisoft connect") {
                    continue;
                }
                if let Some(info) =
                    build_game_info("ubisoft", GameSource::Ubisoft, name, dir, est_bytes, profiles)
                {
                    out.push(info);
                }
            }
        }
    }
    #[cfg(not(windows))]
    let _ = profiles;
    out
}

fn percent_decode_path(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex_str) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex_str, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

/// Discovers EA App & Origin games from Windows Registry, Origin `.mfst` manifests, and Uninstall keys.
pub fn discover_ea_origin_games(profiles: &[GameProfile]) -> Vec<GameInfo> {
    let mut out = Vec::new();
    let mut seen_dirs: HashSet<String> = HashSet::new();

    let mut try_push = |name: String, dir: PathBuf, size: u64| {
        let low = name.to_lowercase();
        if low.contains("ea app")
            || low == "origin"
            || low.contains("origin thin")
            || low.contains("ea desktop")
            || low.contains("ea anticheat")
            || low.contains("redistributable")
        {
            return;
        }
        let norm = dir.to_string_lossy().to_lowercase();
        if norm.is_empty() || !seen_dirs.insert(norm) {
            return;
        }
        if let Some(info) = build_game_info("ea", GameSource::Ea, name, dir, size, profiles) {
            out.push(info);
        }
    };

    #[cfg(windows)]
    {
        use winreg::enums::*;
        use winreg::RegKey;

        let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
        for sub in [
            r"SOFTWARE\WOW6432Node\EA Games",
            r"SOFTWARE\EA Games",
            r"SOFTWARE\WOW6432Node\Origin Games",
            r"SOFTWARE\Electronic Arts",
            r"SOFTWARE\WOW6432Node\Electronic Arts",
        ] {
            let Ok(root) = hklm.open_subkey(sub) else {
                continue;
            };
            for key_name in root.enum_keys().flatten() {
                let Ok(gk) = root.open_subkey(&key_name) else {
                    continue;
                };
                let dir_val = gk
                    .get_value::<String, _>("Install Dir")
                    .or_else(|_| gk.get_value::<String, _>("InstallDir"))
                    .or_else(|_| gk.get_value::<String, _>("InstallLocation"));
                if let Ok(raw_dir) = dir_val {
                    let display = gk
                        .get_value::<String, _>("DisplayName")
                        .unwrap_or_else(|_| key_name.clone());
                    try_push(display, clean_path_str(&raw_dir), 0);
                }
            }
        }

        // Also check Uninstall registry entries published by Electronic Arts / EA
        for uninst in [
            r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
            r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
        ] {
            let Ok(root) = hklm.open_subkey(uninst) else {
                continue;
            };
            for key_name in root.enum_keys().flatten() {
                let Ok(k) = root.open_subkey(&key_name) else {
                    continue;
                };
                let publisher = k
                    .get_value::<String, _>("Publisher")
                    .unwrap_or_default()
                    .to_lowercase();
                if !publisher.contains("electronic arts") && publisher != "ea" {
                    continue;
                }
                let name = k.get_value::<String, _>("DisplayName").unwrap_or_default();
                let loc = k.get_value::<String, _>("InstallLocation").unwrap_or_default();
                let est_kb = k.get_value::<u32, _>("EstimatedSize").unwrap_or(0) as u64;
                if !name.is_empty() && !loc.is_empty() {
                    try_push(name, clean_path_str(&loc), est_kb * 1024);
                }
            }
        }
    }

    // Legacy Origin LocalContent `.mfst` manifests
    let prog_data = std::env::var_os("ProgramData")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\ProgramData"));
    let origin_dir = prog_data.join("Origin").join("LocalContent");
    if let Ok(game_folders) = fs::read_dir(&origin_dir) {
        for folder in game_folders.flatten() {
            let fp = folder.path();
            if !fp.is_dir() {
                continue;
            }
            let fallback_name = folder.file_name().to_string_lossy().to_string();
            if let Ok(files) = fs::read_dir(&fp) {
                for f in files.flatten() {
                    let p = f.path();
                    if p.extension().and_then(|e| e.to_str()) != Some("mfst") {
                        continue;
                    }
                    if let Ok(raw) = fs::read_to_string(&p) {
                        for part in raw.split('&') {
                            if let Some(val) = part
                                .strip_prefix("dipinstallpath=")
                                .or_else(|| part.strip_prefix("?dipinstallpath="))
                            {
                                let decoded = percent_decode_path(val);
                                try_push(fallback_name.clone(), clean_path_str(&decoded), 0);
                            }
                        }
                    }
                }
            }
        }
    }

    out
}

fn parse_xbox_display_name(config_xml: &str) -> Option<String> {
    RE_XML_DISPLAY_NAME
        .captures(config_xml)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().trim().to_string())
        .filter(|s| !s.is_empty() && !s.starts_with("ms-resource:"))
}

/// Discovers Xbox / PC Game Pass installs under `<Drive>:\XboxGames\*`.
pub fn discover_xbox_games(profiles: &[GameProfile]) -> Vec<GameInfo> {
    let mut out = Vec::new();
    for drive in ['C', 'D', 'E', 'F', 'G', 'H'] {
        let root = PathBuf::from(format!("{drive}:\\XboxGames"));
        let Ok(entries) = fs::read_dir(&root) else {
            continue;
        };
        for entry in entries.flatten() {
            let dir = entry.path();
            if !dir.is_dir() {
                continue;
            }
            let folder_name = entry.file_name().to_string_lossy().to_string();
            if folder_name.starts_with('.') || folder_name.eq_ignore_ascii_case("GameSave") {
                continue;
            }
            let content_dir = dir.join("Content");
            let scan_root = if content_dir.is_dir() {
                content_dir
            } else {
                dir.clone()
            };

            let display_name = fs::read_to_string(scan_root.join("MicrosoftGame.config"))
                .ok()
                .and_then(|xml| parse_xbox_display_name(&xml))
                .unwrap_or(folder_name);

            if let Some(info) =
                build_game_info("xbox", GameSource::Xbox, display_name, scan_root, 0, profiles)
            {
                out.push(info);
            }
        }
    }
    out
}

/// Discovers Battle.net (Blizzard) & Rockstar Games Launcher installs via Uninstall Registry keys.
pub fn discover_battlenet_and_rockstar(
    include_battlenet: bool,
    include_rockstar: bool,
    profiles: &[GameProfile],
) -> Vec<GameInfo> {
    let mut out = Vec::new();
    if !include_battlenet && !include_rockstar {
        return out;
    }

    #[cfg(windows)]
    {
        use winreg::enums::*;
        use winreg::RegKey;

        let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
        for uninst in [
            r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
            r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
        ] {
            let Ok(root) = hklm.open_subkey(uninst) else {
                continue;
            };
            for key_name in root.enum_keys().flatten() {
                let Ok(k) = root.open_subkey(&key_name) else {
                    continue;
                };
                let publisher = k
                    .get_value::<String, _>("Publisher")
                    .unwrap_or_default()
                    .to_lowercase();
                let name = k.get_value::<String, _>("DisplayName").unwrap_or_default();
                let loc = k.get_value::<String, _>("InstallLocation").unwrap_or_default();
                if name.is_empty() || loc.is_empty() {
                    continue;
                }
                let low_name = name.to_lowercase();
                let est_bytes = (k.get_value::<u32, _>("EstimatedSize").unwrap_or(0) as u64) * 1024;

                if include_battlenet && publisher.contains("blizzard") {
                    if low_name.contains("battle.net") || low_name.contains("launcher") {
                        continue;
                    }
                    if let Some(info) = build_game_info(
                        "bnet",
                        GameSource::Battlenet,
                        name,
                        clean_path_str(&loc),
                        est_bytes,
                        profiles,
                    ) {
                        out.push(info);
                    }
                } else if include_rockstar && publisher.contains("rockstar games") {
                    if low_name.contains("launcher")
                        || low_name.contains("social club")
                        || low_name.contains("sdk")
                    {
                        continue;
                    }
                    if let Some(info) = build_game_info(
                        "rockstar",
                        GameSource::Rockstar,
                        name,
                        clean_path_str(&loc),
                        est_bytes,
                        profiles,
                    ) {
                        out.push(info);
                    }
                }
            }
        }
    }
    #[cfg(not(windows))]
    let _ = profiles;

    out
}

/// Discovers Riot Games installs (`C:\Riot Games\*`, `D:\Riot Games\*`, etc. excluding Riot Client).
pub fn discover_riot_games(profiles: &[GameProfile]) -> Vec<GameInfo> {
    let mut out = Vec::new();
    for drive in ['C', 'D', 'E', 'F', 'G'] {
        let root = PathBuf::from(format!("{drive}:\\Riot Games"));
        let Ok(entries) = fs::read_dir(&root) else {
            continue;
        };
        for entry in entries.flatten() {
            let dir = entry.path();
            if !dir.is_dir() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            let low = name.to_lowercase();
            if low.contains("riot client") || low.contains("vanguard") || low.starts_with('.') {
                continue;
            }
            if let Some(info) =
                build_game_info("riot", GameSource::Riot, name, dir, 0, profiles)
            {
                out.push(info);
            }
        }
    }
    out
}

/// Discovers games across all enabled non-Steam PC launchers.
pub fn discover_other_platform_games(
    enabled: &HashSet<String>,
    profiles: &[GameProfile],
) -> Vec<GameInfo> {
    let mut games = Vec::new();

    if enabled.contains("epic") {
        games.extend(discover_epic_games(profiles));
    }
    if enabled.contains("ea") {
        games.extend(discover_ea_origin_games(profiles));
    }
    if enabled.contains("ubisoft") {
        games.extend(discover_ubisoft_games(profiles));
    }
    if enabled.contains("gog") {
        games.extend(discover_gog_games(profiles));
    }
    if enabled.contains("xbox") {
        games.extend(discover_xbox_games(profiles));
    }
    if enabled.contains("battlenet") || enabled.contains("rockstar") {
        games.extend(discover_battlenet_and_rockstar(
            enabled.contains("battlenet"),
            enabled.contains("rockstar"),
            profiles,
        ));
    }
    if enabled.contains("riot") {
        games.extend(discover_riot_games(profiles));
    }

    games
}

fn clean_icon_or_path(raw: &str) -> PathBuf {
    let trimmed = raw.trim().trim_matches('"');
    let without_idx = match trimmed.rsplit_once(',') {
        Some((before, after)) if after.trim().chars().all(|c| c.is_ascii_digit() || c == '-') => {
            before.trim().trim_matches('"')
        }
        _ => trimmed,
    };
    clean_path_str(without_idx)
}

fn dir_has_any_entry(dir: &Path) -> bool {
    fs::read_dir(dir)
        .ok()
        .and_then(|mut it| it.next())
        .is_some()
}

fn parse_riot_client_installs_has_existing(raw: &str) -> bool {
    let Ok(val) = serde_json::from_str::<serde_json::Value>(raw) else {
        return false;
    };
    fn any_existing_path(v: &serde_json::Value) -> bool {
        match v {
            serde_json::Value::String(s) => {
                let p = clean_path_str(s);
                !p.as_os_str().is_empty() && p.exists()
            }
            serde_json::Value::Object(map) => map.values().any(any_existing_path),
            serde_json::Value::Array(arr) => arr.iter().any(any_existing_path),
            _ => false,
        }
    }
    any_existing_path(&val)
}

#[cfg(windows)]
fn reg_value_path_exists(
    root: winreg::HKEY,
    subkey: &str,
    value_names: &[&str],
    required_child: Option<&str>,
) -> bool {
    use winreg::RegKey;
    let base = RegKey::predef(root);
    let Ok(key) = base.open_subkey(subkey) else {
        return false;
    };
    for &val_name in value_names {
        if let Ok(raw) = key.get_value::<String, _>(val_name) {
            let p = clean_icon_or_path(&raw);
            if p.as_os_str().is_empty() || !p.exists() {
                continue;
            }
            if let Some(child) = required_child {
                if p.is_file() || p.join(child).exists() {
                    return true;
                }
            } else {
                return true;
            }
        }
    }
    false
}

/// Performs a fast (~1-2 ms), uncached real-time check of which PC game launchers / platforms
/// are currently installed on this PC so Settings can grey out missing launchers and ungrey
/// them live as soon as the user installs one.
pub fn detect_installed_platforms() -> HashMap<String, bool> {
    let mut found: HashMap<String, bool> = [
        ("steam", false),
        ("epic", false),
        ("ea", false),
        ("ubisoft", false),
        ("gog", false),
        ("xbox", false),
        ("battlenet", false),
        ("riot", false),
        ("rockstar", false),
    ]
    .into_iter()
    .map(|(k, v)| (k.to_string(), v))
    .collect();

    let pf = std::env::var_os("ProgramFiles")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\Program Files"));
    let pf86 = std::env::var_os("ProgramFiles(x86)")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\Program Files (x86)"));
    let prog_data = std::env::var_os("ProgramData")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\ProgramData"));
    let local_app = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));

    // 1. Steam (live uncached check)
    if crate::steam::find_steam_root().is_some() {
        found.insert("steam".into(), true);
    }

    // 2. Epic Games Launcher / installed Epic manifests
    let epic_manifests = prog_data
        .join("Epic")
        .join("EpicGamesLauncher")
        .join("Data")
        .join("Manifests");
    let epic_has_manifest = fs::read_dir(&epic_manifests)
        .ok()
        .map(|it| {
            it.flatten()
                .any(|e| e.path().extension().and_then(|s| s.to_str()) == Some("item"))
        })
        .unwrap_or(false);
    if epic_has_manifest
        || pf86
            .join("Epic Games")
            .join("Launcher")
            .join("Portal")
            .join("Binaries")
            .join("Win64")
            .join("EpicGamesLauncher.exe")
            .exists()
        || pf86
            .join("Epic Games")
            .join("Launcher")
            .join("Portal")
            .join("Binaries")
            .join("Win32")
            .join("EpicGamesLauncher.exe")
            .exists()
        || pf
            .join("Epic Games")
            .join("Launcher")
            .join("Portal")
            .join("Binaries")
            .join("Win64")
            .join("EpicGamesLauncher.exe")
            .exists()
    {
        found.insert("epic".into(), true);
    }

    // 3. EA App / Origin
    if pf
        .join("Electronic Arts")
        .join("EA Desktop")
        .join("EA Desktop")
        .join("EADesktop.exe")
        .exists()
        || pf86.join("Origin").join("Origin.exe").exists()
        || dir_has_any_entry(&prog_data.join("Origin").join("LocalContent"))
    {
        found.insert("ea".into(), true);
    }

    // 4. Ubisoft Connect / Uplay
    if pf86
        .join("Ubisoft")
        .join("Ubisoft Game Launcher")
        .join("upc.exe")
        .exists()
        || pf
            .join("Ubisoft")
            .join("Ubisoft Game Launcher")
            .join("upc.exe")
            .exists()
        || pf86
            .join("Ubisoft")
            .join("Ubisoft Game Launcher")
            .join("UbisoftConnect.exe")
            .exists()
    {
        found.insert("ubisoft".into(), true);
    }

    // 5. GOG Galaxy
    if pf86.join("GOG Galaxy").join("GalaxyClient.exe").exists()
        || pf.join("GOG Galaxy").join("GalaxyClient.exe").exists()
    {
        found.insert("gog".into(), true);
    }

    // 6. Xbox / PC Game Pass (Windows Xbox app package OR populated <Drive>:\XboxGames)
    let xbox_pkg_found = fs::read_dir(local_app.join("Packages"))
        .ok()
        .map(|it| {
            it.flatten().any(|e| {
                let n = e.file_name().to_string_lossy().to_ascii_lowercase();
                n.starts_with("microsoft.gamingapp_") || n.starts_with("microsoft.xboxapp_")
            })
        })
        .unwrap_or(false);
    let xbox_games_found = ['C', 'D', 'E', 'F', 'G', 'H'].iter().any(|drive| {
        let root = PathBuf::from(format!("{drive}:\\XboxGames"));
        fs::read_dir(&root)
            .ok()
            .map(|it| {
                it.flatten().any(|e| {
                    let p = e.path();
                    let n = e.file_name().to_string_lossy().to_string();
                    p.is_dir() && !n.starts_with('.') && !n.eq_ignore_ascii_case("GameSave")
                })
            })
            .unwrap_or(false)
    });
    if xbox_pkg_found || xbox_games_found {
        found.insert("xbox".into(), true);
    }

    // 7. Battle.net
    if pf86
        .join("Battle.net")
        .join("Battle.net Launcher.exe")
        .exists()
        || pf
            .join("Battle.net")
            .join("Battle.net Launcher.exe")
            .exists()
        || prog_data.join("Battle.net").join("Agent").join("Agent.exe").exists()
    {
        found.insert("battlenet".into(), true);
    }

    // 8. Riot Games / Riot Client
    let riot_json = prog_data.join("Riot Games").join("RiotClientInstalls.json");
    let riot_json_valid = fs::read_to_string(&riot_json)
        .ok()
        .map(|raw| parse_riot_client_installs_has_existing(&raw))
        .unwrap_or(false);
    let riot_dir_found = ['C', 'D', 'E', 'F', 'G'].iter().any(|drive| {
        let root = PathBuf::from(format!("{drive}:\\Riot Games"));
        root.join("Riot Client")
            .join("RiotClientServices.exe")
            .exists()
            || fs::read_dir(&root)
                .ok()
                .map(|it| {
                    it.flatten().any(|e| {
                        let p = e.path();
                        let low = e.file_name().to_string_lossy().to_ascii_lowercase();
                        p.is_dir() && !low.starts_with('.') && !low.contains("vanguard")
                    })
                })
                .unwrap_or(false)
    });
    if riot_json_valid || riot_dir_found {
        found.insert("riot".into(), true);
    }

    // 9. Rockstar Games Launcher
    if pf
        .join("Rockstar Games")
        .join("Launcher")
        .join("Launcher.exe")
        .exists()
        || pf86
            .join("Rockstar Games")
            .join("Launcher")
            .join("Launcher.exe")
            .exists()
    {
        found.insert("rockstar".into(), true);
    }

    // Fast Windows Registry pass (catches launchers installed on custom drives/paths!)
    #[cfg(windows)]
    {
        use winreg::enums::*;
        use winreg::RegKey;

        if !found["epic"]
            && (reg_value_path_exists(
                HKEY_LOCAL_MACHINE,
                r"SOFTWARE\WOW6432Node\Epic Games\EpicGamesLauncher",
                &["AppDataPath", "InstallLocation"],
                None,
            ) || reg_value_path_exists(
                HKEY_LOCAL_MACHINE,
                r"SOFTWARE\Epic Games\EpicGamesLauncher",
                &["AppDataPath", "InstallLocation"],
                None,
            ))
        {
            found.insert("epic".into(), true);
        }

        if !found["ea"]
            && (reg_value_path_exists(
                HKEY_LOCAL_MACHINE,
                r"SOFTWARE\Electronic Arts\EA Desktop",
                &["LauncherAppPath", "ClientPath", "InstallLocation"],
                None,
            ) || reg_value_path_exists(
                HKEY_LOCAL_MACHINE,
                r"SOFTWARE\WOW6432Node\Electronic Arts\EA Desktop",
                &["LauncherAppPath", "ClientPath", "InstallLocation"],
                None,
            ) || reg_value_path_exists(
                HKEY_LOCAL_MACHINE,
                r"SOFTWARE\WOW6432Node\Origin",
                &["ClientPath", "OriginPath"],
                None,
            ) || reg_value_path_exists(
                HKEY_LOCAL_MACHINE,
                r"SOFTWARE\Origin",
                &["ClientPath", "OriginPath"],
                None,
            ))
        {
            found.insert("ea".into(), true);
        }

        if !found["ubisoft"]
            && (reg_value_path_exists(
                HKEY_LOCAL_MACHINE,
                r"SOFTWARE\WOW6432Node\Ubisoft\Launcher",
                &["InstallDir"],
                Some("upc.exe"),
            ) || reg_value_path_exists(
                HKEY_LOCAL_MACHINE,
                r"SOFTWARE\Ubisoft\Launcher",
                &["InstallDir"],
                Some("upc.exe"),
            ))
        {
            found.insert("ubisoft".into(), true);
        }

        if !found["gog"] {
            let gog_client = reg_value_path_exists(
                HKEY_LOCAL_MACHINE,
                r"SOFTWARE\WOW6432Node\GOG.com\GalaxyClient\paths",
                &["client"],
                Some("GalaxyClient.exe"),
            ) || reg_value_path_exists(
                HKEY_LOCAL_MACHINE,
                r"SOFTWARE\GOG.com\GalaxyClient\paths",
                &["client"],
                Some("GalaxyClient.exe"),
            );
            let mut gog_games = false;
            if !gog_client {
                let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
                for sub in [r"SOFTWARE\WOW6432Node\GOG.com\Games", r"SOFTWARE\GOG.com\Games"] {
                    if let Ok(root) = hklm.open_subkey(sub) {
                        for kname in root.enum_keys().flatten() {
                            if let Ok(gk) = root.open_subkey(&kname) {
                                if let Ok(raw_p) = gk
                                    .get_value::<String, _>("path")
                                    .or_else(|_| gk.get_value::<String, _>("PATH"))
                                {
                                    if clean_path_str(&raw_p).is_dir() {
                                        gog_games = true;
                                        break;
                                    }
                                }
                            }
                        }
                    }
                    if gog_games {
                        break;
                    }
                }
            }
            if gog_client || gog_games {
                found.insert("gog".into(), true);
            }
        }

        if !found["rockstar"]
            && (reg_value_path_exists(
                HKEY_LOCAL_MACHINE,
                r"SOFTWARE\WOW6432Node\Rockstar Games\Launcher",
                &["InstallFolder"],
                Some("Launcher.exe"),
            ) || reg_value_path_exists(
                HKEY_LOCAL_MACHINE,
                r"SOFTWARE\Rockstar Games\Launcher",
                &["InstallFolder"],
                Some("Launcher.exe"),
            ))
        {
            found.insert("rockstar".into(), true);
        }

        // Single fast pass over Uninstall keys for custom-path launchers (Battle.net, Rockstar, Epic, EA, Ubisoft, GOG, Riot)
        let need_uninstall_scan = ["epic", "ea", "ubisoft", "gog", "battlenet", "riot", "rockstar"]
            .iter()
            .any(|k| !found[*k]);

        if need_uninstall_scan {
            let roots = [
                (
                    HKEY_LOCAL_MACHINE,
                    r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
                ),
                (
                    HKEY_LOCAL_MACHINE,
                    r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
                ),
                (
                    HKEY_CURRENT_USER,
                    r"Software\Microsoft\Windows\CurrentVersion\Uninstall",
                ),
            ];
            for (hkey, sub) in roots {
                let Ok(root) = RegKey::predef(hkey).open_subkey(sub) else {
                    continue;
                };
                for key_name in root.enum_keys().flatten() {
                    let Ok(k) = root.open_subkey(&key_name) else {
                        continue;
                    };
                    let name = k
                        .get_value::<String, _>("DisplayName")
                        .unwrap_or_default()
                        .to_ascii_lowercase();
                    if name.is_empty() {
                        continue;
                    }
                    let publisher = k
                        .get_value::<String, _>("Publisher")
                        .unwrap_or_default()
                        .to_ascii_lowercase();

                    let matched_plat: Option<&str> = if name.contains("epic games launcher") {
                        Some("epic")
                    } else if name == "ea app"
                        || name == "origin"
                        || (publisher.contains("electronic arts")
                            && (name.contains("ea desktop") || name.contains("ea app")))
                    {
                        Some("ea")
                    } else if name.contains("ubisoft connect") || name == "uplay" {
                        Some("ubisoft")
                    } else if name.contains("gog galaxy") {
                        Some("gog")
                    } else if name == "battle.net"
                        || (publisher.contains("blizzard") && name.contains("battle.net"))
                    {
                        Some("battlenet")
                    } else if name.contains("riot client")
                        || key_name.to_ascii_lowercase().starts_with("riot game ")
                    {
                        Some("riot")
                    } else if name.contains("rockstar games launcher")
                        || (publisher.contains("rockstar games") && !name.contains("sdk"))
                    {
                        Some("rockstar")
                    } else {
                        None
                    };

                    let Some(plat) = matched_plat else {
                        continue;
                    };
                    if found[plat] {
                        continue;
                    }

                    // Verify on-disk presence if InstallLocation or DisplayIcon is recorded
                    let loc = k.get_value::<String, _>("InstallLocation").ok();
                    let icon = k.get_value::<String, _>("DisplayIcon").ok();
                    let has_recorded_path = loc
                        .as_deref()
                        .map(|s| !s.trim().is_empty())
                        .unwrap_or(false)
                        || icon
                            .as_deref()
                            .map(|s| !s.trim().is_empty())
                            .unwrap_or(false);

                    let path_ok = !has_recorded_path
                        || loc
                            .as_deref()
                            .map(|s| !s.trim().is_empty() && clean_path_str(s).exists())
                            .unwrap_or(false)
                        || icon
                            .as_deref()
                            .map(|s| !s.trim().is_empty() && clean_icon_or_path(s).exists())
                            .unwrap_or(false);

                    if path_ok {
                        found.insert(plat.to_string(), true);
                    }
                }
            }
        }
    }

    found
}

#[cfg(test)]
mod tests {
    use super::*;
    use uuid::Uuid;

    #[test]
    fn parses_epic_manifest_and_xbox_display_name() {
        let tmp = std::env::temp_dir().join(format!("asorive_plat_test_{}", Uuid::new_v4()));
        fs::create_dir_all(&tmp).unwrap();

        let json = format!(
            r#"{{
                "DisplayName": "Alan Wake 2",
                "InstallLocation": "{}",
                "InstallSize": 92000000000,
                "AppName": "AlanWake2",
                "MainGameAppName": "AlanWake2",
                "LaunchExecutable": "AlanWake2.exe",
                "bIsIncompleteInstall": false
            }}"#,
            tmp.to_string_lossy().replace('\\', "\\\\")
        );

        let info = parse_epic_manifest_str(&json, &[]).expect("should parse valid Epic item");
        assert_eq!(info.name, "Alan Wake 2");
        assert_eq!(info.source, GameSource::Epic);
        assert_eq!(info.size_bytes, 92_000_000_000);

        let xml = r#"<Game><ShellVisuals DefaultDisplayName="Forza Horizon 5" Square480x480Logo="Assets\Logo.png" /></Game>"#;
        assert_eq!(
            parse_xbox_display_name(xml).as_deref(),
            Some("Forza Horizon 5")
        );

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn detects_all_platform_keys_and_parses_icon_and_riot_paths() {
        let map = detect_installed_platforms();
        for key in [
            "steam",
            "epic",
            "ea",
            "ubisoft",
            "gog",
            "xbox",
            "battlenet",
            "riot",
            "rockstar",
        ] {
            assert!(map.contains_key(key), "missing key {key}");
        }

        assert_eq!(
            clean_icon_or_path(r#""C:\Program Files\Rockstar Games\Launcher\Launcher.exe",0"#),
            PathBuf::from(r"C:\Program Files\Rockstar Games\Launcher\Launcher.exe")
        );

        let tmp = std::env::temp_dir().join(format!("asorive_riot_test_{}", Uuid::new_v4()));
        fs::create_dir_all(&tmp).unwrap();
        let fake_exe = tmp.join("RiotClientServices.exe");
        fs::write(&fake_exe, b"exe").unwrap();
        let json_valid = format!(
            r#"{{"rc_default":"{}"}}"#,
            fake_exe.to_string_lossy().replace('\\', "\\\\")
        );
        assert!(parse_riot_client_installs_has_existing(&json_valid));
        assert!(!parse_riot_client_installs_has_existing(
            r#"{"rc_default":"Z:\\DoesNotExist\\RiotClientServices.exe"}"#
        ));
        let _ = fs::remove_dir_all(&tmp);
    }
}
