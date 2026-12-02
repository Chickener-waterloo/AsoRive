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

/// Strict localization / voiceover path tokens required before trusting ambiguous 2-letter language codes
/// (prevents false positives like `sound/ar_rifle.ogg`, `audio/pl_footstep.wem`, `audio/cs_01.bnk`, `movies/do_it.mp4`).
static STRICT_LOC_CONTEXT_SET: Lazy<HashSet<&'static str>> = Lazy::new(|| {
    [
        "speech",
        "voice",
        "voices",
        "vo",
        "dialog",
        "dialogue",
        "lang",
        "language",
        "languages",
        "loc",
        "local",
        "locale",
        "locales",
        "localization",
        "localisation",
        "l10n",
        "i18n",
        "sub",
        "subs",
        "subtitle",
        "subtitles",
        "dub",
        "dubs",
        "narrat",
        "narration",
        "commentary",
        "strings",
    ]
    .into_iter()
    .collect()
});

/// Folder names that should never be walked by the trimmer (user-installed mods, VCS, OS metadata).
static PROTECTED_DIR_SET: Lazy<HashSet<&'static str>> = Lazy::new(|| {
    [
        "bepinex",
        "vortex",
        "r2modman",
        ".git",
        "$recycle.bin",
        "system volume information",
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
    "epilepsy",
    "seizure",
    "disclaimer",
    "copyright",
    "health_warning",
    "legal_warning",
    "epilepsy_warning",
    "seizure_warning",
    "photosensitivity",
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
    "naughty_dog",
    "irongalaxy",
    "iron_galaxy",
    "nixxes",
    "santamonica",
    "santa_monica",
    "insomniac",
    "ubisoft_logo",
    "ea_logo",
    "rockstar",
    "bethesda",
    "capcom",
    "sega_logo",
    "bandai",
    "squareenix",
    "square_enix",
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

const BOOT_VIDEO_CAUTION_CUES: &[&str] =
    &["intro", "boot", "opening", "title_movie", "attract_intro"];

const OPTIONAL_VIDEO_SAFE_CUES: &[&str] = &[
    "making_of",
    "makingof",
    "behind_the_scenes",
    "behindthescenes",
    "documentary",
    "commentary",
    "dev_diary",
    "devdiary",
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
        long_tokens: &[
            "english", "eng", "en-us", "en_us", "en-gb", "en_gb", "en-uk", "en_uk", "enus",
            "engb", "enuk", "uk-en", "uk_en", "american", "british",
        ],
        short_tokens: &["en"],
    },
    LangSpec {
        code: "fr",
        label: "French",
        long_tokens: &[
            "french", "francais", "français", "fra", "fre", "fr-fr", "fr_fr", "fr-ca", "fr_ca",
            "frfr", "frca",
        ],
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
        long_tokens: &[
            "spanish", "espanol", "español", "esp", "spa", "es-es", "es_es", "es-mx", "es_mx",
            "es-419", "es_419", "esla", "esmx", "eses", "latam", "castilian", "mexican",
        ],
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
        long_tokens: &[
            "portuguese", "portugues", "português", "brazilian", "por", "pt-br", "pt_br", "pt-pt",
            "pt_pt", "ptbr", "ptpt",
        ],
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
        long_tokens: &[
            "japanese", "nihongo", "jpn", "ja-jp", "ja_jp", "jp-jp", "jajp", "jpjp",
        ],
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
        long_tokens: &[
            "chinese", "mandarin", "cantonese", "chs", "cht", "zhs", "zht", "zh-cn", "zh_cn",
            "zh-tw", "zh_tw", "zhcn", "zhtw", "schinese", "tchinese",
        ],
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
        // Use "ua" instead of bare "uk" so British English voice files (e.g. `vo_uk.bnk`) are never misclassified as Ukrainian.
        short_tokens: &["ua"],
    },
];

struct CompiledProfileSet<'a> {
    glob_set: GlobSet,
    rules: Vec<&'a GameProfileRule>,
}

struct CompiledIgnoreRules {
    glob_set: Option<GlobSet>,
    substrings: Vec<String>,
}

impl CompiledIgnoreRules {
    fn from_patterns(patterns: &[String]) -> Self {
        let mut glob_builder = GlobSetBuilder::new();
        let mut has_globs = false;
        let mut substrings = Vec::new();

        for raw in patterns {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                continue;
            }
            let normalized = trimmed.replace('\\', "/");
            if normalized.contains('*') || normalized.contains('?') || normalized.contains('[') {
                // Allow bare patterns like `*.bk2` to match at any depth too
                let pat = if !normalized.contains('/') && !normalized.starts_with("**/") {
                    format!("**/{normalized}")
                } else {
                    normalized.clone()
                };
                if let Ok(g) = GlobBuilder::new(&pat).case_insensitive(true).build() {
                    glob_builder.add(g);
                    has_globs = true;
                }
                if pat != normalized {
                    if let Ok(g) = GlobBuilder::new(&normalized).case_insensitive(true).build() {
                        glob_builder.add(g);
                        has_globs = true;
                    }
                }
            } else {
                substrings.push(normalized.to_lowercase());
            }
        }

        Self {
            glob_set: if has_globs {
                glob_builder.build().ok()
            } else {
                None
            },
            substrings,
        }
    }

    #[inline]
    fn is_empty(&self) -> bool {
        self.glob_set.is_none() && self.substrings.is_empty()
    }

    fn matches(&self, rel_normalized: &str) -> bool {
        if let Some(ref gs) = self.glob_set {
            if gs.is_match(rel_normalized) {
                return true;
            }
        }
        if !self.substrings.is_empty() {
            let rel_lower = rel_normalized.to_lowercase();
            if self.substrings.iter().any(|term| rel_lower.contains(term)) {
                return true;
            }
        }
        false
    }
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

/// Splits delimiters (`_`, `-`, `.`, `/`, `\`, spaces) AND CamelCase boundaries into lowercase word tokens.
/// Examples:
/// - `SpeechFrench` -> `["speech", "french"]`
/// - `UE5Logo` -> `["ue5", "logo"]`
/// - `LangDEVoice` -> `["lang", "de", "voice"]`
/// - `making_of_01` -> `["making", "of", "01"]`
fn split_camel_tokens(input: &str) -> Vec<String> {
    let chars: Vec<char> = input.chars().collect();
    let mut tokens: Vec<String> = Vec::with_capacity(6);
    let mut cur = String::new();

    for i in 0..chars.len() {
        let c = chars[i];
        if !c.is_alphanumeric() {
            if !cur.is_empty() {
                tokens.push(cur.to_lowercase());
                cur.clear();
            }
            continue;
        }

        if !cur.is_empty() {
            let prev = chars[i - 1];
            let next_is_lower = chars.get(i + 1).is_some_and(|n| n.is_lowercase());
            // Split lower/digit -> Upper (e.g. `speechFrench`, `ue5Logo`) or acronym -> Word (`DEVoice` -> `de`, `voice`)
            let camel_boundary = (prev.is_lowercase() && c.is_uppercase())
                || (prev.is_ascii_digit() && c.is_uppercase())
                || (prev.is_uppercase() && c.is_uppercase() && next_is_lower);
            if camel_boundary {
                tokens.push(cur.to_lowercase());
                cur.clear();
            }
        }
        cur.push(c);
    }

    if !cur.is_empty() {
        tokens.push(cur.to_lowercase());
    }
    tokens
}

/// Builds exact tokens + adjacent hyphenated locale pairs (e.g. `["en", "us", "en-us"]`) while respecting CamelCase.
fn build_locale_tokens(input: &str) -> Vec<String> {
    let base = split_camel_tokens(input);
    let mut out = Vec::with_capacity(base.len() * 2);
    for t in &base {
        out.push(t.clone());
    }
    for w in base.windows(2) {
        out.push(format!("{}-{}", w[0], w[1]));
    }
    out
}

/// Matches a cue (single word like `"logo"` or underscore-separated phrase like `"making_of"`, `"behind_the_scenes"`)
/// strictly on token boundaries so `"logo"` never matches `"dialogo"` and `"promo"` never matches `"compromise"`.
fn matches_cue_tokens(tokens: &[String], cue: &str) -> bool {
    if tokens.is_empty() {
        return false;
    }
    if cue.contains('_') {
        let parts: Vec<&str> = cue.split('_').filter(|s| !s.is_empty()).collect();
        if parts.is_empty() {
            return false;
        }
        if tokens.len() >= parts.len()
            && tokens
                .windows(parts.len())
                .any(|win| win.iter().zip(parts.iter()).all(|(a, b)| a == b))
        {
            return true;
        }
        // Also allow joined single token (e.g. `makingof`, `behindthescenes`)
        let joined: String = parts.concat();
        return tokens.iter().any(|t| t == &joined);
    }
    tokens.iter().any(|t| t == cue)
}

/// Checks if a 2-letter short language code (like `"fr"`, `"de"`, `"es"`, `"it"`, `"ja"`) appears in a
/// canonical locale position inside a filename's tokens (rather than an unrelated word like `pl_footstep` or `do_it`).
fn find_canonical_short_lang_token<'a>(
    stem_tokens: &'a [String],
    short_tokens: &[&str],
    has_strict_dir_context: bool,
) -> Option<&'a str> {
    if stem_tokens.is_empty() {
        return None;
    }

    // 1. Exact single-token filename inside a strict localization directory (e.g. `Localization/fr.pak`)
    if stem_tokens.len() == 1 {
        if has_strict_dir_context && short_tokens.contains(&stem_tokens[0].as_str()) {
            return Some(stem_tokens[0].as_str());
        }
        return None;
    }

    // 2. Immediately preceded by a strict localization keyword (e.g. `lang_de_voice`, `speech_fr_01`, `vo_ja_pack`, `sub_ko`)
    for i in 1..stem_tokens.len() {
        let tok = stem_tokens[i].as_str();
        if short_tokens.contains(&tok) && STRICT_LOC_CONTEXT_SET.contains(stem_tokens[i - 1].as_str())
        {
            return Some(tok);
        }
    }

    // 3. Leading token followed immediately by a strict localization keyword (e.g. `fr_voice`, `de_speech`, `ja_dialog`, `es_subtitles`)
    if short_tokens.contains(&stem_tokens[0].as_str())
        && STRICT_LOC_CONTEXT_SET.contains(stem_tokens[1].as_str())
    {
        return Some(stem_tokens[0].as_str());
    }

    // 4. Trailing locale token (or trailing before a pure numeric chunk like `speech_fr_01`) when strict localization context is present
    let last_idx = stem_tokens.len() - 1;
    let candidate_idx = if stem_tokens[last_idx].chars().all(|c| c.is_ascii_digit()) && last_idx > 0
    {
        last_idx - 1
    } else {
        last_idx
    };
    let tail = stem_tokens[candidate_idx].as_str();
    if short_tokens.contains(&tail) {
        let stem_has_loc_kw = stem_tokens
            .iter()
            .any(|t| STRICT_LOC_CONTEXT_SET.contains(t.as_str()));
        if has_strict_dir_context || stem_has_loc_kw {
            // Guard against English phrasing like `voice_do_it` where `it` follows a common English verb/preposition
            if tail == "it" && candidate_idx > 0 {
                let prev = stem_tokens[candidate_idx - 1].as_str();
                if matches!(
                    prev,
                    "do" | "hit"
                        | "get"
                        | "got"
                        | "make"
                        | "take"
                        | "took"
                        | "stop"
                        | "keep"
                        | "let"
                        | "for"
                        | "with"
                        | "of"
                        | "on"
                        | "in"
                        | "to"
                        | "at"
                        | "is"
                        | "was"
                        | "not"
                        | "see"
                        | "saw"
                        | "did"
                        | "use"
                        | "fix"
                        | "find"
                        | "found"
                        | "open"
                        | "kill"
                        | "beat"
                        | "hold"
                ) {
                    return None;
                }
            }
            return Some(tail);
        }
    }

    None
}

fn detect_language_for_file(
    dir_parts: &[String],
    file_stem_raw: &str,
    ext: &str,
    keep_set: &HashSet<String>,
) -> Option<(&'static str, &'static str, String)> {
    if !LANG_EXT_SET.contains(ext) {
        return None;
    }

    let stem_tokens = split_camel_tokens(file_stem_raw);
    let file_locale_tokens = build_locale_tokens(file_stem_raw);

    // Check whether any directory component is a strict localization directory
    let dir_strict_flags: Vec<bool> = dir_parts
        .iter()
        .map(|d| {
            split_camel_tokens(d)
                .iter()
                .any(|t| STRICT_LOC_CONTEXT_SET.contains(t.as_str()))
        })
        .collect();
    let has_strict_dir_context = dir_strict_flags.iter().any(|&f| f);

    // Helper: check if directory component at index `idx` sits inside/adjacent to a strict localization folder
    let dir_allows_short = |idx: usize| -> bool {
        if idx > 0 && dir_strict_flags[idx - 1] {
            return true;
        }
        if idx + 1 < dir_strict_flags.len() && dir_strict_flags[idx + 1] {
            return true;
        }
        has_strict_dir_context && idx + 1 == dir_parts.len()
    };

    // 1. Protect files matching ANY kept language first (prevents deleting kept voiceovers/subtitles)
    for lang in LANGUAGES {
        if !keep_set.contains(lang.code) {
            continue;
        }

        // Also protect British English short token `uk` whenever English is kept
        let protect_uk_as_en = lang.code == "en"
            && (dir_parts
                .iter()
                .enumerate()
                .any(|(i, d)| dir_allows_short(i) && d == "uk")
                || find_canonical_short_lang_token(&stem_tokens, &["uk"], has_strict_dir_context)
                    .is_some());
        if protect_uk_as_en {
            return None;
        }

        let dir_hit = dir_parts.iter().enumerate().any(|(i, d)| {
            let d_loc = build_locale_tokens(d);
            d_loc.iter().any(|t| lang.long_tokens.contains(&t.as_str()))
                || (dir_allows_short(i) && lang.short_tokens.contains(&d.as_str()))
        });
        let file_long_hit = file_locale_tokens
            .iter()
            .any(|t| lang.long_tokens.contains(&t.as_str()));
        let file_short_hit =
            find_canonical_short_lang_token(&stem_tokens, lang.short_tokens, has_strict_dir_context)
                .is_some();

        if dir_hit || file_long_hit || file_short_hit {
            return None;
        }
    }

    // 2. Match non-kept languages
    for lang in LANGUAGES {
        if keep_set.contains(lang.code) {
            continue;
        }

        for (i, dir) in dir_parts.iter().enumerate() {
            let d_loc = build_locale_tokens(dir);
            if d_loc.iter().any(|t| lang.long_tokens.contains(&t.as_str())) {
                return Some((
                    lang.code,
                    lang.label,
                    format!("{} language folder ('{}')", lang.label, dir),
                ));
            }
            if dir_allows_short(i) && lang.short_tokens.contains(&dir.as_str()) {
                return Some((
                    lang.code,
                    lang.label,
                    format!("{} localization directory ('{}')", lang.label, dir),
                ));
            }
        }

        if let Some(tok) = file_locale_tokens
            .iter()
            .find(|t| lang.long_tokens.contains(&t.as_str()))
        {
            return Some((
                lang.code,
                lang.label,
                format!("{} audio/media pack (matched '{}')", lang.label, tok),
            ));
        }

        if let Some(tok) =
            find_canonical_short_lang_token(&stem_tokens, lang.short_tokens, has_strict_dir_context)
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
    dir_parts: &[String],
    file_stem_raw: &str,
    ext: &str,
    size_bytes: u64,
    large_media_threshold_bytes: u64,
) -> Option<(TrimCategory, SafetyLevel, String)> {
    if !is_video_extension(ext) {
        return None;
    }

    let stem_tokens = split_camel_tokens(file_stem_raw);
    let mut path_tokens: Vec<String> = Vec::with_capacity(stem_tokens.len() + dir_parts.len() * 2);
    for d in dir_parts {
        path_tokens.extend(split_camel_tokens(d));
    }
    path_tokens.extend(stem_tokens.iter().cloned());

    for cue in BOOT_VIDEO_SAFE_CUES {
        if matches_cue_tokens(&stem_tokens, cue) {
            return Some((
                TrimCategory::BootVideos,
                SafetyLevel::Safe,
                format!("Bootup / splash logo video (matched '{}')", cue),
            ));
        }
    }

    // Standalone "warning" video (e.g. `warning.bk2`) is safe, while `storm_warning.bk2` is left untouched
    if stem_tokens.len() == 1 && stem_tokens[0] == "warning" {
        return Some((
            TrimCategory::BootVideos,
            SafetyLevel::Safe,
            "Bootup / splash logo video (matched 'warning')".into(),
        ));
    }

    for cue in OPTIONAL_VIDEO_SAFE_CUES {
        if matches_cue_tokens(&stem_tokens, cue) || matches_cue_tokens(&path_tokens, cue) {
            return Some((
                TrimCategory::OptionalVideos,
                SafetyLevel::Safe,
                format!("Optional bonus/promo video (matched '{}')", cue),
            ));
        }
    }

    for cue in OPTIONAL_VIDEO_CAUTION_CUES {
        if matches_cue_tokens(&stem_tokens, cue) {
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
        if matches_cue_tokens(&stem_tokens, cue) {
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

#[inline]
fn path_has_redist_dir(rel_path: &Path) -> bool {
    rel_path.parent().is_some_and(|p| {
        p.components().any(|c| {
            let s = c.as_os_str().to_string_lossy();
            REDIST_DIR_SET.contains(s.to_ascii_lowercase().as_str())
        })
    })
}

#[inline]
fn is_bloat_ext_fast(ext_lower: &str, size_bytes: u64) -> bool {
    matches!(ext_lower, "dmp" | "mdmp")
        || (ext_lower == "log" && size_bytes >= 5 * 1024 * 1024)
        || (ext_lower == "pdb" && size_bytes >= 10 * 1024 * 1024)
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
    ignore_rules: &CompiledIgnoreRules,
    large_threshold: u64,
    auto_select_caution: bool,
) -> Option<TrimCandidate> {
    if entry.size == 0 {
        return None;
    }

    let full_path = entry.full_path.as_path();
    let rel_path = full_path.strip_prefix(root).ok()?;

    let file_name_os = full_path.file_name()?.to_str().unwrap_or("");
    let ext_raw = full_path.extension().and_then(|s| s.to_str()).unwrap_or("");
    let ext = ext_raw.to_ascii_lowercase();
    let is_video = is_video_extension(&ext);
    let lang_eligible = LANG_EXT_SET.contains(ext.as_str());

    // Ultra-fast bail-out BEFORE heap allocations when no curated profile applies and file cannot match any heuristic
    if compiled_set.is_none()
        && !lang_eligible
        && !is_video
        && !is_bloat_ext_fast(&ext, entry.size)
        && !file_name_os.eq_ignore_ascii_case(".ds_store")
        && !file_name_os.eq_ignore_ascii_case("thumbs.db")
        && !path_has_redist_dir(rel_path)
    {
        return None;
    }

    let rel_normalized = rel_path.to_string_lossy().replace('\\', "/");
    if !ignore_rules.is_empty() && ignore_rules.matches(&rel_normalized) {
        return None;
    }

    let file_name = file_name_os.to_string();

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

    // Fast bail-out after curated check if file isn't eligible for any heuristic
    if !lang_eligible
        && !is_video
        && !is_bloat_ext_fast(&ext, entry.size)
        && !file_name.eq_ignore_ascii_case(".ds_store")
        && !file_name.eq_ignore_ascii_case("thumbs.db")
        && !path_has_redist_dir(rel_path)
    {
        return None;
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

    if !lang_eligible && !is_video {
        return None;
    }

    // Preserve original casing for CamelCase-aware tokenization
    let file_stem_raw = full_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("");

    // 3. Language assets
    if lang_eligible {
        if let Some((_code, label, reason)) =
            detect_language_for_file(&dir_parts, file_stem_raw, &ext, keep_set)
        {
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
            check_video_heuristics(&dir_parts, file_stem_raw, &ext, entry.size, large_threshold)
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
    let ignore_rules = CompiledIgnoreRules::from_patterns(&settings.ignore_patterns);
    let large_threshold = settings.large_media_threshold_mb.saturating_mul(1024 * 1024);
    let auto_select_caution = settings.auto_select_caution;

    let matched_profile = match_profile(
        game.steam_app_id.as_deref(),
        &game.name,
        &game.install_path,
        profiles,
    );
    let compiled_set = matched_profile.and_then(compile_profile_set);

    let quarantine_norm = settings
        .quarantine_dir
        .trim()
        .trim_end_matches(['\\', '/'])
        .to_lowercase();

    let mut total_game_bytes: u64 = 0;
    let mut total_files_scanned: usize = 0;
    let mut candidates: Vec<TrimCandidate> = Vec::new();

    // Stream entries in small bounded chunks (2,048 files) to keep peak RAM tiny (< 1 MB)
    // while pruning mod loaders (BepInEx/Vortex), VCS, and any nested Quarantine folder.
    const CHUNK_SIZE: usize = 2048;
    let mut chunk: Vec<FileEntry> = Vec::with_capacity(CHUNK_SIZE);

    let walker = WalkDir::new(root)
        .max_depth(24)
        .into_iter()
        .filter_entry(|entry| {
            if entry.depth() == 0 {
                return true;
            }
            if entry.file_type().is_dir() {
                let name_lower = entry.file_name().to_string_lossy().to_ascii_lowercase();
                if PROTECTED_DIR_SET.contains(name_lower.as_str()) {
                    return false;
                }
                if !quarantine_norm.is_empty() {
                    let p_norm = entry
                        .path()
                        .to_string_lossy()
                        .trim_end_matches(['\\', '/'])
                        .to_lowercase();
                    if p_norm == quarantine_norm {
                        return false;
                    }
                }
            }
            true
        });

    for e in walker.flatten() {
        if total_files_scanned >= 400_000 {
            break;
        }
        if !e.file_type().is_file() {
            continue;
        }
        if let Ok(meta) = e.metadata() {
            let size = meta.len();
            total_game_bytes = total_game_bytes.saturating_add(size);
            total_files_scanned += 1;
            chunk.push(FileEntry {
                full_path: e.into_path(),
                size,
            });
            if chunk.len() >= CHUNK_SIZE {
                candidates.par_extend(chunk.par_iter().filter_map(|entry| {
                    evaluate_entry(
                        entry,
                        root,
                        compiled_set.as_ref(),
                        &keep_set,
                        &ignore_rules,
                        large_threshold,
                        auto_select_caution,
                    )
                }));
                chunk.clear();
            }
        }
    }

    if !chunk.is_empty() {
        candidates.par_extend(chunk.par_iter().filter_map(|entry| {
            evaluate_entry(
                entry,
                root,
                compiled_set.as_ref(),
                &keep_set,
                &ignore_rules,
                large_threshold,
                auto_select_caution,
            )
        }));
    }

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

    #[test]
    fn avoids_short_token_and_substring_false_positives_while_catching_camelcase_and_globs() {
        let tmp =
            std::env::temp_dir().join(format!("asorive_precision_test_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(tmp.join("sound")).unwrap();
        fs::create_dir_all(tmp.join("audio")).unwrap();
        fs::create_dir_all(tmp.join("voice")).unwrap();
        fs::create_dir_all(tmp.join("movies")).unwrap();
        fs::create_dir_all(tmp.join("Localization/de")).unwrap();
        fs::create_dir_all(tmp.join("BepInEx/plugins/MyMod")).unwrap();

        // False-positive traps that MUST NOT be flagged
        fs::write(tmp.join("sound/ar_rifle_fire.ogg"), vec![1u8; 4096]).unwrap();
        fs::write(tmp.join("audio/pl_footstep.wem"), vec![1u8; 4096]).unwrap();
        fs::write(tmp.join("audio/cs_boss_01.bnk"), vec![1u8; 4096]).unwrap();
        fs::write(tmp.join("audio/br_zone_close.wav"), vec![1u8; 4096]).unwrap();
        fs::write(tmp.join("movies/do_it.mp4"), vec![1u8; 4096]).unwrap();
        fs::write(tmp.join("movies/dialogo_ch1.bk2"), vec![1u8; 4096]).unwrap();
        fs::write(tmp.join("movies/compromise_ending.mp4"), vec![1u8; 4096]).unwrap();
        fs::write(tmp.join("movies/grounded_story.mp4"), vec![1u8; 4096]).unwrap();
        fs::write(tmp.join("voice/vo_uk.bnk"), vec![1u8; 4096]).unwrap();
        fs::write(tmp.join("voice/voice_do_it.wav"), vec![1u8; 4096]).unwrap();
        // Installed BepInEx mod asset MUST be pruned and never flagged
        fs::write(
            tmp.join("BepInEx/plugins/MyMod/speech-french.ogg"),
            vec![1u8; 4096],
        )
        .unwrap();

        // Real bloat that MUST be caught (including CamelCase + strict locale dir)
        fs::write(tmp.join("voice/SpeechFrench.pak"), vec![2u8; 8192]).unwrap();
        fs::write(tmp.join("voice/LangESVoice.bnk"), vec![2u8; 8192]).unwrap();
        fs::write(tmp.join("Localization/de/dialog.pak"), vec![2u8; 8192]).unwrap();
        fs::write(tmp.join("movies/SonyLogo.bk2"), vec![2u8; 8192]).unwrap();
        fs::write(tmp.join("movies/MakingOf.mp4"), vec![2u8; 8192]).unwrap();

        let game = GameInfo {
            id: "test_generic".into(),
            name: "Grounded".into(),
            install_path: tmp.to_string_lossy().to_string(),
            source: GameSource::Custom,
            steam_app_id: None,
            size_bytes: 0,
            matched_profile: None,
            anti_cheat: None,
        };

        let mut settings = AppSettings::default();
        settings.keep_languages = vec!["en".into()];
        settings.quarantine_dir = tmp.join("quar").to_string_lossy().to_string();

        let res = scan_game(&game, &settings, &builtin_profiles()).unwrap();
        let names: HashSet<String> = res.candidates.iter().map(|c| c.file_name.clone()).collect();

        // Verify zero false positives
        for safe_file in [
            "ar_rifle_fire.ogg",
            "pl_footstep.wem",
            "cs_boss_01.bnk",
            "br_zone_close.wav",
            "do_it.mp4",
            "dialogo_ch1.bk2",
            "compromise_ending.mp4",
            "grounded_story.mp4",
            "vo_uk.bnk",
            "voice_do_it.wav",
            "speech-french.ogg",
        ] {
            assert!(
                !names.contains(safe_file),
                "Should NOT have flagged safe file: {safe_file}"
            );
        }

        // Verify real CamelCase & strict locale detections
        for bloat_file in [
            "SpeechFrench.pak",
            "LangESVoice.bnk",
            "dialog.pak",
            "SonyLogo.bk2",
            "MakingOf.mp4",
        ] {
            assert!(
                names.contains(bloat_file),
                "Should have detected bloat file: {bloat_file}"
            );
        }

        // Verify glob ignore pattern (`*.bk2`) skips SonyLogo.bk2
        settings.ignore_patterns = vec!["*.bk2".into()];
        let res_ign = scan_game(&game, &settings, &builtin_profiles()).unwrap();
        let names_ign: HashSet<String> = res_ign
            .candidates
            .iter()
            .map(|c| c.file_name.clone())
            .collect();
        assert!(!names_ign.contains("SonyLogo.bk2"));
        assert!(names_ign.contains("MakingOf.mp4"));

        let _ = fs::remove_dir_all(&tmp);
    }
}
