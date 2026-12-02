use crate::models::{default_enabled_platforms, AppSettings, LanguageOption, RemovalMode};
use once_cell::sync::Lazy;
use std::fs;
use std::path::PathBuf;
use std::sync::RwLock;

static SETTINGS_CACHE: Lazy<RwLock<Option<AppSettings>>> = Lazy::new(|| RwLock::new(None));

pub fn app_data_root() -> PathBuf {
    let base = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("AsoRive")
}

fn legacy_settings_paths() -> [PathBuf; 2] {
    let base = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    [
        base.join("LudoSaku").join("settings.json"),
        base.join("GameTrim").join("settings.json"),
    ]
}

pub fn settings_path() -> PathBuf {
    app_data_root().join("settings.json")
}

pub fn default_quarantine_dir() -> PathBuf {
    app_data_root().join("Quarantine")
}

pub fn custom_profiles_dir() -> PathBuf {
    app_data_root().join("Profiles")
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            keep_languages: vec!["en".to_string()],
            quarantine_dir: default_quarantine_dir().to_string_lossy().to_string(),
            default_removal_mode: RemovalMode::Quarantine,
            create_video_stubs_by_default: false,
            large_media_threshold_mb: 25,
            custom_game_paths: Vec::new(),
            total_lifetime_saved_bytes: 0,
            show_boot_screen: true,
            usage_level: 2,
            ignore_patterns: Vec::new(),
            enable_3d_frames: true,
            auto_select_caution: false,
            onboarding_completed: false,
            app_color: "amethyst".to_string(),
            boot_gem_color: "amethyst".to_string(),
            icon_color: "amethyst".to_string(),
            game_platform_overrides: std::collections::HashMap::new(),
            enabled_platforms: default_enabled_platforms(),
            steamgriddb_api_key: String::new(),
            nexus_api_key: String::new(),
            floating_tile_logos: false,
            game_floating_titles: std::collections::HashMap::new(),
            ui_language: "en".to_string(),
            game_details_overrides: std::collections::HashMap::new(),
            hide_clean_games: false,
            opt_onboarding_completed: false,
            opt_prefs: crate::models::OptimizerPreferences::default(),
        }
    }
}

pub fn load_settings() -> AppSettings {
    if let Ok(guard) = SETTINGS_CACHE.read() {
        if let Some(cached) = guard.as_ref() {
            return cached.clone();
        }
    }

    let path = settings_path();
    let candidate = if path.exists() {
        Some(path)
    } else {
        legacy_settings_paths().into_iter().find(|p| p.exists())
    };

    let loaded = if let Some(candidate) = candidate {
        fs::read_to_string(&candidate)
            .ok()
            .and_then(|raw| serde_json::from_str::<AppSettings>(&raw).ok())
            .map(|mut parsed| {
                if parsed.keep_languages.is_empty() {
                    parsed.keep_languages = vec!["en".to_string()];
                }
                if parsed.quarantine_dir.trim().is_empty() {
                    parsed.quarantine_dir = default_quarantine_dir().to_string_lossy().to_string();
                }
                if parsed.large_media_threshold_mb == 0 {
                    parsed.large_media_threshold_mb = 25;
                }
                if parsed.usage_level > 3 {
                    parsed.usage_level = 3;
                }
                if parsed.ui_language.trim().is_empty() {
                    parsed.ui_language = "en".to_string();
                }
                parsed
            })
            .unwrap_or_default()
    } else {
        AppSettings::default()
    };

    if let Ok(mut guard) = SETTINGS_CACHE.write() {
        *guard = Some(loaded.clone());
    }
    loaded
}

pub fn save_settings(settings: &AppSettings) -> Result<(), String> {
    let path = settings_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create config directory: {e}"))?;
    }
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("Failed to serialize settings: {e}"))?;
    // Atomic write-then-replace so a crash or power cut can never leave a corrupted 0-byte settings.json
    let tmp_path = path.with_extension("json.tmp");
    fs::write(&tmp_path, &json).map_err(|e| format!("Failed to save settings: {e}"))?;
    if fs::rename(&tmp_path, &path).is_err() {
        fs::write(&path, &json).map_err(|e| format!("Failed to save settings: {e}"))?;
        let _ = fs::remove_file(&tmp_path);
    }
    if let Ok(mut guard) = SETTINGS_CACHE.write() {
        *guard = Some(settings.clone());
    }
    Ok(())
}

pub fn supported_languages() -> Vec<LanguageOption> {
    vec![
        LanguageOption { code: "en".into(), label: "English".into(), native_name: "English".into() },
        LanguageOption { code: "es".into(), label: "Spanish".into(), native_name: "Español".into() },
        LanguageOption { code: "fr".into(), label: "French".into(), native_name: "Français".into() },
        LanguageOption { code: "de".into(), label: "German".into(), native_name: "Deutsch".into() },
        LanguageOption { code: "it".into(), label: "Italian".into(), native_name: "Italiano".into() },
        LanguageOption { code: "pt".into(), label: "Portuguese".into(), native_name: "Português".into() },
        LanguageOption { code: "ru".into(), label: "Russian".into(), native_name: "Русский".into() },
        LanguageOption { code: "ja".into(), label: "Japanese".into(), native_name: "日本語".into() },
        LanguageOption { code: "ko".into(), label: "Korean".into(), native_name: "한국어".into() },
        LanguageOption { code: "zh".into(), label: "Chinese".into(), native_name: "中文".into() },
        LanguageOption { code: "pl".into(), label: "Polish".into(), native_name: "Polski".into() },
        LanguageOption { code: "ar".into(), label: "Arabic".into(), native_name: "العربية".into() },
        LanguageOption { code: "tr".into(), label: "Turkish".into(), native_name: "Türkçe".into() },
        LanguageOption { code: "nl".into(), label: "Dutch".into(), native_name: "Nederlands".into() },
        LanguageOption { code: "cs".into(), label: "Czech".into(), native_name: "Čeština".into() },
        LanguageOption { code: "hu".into(), label: "Hungarian".into(), native_name: "Magyar".into() },
        LanguageOption { code: "th".into(), label: "Thai".into(), native_name: "ไทย".into() },
        LanguageOption { code: "sv".into(), label: "Swedish".into(), native_name: "Svenska".into() },
        LanguageOption { code: "el".into(), label: "Greek".into(), native_name: "Ελληνικά".into() },
        LanguageOption { code: "uk".into(), label: "Ukrainian".into(), native_name: "Українська".into() },
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deserializes_partial_installer_language_settings() {
        let partial = r#"{"ui_language":"ja","keep_languages":["ja","en"],"steamgriddb_api_key":"sgdb_live_test_key"}"#;
        let parsed: AppSettings = serde_json::from_str(partial).expect("partial json should parse");
        assert_eq!(parsed.ui_language, "ja");
        assert_eq!(parsed.keep_languages, vec!["ja".to_string(), "en".to_string()]);
        assert_eq!(parsed.steamgriddb_api_key, "sgdb_live_test_key");
        assert_eq!(parsed.usage_level, 2);
        assert!(parsed.enable_3d_frames);
        assert!(!parsed.onboarding_completed);
        assert!(parsed.game_details_overrides.is_empty());
        assert!(!parsed.hide_clean_games);
    }

    #[test]
    fn roundtrips_game_details_overrides_and_hide_clean_flag() {
        let mut cfg = AppSettings::default();
        cfg.hide_clean_games = true;
        cfg.game_details_overrides.insert(
            "steam_1091500".into(),
            crate::models::GameDetailsOverride {
                display_name: Some("Cyberpunk 2077 (Modded)".into()),
                notes: Some("Phantom Liberty installed".into()),
                steam_app_id: Some("1091500".into()),
                ..Default::default()
            },
        );
        let raw = serde_json::to_string(&cfg).expect("serialize");
        let parsed: AppSettings = serde_json::from_str(&raw).expect("deserialize");
        assert!(parsed.hide_clean_games);
        let ov = parsed
            .game_details_overrides
            .get("steam_1091500")
            .expect("override present");
        assert_eq!(ov.display_name.as_deref(), Some("Cyberpunk 2077 (Modded)"));
        assert_eq!(ov.notes.as_deref(), Some("Phantom Liberty installed"));
    }
}
