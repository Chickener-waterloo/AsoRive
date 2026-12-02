use crate::settings::{app_data_root, custom_profiles_dir, load_settings, settings_path};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize)]
pub struct AppFileEntry {
    pub id: String,
    pub label: String,
    pub description: String,
    pub path: String,
    pub is_file: bool,
    pub exists: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct AppEnvironmentInfo {
    pub exe_path: String,
    pub desktop_shortcut_exists: bool,
    pub desktop_shortcut_path: String,
    pub entries: Vec<AppFileEntry>,
}

pub fn desktop_shortcut_path() -> PathBuf {
    let desktop = dirs::desktop_dir().unwrap_or_else(|| {
        dirs::home_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("Desktop")
    });
    desktop.join("AsoRive.lnk")
}

pub fn get_app_environment_info() -> AppEnvironmentInfo {
    let cfg = load_settings();
    let exe_path = std::env::current_exe().unwrap_or_else(|_| PathBuf::from("asorive.exe"));
    let install_dir = exe_path
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_else(|| PathBuf::from("."));
    let data_root = app_data_root();
    let quarantine_dir = PathBuf::from(&cfg.quarantine_dir);
    let settings_file = settings_path();
    let profiles_dir = custom_profiles_dir();
    let artwork_dir = data_root.join("Artwork");
    let shortcut = desktop_shortcut_path();

    let entries = vec![
        AppFileEntry {
            id: "install_dir".into(),
            label: "Application Executable".into(),
            description: "Where asorive.exe is installed".into(),
            path: exe_path.to_string_lossy().to_string(),
            is_file: true,
            exists: exe_path.exists(),
        },
        AppFileEntry {
            id: "install_folder".into(),
            label: "Install Folder".into(),
            description: "Open the folder containing AsoRive".into(),
            path: install_dir.to_string_lossy().to_string(),
            is_file: false,
            exists: install_dir.exists(),
        },
        AppFileEntry {
            id: "quarantine".into(),
            label: "Quarantine Backups".into(),
            description: "Reversible trimmed game files awaiting restore or purge".into(),
            path: quarantine_dir.to_string_lossy().to_string(),
            is_file: false,
            exists: quarantine_dir.exists(),
        },
        AppFileEntry {
            id: "data_root".into(),
            label: "App Data Folder".into(),
            description: "Root configuration, artwork cache & profile storage".into(),
            path: data_root.to_string_lossy().to_string(),
            is_file: false,
            exists: data_root.exists(),
        },
        AppFileEntry {
            id: "settings_json".into(),
            label: "Settings File (settings.json)".into(),
            description: "Protected languages, control level & custom paths".into(),
            path: settings_file.to_string_lossy().to_string(),
            is_file: true,
            exists: settings_file.exists(),
        },
        AppFileEntry {
            id: "profiles".into(),
            label: "Custom Game Profiles".into(),
            description: "Drop or edit custom JSON game rulesets here".into(),
            path: profiles_dir.to_string_lossy().to_string(),
            is_file: false,
            exists: profiles_dir.exists(),
        },
        AppFileEntry {
            id: "artwork".into(),
            label: "Custom Cover Artwork".into(),
            description: "Saved custom photos for 3D game picture frames".into(),
            path: artwork_dir.to_string_lossy().to_string(),
            is_file: false,
            exists: artwork_dir.exists(),
        },
    ];

    AppEnvironmentInfo {
        exe_path: exe_path.to_string_lossy().to_string(),
        desktop_shortcut_exists: shortcut.exists(),
        desktop_shortcut_path: shortcut.to_string_lossy().to_string(),
        entries,
    }
}

pub fn create_desktop_shortcut() -> Result<String, String> {
    let shortcut = desktop_shortcut_path();
    let cfg = crate::settings::load_settings();
    let icon_path = crate::theme_icon::ensure_theme_ico_file(&cfg.icon_color).ok();
    write_windows_shortcut(&shortcut, icon_path.as_deref())?;
    Ok(shortcut.to_string_lossy().to_string())
}

fn start_menu_shortcut_path() -> Option<PathBuf> {
    std::env::var_os("APPDATA").map(|a| {
        PathBuf::from(a)
            .join("Microsoft")
            .join("Windows")
            .join("Start Menu")
            .join("Programs")
            .join("AsoRive.lnk")
    })
}

fn write_windows_shortcut(shortcut: &Path, icon_override: Option<&Path>) -> Result<(), String> {
    let exe = std::env::current_exe()
        .map_err(|e| format!("Failed to locate AsoRive executable: {e}"))?;
    let work_dir = exe
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_else(|| PathBuf::from("."));

    if let Some(parent) = shortcut.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Shortcut folder is not accessible: {e}"))?;
    }

    #[cfg(windows)]
    {
        let esc = |p: &Path| p.to_string_lossy().replace('\'', "''");
        let icon_target = icon_override.unwrap_or(exe.as_path());
        let ps_script = format!(
            "$ws = New-Object -ComObject WScript.Shell; \
             $s = $ws.CreateShortcut('{}'); \
             $s.TargetPath = '{}'; \
             $s.WorkingDirectory = '{}'; \
             $s.Description = 'AsoRive v0.0.1'; \
             $s.IconLocation = '{},0'; \
             $s.Save()",
            esc(shortcut),
            esc(&exe),
            esc(&work_dir),
            esc(icon_target)
        );

        let status = Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                &ps_script,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .status()
            .map_err(|e| format!("Failed to run Windows shortcut helper: {e}"))?;

        if !status.success() {
            return Err("Windows failed to update the shortcut.".into());
        }
    }

    Ok(())
}

/// Updates existing Desktop / Start Menu shortcuts to use the newly chosen crystal icon color.
pub fn sync_existing_shortcut_icons(color_id: &str) {
    let Ok(ico_path) = crate::theme_icon::ensure_theme_ico_file(color_id) else {
        return;
    };

    #[cfg(windows)]
    {
        let mut targets = Vec::new();
        let desktop_lnk = desktop_shortcut_path();
        if desktop_lnk.exists() {
            targets.push(desktop_lnk);
        }
        if let Some(start_lnk) = start_menu_shortcut_path() {
            if start_lnk.exists() {
                targets.push(start_lnk);
            }
        }
        if targets.is_empty() {
            return;
        }

        let esc = |p: &Path| p.to_string_lossy().replace('\'', "''");
        let ico_esc = esc(&ico_path);
        let mut script = String::from("$ws = New-Object -ComObject WScript.Shell; ");
        for lnk in &targets {
            script.push_str(&format!(
                "$s = $ws.CreateShortcut('{}'); $s.IconLocation = '{},0'; $s.Save(); ",
                esc(lnk),
                ico_esc
            ));
        }

        let _ = Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                &script,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .status();
    }
}

pub fn remove_desktop_shortcut() -> Result<(), String> {
    let shortcut = desktop_shortcut_path();
    if shortcut.exists() {
        fs::remove_file(&shortcut)
            .map_err(|e| format!("Failed to remove Desktop shortcut: {e}"))?;
    }
    Ok(())
}

pub fn open_app_location(target_path: &str, is_file: bool) -> Result<(), String> {
    let p = Path::new(target_path);

    if !is_file && !p.exists() {
        fs::create_dir_all(p)
            .map_err(|e| format!("Failed to create folder before opening: {e}"))?;
    } else if is_file && !p.exists() {
        // If file doesn't exist yet (e.g., settings.json before first save), open its parent directory
        if let Some(parent) = p.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create parent folder: {e}"))?;
            #[cfg(windows)]
            {
                Command::new("explorer.exe")
                    .arg(parent)
                    .spawn()
                    .map_err(|e| format!("Failed to open Explorer: {e}"))?;
            }
            return Ok(());
        }
    }

    #[cfg(windows)]
    {
        if is_file && p.is_file() {
            Command::new("explorer.exe")
                .args(["/select,", target_path])
                .spawn()
                .map_err(|e| format!("Failed to open Explorer: {e}"))?;
        } else {
            Command::new("explorer.exe")
                .arg(target_path)
                .spawn()
                .map_err(|e| format!("Failed to open Explorer: {e}"))?;
        }
    }

    Ok(())
}
