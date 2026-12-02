use crate::models::{GameProfile, GameProfileRule, SafetyLevel, TrimCategory};
use crate::settings::custom_profiles_dir;
use once_cell::sync::Lazy;
use std::fs;

static BUILTIN_PROFILES: Lazy<Vec<GameProfile>> = Lazy::new(build_builtin_profiles);

#[cfg(test)]
pub fn builtin_profiles() -> Vec<GameProfile> {
    BUILTIN_PROFILES.clone()
}

fn lang_rule(pattern: &str, lang_code: &str, lang_name: &str, detail: &str) -> GameProfileRule {
    GameProfileRule {
        pattern: pattern.to_string(),
        category: TrimCategory::Languages,
        safety: SafetyLevel::Safe,
        reason: format!("Curated rule: {lang_name} {detail}"),
        language_code: Some(lang_code.to_string()),
        recommended_stub: false,
    }
}

fn non_english_speech_rules(pattern_fn: impl Fn(&str, &str) -> String, detail: &str) -> Vec<GameProfileRule> {
    let langs: &[(&str, &str, &[&str])] = &[
        ("en", "English", &["english", "en"]),
        ("fr", "French", &["french", "fr", "fra", "fre"]),
        ("de", "German", &["german", "de", "deu", "ger"]),
        ("es", "Spanish", &["spanish", "es", "esp", "spa", "latam", "esmx"]),
        ("it", "Italian", &["italian", "it", "ita"]),
        ("pt", "Portuguese", &["portuguese", "brazilian", "pt", "ptbr", "por"]),
        ("ru", "Russian", &["russian", "ru", "rus"]),
        ("ja", "Japanese", &["japanese", "jp", "ja", "jpn"]),
        ("ko", "Korean", &["korean", "ko", "kor"]),
        ("zh", "Chinese", &["chinese", "zh", "chs", "cht", "zhs", "zht"]),
        ("pl", "Polish", &["polish", "pl", "pol"]),
        ("ar", "Arabic", &["arabic", "ar", "ara"]),
        ("tr", "Turkish", &["turkish", "tr", "tur"]),
        ("nl", "Dutch", &["dutch", "nl", "nld"]),
        ("cs", "Czech", &["czech", "cs", "cz", "cze"]),
        ("hu", "Hungarian", &["hungarian", "hu", "hun"]),
        ("th", "Thai", &["thai", "th", "tha"]),
        ("el", "Greek", &["greek", "el", "gre"]),
    ];

    let mut rules = Vec::new();
    for (code, label, tokens) in langs {
        for tok in *tokens {
            rules.push(lang_rule(&pattern_fn(tok, code), code, label, detail));
        }
    }
    rules
}

fn build_builtin_profiles() -> Vec<GameProfile> {
    let mut tlou_rules = non_english_speech_rules(
        |tok, _| format!("**/speech[-_.]{tok}.psarc"),
        "voiceover archive (.psarc)",
    );
    tlou_rules.extend(non_english_speech_rules(
        |tok, _| format!("**/*[-_.]speech[-_.]{tok}.psarc"),
        "voiceover archive (.psarc)",
    ));
    tlou_rules.extend(non_english_speech_rules(
        |tok, _| format!("**/build/pc/main/*[-_.]{tok}.psarc"),
        "localized data pack (.psarc)",
    ));
    tlou_rules.extend(non_english_speech_rules(
        |tok, _| format!("**/movies/*[-_.]{tok}.{{bk2,bik,mp4,webm,usm,mkv,wmv,mov,sfd,ogv}}"),
        "localized cutscene video",
    ));
    tlou_rules.extend(vec![
        GameProfileRule {
            pattern: "**/movies/*grounded*.*".into(),
            category: TrimCategory::OptionalVideos,
            safety: SafetyLevel::Safe,
            reason: "Curated TLOU rule: Optional 'Grounded' making-of documentary video".into(),
            language_code: None,
            recommended_stub: false,
        },
        GameProfileRule {
            pattern: "**/*making*of*.*".into(),
            category: TrimCategory::OptionalVideos,
            safety: SafetyLevel::Safe,
            reason: "Curated TLOU rule: Optional behind-the-scenes / making-of video".into(),
            language_code: None,
            recommended_stub: false,
        },
        GameProfileRule {
            pattern: "**/*commentary*.*".into(),
            category: TrimCategory::OptionalVideos,
            safety: SafetyLevel::Safe,
            reason: "Curated TLOU rule: Optional director/cast commentary media".into(),
            language_code: None,
            recommended_stub: false,
        },
        GameProfileRule {
            pattern: "**/*documentary*.*".into(),
            category: TrimCategory::OptionalVideos,
            safety: SafetyLevel::Safe,
            reason: "Curated TLOU rule: Optional documentary video".into(),
            language_code: None,
            recommended_stub: false,
        },
        GameProfileRule {
            pattern: "**/movies/*credits*.*".into(),
            category: TrimCategory::OptionalVideos,
            safety: SafetyLevel::Caution,
            reason: "Curated TLOU rule: End credits video (enable video stub if you want zero hang at credits)".into(),
            language_code: None,
            recommended_stub: true,
        },
        GameProfileRule {
            pattern: "**/movies/*trailer*.*".into(),
            category: TrimCategory::OptionalVideos,
            safety: SafetyLevel::Safe,
            reason: "Curated TLOU rule: Promotional trailer / bonus preview video".into(),
            language_code: None,
            recommended_stub: false,
        },
        GameProfileRule {
            pattern: "**/movies/*sony*.*".into(),
            category: TrimCategory::BootVideos,
            safety: SafetyLevel::Safe,
            reason: "Curated TLOU rule: PlayStation / Sony bootup logo video".into(),
            language_code: None,
            recommended_stub: true,
        },
        GameProfileRule {
            pattern: "**/movies/*naughtydog*.*".into(),
            category: TrimCategory::BootVideos,
            safety: SafetyLevel::Safe,
            reason: "Curated TLOU rule: Naughty Dog bootup logo video".into(),
            language_code: None,
            recommended_stub: true,
        },
        GameProfileRule {
            pattern: "**/movies/*irongalaxy*.*".into(),
            category: TrimCategory::BootVideos,
            safety: SafetyLevel::Safe,
            reason: "Curated TLOU rule: Iron Galaxy bootup logo video".into(),
            language_code: None,
            recommended_stub: true,
        },
        GameProfileRule {
            pattern: "**/movies/*playstation*.*".into(),
            category: TrimCategory::BootVideos,
            safety: SafetyLevel::Safe,
            reason: "Curated TLOU rule: PlayStation Studios bootup splash video".into(),
            language_code: None,
            recommended_stub: true,
        },
    ]);

    let mut cp2077_rules = non_english_speech_rules(
        |tok, _| format!("**/archive/pc/content/lang_{tok}_voice.archive"),
        "voiceover archive (~4 GB each)",
    );
    cp2077_rules.extend(vec![
        GameProfileRule {
            pattern: "**/base/movies/*logo*.*".into(),
            category: TrimCategory::BootVideos,
            safety: SafetyLevel::Safe,
            reason: "Curated Cyberpunk 2077 rule: Bootup studio/engine logo video".into(),
            language_code: None,
            recommended_stub: true,
        },
        GameProfileRule {
            pattern: "**/base/movies/*intro*.*".into(),
            category: TrimCategory::BootVideos,
            safety: SafetyLevel::Caution,
            reason: "Curated Cyberpunk 2077 rule: Startup intro cinematic".into(),
            language_code: None,
            recommended_stub: true,
        },
    ]);

    let mut witcher3_rules = non_english_speech_rules(
        |tok, _| format!("**/content/**/speech_{tok}.w3speech"),
        "voiceover pack (.w3speech)",
    );
    witcher3_rules.extend(vec![
        GameProfileRule {
            pattern: "**/movies/cutscenes/*recap*.*".into(),
            category: TrimCategory::OptionalVideos,
            safety: SafetyLevel::Caution,
            reason: "Curated Witcher 3 rule: Loading-screen story recap video".into(),
            language_code: None,
            recommended_stub: true,
        },
    ]);

    let mut bg3_rules = non_english_speech_rules(
        |tok, _| format!("**/Data/Localization/{tok}.pak"),
        "localization pack (.pak)",
    );
    bg3_rules.extend(non_english_speech_rules(
        |tok, _| format!("**/Data/Localization/{tok}[-_.]*.pak"),
        "localization pack (.pak)",
    ));
    bg3_rules.extend(vec![
        GameProfileRule {
            pattern: "**/Data/Public/**/Movies/*Logo*.*".into(),
            category: TrimCategory::BootVideos,
            safety: SafetyLevel::Safe,
            reason: "Curated BG3 rule: Larian / studio bootup logo video".into(),
            language_code: None,
            recommended_stub: true,
        },
    ]);

    let mut gow_rules = non_english_speech_rules(
        |tok, _| format!("**/exec/**/*speech*[-_.]{tok}.*"),
        "localized voiceover pack",
    );
    gow_rules.extend(non_english_speech_rules(
        |tok, _| format!("**/exec/**/*voice*[-_.]{tok}.*"),
        "localized voiceover pack",
    ));
    gow_rules.extend(non_english_speech_rules(
        |tok, _| format!("**/exec/**/*lang*[-_.]{tok}.*"),
        "localized audio/language pack",
    ));
    gow_rules.extend(non_english_speech_rules(
        |tok, _| format!("**/movies/*[-_.]{tok}.{{bk2,bik,mp4,webm,usm,mkv,wmv,mov}}"),
        "localized cutscene video",
    ));
    gow_rules.extend(vec![
        GameProfileRule {
            pattern: "**/movies/*sony*.*".into(),
            category: TrimCategory::BootVideos,
            safety: SafetyLevel::Safe,
            reason: "Curated God of War rule: PlayStation Studios bootup logo".into(),
            language_code: None,
            recommended_stub: true,
        },
        GameProfileRule {
            pattern: "**/movies/*santamonica*.*".into(),
            category: TrimCategory::BootVideos,
            safety: SafetyLevel::Safe,
            reason: "Curated God of War rule: Santa Monica Studio bootup logo".into(),
            language_code: None,
            recommended_stub: true,
        },
    ]);

    let rdr2_rules = vec![
        GameProfileRule {
            pattern: "**/*rockstar*logo*.*".into(),
            category: TrimCategory::BootVideos,
            safety: SafetyLevel::Safe,
            reason: "Curated RDR2 rule: Rockstar bootup logo video".into(),
            language_code: None,
            recommended_stub: true,
        },
        GameProfileRule {
            pattern: "**/Redistributables/**".into(),
            category: TrimCategory::RedistBloat,
            safety: SafetyLevel::Safe,
            reason: "Curated RDR2 rule: Already-installed runtime redistributable".into(),
            language_code: None,
            recommended_stub: false,
        },
    ];

    let mut ff_rules = non_english_speech_rules(
        |tok, _| format!("**/Movies/**/*_{tok}.{{bk2,bik,mp4,webm,usm,mkv,wmv,mov,sfd,ogv}}"),
        "localized pre-rendered cutscene video",
    );
    ff_rules.extend(vec![
        GameProfileRule {
            pattern: "**/Movies/**/*SquareEnix*.*".into(),
            category: TrimCategory::BootVideos,
            safety: SafetyLevel::Safe,
            reason: "Curated Final Fantasy rule: Square Enix bootup logo video".into(),
            language_code: None,
            recommended_stub: true,
        },
    ]);

    vec![
        GameProfile {
            id: "tlou-part-1".into(),
            name: "The Last of Us Part I".into(),
            steam_app_ids: vec!["1888930".into()],
            folder_keywords: vec![
                "the last of us".into(),
                "last of us".into(),
                "tlou".into(),
            ],
            notes: "Targets massive unused voiceover .psarc packs, PlayStation/Naughty Dog bootup logos, and optional Grounded documentary / commentary / bonus videos. Enable Quarantine (or video stubs for credits/logos) so you can always revert in one click.".into(),
            builtin: true,
            rules: tlou_rules,
        },
        GameProfile {
            id: "cyberpunk-2077".into(),
            name: "Cyberpunk 2077".into(),
            steam_app_ids: vec!["1091500".into()],
            folder_keywords: vec!["cyberpunk 2077".into()],
            notes: "Non-selected voiceover archives in archive/pc/content/ can save 4–15+ GB depending on installed language packs, plus bootup logo videos.".into(),
            builtin: true,
            rules: cp2077_rules,
        },
        GameProfile {
            id: "witcher-3".into(),
            name: "The Witcher 3: Wild Hunt".into(),
            steam_app_ids: vec!["292030".into()],
            folder_keywords: vec!["witcher 3".into()],
            notes: "Removes non-selected .w3speech voiceover packs and optional loading recap videos.".into(),
            builtin: true,
            rules: witcher3_rules,
        },
        GameProfile {
            id: "baldurs-gate-3".into(),
            name: "Baldur's Gate 3".into(),
            steam_app_ids: vec!["1086940".into()],
            folder_keywords: vec!["baldurs gate 3".into(), "baldur's gate 3".into()],
            notes: "Targets unused localization .pak files and studio bootup logos.".into(),
            builtin: true,
            rules: bg3_rules,
        },
        GameProfile {
            id: "god-of-war".into(),
            name: "God of War / Ragnarök".into(),
            steam_app_ids: vec!["1593500".into(), "2322010".into()],
            folder_keywords: vec!["god of war".into()],
            notes: "Targets unused PlayStation PC port language files and publisher bootup logo videos.".into(),
            builtin: true,
            rules: gow_rules,
        },
        GameProfile {
            id: "rdr2".into(),
            name: "Red Dead Redemption 2".into(),
            steam_app_ids: vec!["1174180".into()],
            folder_keywords: vec!["red dead redemption 2".into()],
            notes: "Targets installer redistributables and bootup logo videos.".into(),
            builtin: true,
            rules: rdr2_rules,
        },
        GameProfile {
            id: "final-fantasy".into(),
            name: "Final Fantasy VII Remake / XVI".into(),
            steam_app_ids: vec!["1462040".into(), "2515020".into()],
            folder_keywords: vec!["final fantasy vii".into(), "final fantasy xvi".into()],
            notes: "Targets duplicated localized cutscene movies and Square Enix bootup splash videos.".into(),
            builtin: true,
            rules: ff_rules,
        },
    ]
}

pub fn load_all_profiles() -> Vec<GameProfile> {
    let mut profiles = BUILTIN_PROFILES.clone();
    let dir = custom_profiles_dir();
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) == Some("json") {
                if let Ok(raw) = fs::read_to_string(&path) {
                    if let Ok(mut custom) = serde_json::from_str::<GameProfile>(&raw) {
                        custom.builtin = false;
                        // Custom profile with same ID overrides built-in
                        if let Some(pos) = profiles.iter().position(|p| p.id == custom.id) {
                            profiles[pos] = custom;
                        } else {
                            profiles.push(custom);
                        }
                    }
                }
            }
        }
    }
    profiles
}

pub fn save_custom_profile(mut profile: GameProfile) -> Result<GameProfile, String> {
    if profile.name.trim().is_empty() {
        return Err("Profile name cannot be empty.".into());
    }
    if profile.id.trim().is_empty() {
        profile.id = profile
            .name
            .to_lowercase()
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
            .collect::<String>()
            .trim_matches('-')
            .to_string();
    }
    profile.builtin = false;
    let dir = custom_profiles_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create profiles directory: {e}"))?;
    let file_path = dir.join(format!("{}.json", profile.id));
    let json = serde_json::to_string_pretty(&profile)
        .map_err(|e| format!("Failed to serialize profile: {e}"))?;
    fs::write(&file_path, json).map_err(|e| format!("Failed to write profile: {e}"))?;
    Ok(profile)
}

pub fn delete_custom_profile(profile_id: &str) -> Result<(), String> {
    let file_path = custom_profiles_dir().join(format!("{profile_id}.json"));
    if file_path.exists() {
        fs::remove_file(&file_path).map_err(|e| format!("Failed to delete profile: {e}"))?;
    }
    Ok(())
}

pub fn match_profile<'a>(
    steam_app_id: Option<&str>,
    game_name: &str,
    install_path: &str,
    profiles: &'a [GameProfile],
) -> Option<&'a GameProfile> {
    if let Some(app_id) = steam_app_id {
        if let Some(found) = profiles
            .iter()
            .find(|p| p.steam_app_ids.iter().any(|id| id == app_id))
        {
            return Some(found);
        }
    }

    let name_lower = game_name.to_lowercase();
    let path_lower = install_path.to_lowercase();
    profiles.iter().find(|p| {
        p.folder_keywords.iter().any(|kw| {
            let k = kw.to_lowercase();
            !k.is_empty() && (name_lower.contains(&k) || path_lower.contains(&k))
        })
    })
}
