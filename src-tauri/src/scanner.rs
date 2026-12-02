use crate::models::{
    AppSettings, CategorySummary, GameInfo, GameProfile, GameProfileRule, SafetyLevel, ScanResult,
    TrimCandidate, TrimCategory,
};
use crate::profiles::match_profile;
use globset::{GlobBuilder, GlobSet, GlobSetBuilder};
use once_cell::sync::Lazy;
use rayon::prelude::*;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::time::Instant;
use walkdir::WalkDir;

static VIDEO_EXT_SET: Lazy<HashSet<&'static str>> = Lazy::new(|| {
    [
        "bk2", "bik", "mp4", "webm", "wmv", "mov", "m4v", "avi", "ogv", "usm", "sfd", "mkv",
        "vp9", "ivf", "mpg", "mpeg",
    ]
    .into_iter()
    .collect()
});

static LANG_EXT_SET: Lazy<HashSet<&'static str>> = Lazy::new(|| {
    [
        "psarc", "pak", "pck", "bnk", "wem", "w3speech", "archive", "fsb", "sba", "awb", "acb",
        "bk2", "bik", "mp4", "usm", "webm", "mkv", "wmv", "mov", "locres", "vpk", "bsa", "ba2",
        "upk", "forge", "ogg", "wav", "mp3", "flac", "xma", "at9", "hca", "sab", "mab", "bank",
        "assets", "cas", "sb", "toc", "big", "str", "wad", "sdat", "arc", "bin", "dat", "uasset",
        "ubulk", "uexp", "sfd", "ogv",
    ]
    .into_iter()
    .collect()
});

static LANG_CONTEXT_SET: Lazy<HashSet<&'static str>> = Lazy::new(|| {
    [
        "speech", "voice", "vo", "audio", "sound", "dialog", "dialogue", "lang", "language",
        "languages", "loc", "local", "localization", "localisation", "l10n", "i18n", "sub",
        "subs", "subtitle", "subtitles", "movie", "movies", "video", "videos", "cinematic",
        "cinematics", "cutscene", "cutscenes", "dub", "talk", "stream", "narrat", "radio",
        "commentary", "text", "strings", "banks",
    ]
    .into_iter()
    .collect()
});

static REDIST_DIR_SET: Lazy<HashSet<&'static str>> = Lazy::new(|| {
    [
        "_commonredist",
        "commonredist",
        "redist",
        "redistributables",
        "redistributable",
        "directx",
        "dxsetup",
        "vcredist",
        "dotnet",
        "dotnetfx",
        "__installer",
        "installers",
        "physx_installer",
    ]
    .into_iter()
    .collect()
});

const BOOT_VIDEO_SAFE_CUES: &[&str] = &[
    "logo",
    "logos",
    "splash",
    "bootup",
    "startup",
    "legal",
    "warning",
    "epilepsy",
    "seizure",
    "disclaimer",
    "copyright",
    "nvidia",
    "radeon",
    "amd_logo",
    "intel_logo",
    "dolby",
    "wwise",
    "criware",
    "bink",
    "radvideo",
    "unreal_logo",
    "ue4_logo",
    "ue5_logo",
    "havok",
    "physx",
    "speedtree",
    "scaleform",
    "sony",
    "playstation",
    "naughtydog",
    "irongalaxy",
    "nixxes",
    "santamonica",
    "insomniac",
    "ubisoft_logo",
    "ea_logo",
    "rockstar",
    "bethesda",
    "capcom",
    "sega_logo",
    "bandai",
    "squareenix",
    "konami",
    "2k_logo",
    "wb_logo",
    "activision",
    "cdpr",
    "larian",
    "fromsoftware",
    "publisher",
    "company_logo",
    "studio_logo",
    "engine_logo",
    "opening_logo",
    "title_logo",
    "intro_logo",
];

const BOOT_VIDEO_CAUTION_CUES: &[&str] = &["intro", "boot", "opening", "title_movie", "attract_intro"];

const OPTIONAL_VIDEO_SAFE_CUES: &[&str] = &[
    "making_of",
    "makingof",
    "making-of",
    "behind_the_scenes",
    "behindthescenes",
    "documentary",
    "commentary",
    "dev_diary",
    "devdiary",
    "grounded",
    "bonus",
    "extras",
    "special_features",
    "interview",
    "trailer",
    "teaser",
    "promo",
    "attract",
    "demo_loop",
    "benchmark",
    "store_video",
    "dlc_promo",
    "sizzle",
    "preview_video",
];

const OPTIONAL_VIDEO_CAUTION_CUES: &[&str] = &[
    "credits",
    "end_credits",
    "endcredits",
    "outro_credits",
    "staff_roll",
    "recap",
    "previously_on",
];

struct LangSpec {
    code: &'static str,
    label: &'static str,
    long_tokens: &'static [&'static str],
    short_tokens: &'static [&'static str],
}

const LANGUAGES: &[LangSpec] = &[
    LangSpec {
        code: "en",
        label: "English",
        long_tokens: &["english", "eng", "en-us", "en_us", "en-gb", "en_gb", "enus", "engb", "american", "british"],
        short_tokens: &["en"],
    },
    LangSpec {
        code: "fr",
        label: "French",
        long_tokens: &["french", "francais", "français", "fra", "fre", "fr-fr", "fr_fr", "fr-ca", "fr_ca", "frfr", "frca"],
        short_tokens: &["fr"],
    },
    LangSpec {
        code: "de",
        label: "German",
        long_tokens: &["german", "deutsch", "deu", "ger", "de-de", "de_de", "dede"],
        short_tokens: &["de"],
    },
    LangSpec {
        code: "es",
        label: "Spanish",
        long_tokens: &["spanish", "espanol", "español", "esp", "spa", "es-es", "es_es", "es-mx", "es_mx", "es-419", "es_419", "esla", "esmx", "eses", "latam", "castilian", "mexican"],
        short_tokens: &["es"],
    },
    LangSpec {
        code: "it",
        label: "Italian",
        long_tokens: &["italian", "italiano", "ita", "it-it", "it_it", "itit"],
        short_tokens: &["it"],
    },
    LangSpec {
        code: "pt",
        label: "Portuguese",
        long_tokens: &["portuguese", "portugues", "português", "brazilian", "por", "pt-br", "pt_br", "pt-pt", "pt_pt", "ptbr", "ptpt"],
        short_tokens: &["pt", "br"],
    },
    LangSpec {
        code: "ru",
        label: "Russian",
        long_tokens: &["russian", "russkiy", "rus", "ru-ru", "ru_ru", "ruru"],
        short_tokens: &["ru"],
    },
    LangSpec {
        code: "ja",
        label: "Japanese",
        long_tokens: &["japanese", "nihongo", "jpn", "ja-jp", "ja_jp", "jp-jp", "jajp", "jpjp"],
        short_tokens: &["ja", "jp"],
    },
    LangSpec {
        code: "ko",
        label: "Korean",
        long_tokens: &["korean", "hangul", "kor", "ko-kr", "ko_kr", "kokr"],
        short_tokens: &["ko", "kr"],
    },
    LangSpec {
        code: "zh",
        label: "Chinese",
        long_tokens: &["chinese", "mandarin", "cantonese", "chs", "cht", "zhs", "zht", "zh-cn", "zh_cn", "zh-tw", "zh_tw", "zhcn", "zhtw", "schinese", "tchinese"],
        short_tokens: &["zh", "cn", "tw"],
    },
    LangSpec {
        code: "pl",
        label: "Polish",
        long_tokens: &["polish", "polski", "pol", "pl-pl", "pl_pl", "plpl"],
        short_tokens: &["pl"],
    },
    LangSpec {
        code: "ar",
        label: "Arabic",
        long_tokens: &["arabic", "ara", "ar-sa", "ar_sa", "ar-ae", "arsa"],
        short_tokens: &["ar"],
    },
    LangSpec {
        code: "tr",
        label: "Turkish",
        long_tokens: &["turkish", "turkce", "türkçe", "tur", "tr-tr", "tr_tr", "trtr"],
        short_tokens: &["tr"],
    },
    LangSpec {
        code: "nl",
        label: "Dutch",
        long_tokens: &["dutch", "nederlands", "nld", "dut", "nl-nl", "nl_nl", "nlnl"],
        short_tokens: &["nl"],
    },
    LangSpec {
        code: "cs",
        label: "Czech",
        long_tokens: &["czech", "cestina", "čeština", "ces", "cze", "cs-cz", "cs_cz", "cscz"],
        short_tokens: &["cs", "cz"],
    },
    LangSpec {
        code: "hu",
        label: "Hungarian",
        long_tokens: &["hungarian", "magyar", "hun", "hu-hu", "hu_hu", "huhu"],
        short_tokens: &["hu"],
    },
    LangSpec {
        code: "th",
        label: "Thai",
        long_tokens: &["thai", "tha", "th-th", "th_th", "thth"],
        short_tokens: &["th"],
    },
    LangSpec {
        code: "sv",
        label: "Swedish",
        long_tokens: &["swedish", "svenska", "swe", "sv-se", "sv_se", "svse"],
        short_tokens: &["sv"],
    },
    LangSpec {
        code: "el",
        label: "Greek",
        long_tokens: &["greek", "ell", "gre", "el-gr", "el_gr", "elgr"],
        short_tokens: &["el"],
    },
    LangSpec {
        code: "uk",
        label: "Ukrainian",
        long_tokens: &["ukrainian", "ukr", "uk-ua", "uk_ua", "ukua"],
        short_tokens: &["uk", "ua"],
    },
];

struct CompiledProfileSet<'a> {
    glob_set: GlobSet,
    rules: Vec<&'a GameProfileRule>,
}

fn compile_profile_set<'a>(profile: &'a GameProfile) -> Option<CompiledProfileSet<'a>> {
    let mut builder = GlobSetBuilder::new();
    let mut rules = Vec::with_capacity(profile.rules.len());
    for rule in &profile.rules {
        if let Ok(glob) = GlobBuilder::new(&rule.pattern)
            .case_insensitive(true)
            .build()
        {
            builder.add(glob);
            rules.push(rule);
        }
    }
    builder
        .build()
        .ok()
        .map(|glob_set| CompiledProfileSet { glob_set, rules })
}

#[inline]
pub fn is_video_extension(ext: &str) -> bool {
    VIDEO_EXT_SET.contains(ext)
}

fn split_tokens(input: &str) -> Vec<String> {
    input
        .split(|c: char| !c.is_alphanumeric())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_lowercase())
        .collect()
}

fn split_locale_aware_tokens(input: &str) -> Vec<String> {
    let mut out = Vec::with_capacity(8);
    let lower = input.to_lowercase();
    for part in lower.split(|c: char| c == '/' || c == '\\' || c == '.' || c == ' ') {
        if part.is_empty() {
            continue;
        }
        out.push(part.to_string());
        let pieces: Vec<&str> = part
            .split(|c: char| c == '_' || c == '-')
            .filter(|s| !s.is_empty())
            .collect();
        for p in &pieces {
            out.push((*p).to_string());
        }
        for w in pieces.windows(2) {
            out.push(format!("{}-{}", w[0], w[1]));
        }
    }
    out
}

fn detect_language_for_file(
    rel_lower: &str,
    dir_parts: &[String],
    file_stem: &str,
    ext: &str,
    size_bytes: u64,
    keep_set: &HashSet<String>,
) -> Option<(&'static str, &'static str, String)> {
    if !LANG_EXT_SET.contains(ext) {
        return None;
    }

    let file_tokens = split_locale_aware_tokens(file_stem);
    let has_lang_context = rel_lower
        .split(|c: char| !c.is_alphanumeric())
        .any(|t| !t.is_empty() && LANG_CONTEXT_SET.contains(t));

    // Protect files matching any KEPT language
    for lang in LANGUAGES {
        if !keep_set.contains(lang.code) {
            continue;
        }
        let dir_hit = dir_parts.iter().any(|d| {
            lang.long_tokens.contains(&d.as_str())
                || (has_lang_context && lang.short_tokens.contains(&d.as_str()))
        });
        let file_long_hit = file_tokens.iter().any(|t| lang.long_tokens.contains(&t.as_str()));
        let file_short_hit = (has_lang_context || size_bytes >= 1_048_576)
            && file_tokens.iter().any(|t| lang.short_tokens.contains(&t.as_str()));
        if dir_hit || file_long_hit || file_short_hit {
            return None;
        }
    }

    // Check non-kept languages
    for lang in LANGUAGES {
        if keep_set.contains(lang.code) {
            continue;
        }

        for dir in dir_parts {
            if lang.long_tokens.contains(&dir.as_str()) {
                return Some((
                    lang.code,
                    lang.label,
                    format!("{} language folder ('{}')", lang.label, dir),
                ));
            }
            if has_lang_context && lang.short_tokens.contains(&dir.as_str()) {
                return Some((
                    lang.code,
                    lang.label,
                    format!("{} localization directory ('{}')", lang.label, dir),
                ));
            }
        }

        if let Some(tok) = file_tokens
            .iter()
            .find(|t| lang.long_tokens.contains(&t.as_str()))
        {
            return Some((
                lang.code,
                lang.label,
                format!("{} audio/media pack (matched '{}')", lang.label, tok),
            ));
        }

        if has_lang_context {
            let pieces: Vec<&str> = file_stem
                .split(|c: char| c == '_' || c == '-' || c == '.')
                .filter(|s| !s.is_empty())
                .collect();
            if let Some(tok) = pieces
                .iter()
                .find(|t| lang.short_tokens.contains(&t.to_lowercase().as_str()))
            {
                return Some((
                    lang.code,
                    lang.label,
                    format!(
                        "{} language asset (matched '{}' in audio/localization path)",
                        lang.label, tok
                    ),
                ));
            }
        }
    }

    None
}

fn check_redist_bloat(
    dir_parts: &[String],
    file_name_lower: &str,
    ext: &str,
    size_bytes: u64,
) -> Option<String> {
    for dir in dir_parts {
        if REDIST_DIR_SET.contains(dir.as_str()) {
            return Some(format!("Redistributable / installer folder ('{}')", dir));
        }
    }
    if ext == "dmp" || ext == "mdmp" {
        return Some("Crash dump file (safe to remove)".into());
    }
    if ext == "log" && size_bytes >= 5 * 1024 * 1024 {
        return Some("Large diagnostic log file (> 5 MB)".into());
    }
    if ext == "pdb" && size_bytes >= 10 * 1024 * 1024 {
        return Some("Large debug symbol file (.pdb > 10 MB)".into());
    }
    if file_name_lower == ".ds_store" || file_name_lower == "thumbs.db" {
        return Some("OS thumbnail/metadata junk file".into());
    }
    None
}

fn check_video_heuristics(
    rel_lower: &str,
    file_stem: &str,
    ext: &str,
    size_bytes: u64,
    large_media_threshold_bytes: u64,
) -> Option<(TrimCategory, SafetyLevel, String)> {
    if !is_video_extension(ext) {
        return None;
    }

    let stem_lower = file_stem.to_lowercase();
    let stem_tokens = split_tokens(&stem_lower);

    for cue in BOOT_VIDEO_SAFE_CUES {
        if stem_lower.contains(cue) {
            return Some((
                TrimCategory::BootVideos,
                SafetyLevel::Safe,
                format!("Bootup / splash logo video (matched '{}')", cue),
            ));
        }
    }

    for cue in OPTIONAL_VIDEO_SAFE_CUES {
        if stem_lower.contains(cue) || rel_lower.contains(cue) {
            return Some((
                TrimCategory::OptionalVideos,
                SafetyLevel::Safe,
                format!("Optional bonus/promo video (matched '{}')", cue),
            ));
        }
    }

    for cue in OPTIONAL_VIDEO_CAUTION_CUES {
        if stem_lower.contains(cue) {
            return Some((
                TrimCategory::OptionalVideos,
                SafetyLevel::Caution,
                format!(
                    "Optional credits/recap video (matched '{}') — use Quarantine or video stub",
                    cue
                ),
            ));
        }
    }

    for cue in BOOT_VIDEO_CAUTION_CUES {
        if stem_tokens.iter().any(|t| t == cue) || stem_lower == *cue {
            return Some((
                TrimCategory::BootVideos,
                SafetyLevel::Caution,
                format!(
                    "Startup / intro video (matched '{}') — verify it isn't a story cutscene",
                    cue
                ),
            ));
        }
    }

    if size_bytes >= large_media_threshold_bytes {
        return Some((
            TrimCategory::LargeMedia,
            SafetyLevel::Manual,
            format!("Large video file (.{}) — inspect before trimming", ext),
        ));
    }

    None
}

struct FileEntry {
    full_path: PathBuf,
    size: u64,
}

fn evaluate_entry(
    entry: &FileEntry,
    root: &Path,
    compiled_set: Option<&CompiledProfileSet<'_>>,
    keep_set: &HashSet<String>,
    ignore_terms: &[String],
    large_threshold: u64,
    auto_select_caution: bool,
) -> Option<TrimCandidate> {
    if entry.size == 0 {
        return None;
    }

    let full_path = entry.full_path.as_path();
    let rel_path = full_path.strip_prefix(root).ok()?;
    let rel_normalized = rel_path.to_string_lossy().replace('\\', "/");
    if !ignore_terms.is_empty() {
        let rel_check = rel_normalized.to_lowercase();
        if ignore_terms.iter().any(|term| rel_check.contains(term)) {
            return None;
        }
    }
    let file_name = full_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_string();
    let ext = full_path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    let is_video = is_video_extension(&ext);

    // 1. O(path_len) DFA GlobSet check for curated profile rules
    if let Some(cs) = compiled_set {
        let matches = cs.glob_set.matches(&rel_normalized);
        if !matches.is_empty() {
            // Protect first if any matching curated rule belongs to a kept language
            for &rule_idx in &matches {
                if let Some(ref lang_code) = cs.rules[rule_idx].language_code {
                    if keep_set.contains(&lang_code.to_lowercase()) {
                        return None;
                    }
                }
            }
            let rule = cs.rules[matches[0]];
            let detected_lang = rule.language_code.as_ref().and_then(|code| {
                LANGUAGES
                    .iter()
                    .find(|l| l.code == code.as_str())
                    .map(|l| l.label.to_string())
            });
            return Some(TrimCandidate {
                id: String::new(),
                relative_path: rel_normalized,
                full_path: full_path.to_string_lossy().to_string(),
                file_name,
                size_bytes: entry.size,
                category: rule.category.clone(),
                safety: rule.safety.clone(),
                reason: rule.reason.clone(),
                matched_by: "curated".into(),
                detected_language: detected_lang,
                is_video,
                recommended_selected: rule.safety == SafetyLevel::Safe
                    || (auto_select_caution && rule.safety == SafetyLevel::Caution),
            });
        }
    }

    let dir_parts: Vec<String> = rel_path
        .parent()
        .map(|p| {
            p.components()
                .map(|c| c.as_os_str().to_string_lossy().to_lowercase())
                .collect()
        })
        .unwrap_or_default();

    let file_name_lower = file_name.to_lowercase();

    // 2. Redistributables & junk
    if let Some(reason) = check_redist_bloat(&dir_parts, &file_name_lower, &ext, entry.size) {
        return Some(TrimCandidate {
            id: String::new(),
            relative_path: rel_normalized,
            full_path: full_path.to_string_lossy().to_string(),
            file_name,
            size_bytes: entry.size,
            category: TrimCategory::RedistBloat,
            safety: SafetyLevel::Safe,
            reason,
            matched_by: "heuristic".into(),
            detected_language: None,
            is_video,
            recommended_selected: true,
        });
    }

    // Fast bail-out if file is neither language-eligible nor video
    let lang_eligible = LANG_EXT_SET.contains(ext.as_str());
    if !lang_eligible && !is_video {
        return None;
    }

    let rel_lower = rel_normalized.to_lowercase();
    let file_stem = full_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();

    // 3. Language assets
    if lang_eligible {
        if let Some((_code, label, reason)) = detect_language_for_file(
            &rel_lower,
            &dir_parts,
            &file_stem,
            &ext,
            entry.size,
            keep_set,
        ) {
            return Some(TrimCandidate {
                id: String::new(),
                relative_path: rel_normalized,
                full_path: full_path.to_string_lossy().to_string(),
                file_name,
                size_bytes: entry.size,
                category: TrimCategory::Languages,
                safety: SafetyLevel::Safe,
                reason,
                matched_by: "heuristic".into(),
                detected_language: Some(label.to_string()),
                is_video,
                recommended_selected: true,
            });
        }
    }

    // 4. Video heuristics & large standalone media explorer
    if is_video {
        if let Some((cat, safety, reason)) =
            check_video_heuristics(&rel_lower, &file_stem, &ext, entry.size, large_threshold)
        {
            let rec = safety == SafetyLevel::Safe
                || (auto_select_caution && safety == SafetyLevel::Caution);
            return Some(TrimCandidate {
                id: String::new(),
                relative_path: rel_normalized,
                full_path: full_path.to_string_lossy().to_string(),
                file_name,
                size_bytes: entry.size,
                category: cat,
                safety,
                reason,
                matched_by: "heuristic".into(),
                detected_language: None,
                is_video: true,
                recommended_selected: rec,
            });
        }
    }

    None
}

pub fn scan_game(
    game: &GameInfo,
    settings: &AppSettings,
    profiles: &[GameProfile],
) -> Result<ScanResult, String> {
    let start = Instant::now();
    let root = Path::new(&game.install_path);
    if !root.exists() || !root.is_dir() {
        return Err(format!("Game folder does not exist: {}", game.install_path));
    }

    let keep_set: HashSet<String> = settings
        .keep_languages
        .iter()
        .map(|s| s.to_lowercase())
        .collect();
    let ignore_terms: Vec<String> = settings
        .ignore_patterns
        .iter()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty())
        .collect();
    let large_threshold = settings.large_media_threshold_mb.saturating_mul(1024 * 1024);
    let auto_select_caution = settings.auto_select_caution;

    let matched_profile = match_profile(
        game.steam_app_id.as_deref(),
        &game.name,
        &game.install_path,
        profiles,
    );
    let compiled_set = matched_profile.and_then(compile_profile_set);

    let mut total_game_bytes: u64 = 0;
    let mut total_files_scanned: usize = 0;

    // Collect file entries in one fast linear directory walk (bounded against symlink/OS-drive loops),
    // then evaluate rules in parallel across CPU cores
    let mut entries: Vec<FileEntry> = Vec::with_capacity(2048);
    for e in WalkDir::new(root).max_depth(24).into_iter().flatten() {
        if entries.len() >= 400_000 {
            break;
        }
        if !e.file_type().is_file() {
            continue;
        }
        if let Ok(meta) = e.metadata() {
            let size = meta.len();
            total_game_bytes = total_game_bytes.saturating_add(size);
            total_files_scanned += 1;
            entries.push(FileEntry {
                full_path: e.into_path(),
                size,
            });
        }
    }

    let mut candidates: Vec<TrimCandidate> = entries
        .par_iter()
        .filter_map(|entry| {
            evaluate_entry(
                entry,
                root,
                compiled_set.as_ref(),
                &keep_set,
                &ignore_terms,
                large_threshold,
                auto_select_caution,
            )
        })
        .collect();

    // Sort largest-first and assign stable sequential IDs
    candidates.par_sort_unstable_by(|a, b| {
        b.size_bytes
            .cmp(&a.size_bytes)
            .then_with(|| a.relative_path.cmp(&b.relative_path))
    });
    for (idx, c) in candidates.iter_mut().enumerate() {
        c.id = format!("cand_{}", idx + 1);
    }

    let mut cat_map: HashMap<TrimCategory, (usize, u64)> = HashMap::new();
    let mut reclaimable_safe_bytes = 0u64;
    let mut reclaimable_total_bytes = 0u64;

    for c in &candidates {
        let entry = cat_map.entry(c.category.clone()).or_insert((0, 0));
        entry.0 += 1;
        entry.1 = entry.1.saturating_add(c.size_bytes);

        reclaimable_total_bytes = reclaimable_total_bytes.saturating_add(c.size_bytes);
        if c.safety == SafetyLevel::Safe {
            reclaimable_safe_bytes = reclaimable_safe_bytes.saturating_add(c.size_bytes);
        }
    }

    let ordered_cats = [
        TrimCategory::Languages,
        TrimCategory::BootVideos,
        TrimCategory::OptionalVideos,
        TrimCategory::RedistBloat,
        TrimCategory::LargeMedia,
    ];
    let category_summaries: Vec<CategorySummary> = ordered_cats
        .into_iter()
        .map(|cat| {
            let (count, bytes) = cat_map.get(&cat).copied().unwrap_or((0, 0));
            CategorySummary {
                category: cat,
                file_count: count,
                total_bytes: bytes,
            }
        })
        .collect();

    let mut updated_game = game.clone();
    updated_game.size_bytes = total_game_bytes;

    Ok(ScanResult {
        game: updated_game,
        total_game_bytes,
        total_files_scanned,
        reclaimable_safe_bytes,
        reclaimable_total_bytes,
        scan_duration_ms: start.elapsed().as_millis() as u64,
        matched_profile_name: matched_profile.map(|p| p.name.clone()),
        matched_profile_notes: matched_profile.map(|p| p.notes.clone()),
        candidates,
        category_summaries,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{GameSource, RemovalMode};
    use crate::profiles::builtin_profiles;
    use std::fs;

    #[test]
    fn scans_tlou_mock_accurately_and_protects_english() {
        let tmp = std::env::temp_dir().join(format!("gametrim_scan_test_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(tmp.join("build/pc/main")).unwrap();
        fs::create_dir_all(tmp.join("movies")).unwrap();
        fs::create_dir_all(tmp.join("_CommonRedist/DirectX")).unwrap();

        fs::write(tmp.join("build/pc/main/speech-english.psarc"), vec![1u8; 4096]).unwrap();
        fs::write(tmp.join("build/pc/main/speech-french.psarc"), vec![2u8; 8192]).unwrap();
        fs::write(tmp.join("build/pc/main/speech-japanese.psarc"), vec![3u8; 8192]).unwrap();
        fs::write(tmp.join("build/pc/main/speech-chinese.psarc"), vec![3u8; 8192]).unwrap();
        fs::write(tmp.join("build/pc/main/speech-portuguese.psarc"), vec![3u8; 8192]).unwrap();
        fs::write(tmp.join("build/pc/main/model_decal.pak"), vec![4u8; 2048]).unwrap();
        fs::write(tmp.join("build/pc/main/character_mesh.pak"), vec![4u8; 2048]).unwrap();
        fs::write(tmp.join("movies/sony_logo.bk2"), vec![5u8; 4096]).unwrap();
        fs::write(tmp.join("movies/grounded_making_of.mp4"), vec![6u8; 16384]).unwrap();
        fs::write(tmp.join("_CommonRedist/DirectX/DXSETUP.exe"), vec![7u8; 2048]).unwrap();

        let game = GameInfo {
            id: "test_tlou".into(),
            name: "The Last of Us Part I".into(),
            install_path: tmp.to_string_lossy().to_string(),
            source: GameSource::Custom,
            steam_app_id: Some("1888930".into()),
            size_bytes: 0,
            matched_profile: Some("The Last of Us Part I".into()),
            anti_cheat: None,
        };

        let mut settings = AppSettings {
            keep_languages: vec!["en".into()],
            quarantine_dir: tmp.join("q").to_string_lossy().to_string(),
            default_removal_mode: RemovalMode::Quarantine,
            create_video_stubs_by_default: false,
            large_media_threshold_mb: 25,
            custom_game_paths: vec![],
            total_lifetime_saved_bytes: 0,
            show_boot_screen: true,
            usage_level: 2,
            ignore_patterns: vec![],
            enable_3d_frames: true,
            auto_select_caution: false,
            onboarding_completed: true,
            app_color: "amethyst".into(),
            boot_gem_color: "amethyst".into(),
            icon_color: "amethyst".into(),
            game_platform_overrides: HashMap::new(),
            enabled_platforms: crate::models::default_enabled_platforms(),
            steamgriddb_api_key: String::new(),
            floating_tile_logos: false,
            game_floating_titles: HashMap::new(),
            ui_language: "en".into(),
            ..AppSettings::default()
        };

        let res = scan_game(&game, &settings, &builtin_profiles()).unwrap();
        let names: Vec<String> = res.candidates.iter().map(|c| c.file_name.clone()).collect();

        assert!(!names.contains(&"speech-english.psarc".to_string()));
        assert!(!names.contains(&"model_decal.pak".to_string()));
        assert!(!names.contains(&"character_mesh.pak".to_string()));
        assert!(names.contains(&"speech-french.psarc".to_string()));
        assert!(names.contains(&"speech-japanese.psarc".to_string()));
        assert!(names.contains(&"speech-chinese.psarc".to_string()));
        assert!(names.contains(&"speech-portuguese.psarc".to_string()));
        assert!(names.contains(&"sony_logo.bk2".to_string()));
        assert!(names.contains(&"grounded_making_of.mp4".to_string()));
        assert!(names.contains(&"DXSETUP.exe".to_string()));

        // Verify keeping English + Japanese protects Japanese while still flagging French
        settings.keep_languages = vec!["en".into(), "ja".into()];
        let res2 = scan_game(&game, &settings, &builtin_profiles()).unwrap();
        let names2: Vec<String> = res2.candidates.iter().map(|c| c.file_name.clone()).collect();
        assert!(!names2.contains(&"speech-english.psarc".to_string()));
        assert!(!names2.contains(&"speech-japanese.psarc".to_string()));
        assert!(names2.contains(&"speech-french.psarc".to_string()));

        let _ = fs::remove_dir_all(&tmp);
    }
}
