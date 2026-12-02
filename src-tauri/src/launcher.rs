use crate::models::{AppSettings, GameDetailsOverride, GameInfo, GameSource, LaunchPlan, LaunchResult};
use crate::settings::save_settings;
use chrono::Utc;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use walkdir::WalkDir;

#[cfg(target_os = "windows")]
use std::os::windows::io::AsRawHandle;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
#[cfg(target_os = "windows")]
const ABOVE_NORMAL_PRIORITY_CLASS: u32 = 0x0000_8000;
#[cfg(target_os = "windows")]
const HIGH_PRIORITY_CLASS: u32 = 0x0000_0080;

#[cfg(target_os = "windows")]
extern "system" {
    fn SetProcessAffinityMask(h_process: *mut core::ffi::c_void, dw_process_affinity_mask: usize) -> i32;
}

pub fn resolve_effective_priority_class(ov: &GameDetailsOverride) -> &'static str {
    match ov.priority_class.as_deref().map(|s| s.trim().to_lowercase()).as_deref() {
        Some("high") => "high",
        Some("above_normal") => "above_normal",
        Some("normal") => "normal",
        _ => {
            if ov.high_priority_launch {
                "above_normal"
            } else {
                "normal"
            }
        }
    }
}

pub fn parse_env_vars(raw: &str) -> Vec<(String, String)> {
    let mut pairs = Vec::new();
    for chunk in raw.split(|c| c == '\n' || c == '\r' || c == ';') {
        let trimmed = chunk.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        if let Some((k, v)) = trimmed.split_once('=') {
            let key = k.trim();
            if !key.is_empty()
                && key
                    .chars()
                    .all(|ch| ch.is_ascii_alphanumeric() || ch == '_')
            {
                pairs.push((key.to_string(), v.trim().to_string()));
            }
        }
    }
    pairs
}

pub fn parse_cpu_affinity_mask(spec: &str, logical_cores: u32) -> Option<usize> {
    let cleaned = spec.trim().to_lowercase();
    if cleaned.is_empty() || cleaned == "all" {
        return None;
    }
    let cores = logical_cores.clamp(1, (usize::BITS).min(64));
    let valid_bits: usize = if cores >= usize::BITS {
        usize::MAX
    } else {
        (1usize << cores) - 1
    };

    if cleaned == "physical" {
        // Every even logical processor (0, 2, 4, ...) to skip SMT/HT sibling threads
        let mut mask: usize = 0;
        let mut i = 0u32;
        while i < cores {
            mask |= 1usize << i;
            i += 2;
        }
        let final_mask = mask & valid_bits;
        return if final_mask != 0 { Some(final_mask) } else { None };
    }

    let parsed = if let Some(hex) = cleaned.strip_prefix("0x") {
        usize::from_str_radix(hex, 16).ok()
    } else {
        cleaned.parse::<usize>().ok()
    }?;
    let masked = parsed & valid_bits;
    if masked != 0 {
        Some(masked)
    } else {
        None
    }
}

const IGNORED_EXE_SUBSTRINGS: &[&str] = &[
    "unins",
    "setup",
    "install",
    "redist",
    "vcredist",
    "dxsetup",
    "crash",
    "reporter",
    "handler",
    "updater",
    "helper",
    "cefprocess",
    "webhelper",
    "browser",
    "benchmark",
    "dedicated",
    "server",
    "easyanticheat",
    "eac_",
    "battleye",
    "beservice",
    "vanguard",
    "dotnet",
    "physx",
    "directx",
    "7z",
    "cmd.exe",
    "powershell",
    "vc_redist",
    "ue4prereq",
    "ueprereq",
    "ndp4",
    "pbsvc",
    "touchup",
    "cleanup",
    "activation",
    "bugreport",
    "senddmp",
    "diag",
    "dxweb",
    "oalinst",
];

pub fn parse_launch_args(raw: &str) -> Vec<String> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut in_quote: Option<char> = None;

    for ch in raw.chars() {
        match in_quote {
            Some(q) => {
                if ch == q {
                    in_quote = None;
                } else {
                    current.push(ch);
                }
            }
            None => {
                if ch == '"' || ch == '\'' {
                    in_quote = Some(ch);
                } else if ch.is_whitespace() {
                    if !current.is_empty() {
                        args.push(std::mem::take(&mut current));
                    }
                } else {
                    current.push(ch);
                }
            }
        }
    }
    if !current.is_empty() {
        args.push(current);
    }
    args
}

fn tokenize_name(s: &str) -> Vec<String> {
    s.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|tok| tok.len() >= 2)
        .map(|tok| tok.to_string())
        .collect()
}

pub fn detect_game_engine(install_path: &Path) -> Option<String> {
    if !install_path.exists() || !install_path.is_dir() {
        return None;
    }

    if install_path.join("Engine").join("Binaries").exists()
        || install_path.join("Engine").join("Content").exists()
    {
        return Some("Unreal Engine".into());
    }
    if install_path.join("UnityPlayer.dll").exists()
        || install_path.join("GameAssembly.dll").exists()
    {
        return Some("Unity".into());
    }
    if install_path.join("REDprelauncher.exe").exists()
        || install_path.join("archive").join("pc").join("content").exists()
    {
        return Some("REDengine".into());
    }
    if install_path.join("bin").join("win64").join("engine2.dll").exists()
        || install_path.join("bin").join("tier0.dll").exists()
        || install_path.join("game").join("bin").join("win64").join("engine2.dll").exists()
    {
        return Some("Source Engine".into());
    }

    // Shallow scan for engine markers
    for entry in WalkDir::new(install_path)
        .max_depth(3)
        .follow_links(false)
        .into_iter()
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let fname = entry.file_name().to_string_lossy().to_lowercase();
        if fname.ends_with("-win64-shipping.exe") || fname.ends_with("-wingdk-shipping.exe") {
            return Some("Unreal Engine".into());
        }
        if fname == "unityplayer.dll" || fname == "unitycrashhandler64.exe" {
            return Some("Unity".into());
        }
        if fname == "crysystem.dll" || fname == "cryrenderd3d11.dll" {
            return Some("CryEngine".into());
        }
        if fname == "re_chunk_000.pak" {
            return Some("RE Engine".into());
        }
    }

    None
}

fn find_gog_primary_exe(install_path: &Path) -> Option<PathBuf> {
    let entries = fs::read_dir(install_path).ok()?;
    for entry in entries.flatten() {
        let p = entry.path();
        let name = p
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_lowercase();
        if name.starts_with("goggame-") && name.ends_with(".info") {
            if let Ok(raw) = fs::read_to_string(&p) {
                if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                    if let Some(tasks) = val.get("playTasks").and_then(|v| v.as_array()) {
                        for task in tasks {
                            let is_primary = task
                                .get("isPrimary")
                                .and_then(|v| v.as_bool())
                                .unwrap_or(false);
                            if !is_primary {
                                continue;
                            }
                            if let Some(rel) = task.get("path").and_then(|v| v.as_str()) {
                                let candidate = install_path.join(rel);
                                if candidate.exists() && candidate.is_file() {
                                    return Some(candidate);
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    None
}

fn find_xbox_config_exe(install_path: &Path) -> Option<PathBuf> {
    for cfg_path in [
        install_path.join("MicrosoftGame.config"),
        install_path.join("Content").join("MicrosoftGame.config"),
    ] {
        if let Ok(raw) = fs::read_to_string(&cfg_path) {
            if let Some(idx) = raw.find("<Executable") {
                let slice = &raw[idx..];
                if let Some(n_idx) = slice.find("Name=\"") {
                    let after = &slice[n_idx + 6..];
                    if let Some(end) = after.find('"') {
                        let rel = &after[..end];
                        let base_dir = cfg_path.parent().unwrap_or(install_path);
                        let candidate = base_dir.join(rel);
                        if candidate.exists() && candidate.is_file() {
                            return Some(candidate);
                        }
                    }
                }
            }
        }
    }
    None
}

fn find_epic_manifest_info(install_path: &Path) -> Option<(String, Option<PathBuf>)> {
    let manifests_dir = PathBuf::from(r"C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests");
    let entries = fs::read_dir(&manifests_dir).ok()?;
    let target_norm = install_path
        .to_string_lossy()
        .trim_end_matches(['\\', '/'])
        .to_lowercase();

    for entry in entries.flatten() {
        let p = entry.path();
        if p.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("item"))
            != Some(true)
        {
            continue;
        }
        let Ok(raw) = fs::read_to_string(&p) else {
            continue;
        };
        let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) else {
            continue;
        };
        let loc = val
            .get("InstallLocation")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim_end_matches(['\\', '/'])
            .to_lowercase();
        if loc == target_norm {
            let app_name = val
                .get("AppName")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let exe = val
                .get("LaunchExecutable")
                .and_then(|v| v.as_str())
                .filter(|s| !s.trim().is_empty())
                .map(|rel| install_path.join(rel))
                .filter(|ep| ep.exists() && ep.is_file());
            if !app_name.is_empty() {
                return Some((app_name, exe));
            }
        }
    }
    None
}

#[cfg(target_os = "windows")]
fn find_ubisoft_game_id(install_path: &Path) -> Option<String> {
    use winreg::enums::HKEY_LOCAL_MACHINE;
    use winreg::RegKey;

    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    let installs = hklm
        .open_subkey(r"SOFTWARE\WOW6432Node\Ubisoft\Launcher\Installs")
        .or_else(|_| hklm.open_subkey(r"SOFTWARE\Ubisoft\Launcher\Installs"))
        .ok()?;

    let target_norm = install_path
        .to_string_lossy()
        .trim_end_matches(['\\', '/'])
        .to_lowercase();

    for key_name in installs.enum_keys().flatten() {
        if let Ok(sub) = installs.open_subkey(&key_name) {
            if let Ok(dir) = sub.get_value::<String, _>("InstallDir") {
                let norm = dir.trim_end_matches(['\\', '/']).to_lowercase();
                if norm == target_norm {
                    return Some(key_name);
                }
            }
        }
    }
    None
}

#[cfg(not(target_os = "windows"))]
fn find_ubisoft_game_id(_install_path: &Path) -> Option<String> {
    None
}

pub fn detect_best_game_exe(game: &GameInfo) -> Option<PathBuf> {
    let root = Path::new(&game.install_path);
    if !root.exists() || !root.is_dir() {
        return None;
    }

    if game.source == GameSource::Gog {
        if let Some(p) = find_gog_primary_exe(root) {
            return Some(p);
        }
    }
    if game.source == GameSource::Xbox {
        if let Some(p) = find_xbox_config_exe(root) {
            return Some(p);
        }
    }
    if game.source == GameSource::Epic {
        if let Some((_, Some(p))) = find_epic_manifest_info(root) {
            return Some(p);
        }
    }

    let name_tokens = tokenize_name(&game.name);
    let folder_tokens = root
        .file_name()
        .and_then(|s| s.to_str())
        .map(tokenize_name)
        .unwrap_or_default();

    let mut best: Option<(i64, PathBuf)> = None;

    for entry in WalkDir::new(root)
        .max_depth(4)
        .follow_links(false)
        .into_iter()
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let is_exe = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("exe"))
            .unwrap_or(false);
        if !is_exe {
            continue;
        }

        let fname_lower = entry.file_name().to_string_lossy().to_lowercase();
        let rel_lower = path
            .strip_prefix(root)
            .unwrap_or(path)
            .to_string_lossy()
            .to_lowercase();

        if IGNORED_EXE_SUBSTRINGS
            .iter()
            .any(|bad| fname_lower.contains(bad))
        {
            continue;
        }
        if rel_lower.contains("_commonredist")
            || rel_lower.contains("\\redist\\")
            || rel_lower.contains("/redist/")
            || rel_lower.contains("prereq")
            || rel_lower.contains("crashreport")
        {
            continue;
        }

        let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
        if size < 16 * 1024 {
            continue;
        }

        let depth = entry.depth() as i64;
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_lowercase();
        let stem_tokens = tokenize_name(&stem);

        let mut score: i64 = 0;

        // Strong signal: Unreal Engine shipping executable
        if fname_lower.ends_with("-win64-shipping.exe")
            || fname_lower.ends_with("-wingdk-shipping.exe")
        {
            score += 42;
        }

        // Token overlap with game name / folder name
        let name_hits = name_tokens
            .iter()
            .filter(|t| stem.contains(t.as_str()) || stem_tokens.contains(*t))
            .count() as i64;
        let folder_hits = folder_tokens
            .iter()
            .filter(|t| stem.contains(t.as_str()) || stem_tokens.contains(*t))
            .count() as i64;
        score += name_hits.min(4) * 24 + folder_hits.min(3) * 14;

        // Prefer top-level or Win64 binaries
        if depth == 1 {
            score += 22;
        } else if depth == 2 {
            score += 12;
        } else {
            score += (5 - depth).max(0) * 3;
        }

        if rel_lower.contains("win64") || rel_lower.contains("x64") {
            score += 12;
        }
        if rel_lower.contains("x86") || rel_lower.contains("win32") {
            score -= 6;
        }

        // Larger game executables beat tiny shim binaries
        let mb = (size / (1024 * 1024)) as i64;
        score += mb.min(30);

        if fname_lower.contains("launcher") {
            score -= 18;
        }

        if best.as_ref().map(|(s, _)| score > *s).unwrap_or(true) {
            best = Some((score, path.to_path_buf()));
        }
    }

    best.map(|(_, p)| p)
}

pub fn resolve_launch_plan(game: &GameInfo, settings: &AppSettings) -> LaunchPlan {
    let root = Path::new(&game.install_path);
    let engine_hint = detect_game_engine(root);
    let ov = settings.game_details_overrides.get(&game.id);
    let detected_exe = detect_best_game_exe(game);

    // 1. User's explicit custom executable always wins
    if let Some(custom_exe) = ov
        .and_then(|o| o.launch_exe.as_deref())
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let p = PathBuf::from(custom_exe);
        let wd = p
            .parent()
            .map(|d| d.to_string_lossy().to_string())
            .unwrap_or_else(|| game.install_path.clone());
        return LaunchPlan {
            method: "custom_exe".into(),
            target: Some(custom_exe.to_string()),
            detected_exe: detected_exe.map(|d| d.to_string_lossy().to_string()),
            working_dir: wd,
            engine_hint,
        };
    }

    // 2. Steam native protocol when this is a Steam game with an AppID
    if game.source == GameSource::Steam {
        if let Some(app_id) = game
            .steam_app_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            return LaunchPlan {
                method: "steam_uri".into(),
                target: Some(format!("steam://rungameid/{app_id}")),
                detected_exe: detected_exe.map(|d| d.to_string_lossy().to_string()),
                working_dir: game.install_path.clone(),
                engine_hint,
            };
        }
    }

    // 3. Epic Games Launcher native URI
    if game.source == GameSource::Epic {
        if let Some((app_name, manifest_exe)) = find_epic_manifest_info(root) {
            return LaunchPlan {
                method: "epic_uri".into(),
                target: Some(format!(
                    "com.epicgames.launcher://apps/{app_name}?action=launch&silent=true"
                )),
                detected_exe: manifest_exe
                    .or(detected_exe)
                    .map(|d| d.to_string_lossy().to_string()),
                working_dir: game.install_path.clone(),
                engine_hint,
            };
        }
    }

    // 4. Ubisoft Connect native URI
    if game.source == GameSource::Ubisoft {
        if let Some(uplay_id) = find_ubisoft_game_id(root) {
            return LaunchPlan {
                method: "ubisoft_uri".into(),
                target: Some(format!("uplay://launch/{uplay_id}/0")),
                detected_exe: detected_exe.map(|d| d.to_string_lossy().to_string()),
                working_dir: game.install_path.clone(),
                engine_hint,
            };
        }
    }

    // 5. Direct executable (GOG, Xbox, EA, Battle.net, Riot, Rockstar, Custom, or fallback)
    if let Some(exe) = detected_exe {
        let exe_str = exe.to_string_lossy().to_string();
        let wd = exe
            .parent()
            .map(|d| d.to_string_lossy().to_string())
            .unwrap_or_else(|| game.install_path.clone());
        let method = match game.source {
            GameSource::Gog => "gog_exe",
            GameSource::Xbox => "xbox_exe",
            _ => "detected_exe",
        };
        return LaunchPlan {
            method: method.into(),
            target: Some(exe_str.clone()),
            detected_exe: Some(exe_str),
            working_dir: wd,
            engine_hint,
        };
    }

    LaunchPlan {
        method: "none".into(),
        target: None,
        detected_exe: None,
        working_dir: game.install_path.clone(),
        engine_hint,
    }
}

fn open_uri_protocol(uri: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        Command::new("rundll32.exe")
            .args(["url.dll,FileProtocolHandler", uri])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to open launcher protocol: {e}"))?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = uri;
        Err("Game launching is only supported on Windows.".into())
    }
}

pub fn launch_game(game: &GameInfo, settings: &mut AppSettings) -> Result<LaunchResult, String> {
    let plan = resolve_launch_plan(game, settings);
    let ov = settings.game_details_overrides.get(&game.id).cloned().unwrap_or_default();
    let raw_args = ov.launch_args.as_deref().unwrap_or("").trim().to_string();
    let priority_class = resolve_effective_priority_class(&ov);
    let env_pairs = parse_env_vars(ov.env_vars.as_deref().unwrap_or(""));
    let logical_cores = std::thread::available_parallelism()
        .map(|n| n.get() as u32)
        .unwrap_or(8);
    let affinity_mask =
        parse_cpu_affinity_mask(ov.cpu_affinity.as_deref().unwrap_or("all"), logical_cores);

    let Some(target) = plan.target.clone() else {
        return Err(
            "No launchable executable was found for this game. Pick a custom .exe in Edit Game Details."
                .into(),
        );
    };

    let mut priority_applied = false;

    if plan.method == "steam_uri" {
        // When user specified custom launch args, pass them through Steam's run URI
        let final_uri = if !raw_args.is_empty() {
            if let Some(app_id) = game.steam_app_id.as_deref().filter(|s| !s.trim().is_empty()) {
                let encoded = raw_args.replace(' ', "%20");
                format!("steam://run/{app_id}//{encoded}/")
            } else {
                target.clone()
            }
        } else {
            target.clone()
        };
        open_uri_protocol(&final_uri)?;
    } else if plan.method.ends_with("_uri") {
        open_uri_protocol(&target)?;
    } else {
        let exe_path = Path::new(&target);
        if !exe_path.exists() || !exe_path.is_file() {
            return Err(format!("Launch executable does not exist: {target}"));
        }
        let parsed_args = parse_launch_args(&raw_args);
        let mut cmd = Command::new(exe_path);
        cmd.current_dir(&plan.working_dir);
        if !parsed_args.is_empty() {
            cmd.args(&parsed_args);
        }
        for (k, v) in &env_pairs {
            cmd.env(k, v);
        }
        #[cfg(target_os = "windows")]
        match priority_class {
            "high" => {
                cmd.creation_flags(HIGH_PRIORITY_CLASS);
                priority_applied = true;
            }
            "above_normal" => {
                cmd.creation_flags(ABOVE_NORMAL_PRIORITY_CLASS);
                priority_applied = true;
            }
            _ => {}
        }
        let child = cmd
            .spawn()
            .map_err(|e| format!("Failed to start game executable: {e}"))?;
        #[cfg(target_os = "windows")]
        if let Some(mask) = affinity_mask {
            unsafe {
                let _ = SetProcessAffinityMask(child.as_raw_handle(), mask);
            }
        }
    }

    let now_iso = Utc::now().to_rfc3339();
    let entry: &mut GameDetailsOverride = settings
        .game_details_overrides
        .entry(game.id.clone())
        .or_default();
    entry.last_played_at = Some(now_iso.clone());
    entry.launch_count = entry.launch_count.saturating_add(1);
    let count = entry.launch_count;
    let _ = save_settings(settings);

    Ok(LaunchResult {
        launched: true,
        method: plan.method,
        target,
        high_priority_applied: priority_applied,
        last_played_at: now_iso,
        launch_count: count,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use uuid::Uuid;

    #[test]
    fn parses_quoted_and_unquoted_launch_args() {
        let parsed = parse_launch_args(r#"-dx12 -novid -mod="C:\My Mods\Pack 1" +fps_max 144"#);
        assert_eq!(
            parsed,
            vec![
                "-dx12",
                "-novid",
                "-mod=C:\\My Mods\\Pack 1",
                "+fps_max",
                "144"
            ]
        );
    }

    #[test]
    fn detects_unreal_shipping_exe_and_ignores_crash_handlers() {
        let tmp = std::env::temp_dir().join(format!("asorive_launch_{}", Uuid::new_v4()));
        let bin_dir = tmp.join("Game").join("Binaries").join("Win64");
        fs::create_dir_all(&bin_dir).unwrap();
        fs::create_dir_all(tmp.join("Engine").join("Binaries")).unwrap();

        fs::write(tmp.join("unins000.exe"), vec![1u8; 900_000]).unwrap();
        fs::write(bin_dir.join("CrashReportClient.exe"), vec![1u8; 500_000]).unwrap();
        let shipping = bin_dir.join("CyberRunner-Win64-Shipping.exe");
        fs::write(&shipping, vec![1u8; 2_500_000]).unwrap();

        let game = GameInfo {
            id: "custom_test".into(),
            name: "Cyber Runner".into(),
            install_path: tmp.to_string_lossy().to_string(),
            source: GameSource::Custom,
            steam_app_id: None,
            size_bytes: 4_000_000,
            matched_profile: None,
            anti_cheat: None,
        };

        assert_eq!(
            detect_game_engine(&tmp).as_deref(),
            Some("Unreal Engine")
        );
        let found = detect_best_game_exe(&game).expect("should detect shipping exe");
        assert_eq!(found, shipping);

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn parses_env_vars_and_cpu_affinity_masks() {
        let envs = parse_env_vars("DXVK_HUD=fps\n# comment\nSDL_VIDEODRIVER=windows;INVALID KEY=1");
        assert_eq!(
            envs,
            vec![
                ("DXVK_HUD".to_string(), "fps".to_string()),
                ("SDL_VIDEODRIVER".to_string(), "windows".to_string()),
            ]
        );
        assert_eq!(parse_cpu_affinity_mask("all", 8), None);
        assert_eq!(parse_cpu_affinity_mask("physical", 8), Some(0b0101_0101));
        assert_eq!(parse_cpu_affinity_mask("0x0f", 8), Some(0x0f));
        assert_eq!(parse_cpu_affinity_mask("0xff", 4), Some(0x0f));
    }
}
