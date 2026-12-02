#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use flate2::read::GzDecoder;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use std::time::Duration;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
#[cfg(windows)]
const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
#[cfg(windows)]
const CREATE_BREAKAWAY_FROM_JOB: u32 = 0x0100_0000;

const EMBEDDED_APP_GZ: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/asorive.exe.gz"));
const APP_VERSION: &str = "0.0.1";

#[derive(Debug, Serialize)]
struct SetupState {
    default_install_dir: String,
    is_uninstall: bool,
    existing_install_dir: Option<String>,
    version: String,
    payload_size_mb: String,
    saved_language: Option<String>,
    has_saved_sgdb_key: bool,
}

#[derive(Debug, Deserialize)]
struct InstallOptions {
    install_dir: String,
    create_desktop_shortcut: bool,
    create_start_menu_shortcut: bool,
    #[serde(default)]
    ui_language: Option<String>,
    #[serde(default)]
    steamgriddb_api_key: Option<String>,
}

#[derive(Debug, Deserialize, Default)]
struct UninstallOptions {
    #[serde(default)]
    remove_app_data: bool,
}

#[derive(Debug, Serialize)]
struct InstallResult {
    exe_path: String,
    install_dir: String,
}

#[derive(Debug, Serialize)]
struct UninstallResult {
    removed_dir: String,
    removed_app_data: bool,
}

fn default_install_dir() -> PathBuf {
    let local = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    local.join("Programs").join("AsoRive")
}

fn app_data_root() -> PathBuf {
    let local = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    local.join("AsoRive")
}

fn normalize_ui_language(code: &str) -> String {
    let base = code
        .trim()
        .to_ascii_lowercase()
        .split(['-', '_'])
        .next()
        .unwrap_or("en")
        .to_string();
    match base.as_str() {
        "en" | "es" | "fr" | "de" | "pt" | "it" | "ja" | "ko" | "zh" | "ru" => base,
        _ => "en".to_string(),
    }
}

fn read_saved_ui_language() -> Option<String> {
    let settings_file = app_data_root().join("settings.json");
    let raw = fs::read_to_string(settings_file).ok()?;
    let val: serde_json::Value = serde_json::from_str(&raw).ok()?;
    let lang = val.get("ui_language")?.as_str()?;
    Some(normalize_ui_language(lang))
}

fn has_saved_sgdb_api_key() -> bool {
    let settings_file = app_data_root().join("settings.json");
    let Ok(raw) = fs::read_to_string(settings_file) else {
        return false;
    };
    let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return false;
    };
    val.get("steamgriddb_api_key")
        .and_then(|v| v.as_str())
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false)
}

fn merge_setup_into_settings_json(
    existing_raw: Option<&str>,
    lang_code: Option<&str>,
    sgdb_api_key: Option<&str>,
) -> String {
    let mut obj = existing_raw
        .and_then(|raw| serde_json::from_str::<serde_json::Value>(raw).ok())
        .and_then(|v| v.as_object().cloned())
        .unwrap_or_default();

    if let Some(code) = lang_code {
        let norm = normalize_ui_language(code);
        obj.insert(
            "ui_language".to_string(),
            serde_json::Value::String(norm.clone()),
        );

        // On a brand-new install, also protect the user's chosen language (plus English) by default
        if !obj.contains_key("keep_languages") {
            let keep = if norm == "en" {
                vec![serde_json::Value::String("en".to_string())]
            } else {
                vec![
                    serde_json::Value::String(norm),
                    serde_json::Value::String("en".to_string()),
                ]
            };
            obj.insert(
                "keep_languages".to_string(),
                serde_json::Value::Array(keep),
            );
        }
    }

    if let Some(raw_key) = sgdb_api_key {
        let trimmed = raw_key.trim();
        if !trimmed.is_empty() {
            obj.insert(
                "steamgriddb_api_key".to_string(),
                serde_json::Value::String(trimmed.to_string()),
            );
        }
    }

    serde_json::to_string_pretty(&serde_json::Value::Object(obj))
        .unwrap_or_else(|_| "{\"ui_language\":\"en\"}".to_string())
}

fn persist_installer_prefs(lang_code: Option<&str>, sgdb_api_key: Option<&str>) {
    if lang_code.is_none()
        && sgdb_api_key
            .map(|k| k.trim().is_empty())
            .unwrap_or(true)
    {
        return;
    }
    let root = app_data_root();
    if fs::create_dir_all(&root).is_err() {
        return;
    }
    let settings_file = root.join("settings.json");
    let existing = fs::read_to_string(&settings_file).ok();
    let updated = merge_setup_into_settings_json(existing.as_deref(), lang_code, sgdb_api_key);
    let _ = fs::write(settings_file, updated);
}

fn desktop_lnk_path() -> PathBuf {
    dirs::desktop_dir()
        .unwrap_or_else(|| {
            dirs::home_dir()
                .unwrap_or_else(|| PathBuf::from("."))
                .join("Desktop")
        })
        .join("AsoRive.lnk")
}

fn start_menu_lnk_path() -> PathBuf {
    let roaming = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    roaming
        .join("Microsoft")
        .join("Windows")
        .join("Start Menu")
        .join("Programs")
        .join("AsoRive.lnk")
}

fn is_setup_exe(path: &Path) -> bool {
    path.file_name()
        .and_then(|s| s.to_str())
        .map(|name| {
            let low = name.to_ascii_lowercase();
            low.ends_with(".exe") && low.contains("setup") && !low.contains("uninstall")
        })
        .unwrap_or(false)
}

fn is_uninstall_exe_name(path: &Path) -> bool {
    if is_setup_exe(path) {
        return false;
    }
    path.file_name()
        .and_then(|s| s.to_str())
        .map(|name| name.to_ascii_lowercase().contains("uninstall"))
        .unwrap_or(false)
}

fn detect_uninstall_mode() -> bool {
    if std::env::args().any(|a| {
        let low = a.to_ascii_lowercase();
        low == "--uninstall" || low == "/uninstall" || low == "-u"
    }) {
        return true;
    }
    std::env::current_exe()
        .map(|p| is_uninstall_exe_name(&p))
        .unwrap_or(false)
}

fn is_protected_system_or_user_dir(dir: &Path) -> bool {
    let Some(name) = dir.file_name().and_then(|s| s.to_str()) else {
        return true; // Drive root like C:\
    };
    let norm_name = name.to_ascii_lowercase();
    if matches!(
        norm_name.as_str(),
        "desktop"
            | "downloads"
            | "documents"
            | "pictures"
            | "videos"
            | "music"
            | "onedrive"
            | "programs"
            | "program files"
            | "program files (x86)"
            | "programdata"
            | "users"
            | "windows"
            | "system32"
            | "syswow64"
            | "appdata"
            | "local"
            | "locallow"
            | "roaming"
            | "temp"
            | "steamapps"
            | "common"
            | "epic games"
    ) {
        return true;
    }
    if let Some(home) = dirs::home_dir() {
        if dir.eq_ignore_ascii_case(&home) {
            return true;
        }
    }
    if let Some(local) = dirs::data_local_dir() {
        if dir.eq_ignore_ascii_case(&local) {
            return true;
        }
    }
    if let Some(roaming) = dirs::config_dir() {
        if dir.eq_ignore_ascii_case(&roaming) {
            return true;
        }
    }
    false
}

/// Ensures we never recursively delete a dangerous directory (like Desktop, Downloads,
/// UserProfile, Program Files, or a drive root) if a user manually moved the uninstaller there.
fn is_safe_install_dir_to_remove(dir: &Path) -> bool {
    if is_protected_system_or_user_dir(dir) {
        return false;
    }
    let norm_name = dir
        .file_name()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    norm_name.contains("asorive")
        || norm_name.contains("gametrim")
        || norm_name.contains("ludosaku")
        || dir.join("asorive.exe").exists()
        || dir.join("AsoRive-Uninstall.exe").exists()
}

/// Ensures a custom quarantine directory read from settings.json is clearly dedicated to
/// AsoRive / Quarantine before removing it during a full-data uninstall.
fn is_safe_quarantine_dir_to_remove(dir: &Path) -> bool {
    if is_protected_system_or_user_dir(dir) {
        return false;
    }
    let norm_name = dir
        .file_name()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    let parent_name = dir
        .parent()
        .and_then(|p| p.file_name())
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    norm_name.contains("asorive")
        || norm_name.contains("quarantine")
        || norm_name.contains("gametrim")
        || norm_name.contains("ludosaku")
        || parent_name.contains("asorive")
}

fn read_custom_quarantine_dir() -> Option<PathBuf> {
    let settings_file = app_data_root().join("settings.json");
    let raw = fs::read_to_string(settings_file).ok()?;
    let val: serde_json::Value = serde_json::from_str(&raw).ok()?;
    let raw_dir = val.get("quarantine_dir")?.as_str()?.trim();
    if raw_dir.is_empty() {
        return None;
    }
    Some(PathBuf::from(raw_dir))
}

fn clear_readonly_flag(path: &Path) {
    if let Ok(meta) = fs::metadata(path) {
        let mut perms = meta.permissions();
        if perms.readonly() {
            perms.set_readonly(false);
            let _ = fs::set_permissions(path, perms);
        }
    }
}

fn remove_file_force(path: &Path) -> bool {
    if !path.exists() {
        return true;
    }
    if is_setup_exe(path) {
        return false;
    }
    for _ in 0..4 {
        clear_readonly_flag(path);
        if fs::remove_file(path).is_ok() || !path.exists() {
            return true;
        }
        thread::sleep(Duration::from_millis(120));
    }
    !path.exists()
}

/// Recursively deletes all files and subdirectories inside `dir` while strictly preserving
/// any `AsoRive-Setup.exe` (`*setup*.exe`) installer binary if one happens to live inside.
/// Removes `dir` itself when completely emptied.
fn remove_dir_preserving_setup(dir: &Path) -> bool {
    if !dir.exists() {
        return true;
    }
    let mut kept_setup = false;
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                if !remove_dir_preserving_setup(&p) {
                    kept_setup = true;
                }
            } else if is_setup_exe(&p) {
                kept_setup = true;
            } else {
                let _ = remove_file_force(&p);
            }
        }
    }
    if !kept_setup {
        clear_readonly_flag(dir);
        let _ = fs::remove_dir(dir);
    }
    !dir.exists()
}

fn push_unique_path(list: &mut Vec<PathBuf>, candidate: PathBuf) {
    if candidate.as_os_str().is_empty() {
        return;
    }
    if !list.iter().any(|existing| existing.eq_ignore_ascii_case(&candidate)) {
        list.push(candidate);
    }
}

trait PathEqIgnoreCase {
    fn eq_ignore_ascii_case(&self, other: &Path) -> bool;
}

impl PathEqIgnoreCase for Path {
    fn eq_ignore_ascii_case(&self, other: &Path) -> bool {
        let a = self
            .to_string_lossy()
            .trim_end_matches(['\\', '/'])
            .to_ascii_lowercase();
        let b = other
            .to_string_lossy()
            .trim_end_matches(['\\', '/'])
            .to_ascii_lowercase();
        a == b
    }
}

fn resolve_target_install_dir() -> PathBuf {
    // 1. If launched directly as AsoRive-Uninstall.exe from inside its install folder,
    //    prefer that folder when it looks like a genuine AsoRive install directory.
    if let Ok(self_exe) = std::env::current_exe() {
        if is_uninstall_exe_name(&self_exe) {
            if let Some(parent) = self_exe.parent() {
                if parent.join("asorive.exe").exists()
                    || parent
                        .file_name()
                        .and_then(|s| s.to_str())
                        .map(|n| n.eq_ignore_ascii_case("asorive"))
                        .unwrap_or(false)
                {
                    return parent.to_path_buf();
                }
            }
        }
    }

    // 2. Otherwise check the Windows Uninstall registry key
    if let Some(reg_dir) = read_registered_install_dir() {
        let p = PathBuf::from(reg_dir);
        if !p.as_os_str().is_empty() {
            return p;
        }
    }

    // 3. Fallback to default per-user Programs\AsoRive
    default_install_dir()
}

#[cfg(windows)]
fn stop_running_asorive() {
    let _ = Command::new("taskkill.exe")
        .args(["/IM", "asorive.exe", "/F"])
        .creation_flags(CREATE_NO_WINDOW)
        .status();
    thread::sleep(Duration::from_millis(350));
}

#[cfg(not(windows))]
fn stop_running_asorive() {}

#[cfg(windows)]
fn read_registered_install_dir() -> Option<String> {
    use winreg::enums::*;
    use winreg::RegKey;
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let key = hkcu
        .open_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\AsoRive")
        .ok()?;
    key.get_value::<String, _>("InstallLocation").ok()
}

#[cfg(not(windows))]
fn read_registered_install_dir() -> Option<String> {
    None
}

#[cfg(windows)]
fn create_shortcut(lnk_path: &Path, target_exe: &Path, work_dir: &Path) -> Result<(), String> {
    if let Some(parent) = lnk_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed creating shortcut dir: {e}"))?;
    }
    let esc = |p: &Path| p.to_string_lossy().replace('\'', "''");
    let script = format!(
        "$ws = New-Object -ComObject WScript.Shell; \
         $s = $ws.CreateShortcut('{}'); \
         $s.TargetPath = '{}'; \
         $s.WorkingDirectory = '{}'; \
         $s.Description = 'AsoRive v0.0.1'; \
         $s.IconLocation = '{},0'; \
         $s.Save()",
        esc(lnk_path),
        esc(target_exe),
        esc(work_dir),
        esc(target_exe)
    );
    let status = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &script,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("Shortcut helper error: {e}"))?;
    if !status.success() {
        return Err("Failed creating Windows shortcut.".into());
    }
    Ok(())
}

#[cfg(windows)]
fn register_uninstall_entry(
    install_dir: &Path,
    exe_path: &Path,
    uninstaller_path: &Path,
) -> Result<(), String> {
    use winreg::enums::*;
    use winreg::RegKey;
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let (key, _) = hkcu
        .create_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\AsoRive")
        .map_err(|e| format!("Failed writing uninstall registry entry: {e}"))?;

    let size_kb = fs::metadata(exe_path)
        .map(|m| (m.len() / 1024) as u32)
        .unwrap_or(6000);
    let _ = key.set_value("DisplayName", &"AsoRive");
    let _ = key.set_value("DisplayVersion", &APP_VERSION);
    let _ = key.set_value("Publisher", &"AsoRive");
    let _ = key.set_value("InstallLocation", &install_dir.to_string_lossy().to_string());
    let _ = key.set_value("DisplayIcon", &format!("{},0", exe_path.to_string_lossy()));
    let _ = key.set_value(
        "UninstallString",
        &format!("\"{}\" --uninstall", uninstaller_path.to_string_lossy()),
    );
    let _ = key.set_value(
        "QuietUninstallString",
        &format!("\"{}\" --uninstall", uninstaller_path.to_string_lossy()),
    );
    let _ = key.set_value("EstimatedSize", &size_kb);
    let _ = key.set_value("NoModify", &1u32);
    let _ = key.set_value("NoRepair", &1u32);
    Ok(())
}

fn remove_all_shortcuts(remove_all_data: bool) {
    let desktop_dirs: Vec<PathBuf> = [
        dirs::desktop_dir().or_else(|| dirs::home_dir().map(|h| h.join("Desktop"))),
        Some(PathBuf::from("C:\\Users\\Public\\Desktop")),
    ]
    .into_iter()
    .flatten()
    .collect();

    let shortcut_names: &[&str] = if remove_all_data {
        &["AsoRive.lnk", "LudoSaku.lnk", "GameTrim.lnk"]
    } else {
        &["AsoRive.lnk"]
    };

    for dir in &desktop_dirs {
        for name in shortcut_names {
            let _ = remove_file_force(&dir.join(name));
        }
    }

    if let Some(roaming) = dirs::config_dir() {
        let start_programs = roaming
            .join("Microsoft")
            .join("Windows")
            .join("Start Menu")
            .join("Programs");
        for name in shortcut_names {
            let _ = remove_file_force(&start_programs.join(name));
        }
        let start_folders: &[&str] = if remove_all_data {
            &["AsoRive", "LudoSaku", "GameTrim"]
        } else {
            &["AsoRive"]
        };
        for folder in start_folders {
            let folder_path = start_programs.join(folder);
            if folder_path.exists() {
                let _ = remove_dir_preserving_setup(&folder_path);
            }
        }

        let taskbar_pinned = roaming
            .join("Microsoft")
            .join("Internet Explorer")
            .join("Quick Launch")
            .join("User Pinned")
            .join("TaskBar");
        for name in shortcut_names {
            let _ = remove_file_force(&taskbar_pinned.join(name));
        }
    }
}

fn collect_install_dirs_to_clean(
    primary_install_dir: &Path,
    remove_all_data: bool,
) -> Vec<(PathBuf, bool)> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    push_unique_path(&mut candidates, primary_install_dir.to_path_buf());

    if let Some(reg_dir) = read_registered_install_dir() {
        let p = PathBuf::from(reg_dir.trim());
        if !p.as_os_str().is_empty() {
            push_unique_path(&mut candidates, p);
        }
    }

    let def_dir = default_install_dir();
    if def_dir.exists() {
        push_unique_path(&mut candidates, def_dir);
    }

    if remove_all_data {
        if let Some(local) = dirs::data_local_dir() {
            let programs = local.join("Programs");
            for legacy in ["LudoSaku", "GameTrim"] {
                let p = programs.join(legacy);
                if p.exists() {
                    push_unique_path(&mut candidates, p);
                }
            }
        }
    }

    // Evaluate safety BEFORE any binaries inside these folders are deleted!
    candidates
        .into_iter()
        .map(|dir| {
            let safe_whole = is_safe_install_dir_to_remove(&dir);
            (dir, safe_whole)
        })
        .collect()
}

fn collect_app_data_dirs(
    remove_all_data: bool,
    custom_quarantine_dir: Option<PathBuf>,
) -> Vec<PathBuf> {
    let mut dirs_out: Vec<PathBuf> = Vec::new();
    let local = dirs::data_local_dir();
    let roaming = dirs::config_dir();

    // Always clean the setup/uninstaller WebView2 runtime profile after exit so uninstall leaves zero clutter
    if let Some(ref l) = local {
        push_unique_path(&mut dirs_out, l.join("com.asorive.setup"));
    }
    if let Some(ref r) = roaming {
        push_unique_path(&mut dirs_out, r.join("com.asorive.setup"));
    }

    if remove_all_data {
        if let Some(ref l) = local {
            for name in [
                "AsoRive",
                "com.asorive.desktop",
                "LudoSaku",
                "GameTrim",
                "com.ludosaku.desktop",
                "com.gametrim.desktop",
                "com.gametrim.app",
            ] {
                push_unique_path(&mut dirs_out, l.join(name));
            }
        }
        if let Some(ref r) = roaming {
            for name in [
                "AsoRive",
                "com.asorive.desktop",
                "LudoSaku",
                "GameTrim",
                "com.ludosaku.desktop",
                "com.gametrim.desktop",
                "com.gametrim.app",
            ] {
                push_unique_path(&mut dirs_out, r.join(name));
            }
        }
        if let Some(qdir) = custom_quarantine_dir {
            if is_safe_quarantine_dir_to_remove(&qdir) {
                push_unique_path(&mut dirs_out, qdir);
            }
        }
    }

    dirs_out
}

fn clean_asorive_temp_files() {
    let tmp = std::env::temp_dir();
    let Ok(entries) = fs::read_dir(&tmp) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if is_setup_exe(&path) {
            continue;
        }
        let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        let low = name.to_ascii_lowercase();
        if low.starts_with("asorive") || low.starts_with("gametrim") || low.starts_with("ludosaku") {
            if path.is_dir() {
                let _ = remove_dir_preserving_setup(&path);
            } else {
                let _ = remove_file_force(&path);
            }
        }
    }
}

#[cfg(windows)]
fn clean_registry_entries(remove_all_data: bool) {
    use winreg::enums::*;
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    for sub in [
        "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\AsoRive",
        "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\LudoSaku",
        "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\GameTrim",
    ] {
        let _ = hkcu.delete_subkey_all(sub);
    }

    if remove_all_data {
        for sub in ["Software\\AsoRive", "Software\\LudoSaku", "Software\\GameTrim"] {
            let _ = hkcu.delete_subkey_all(sub);
        }

        if let Ok(run_key) = hkcu.open_subkey_with_flags(
            "Software\\Microsoft\\Windows\\CurrentVersion\\Run",
            KEY_SET_VALUE,
        ) {
            let _ = run_key.delete_value("AsoRive");
            let _ = run_key.delete_value("LudoSaku");
            let _ = run_key.delete_value("GameTrim");
        }

        if let Ok(mui_key) = hkcu.open_subkey_with_flags(
            "Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\Shell\\MuiCache",
            KEY_READ | KEY_SET_VALUE,
        ) {
            let to_remove: Vec<String> = mui_key
                .enum_values()
                .flatten()
                .map(|(name, _)| name)
                .filter(|name| {
                    let low = name.to_ascii_lowercase();
                    !low.contains("setup")
                        && (low.contains("asorive.exe")
                            || low.contains("asorive-uninstall.exe")
                            || low.contains("\\asorive\\"))
                })
                .collect();
            for val_name in to_remove {
                let _ = mui_key.delete_value(&val_name);
            }
        }
    }
}

#[cfg(not(windows))]
fn clean_registry_entries(_remove_all_data: bool) {}

fn ps_single_quote(p: &Path) -> String {
    format!("'{}'", p.to_string_lossy().replace('\'', "''"))
}

/// Builds a self-deleting PowerShell cleanup script that waits for `wait_pid` to exit,
/// closes any lingering AsoRive-only WebView2 helper processes if needed, deletes every
/// queued file and folder while strictly preserving any `*setup*.exe` installer file,
/// and finally deletes itself.
fn build_detached_cleanup_script(
    wait_pid: Option<u32>,
    files_to_delete: &[PathBuf],
    dirs_to_clean: &[PathBuf],
    kill_asorive_webview: bool,
) -> String {
    let files_arr = files_to_delete
        .iter()
        .filter(|p| !is_setup_exe(p))
        .map(|p| ps_single_quote(p))
        .collect::<Vec<_>>()
        .join(", ");

    let dirs_arr = dirs_to_clean
        .iter()
        .map(|p| ps_single_quote(p))
        .collect::<Vec<_>>()
        .join(", ");

    let wait_block = match wait_pid {
        Some(pid) => format!(
            "$waitPid = {pid}\r\n\
             $waited = 0\r\n\
             while ($waited -lt 600000) {{\r\n\
               if (-not (Get-Process -Id $waitPid -ErrorAction SilentlyContinue)) {{ break }}\r\n\
               Start-Sleep -Milliseconds 150\r\n\
               $waited += 150\r\n\
             }}\r\n\
             Start-Sleep -Milliseconds 400\r\n"
        ),
        None => String::new(),
    };

    let kill_webview_block = if kill_asorive_webview {
        "if ($attempt -eq 2) {\r\n\
           try {\r\n\
             $procs = Get-CimInstance Win32_Process -Filter \"Name = 'msedgewebview2.exe'\" -ErrorAction SilentlyContinue\r\n\
             foreach ($proc in $procs) {\r\n\
               $cmd = $proc.CommandLine\r\n\
               if ($cmd -and ($cmd -match 'com\\.asorive\\.(setup|desktop)' -or $cmd -match 'AsoRive-Uninstall\\.exe' -or $cmd -match 'asorive\\.exe')) {\r\n\
                 Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue\r\n\
               }\r\n\
             }\r\n\
           } catch {}\r\n\
           Start-Sleep -Milliseconds 250\r\n\
         }\r\n"
    } else {
        ""
    };

    format!(
        "$ErrorActionPreference = 'SilentlyContinue'\r\n\
         function Test-IsSetupExe([string]$Name) {{\r\n\
           if (-not $Name) {{ return $false }}\r\n\
           $low = $Name.ToLowerInvariant()\r\n\
           return ($low.EndsWith('.exe') -and $low.Contains('setup') -and -not $low.Contains('uninstall'))\r\n\
         }}\r\n\
         function Remove-FileForce([string]$FilePath) {{\r\n\
           if (-not $FilePath -or -not (Test-Path -LiteralPath $FilePath)) {{ return $true }}\r\n\
           $leaf = Split-Path -Leaf $FilePath\r\n\
           if (Test-IsSetupExe $leaf) {{ return $true }}\r\n\
           try {{ (Get-Item -LiteralPath $FilePath -Force).Attributes = [System.IO.FileAttributes]::Normal }} catch {{}}\r\n\
           Remove-Item -LiteralPath $FilePath -Force -ErrorAction SilentlyContinue\r\n\
           return (-not (Test-Path -LiteralPath $FilePath))\r\n\
         }}\r\n\
         function Remove-DirPreservingSetup([string]$DirPath) {{\r\n\
           if (-not $DirPath -or -not (Test-Path -LiteralPath $DirPath)) {{ return $true }}\r\n\
           $keptSetup = $false\r\n\
           $allClean = $true\r\n\
           $items = @(Get-ChildItem -LiteralPath $DirPath -Force -ErrorAction SilentlyContinue)\r\n\
           foreach ($item in $items) {{\r\n\
             if ($item.PSIsContainer) {{\r\n\
               $subRes = Remove-DirPreservingSetup $item.FullName\r\n\
               if (-not $subRes) {{ $allClean = $false }}\r\n\
               if (Test-Path -LiteralPath $item.FullName) {{ $keptSetup = $true }}\r\n\
             }} else {{\r\n\
               if (Test-IsSetupExe $item.Name) {{\r\n\
                 $keptSetup = $true\r\n\
               }} else {{\r\n\
                 if (-not (Remove-FileForce $item.FullName)) {{ $allClean = $false }}\r\n\
               }}\r\n\
             }}\r\n\
           }}\r\n\
           if (-not $keptSetup) {{\r\n\
             $rem = @(Get-ChildItem -LiteralPath $DirPath -Force -ErrorAction SilentlyContinue)\r\n\
             if ($rem.Count -eq 0) {{\r\n\
               try {{ (Get-Item -LiteralPath $DirPath -Force).Attributes = [System.IO.FileAttributes]::Normal }} catch {{}}\r\n\
               Remove-Item -LiteralPath $DirPath -Force -ErrorAction SilentlyContinue\r\n\
             }}\r\n\
             if (Test-Path -LiteralPath $DirPath) {{ $allClean = $false }}\r\n\
           }}\r\n\
           return $allClean\r\n\
         }}\r\n\
         {wait_block}\
         $files = @({files_arr})\r\n\
         $dirs = @({dirs_arr})\r\n\
         for ($attempt = 0; $attempt -lt 35; $attempt++) {{\r\n\
           {kill_webview_block}\
           $done = $true\r\n\
           foreach ($f in $files) {{\r\n\
             if (-not (Remove-FileForce $f)) {{ $done = $false }}\r\n\
           }}\r\n\
           foreach ($d in $dirs) {{\r\n\
             if (-not (Remove-DirPreservingSetup $d)) {{ $done = $false }}\r\n\
           }}\r\n\
           if ($done) {{ break }}\r\n\
           Start-Sleep -Milliseconds 350\r\n\
         }}\r\n\
         if ($PSCommandPath -and (Test-Path -LiteralPath $PSCommandPath)) {{\r\n\
           Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue\r\n\
         }}\r\n"
    )
}

#[cfg(windows)]
fn spawn_detached_self_cleanup(files_to_delete: &[PathBuf], dirs_to_clean: &[PathBuf]) {
    let my_pid = std::process::id();
    let script_body = build_detached_cleanup_script(
        Some(my_pid),
        files_to_delete,
        dirs_to_clean,
        true,
    );
    let script_path = std::env::temp_dir().join(format!("asorive_cleanup_{my_pid}.ps1"));
    // Write UTF-8 with BOM so Windows PowerShell 5.1 reads non-ASCII user folder paths accurately
    let mut bytes = vec![0xEF, 0xBB, 0xBF];
    bytes.extend_from_slice(script_body.as_bytes());
    if fs::write(&script_path, bytes).is_err() {
        return;
    }

    let spawn_with_flags = |flags: u32| {
        Command::new("powershell.exe")
            .current_dir(std::env::temp_dir())
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-WindowStyle",
                "Hidden",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
            ])
            .arg(&script_path)
            .creation_flags(flags)
            .spawn()
    };

    // Try breaking away from any parent Explorer/Settings Job Object first; fall back cleanly if disallowed
    if spawn_with_flags(CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP | CREATE_BREAKAWAY_FROM_JOB)
        .is_err()
    {
        let _ = spawn_with_flags(CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP);
    }
}

#[tauri::command]
fn get_setup_state() -> SetupState {
    let is_uninstall = detect_uninstall_mode();
    let existing = read_registered_install_dir();
    let default_dir = if is_uninstall {
        resolve_target_install_dir().to_string_lossy().to_string()
    } else {
        existing
            .clone()
            .unwrap_or_else(|| default_install_dir().to_string_lossy().to_string())
    };
    let mb = (EMBEDDED_APP_GZ.len() as f64 / (1024.0 * 1024.0)).max(0.1);
    SetupState {
        default_install_dir: default_dir,
        is_uninstall,
        existing_install_dir: existing,
        version: APP_VERSION.to_string(),
        payload_size_mb: format!("{mb:.1}"),
        saved_language: read_saved_ui_language(),
        has_saved_sgdb_key: has_saved_sgdb_api_key(),
    }
}

#[tauri::command]
fn open_steamgriddb_api_page() -> Result<(), String> {
    #[cfg(windows)]
    {
        Command::new("cmd.exe")
            .args([
                "/C",
                "start",
                "",
                "https://www.steamgriddb.com/profile/preferences/api",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed opening browser: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
async fn verify_steamgriddb_key(api_key: String) -> Result<(), String> {
    let key = api_key.trim().to_string();
    if key.len() < 12 {
        return Err("Invalid API key — please paste the full key from SteamGridDB.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let agent = ureq::AgentBuilder::new()
            .timeout_connect(Duration::from_secs(6))
            .timeout_read(Duration::from_secs(9))
            .user_agent("AsoRive-Setup/0.0.1")
            .build();

        let resp = agent
            .get("https://www.steamgriddb.com/api/v2/search/autocomplete/Portal")
            .set("Authorization", &format!("Bearer {key}"))
            .call();

        match resp {
            Ok(r) => {
                let body = r
                    .into_string()
                    .map_err(|e| format!("Failed reading SteamGridDB response: {e}"))?;
                let parsed: serde_json::Value = serde_json::from_str(&body)
                    .map_err(|_| "Unexpected response from SteamGridDB.".to_string())?;
                if parsed.get("success").and_then(|v| v.as_bool()) == Some(true) {
                    Ok(())
                } else {
                    Err("SteamGridDB rejected this API key.".into())
                }
            }
            Err(ureq::Error::Status(401 | 403, _)) => {
                Err("Invalid SteamGridDB API key — check your key and try again.".into())
            }
            Err(ureq::Error::Status(code, _)) => {
                Err(format!("SteamGridDB returned HTTP {code}."))
            }
            Err(ureq::Error::Transport(t)) => {
                Err(format!("Could not reach SteamGridDB: {t}"))
            }
        }
    })
    .await
    .map_err(|e| format!("Verification worker error: {e}"))?
}

#[tauri::command]
async fn run_install(options: InstallOptions) -> Result<InstallResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = PathBuf::from(options.install_dir.trim());
        if dir.as_os_str().is_empty() {
            return Err("Please choose a valid installation directory.".into());
        }

        // Stop any running instance of AsoRive before writing the updated binary
        stop_running_asorive();

        fs::create_dir_all(&dir).map_err(|e| format!("Could not create install folder: {e}"))?;

        let exe_path = dir.join("asorive.exe");
        let mut decoder = GzDecoder::new(EMBEDDED_APP_GZ);
        let mut out_file = File::create(&exe_path)
            .map_err(|e| format!("Could not write asorive.exe (close AsoRive if running): {e}"))?;
        io::copy(&mut decoder, &mut out_file)
            .map_err(|e| format!("Failed extracting AsoRive executable: {e}"))?;
        drop(out_file);

        let uninstaller_path = dir.join("AsoRive-Uninstall.exe");
        if let Ok(self_exe) = std::env::current_exe() {
            if !self_exe.eq_ignore_ascii_case(&uninstaller_path) {
                let _ = fs::copy(&self_exe, &uninstaller_path);
            }
        }

        persist_installer_prefs(
            options.ui_language.as_deref(),
            options.steamgriddb_api_key.as_deref(),
        );

        #[cfg(windows)]
        {
            if options.create_desktop_shortcut {
                create_shortcut(&desktop_lnk_path(), &exe_path, &dir)?;
            }
            if options.create_start_menu_shortcut {
                create_shortcut(&start_menu_lnk_path(), &exe_path, &dir)?;
            }
            let _ = register_uninstall_entry(&dir, &exe_path, &uninstaller_path);
        }

        Ok(InstallResult {
            exe_path: exe_path.to_string_lossy().to_string(),
            install_dir: dir.to_string_lossy().to_string(),
        })
    })
    .await
    .map_err(|e| format!("Installer worker error: {e}"))?
}

#[tauri::command]
async fn run_uninstall(options: Option<UninstallOptions>) -> Result<UninstallResult, String> {
    let opts = options.unwrap_or_default();
    tauri::async_runtime::spawn_blocking(move || {
        // Release any working-directory handle this process may hold on install_dir right away
        let _ = std::env::set_current_dir(std::env::temp_dir());

        let primary_install_dir = resolve_target_install_dir();
        let self_exe = std::env::current_exe().ok();
        let custom_quarantine_dir = if opts.remove_app_data {
            read_custom_quarantine_dir()
        } else {
            None
        };

        // Snapshot all install dirs & evaluate directory safety BEFORE deleting asorive.exe
        let install_targets = collect_install_dirs_to_clean(&primary_install_dir, opts.remove_app_data);
        let app_data_dirs = collect_app_data_dirs(opts.remove_app_data, custom_quarantine_dir);

        // 1. Stop any running AsoRive app process so asorive.exe & WebView2 files aren't locked
        stop_running_asorive();

        // 2. Remove Desktop, Public Desktop, Start Menu & Taskbar shortcuts
        remove_all_shortcuts(opts.remove_app_data);

        // 3. Delete app files & non-locked install dir contents immediately (preserving any *setup*.exe)
        let mut post_exit_files: Vec<PathBuf> = Vec::new();
        let mut post_exit_dirs: Vec<PathBuf> = Vec::new();

        // Only self-delete when running as AsoRive-Uninstall.exe — NEVER delete AsoRive-Setup.exe!
        let self_is_uninstaller = self_exe
            .as_deref()
            .map(|p| is_uninstall_exe_name(p) && !is_setup_exe(p))
            .unwrap_or(false);

        if self_is_uninstaller {
            if let Some(ref self_path) = self_exe {
                push_unique_path(&mut post_exit_files, self_path.clone());
            }
        }

        for (dir, safe_whole_dir) in &install_targets {
            let app_exe = dir.join("asorive.exe");
            let uninst_exe = dir.join("AsoRive-Uninstall.exe");

            let _ = remove_file_force(&app_exe);
            push_unique_path(&mut post_exit_files, app_exe);

            // If we're running from AsoRive-Setup.exe (or a different path), delete install_dir\AsoRive-Uninstall.exe immediately too
            let is_self = self_exe
                .as_deref()
                .map(|s| s.eq_ignore_ascii_case(&uninst_exe))
                .unwrap_or(false);
            if !is_self {
                let _ = remove_file_force(&uninst_exe);
            }
            push_unique_path(&mut post_exit_files, uninst_exe);

            if *safe_whole_dir {
                let _ = remove_dir_preserving_setup(dir);
                push_unique_path(&mut post_exit_dirs, dir.clone());
            }
        }

        // 4. Delete AsoRive AppData, WebView2 caches, Profiles, Covers, Logos, Quarantine & legacy data
        //    (Always defer com.asorive.setup to post-exit because THIS uninstaller's WebView2 locks it live!)
        for data_dir in &app_data_dirs {
            let is_live_setup_webview = data_dir
                .file_name()
                .and_then(|s| s.to_str())
                .map(|n| n.eq_ignore_ascii_case("com.asorive.setup"))
                .unwrap_or(false);

            if !is_live_setup_webview {
                let _ = remove_dir_preserving_setup(data_dir);
            }
            // Also include in post-exit retry list in case WebView2 / AV held a brief lock
            push_unique_path(&mut post_exit_dirs, data_dir.clone());
        }

        // 5. Remove Windows registry entries (Uninstall, Software\AsoRive, Run, MuiCache)
        clean_registry_entries(opts.remove_app_data);

        // 6. Clean any leftover AsoRive temp files (BEFORE creating the detached cleanup script!)
        if opts.remove_app_data {
            clean_asorive_temp_files();
        }

        // 7. Spawn detached post-exit cleanup to self-delete AsoRive-Uninstall.exe, empty install dir,
        //    and live com.asorive.setup WebView2 folder right after this uninstaller closes
        #[cfg(windows)]
        spawn_detached_self_cleanup(&post_exit_files, &post_exit_dirs);

        Ok(UninstallResult {
            removed_dir: primary_install_dir.to_string_lossy().to_string(),
            removed_app_data: opts.remove_app_data,
        })
    })
    .await
    .map_err(|e| format!("Uninstaller worker error: {e}"))?
}

#[tauri::command]
fn launch_installed_app(exe_path: String) -> Result<(), String> {
    Command::new(&exe_path)
        .spawn()
        .map_err(|e| format!("Failed launching AsoRive: {e}"))?;
    Ok(())
}

#[tauri::command]
fn open_folder(folder_path: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        Command::new("explorer.exe")
            .arg(&folder_path)
            .spawn()
            .map_err(|e| format!("Failed opening Explorer: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
fn close_setup(app: tauri::AppHandle) {
    app.exit(0);
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            get_setup_state,
            open_steamgriddb_api_page,
            verify_steamgriddb_key,
            run_install,
            run_uninstall,
            launch_installed_app,
            open_folder,
            close_setup,
        ])
        .run(tauri::generate_context!())
        .expect("error running AsoRive Setup");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_uninstall_exe_name_case_insensitively() {
        assert!(is_uninstall_exe_name(Path::new("C:\\Users\\Me\\AsoRive\\AsoRive-Uninstall.exe")));
        assert!(is_uninstall_exe_name(Path::new("uninstall.exe")));
        assert!(!is_uninstall_exe_name(Path::new("AsoRive-Setup.exe")));
    }

    #[test]
    fn protects_system_and_user_folders_from_recursive_removal() {
        assert!(!is_safe_install_dir_to_remove(Path::new("C:\\")));
        assert!(!is_safe_install_dir_to_remove(Path::new("C:\\Users\\Me\\Downloads")));
        assert!(!is_safe_install_dir_to_remove(Path::new("C:\\Users\\Me\\Desktop")));
        assert!(!is_safe_install_dir_to_remove(Path::new("C:\\Program Files")));
        assert!(is_safe_install_dir_to_remove(Path::new("C:\\Users\\Me\\AppData\\Local\\Programs\\AsoRive")));
    }

    #[test]
    fn merges_installer_language_and_sgdb_key_without_overwriting_existing_settings() {
        let fresh = merge_setup_into_settings_json(None, Some("ja-JP"), Some("  test_sgdb_key_123456  "));
        let v1: serde_json::Value = serde_json::from_str(&fresh).unwrap();
        assert_eq!(v1["ui_language"], "ja");
        assert_eq!(v1["keep_languages"], serde_json::json!(["ja", "en"]));
        assert_eq!(v1["steamgriddb_api_key"], "test_sgdb_key_123456");

        let existing = r#"{"app_color":"emerald","keep_languages":["fr"],"steamgriddb_api_key":"existing_key","onboarding_completed":true}"#;
        // Leaving sgdb key empty preserves the user's already-paired key!
        let merged = merge_setup_into_settings_json(Some(existing), Some("es"), Some("   "));
        let v2: serde_json::Value = serde_json::from_str(&merged).unwrap();
        assert_eq!(v2["ui_language"], "es");
        assert_eq!(v2["app_color"], "emerald");
        assert_eq!(v2["keep_languages"], serde_json::json!(["fr"]));
        assert_eq!(v2["steamgriddb_api_key"], "existing_key");
        assert_eq!(v2["onboarding_completed"], true);
    }

    #[test]
    fn protects_setup_exe_while_allowing_uninstaller_and_app_deletion() {
        assert!(is_setup_exe(Path::new("C:\\Downloads\\AsoRive-Setup.exe")));
        assert!(is_setup_exe(Path::new("asorive-setup (1).exe")));
        assert!(is_setup_exe(Path::new("AsoRive_Setup_v0.0.1.EXE")));
        assert!(!is_setup_exe(Path::new("AsoRive-Uninstall.exe")));
        assert!(!is_setup_exe(Path::new("asorive.exe")));
        assert!(!is_setup_exe(Path::new("uninstall-setup-helper.exe")));
    }

    #[test]
    fn validates_safe_custom_quarantine_dirs() {
        assert!(is_safe_quarantine_dir_to_remove(Path::new("D:\\AsoRive-Quarantine")));
        assert!(is_safe_quarantine_dir_to_remove(Path::new("E:\\Backups\\AsoRive\\Quarantine")));
        assert!(!is_safe_quarantine_dir_to_remove(Path::new("C:\\")));
        assert!(!is_safe_quarantine_dir_to_remove(Path::new("C:\\Users\\Me\\Documents")));
        assert!(!is_safe_quarantine_dir_to_remove(Path::new("C:\\Users\\Me\\Downloads")));
        assert!(!is_safe_quarantine_dir_to_remove(Path::new("D:\\SteamLibrary\\steamapps\\common")));
    }

    #[test]
    fn removes_install_and_data_dirs_while_preserving_setup_exe() {
        let base = std::env::temp_dir().join(format!("asorive_unit_clean_{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);

        // Case A: normal install folder with read-only files & nested subfolders -> completely deleted
        let normal_dir = base.join("AsoRiveNormal");
        fs::create_dir_all(normal_dir.join("sub")).unwrap();
        fs::write(normal_dir.join("asorive.exe"), b"app").unwrap();
        fs::write(normal_dir.join("AsoRive-Uninstall.exe"), b"uninst").unwrap();
        let ro_file = normal_dir.join("sub").join("locked.dat");
        fs::write(&ro_file, b"ro").unwrap();
        let mut perms = fs::metadata(&ro_file).unwrap().permissions();
        perms.set_readonly(true);
        fs::set_permissions(&ro_file, perms).unwrap();

        assert!(remove_dir_preserving_setup(&normal_dir));
        assert!(!normal_dir.exists());

        // Case B: folder also contains AsoRive-Setup.exe -> everything else deleted, Setup exe kept!
        let mixed_dir = base.join("AsoRiveMixed");
        fs::create_dir_all(mixed_dir.join("cache")).unwrap();
        fs::write(mixed_dir.join("asorive.exe"), b"app").unwrap();
        fs::write(mixed_dir.join("AsoRive-Uninstall.exe"), b"uninst").unwrap();
        fs::write(mixed_dir.join("cache").join("thumb.jpg"), b"img").unwrap();
        let setup_exe = mixed_dir.join("AsoRive-Setup.exe");
        fs::write(&setup_exe, b"installer-payload").unwrap();

        assert!(!remove_dir_preserving_setup(&mixed_dir));
        assert!(setup_exe.exists());
        assert!(!mixed_dir.join("asorive.exe").exists());
        assert!(!mixed_dir.join("AsoRive-Uninstall.exe").exists());
        assert!(!mixed_dir.join("cache").exists());

        let _ = fs::remove_dir_all(&base);
    }

    #[cfg(windows)]
    #[test]
    fn powershell_cleanup_script_deletes_uninstaller_and_all_data_while_keeping_setup_exe() {
        let base = std::env::temp_dir().join(format!("asorive_ps_e2e_{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);

        let install_normal = base.join("Programs").join("AsoRive");
        let install_with_setup = base.join("CustomInstall").join("AsoRive");
        let appdata_asorive = base.join("Local").join("AsoRive");
        let setup_webview = base.join("Local").join("com.asorive.setup");
        let moved_dir = base.join("MovedLocation");
        let moved_uninst = moved_dir.join("AsoRive-Uninstall.exe");
        let kept_setup_in_custom = install_with_setup.join("AsoRive-Setup.exe");
        let kept_unrelated_in_moved = moved_dir.join("my_notes.txt");

        fs::create_dir_all(&install_normal).unwrap();
        fs::write(install_normal.join("asorive.exe"), b"exe").unwrap();
        fs::write(install_normal.join("AsoRive-Uninstall.exe"), b"uninst").unwrap();

        fs::create_dir_all(&install_with_setup).unwrap();
        fs::write(install_with_setup.join("asorive.exe"), b"exe").unwrap();
        fs::write(install_with_setup.join("AsoRive-Uninstall.exe"), b"uninst").unwrap();
        fs::write(&kept_setup_in_custom, b"setup-binary").unwrap();

        fs::create_dir_all(appdata_asorive.join("FloatingLogos")).unwrap();
        fs::create_dir_all(appdata_asorive.join("Quarantine").join("batch_1")).unwrap();
        fs::write(appdata_asorive.join("settings.json"), b"{}").unwrap();
        fs::write(appdata_asorive.join("FloatingLogos").join("logo.png"), b"png").unwrap();
        let qfile = appdata_asorive.join("Quarantine").join("batch_1").join("intro.bik");
        fs::write(&qfile, b"video").unwrap();
        let mut perms = fs::metadata(&qfile).unwrap().permissions();
        perms.set_readonly(true);
        fs::set_permissions(&qfile, perms).unwrap();

        fs::create_dir_all(setup_webview.join("EBWebView")).unwrap();
        fs::write(setup_webview.join("EBWebView").join("Local State"), b"state").unwrap();

        fs::create_dir_all(&moved_dir).unwrap();
        fs::write(&moved_uninst, b"moved-uninst").unwrap();
        fs::write(&kept_unrelated_in_moved, b"keep-me").unwrap();

        let script = build_detached_cleanup_script(
            None,
            &[moved_uninst.clone(), kept_setup_in_custom.clone()],
            &[
                install_normal.clone(),
                install_with_setup.clone(),
                appdata_asorive.clone(),
                setup_webview.clone(),
            ],
            false,
        );
        let script_path = base.join("test_cleanup.ps1");
        let mut bytes = vec![0xEF, 0xBB, 0xBF];
        bytes.extend_from_slice(script.as_bytes());
        fs::write(&script_path, bytes).unwrap();

        let status = Command::new("powershell.exe")
            .current_dir(std::env::temp_dir())
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-WindowStyle",
                "Hidden",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
            ])
            .arg(&script_path)
            .creation_flags(CREATE_NO_WINDOW)
            .status()
            .expect("powershell cleanup script should run");
        assert!(status.success());

        // Everything AsoRive-related + the uninstaller + the cleanup script itself must be GONE
        assert!(!install_normal.exists(), "normal install folder should be completely removed");
        assert!(!install_with_setup.join("asorive.exe").exists(), "asorive.exe should be removed");
        assert!(!install_with_setup.join("AsoRive-Uninstall.exe").exists(), "AsoRive-Uninstall.exe should be removed");
        assert!(!appdata_asorive.exists(), "AsoRive AppData (including FloatingLogos & Quarantine) should be removed");
        assert!(!setup_webview.exists(), "com.asorive.setup WebView2 folder should be removed");
        assert!(!moved_uninst.exists(), "moved AsoRive-Uninstall.exe should self-delete");
        assert!(!script_path.exists(), "cleanup script should self-delete");

        // AsoRive-Setup.exe and unrelated user files MUST be preserved!
        assert!(kept_setup_in_custom.exists(), "AsoRive-Setup.exe must be kept!");
        assert!(kept_unrelated_in_moved.exists(), "unrelated files in moved folder must be kept!");

        let _ = fs::remove_dir_all(&base);
    }
}
