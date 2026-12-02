use crate::models::{
    GameInfo, InstalledModRecord, ModCommunityMapping, ModInstallResult, ModPlatformCounts,
    ModSearchPage, NexusUserStatus, RemoteModPackage,
};
use crate::settings::app_data_root;
use chrono::Utc;
use once_cell::sync::Lazy;
use serde::Deserialize;
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Cursor, Read};
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use uuid::Uuid;
use zip::ZipArchive;

const MAX_MOD_ARCHIVE_BYTES: u64 = 150 * 1024 * 1024; // 150 MB compressed download cap
const MAX_MOD_EXTRACTED_BYTES: u64 = 500 * 1024 * 1024; // 500 MB uncompressed safety cap
const MAX_MOD_ARCHIVE_FILES: usize = 4000;
const COMMUNITIES_CACHE_TTL: Duration = Duration::from_secs(1800); // 30 min
const GAME_LOOKUP_CACHE_TTL: Duration = Duration::from_secs(1800); // 30 min
const PAGE_CACHE_TTL: Duration = Duration::from_secs(300); // 5 min
const THUNDERSTORE_PAGE_SIZE: usize = 20;

static HTTP_AGENT: Lazy<ureq::Agent> = Lazy::new(|| {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(10))
        .timeout_read(Duration::from_secs(20))
        .user_agent("AsoRive/0.0.1 (+https://asorive.app)")
        .build()
});

#[derive(Debug, Clone)]
struct TsCommunityMeta {
    identifier: String,
    norm_name: String,
    total_package_count: u64,
}

#[derive(Debug, Clone)]
struct NexusGameMeta {
    domain_name: String,
    mod_count: u64,
}

static TS_COMMUNITIES_CACHE: Lazy<Mutex<Option<(Instant, Vec<TsCommunityMeta>)>>> =
    Lazy::new(|| Mutex::new(None));

static NEXUS_GAME_CACHE: Lazy<Mutex<HashMap<String, (Instant, Option<NexusGameMeta>)>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

static TS_PAGE_CACHE: Lazy<Mutex<HashMap<String, (Instant, ModSearchPage)>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

static NEXUS_PAGE_CACHE: Lazy<Mutex<HashMap<String, (Instant, ModSearchPage)>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

struct StoreGameEntry {
    steam_app_id: &'static str,
    title_keywords: &'static [&'static str],
    thunderstore: Option<&'static str>,
    nexus: Option<&'static str>,
    thunderstore_est: Option<u64>,
    nexus_est: Option<u64>,
}

const KNOWN_MOD_GAMES: &[StoreGameEntry] = &[
    StoreGameEntry {
        steam_app_id: "1966720",
        title_keywords: &["lethal company"],
        thunderstore: Some("lethal-company"),
        nexus: Some("lethalcompany"),
        thunderstore_est: Some(40000),
        nexus_est: Some(1200),
    },
    StoreGameEntry {
        steam_app_id: "632360",
        title_keywords: &["risk of rain 2"],
        thunderstore: Some("riskofrain2"),
        nexus: Some("riskofrain2"),
        thunderstore_est: Some(4800),
        nexus_est: Some(150),
    },
    StoreGameEntry {
        steam_app_id: "892970",
        title_keywords: &["valheim"],
        thunderstore: Some("valheim"),
        nexus: Some("valheim"),
        thunderstore_est: Some(5000),
        nexus_est: Some(3100),
    },
    StoreGameEntry {
        steam_app_id: "2881650",
        title_keywords: &["content warning"],
        thunderstore: Some("content-warning"),
        nexus: Some("contentwarning"),
        thunderstore_est: Some(700),
        nexus_est: Some(80),
    },
    StoreGameEntry {
        steam_app_id: "1623730",
        title_keywords: &["palworld"],
        thunderstore: Some("palworld"),
        nexus: Some("palworld"),
        thunderstore_est: Some(650),
        nexus_est: Some(2500),
    },
    StoreGameEntry {
        steam_app_id: "2379780",
        title_keywords: &["balatro"],
        thunderstore: Some("balatro"),
        nexus: Some("balatro"),
        thunderstore_est: Some(450),
        nexus_est: Some(300),
    },
    StoreGameEntry {
        steam_app_id: "264710",
        title_keywords: &["subnautica"],
        thunderstore: Some("subnautica"),
        nexus: Some("subnautica"),
        thunderstore_est: Some(180),
        nexus_est: Some(1700),
    },
    StoreGameEntry {
        steam_app_id: "848450",
        title_keywords: &["subnautica below zero", "below zero"],
        thunderstore: Some("subnautica-below-zero"),
        nexus: Some("subnauticabelowzero"),
        thunderstore_est: Some(80),
        nexus_est: Some(520),
    },
    StoreGameEntry {
        steam_app_id: "1326470",
        title_keywords: &["sons of the forest"],
        thunderstore: Some("sons-of-the-forest"),
        nexus: Some("sonsoftheforest"),
        thunderstore_est: Some(350),
        nexus_est: Some(240),
    },
    StoreGameEntry {
        steam_app_id: "1313140",
        title_keywords: &["cult of the lamb"],
        thunderstore: Some("cult-of-the-lamb"),
        nexus: Some("cultofthelamb"),
        thunderstore_est: Some(300),
        nexus_est: Some(120),
    },
    StoreGameEntry {
        steam_app_id: "945360",
        title_keywords: &["among us"],
        thunderstore: Some("among-us"),
        nexus: Some("amongus"),
        thunderstore_est: Some(280),
        nexus_est: Some(90),
    },
    StoreGameEntry {
        steam_app_id: "1229490",
        title_keywords: &["ultrakill"],
        thunderstore: Some("ultrakill"),
        nexus: Some("ultrakill"),
        thunderstore_est: Some(450),
        nexus_est: Some(120),
    },
    StoreGameEntry {
        steam_app_id: "1092790",
        title_keywords: &["inscryption"],
        thunderstore: Some("inscryption"),
        nexus: Some("inscryption"),
        thunderstore_est: Some(600),
        nexus_est: Some(120),
    },
    StoreGameEntry {
        steam_app_id: "553850",
        title_keywords: &["helldivers 2"],
        thunderstore: Some("helldivers2"),
        nexus: Some("helldivers2"),
        thunderstore_est: Some(120),
        nexus_est: Some(1500),
    },
    StoreGameEntry {
        steam_app_id: "1062090",
        title_keywords: &["timberborn"],
        thunderstore: Some("timberborn"),
        nexus: Some("timberborn"),
        thunderstore_est: Some(420),
        nexus_est: Some(80),
    },
    StoreGameEntry {
        steam_app_id: "1592190",
        title_keywords: &["bonelab"],
        thunderstore: Some("bonelab"),
        nexus: Some("bonelab"),
        thunderstore_est: Some(1200),
        nexus_est: Some(400),
    },
    StoreGameEntry {
        steam_app_id: "823500",
        title_keywords: &["boneworks"],
        thunderstore: Some("boneworks"),
        nexus: Some("boneworks"),
        thunderstore_est: Some(700),
        nexus_est: Some(250),
    },
    StoreGameEntry {
        steam_app_id: "493520",
        title_keywords: &["gtfo"],
        thunderstore: Some("gtfo"),
        nexus: Some("gtfo"),
        thunderstore_est: Some(550),
        nexus_est: Some(20),
    },
    StoreGameEntry {
        steam_app_id: "1557740",
        title_keywords: &["rounds"],
        thunderstore: Some("rounds"),
        nexus: Some("rounds"),
        thunderstore_est: Some(950),
        nexus_est: Some(10),
    },
    StoreGameEntry {
        steam_app_id: "1366540",
        title_keywords: &["dyson sphere program"],
        thunderstore: Some("dyson-sphere-program"),
        nexus: Some("dysonsphereprogram"),
        thunderstore_est: Some(850),
        nexus_est: Some(150),
    },
    StoreGameEntry {
        steam_app_id: "367520",
        title_keywords: &["hollow knight"],
        thunderstore: Some("hollow-knight"),
        nexus: Some("hollowknight"),
        thunderstore_est: Some(110),
        nexus_est: Some(150),
    },
    StoreGameEntry {
        steam_app_id: "3241660",
        title_keywords: &["r.e.p.o", "repo"],
        thunderstore: Some("repo"),
        nexus: Some("repo"),
        thunderstore_est: Some(1800),
        nexus_est: Some(180),
    },
    StoreGameEntry {
        steam_app_id: "3527290",
        title_keywords: &["peak"],
        thunderstore: Some("peak"),
        nexus: Some("peak"),
        thunderstore_est: Some(400),
        nexus_est: Some(50),
    },
    StoreGameEntry {
        steam_app_id: "3164500",
        title_keywords: &["schedule i", "schedule 1"],
        thunderstore: Some("schedule-i"),
        nexus: Some("schedule1"),
        thunderstore_est: Some(550),
        nexus_est: Some(250),
    },
    StoreGameEntry {
        steam_app_id: "646570",
        title_keywords: &["slay the spire"],
        thunderstore: Some("slay-the-spire"),
        nexus: Some("slaythespire"),
        thunderstore_est: Some(120),
        nexus_est: Some(260),
    },
    StoreGameEntry {
        steam_app_id: "1942280",
        title_keywords: &["brotato"],
        thunderstore: Some("brotato"),
        nexus: Some("brotato"),
        thunderstore_est: Some(240),
        nexus_est: Some(160),
    },
    StoreGameEntry {
        steam_app_id: "489830",
        title_keywords: &["skyrim special edition", "skyrim"],
        thunderstore: None,
        nexus: Some("skyrimspecialedition"),
        thunderstore_est: None,
        nexus_est: Some(105000),
    },
    StoreGameEntry {
        steam_app_id: "377160",
        title_keywords: &["fallout 4"],
        thunderstore: None,
        nexus: Some("fallout4"),
        thunderstore_est: None,
        nexus_est: Some(62000),
    },
    StoreGameEntry {
        steam_app_id: "22380",
        title_keywords: &["fallout new vegas", "new vegas"],
        thunderstore: None,
        nexus: Some("newvegas"),
        thunderstore_est: None,
        nexus_est: Some(36000),
    },
    StoreGameEntry {
        steam_app_id: "1091500",
        title_keywords: &["cyberpunk 2077"],
        thunderstore: None,
        nexus: Some("cyberpunk2077"),
        thunderstore_est: None,
        nexus_est: Some(28000),
    },
    StoreGameEntry {
        steam_app_id: "1245620",
        title_keywords: &["elden ring"],
        thunderstore: None,
        nexus: Some("eldenring"),
        thunderstore_est: None,
        nexus_est: Some(4800),
    },
    StoreGameEntry {
        steam_app_id: "1086940",
        title_keywords: &["baldur's gate 3", "baldurs gate 3"],
        thunderstore: None,
        nexus: Some("baldursgate3"),
        thunderstore_est: None,
        nexus_est: Some(15500),
    },
    StoreGameEntry {
        steam_app_id: "413150",
        title_keywords: &["stardew valley"],
        thunderstore: None,
        nexus: Some("stardewvalley"),
        thunderstore_est: None,
        nexus_est: Some(35900),
    },
    StoreGameEntry {
        steam_app_id: "292030",
        title_keywords: &["witcher 3"],
        thunderstore: None,
        nexus: Some("witcher3"),
        thunderstore_est: None,
        nexus_est: Some(7800),
    },
    StoreGameEntry {
        steam_app_id: "1716740",
        title_keywords: &["starfield"],
        thunderstore: None,
        nexus: Some("starfield"),
        thunderstore_est: None,
        nexus_est: Some(9800),
    },
    StoreGameEntry {
        steam_app_id: "582010",
        title_keywords: &["monster hunter world", "monster hunter: world"],
        thunderstore: None,
        nexus: Some("monsterhunterworld"),
        thunderstore_est: None,
        nexus_est: Some(7900),
    },
    StoreGameEntry {
        steam_app_id: "2246340",
        title_keywords: &["monster hunter wilds"],
        thunderstore: None,
        nexus: Some("monsterhunterwilds"),
        thunderstore_est: None,
        nexus_est: Some(1800),
    },
    StoreGameEntry {
        steam_app_id: "1174180",
        title_keywords: &["red dead redemption 2"],
        thunderstore: None,
        nexus: Some("reddeadredemption2"),
        thunderstore_est: None,
        nexus_est: Some(3600),
    },
    StoreGameEntry {
        steam_app_id: "990080",
        title_keywords: &["hogwarts legacy"],
        thunderstore: None,
        nexus: Some("hogwartslegacy"),
        thunderstore_est: None,
        nexus_est: Some(2100),
    },
    StoreGameEntry {
        steam_app_id: "271590",
        title_keywords: &["grand theft auto v", "gta v", "gta 5"],
        thunderstore: None,
        nexus: Some("gta5"),
        thunderstore_est: None,
        nexus_est: Some(2900),
    },
    StoreGameEntry {
        steam_app_id: "2050650",
        title_keywords: &["resident evil 4"],
        thunderstore: None,
        nexus: Some("residentevil42023"),
        thunderstore_est: None,
        nexus_est: Some(3200),
    },
    StoreGameEntry {
        steam_app_id: "275850",
        title_keywords: &["no man's sky", "no mans sky"],
        thunderstore: None,
        nexus: Some("nomanssky"),
        thunderstore_est: None,
        nexus_est: Some(3400),
    },
    StoreGameEntry {
        steam_app_id: "629730",
        title_keywords: &["blade & sorcery", "blade and sorcery"],
        thunderstore: None,
        nexus: Some("bladeandsorcery"),
        thunderstore_est: None,
        nexus_est: Some(5500),
    },
    StoreGameEntry {
        steam_app_id: "261550",
        title_keywords: &["bannerlord"],
        thunderstore: None,
        nexus: Some("mountandblade2bannerlord"),
        thunderstore_est: None,
        nexus_est: Some(6800),
    },
    StoreGameEntry {
        steam_app_id: "105600",
        title_keywords: &["terraria"],
        thunderstore: None,
        nexus: Some("terraria"),
        thunderstore_est: None,
        nexus_est: Some(1200),
    },
    StoreGameEntry {
        steam_app_id: "294100",
        title_keywords: &["rimworld"],
        thunderstore: None,
        nexus: Some("rimworld"),
        thunderstore_est: None,
        nexus_est: Some(1100),
    },
    StoreGameEntry {
        steam_app_id: "427520",
        title_keywords: &["factorio"],
        thunderstore: None,
        nexus: Some("factorio"),
        thunderstore_est: None,
        nexus_est: Some(650),
    },
    StoreGameEntry {
        steam_app_id: "346110",
        title_keywords: &["ark survival evolved", "ark: survival evolved"],
        thunderstore: None,
        nexus: Some("arksurvivalevolved"),
        thunderstore_est: None,
        nexus_est: Some(700),
    },
    StoreGameEntry {
        steam_app_id: "",
        title_keywords: &["minecraft"],
        thunderstore: None,
        nexus: Some("minecraft"),
        thunderstore_est: None,
        nexus_est: Some(2500),
    },
];

fn mods_index_path() -> PathBuf {
    app_data_root().join("mods_index.json")
}

fn disabled_mods_dir(game_id: &str, mod_id: &str) -> PathBuf {
    app_data_root()
        .join("DisabledMods")
        .join(sanitize_slug(game_id))
        .join(sanitize_slug(mod_id))
}

fn sanitize_slug(input: &str) -> String {
    let cleaned: String = input
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches('_');
    if trimmed.is_empty() {
        "mod".to_string()
    } else {
        trimmed.chars().take(64).collect()
    }
}

fn sanitize_api_slug(slug: &str) -> Option<String> {
    let s = slug.trim().to_ascii_lowercase();
    if s.is_empty() || s.len() > 80 {
        return None;
    }
    if s.bytes()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_')
    {
        Some(s)
    } else {
        None
    }
}

fn roman_token_to_arabic(tok: &str) -> Option<&'static str> {
    match tok {
        "ii" => Some("2"),
        "iii" => Some("3"),
        "iv" => Some("4"),
        "v" => Some("5"),
        "vi" => Some("6"),
        "vii" => Some("7"),
        "viii" => Some("8"),
        "ix" => Some("9"),
        "x" => Some("10"),
        "xi" => Some("11"),
        "xii" => Some("12"),
        "xiii" => Some("13"),
        "xiv" => Some("14"),
        "xv" => Some("15"),
        "xvi" => Some("16"),
        _ => None,
    }
}

fn arabic_token_to_roman(tok: &str) -> Option<&'static str> {
    match tok {
        "2" => Some("II"),
        "3" => Some("III"),
        "4" => Some("IV"),
        "5" => Some("V"),
        "6" => Some("VI"),
        "7" => Some("VII"),
        "8" => Some("VIII"),
        "9" => Some("IX"),
        "10" => Some("X"),
        _ => None,
    }
}

pub fn normalize_title_for_matching(input: &str) -> String {
    let cleaned = input
        .replace(['™', '®', '©'], "")
        .replace('&', " and ")
        .to_ascii_lowercase();
    let mut raw = String::with_capacity(cleaned.len());
    let mut prev_space = true;
    for ch in cleaned.chars() {
        if ch.is_ascii_alphanumeric() {
            raw.push(ch);
            prev_space = false;
        } else if !prev_space {
            raw.push(' ');
            prev_space = true;
        }
    }
    raw.split_whitespace()
        .map(|w| roman_token_to_arabic(w).unwrap_or(w))
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn build_title_search_candidates(raw_name: &str) -> Vec<String> {
    let base = raw_name
        .replace(['™', '®', '©'], "")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let mut candidates = Vec::new();
    let mut push_unique = |s: String| {
        let trimmed = s.trim().to_string();
        if trimmed.len() >= 2
            && !candidates
                .iter()
                .any(|existing: &String| existing.eq_ignore_ascii_case(&trimmed))
        {
            candidates.push(trimmed);
        }
    };

    let push_with_numeral_variants = |s: &str, out: &mut dyn FnMut(String)| {
        out(s.to_string());
        let words: Vec<&str> = s.split_whitespace().collect();
        let mut has_roman = false;
        let to_arabic: Vec<String> = words
            .iter()
            .map(|w| {
                let low = w.to_ascii_lowercase();
                if let Some(a) = roman_token_to_arabic(&low) {
                    has_roman = true;
                    a.to_string()
                } else {
                    (*w).to_string()
                }
            })
            .collect();
        if has_roman {
            out(to_arabic.join(" "));
        }
        let mut has_arabic = false;
        let to_roman: Vec<String> = words
            .iter()
            .map(|w| {
                if let Some(r) = arabic_token_to_roman(w) {
                    has_arabic = true;
                    r.to_string()
                } else {
                    (*w).to_string()
                }
            })
            .collect();
        if has_arabic {
            out(to_roman.join(" "));
        }
    };

    push_with_numeral_variants(&base, &mut push_unique);

    // Strip common storefront edition suffixes (Enhanced, Legacy, Remastered, Definitive Edition, etc.)
    let suffixes = [
        " definitive edition",
        " special edition",
        " anniversary edition",
        " enhanced edition",
        " game of the year edition",
        " complete edition",
        " ultimate edition",
        " deluxe edition",
        " director's cut",
        " directors cut",
        " remastered",
        " enhanced",
        " legacy",
        " goty",
        " hd",
    ];
    let low = base.to_ascii_lowercase();
    for suf in suffixes {
        if low.ends_with(suf) {
            let stripped = base[..base.len() - suf.len()].trim_end_matches([' ', ':', '-', '–']);
            push_with_numeral_variants(stripped, &mut push_unique);
        }
    }

    // If title has subtitle after ':', also try main title and subtitle
    if let Some((before, after)) = base.split_once(':') {
        let b = before.trim();
        let a = after.trim();
        if b.len() >= 3 {
            push_with_numeral_variants(b, &mut push_unique);
        }
        if a.len() >= 4 {
            push_with_numeral_variants(a, &mut push_unique);
        }
    }

    candidates
}

fn percent_encode_query(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for &b in input.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            b' ' => out.push_str("%20"),
            _ => {
                out.push_str(&format!("%{:02X}", b));
            }
        }
    }
    out
}

pub fn extract_version_from_ts_icon(icon_url: &str) -> String {
    // e.g. https://ccdn.thunderstore.io/live/repository/icons/notnotnotswipez-MoreCompany-1.14.0.png
    let fname = icon_url.rsplit('/').next().unwrap_or("");
    let stem = fname
        .strip_suffix(".png")
        .or_else(|| fname.strip_suffix(".jpg"))
        .or_else(|| fname.strip_suffix(".webp"))
        .unwrap_or(fname);
    if let Some((_, ver)) = stem.rsplit_once('-') {
        let v = ver.trim();
        if !v.is_empty()
            && v.contains('.')
            && v.bytes()
                .all(|b| b.is_ascii_digit() || b == b'.' || b == b'-' || b.is_ascii_alphabetic())
        {
            return v.to_string();
        }
    }
    "latest".to_string()
}

pub fn is_allowed_mod_store_url(url: &str) -> bool {
    let trimmed = url.trim();
    let rest = match trimmed.strip_prefix("https://") {
        Some(r) => r,
        None => return false,
    };
    let host = rest
        .split('/')
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    matches!(
        host.as_str(),
        "thunderstore.io"
            | "www.thunderstore.io"
            | "gcdn.thunderstore.io"
            | "cdn.thunderstore.io"
            | "ccdn.thunderstore.io"
            | "nexusmods.com"
            | "www.nexusmods.com"
            | "next.nexusmods.com"
            | "api.nexusmods.com"
    )
}

pub fn is_allowed_thunderstore_download_url(url: &str) -> bool {
    let trimmed = url.trim();
    let rest = match trimmed.strip_prefix("https://") {
        Some(r) => r,
        None => return false,
    };
    let host = rest
        .split('/')
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    matches!(
        host.as_str(),
        "thunderstore.io"
            | "www.thunderstore.io"
            | "gcdn.thunderstore.io"
            | "cdn.thunderstore.io"
            | "ccdn.thunderstore.io"
    )
}

fn detect_mod_loader_and_dir(game_root: &Path) -> (Option<String>, PathBuf) {
    let bepinex = game_root.join("BepInEx");
    if bepinex.is_dir() {
        return (Some("BepInEx".into()), bepinex.join("plugins"));
    }
    let melon = game_root.join("MelonLoader");
    if melon.is_dir() {
        return (Some("MelonLoader".into()), game_root.join("Mods"));
    }
    let redmod = game_root.join("red4ext");
    let archive_pc = game_root.join("archive").join("pc").join("mod");
    if redmod.is_dir() || archive_pc.is_dir() {
        return (Some("REDmod / Archive".into()), game_root.join("mods"));
    }
    let mods_cap = game_root.join("Mods");
    if mods_cap.is_dir() {
        return (Some("Mods Folder".into()), mods_cap);
    }
    let mods_low = game_root.join("mods");
    if mods_low.is_dir() {
        return (Some("Mods Folder".into()), mods_low);
    }
    let data_dir = game_root.join("Data");
    if data_dir.is_dir()
        && (game_root.join("SkyrimSE.exe").exists() || game_root.join("Fallout4.exe").exists())
    {
        return (Some("Bethesda Data".into()), data_dir);
    }
    (None, game_root.join("Mods"))
}

pub fn pick_preferred_platform(
    ts_count: Option<u64>,
    nx_count: Option<u64>,
    has_ts: bool,
    has_nx: bool,
) -> String {
    match (ts_count, nx_count) {
        (Some(ts), Some(nx)) => {
            if ts > nx {
                "thunderstore".into()
            } else {
                "nexus".into()
            }
        }
        (Some(ts), None) if ts > 0 => "thunderstore".into(),
        (None, Some(nx)) if nx > 0 => "nexus".into(),
        _ => {
            if has_ts && !has_nx {
                "thunderstore".into()
            } else if has_nx {
                "nexus".into()
            } else {
                "thunderstore".into()
            }
        }
    }
}

pub fn resolve_game_mod_mapping(game: &GameInfo) -> ModCommunityMapping {
    let name_low = game.name.to_ascii_lowercase();
    let mut matched: Option<&StoreGameEntry> = None;

    if let Some(app_id) = game.steam_app_id.as_deref() {
        matched = KNOWN_MOD_GAMES
            .iter()
            .find(|e| !e.steam_app_id.is_empty() && e.steam_app_id == app_id);
    }
    if matched.is_none() {
        matched = KNOWN_MOD_GAMES.iter().find(|e| {
            e.title_keywords
                .iter()
                .any(|kw| name_low.contains(kw))
        });
    }

    let thunderstore_community = matched.and_then(|m| m.thunderstore).map(String::from);
    let thunderstore_url = thunderstore_community
        .as_ref()
        .map(|slug| format!("https://thunderstore.io/c/{slug}/"));

    let nexus_domain = matched.and_then(|m| m.nexus).map(String::from);
    let nexus_url = match &nexus_domain {
        Some(dom) => format!("https://www.nexusmods.com/{dom}"),
        None => "https://www.nexusmods.com/games".to_string(),
    };

    let thunderstore_mod_count = matched.and_then(|m| m.thunderstore_est);
    let nexus_mod_count = matched.and_then(|m| m.nexus_est);
    let preferred_platform = pick_preferred_platform(
        thunderstore_mod_count,
        nexus_mod_count,
        thunderstore_community.is_some(),
        nexus_domain.is_some(),
    );

    let root = Path::new(&game.install_path);
    let (mod_loader_detected, mods_folder) = detect_mod_loader_and_dir(root);

    ModCommunityMapping {
        game_id: game.id.clone(),
        thunderstore_community,
        thunderstore_url,
        nexus_domain,
        nexus_url,
        preferred_platform,
        thunderstore_mod_count,
        nexus_mod_count,
        mod_loader_detected,
        mods_folder_path: mods_folder.to_string_lossy().to_string(),
    }
}

// =========================================================================
// THUNDERSTORE CYBERSTORM API (ALL 389 COMMUNITIES + 14KB PAGINATED LISTINGS)
// =========================================================================

#[derive(Debug, Deserialize)]
struct TsCommunitiesResponse {
    #[serde(default)]
    results: Vec<TsCommunityRaw>,
}

#[derive(Debug, Deserialize)]
struct TsCommunityRaw {
    #[serde(default)]
    identifier: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    total_package_count: u64,
}

fn load_thunderstore_communities() -> Vec<TsCommunityMeta> {
    {
        let cache = TS_COMMUNITIES_CACHE
            .lock()
            .unwrap_or_else(|p| p.into_inner());
        if let Some((at, list)) = cache.as_ref() {
            if at.elapsed() < COMMUNITIES_CACHE_TTL && !list.is_empty() {
                return list.clone();
            }
        }
    }

    let Ok(resp) = HTTP_AGENT
        .get("https://thunderstore.io/api/cyberstorm/community/")
        .set("Accept", "application/json")
        .call()
    else {
        return Vec::new();
    };

    let Ok(parsed) = serde_json::from_reader::<_, TsCommunitiesResponse>(resp.into_reader()) else {
        return Vec::new();
    };

    let list: Vec<TsCommunityMeta> = parsed
        .results
        .into_iter()
        .filter(|c| !c.identifier.is_empty())
        .map(|c| {
            let norm_name = normalize_title_for_matching(&c.name);
            TsCommunityMeta {
                identifier: c.identifier,
                norm_name,
                total_package_count: c.total_package_count,
            }
        })
        .collect();

    if !list.is_empty() {
        let mut cache = TS_COMMUNITIES_CACHE
            .lock()
            .unwrap_or_else(|p| p.into_inner());
        *cache = Some((Instant::now(), list.clone()));
    }
    list
}

fn score_title_match(target_norm: &str, candidate_norm: &str, mod_count: u64) -> Option<i64> {
    if target_norm.is_empty() || candidate_norm.is_empty() {
        return None;
    }
    if target_norm == candidate_norm {
        return Some(10_000_000 + (mod_count.min(500_000) as i64));
    }
    let target_compact: String = target_norm.chars().filter(|c| !c.is_whitespace()).collect();
    let cand_compact: String = candidate_norm.chars().filter(|c| !c.is_whitespace()).collect();
    if target_compact == cand_compact {
        return Some(9_000_000 + (mod_count.min(500_000) as i64));
    }

    // Word-level overlap check to avoid false matches (e.g. "Peak" vs "Twin Peaks")
    let t_words: Vec<&str> = target_norm.split_whitespace().collect();
    let c_words: Vec<&str> = candidate_norm.split_whitespace().collect();
    if t_words.is_empty() || c_words.is_empty() {
        return None;
    }

    // One contains all words of the other in sequence
    let t_padded = format!(" {target_norm} ");
    let c_padded = format!(" {candidate_norm} ");
    if t_padded.contains(&c_padded) && candidate_norm.len() >= 4 {
        let len_diff = (target_norm.len() as i64 - candidate_norm.len() as i64).abs();
        return Some(5_000_000 - len_diff * 1000 + (mod_count.min(500_000) as i64));
    }
    if c_padded.contains(&t_padded) && target_norm.len() >= 4 {
        let len_diff = (candidate_norm.len() as i64 - target_norm.len() as i64).abs();
        return Some(4_500_000 - len_diff * 1000 + (mod_count.min(500_000) as i64));
    }

    None
}

fn find_thunderstore_community_for_game(
    game_name: &str,
    known_slug: Option<&str>,
) -> Option<TsCommunityMeta> {
    let communities = load_thunderstore_communities();
    if communities.is_empty() {
        return None;
    }

    if let Some(slug) = known_slug {
        if let Some(hit) = communities
            .iter()
            .find(|c| c.identifier.eq_ignore_ascii_case(slug))
        {
            return Some(hit.clone());
        }
    }

    let search_titles = build_title_search_candidates(game_name);
    let mut best: Option<(i64, &TsCommunityMeta)> = None;

    for title in &search_titles {
        let t_norm = normalize_title_for_matching(title);
        for comm in &communities {
            let id_norm = normalize_title_for_matching(&comm.identifier);
            let s1 = score_title_match(&t_norm, &comm.norm_name, comm.total_package_count);
            let s2 = score_title_match(&t_norm, &id_norm, comm.total_package_count);
            let best_s = match (s1, s2) {
                (Some(a), Some(b)) => Some(a.max(b)),
                (a, b) => a.or(b),
            };
            if let Some(score) = best_s {
                if best.map(|(bs, _)| score > bs).unwrap_or(true) {
                    best = Some((score, comm));
                }
            }
        }
    }

    best.map(|(_, c)| c.clone())
}

#[derive(Debug, Deserialize)]
struct TsListingResponse {
    #[serde(default)]
    count: usize,
    #[serde(default)]
    next: Option<String>,
    #[serde(default)]
    results: Vec<TsListingItemRaw>,
}

#[derive(Debug, Deserialize)]
struct TsListingCategoryRaw {
    #[serde(default)]
    name: String,
}

#[derive(Debug, Deserialize)]
struct TsListingItemRaw {
    #[serde(default)]
    name: String,
    #[serde(default)]
    namespace: String,
    #[serde(default)]
    community_identifier: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    icon_url: Option<String>,
    #[serde(default)]
    download_count: u64,
    #[serde(default)]
    rating_count: u64,
    #[serde(default)]
    last_updated: Option<String>,
    #[serde(default)]
    categories: Vec<TsListingCategoryRaw>,
}

pub fn search_thunderstore_mods(
    community: &str,
    query: &str,
    offset: usize,
    _limit: usize,
) -> Result<ModSearchPage, String> {
    let slug = sanitize_api_slug(community).ok_or_else(|| {
        "Enter a valid Thunderstore community slug (e.g. lethal-company, valheim, riskofrain2)."
            .to_string()
    })?;

    let page_num = (offset / THUNDERSTORE_PAGE_SIZE) + 1;
    let q_trim = query.trim();
    let cache_key = format!("{slug}|{}|{page_num}", q_trim.to_ascii_lowercase());

    {
        let mut cache = TS_PAGE_CACHE.lock().unwrap_or_else(|p| p.into_inner());
        if let Some((at, page)) = cache.get(&cache_key) {
            if at.elapsed() < PAGE_CACHE_TTL {
                return Ok(page.clone());
            }
            cache.remove(&cache_key);
        }
    }

    let mut url = format!(
        "https://thunderstore.io/api/cyberstorm/listing/{slug}/?deprecated=False&nsfw=False&ordering=most-downloaded&page={page_num}"
    );
    if !q_trim.is_empty() {
        url.push_str("&q=");
        url.push_str(&percent_encode_query(q_trim));
    }

    let resp = HTTP_AGENT
        .get(&url)
        .set("Accept", "application/json")
        .call()
        .map_err(|e| format!("Thunderstore could not load '{slug}': {e}"))?;

    let raw: TsListingResponse = serde_json::from_reader(resp.into_reader())
        .map_err(|e| format!("Failed parsing Thunderstore listing: {e}"))?;

    let items: Vec<RemoteModPackage> = raw
        .results
        .into_iter()
        .filter(|p| !p.name.is_empty() && !p.namespace.is_empty())
        .map(|p| {
            let comm_id = if p.community_identifier.is_empty() {
                slug.clone()
            } else {
                p.community_identifier
            };
            let icon = p.icon_url.filter(|u| u.starts_with("https://"));
            let version = icon
                .as_deref()
                .map(extract_version_from_ts_icon)
                .unwrap_or_else(|| "latest".to_string());
            let detail_url = format!(
                "https://thunderstore.io/api/experimental/package/{}/{}/",
                p.namespace, p.name
            );
            let website_url = format!(
                "https://thunderstore.io/c/{comm_id}/p/{}/{}/",
                p.namespace, p.name
            );
            RemoteModPackage {
                id: format!("ts:{}/{}", p.namespace, p.name),
                source: "thunderstore".into(),
                name: p.name.replace('_', " "),
                author: p.namespace,
                version,
                summary: p.description,
                icon_url: icon,
                downloads: p.download_count,
                endorsements: p.rating_count,
                website_url,
                download_url: Some(detail_url),
                dependencies: Vec::new(),
                categories: p.categories.into_iter().map(|c| c.name).collect(),
                updated_at: p.last_updated,
            }
        })
        .collect();

    let has_more = raw.next.is_some() && !items.is_empty();
    let page = ModSearchPage {
        total: raw.count,
        has_more,
        items,
    };

    {
        let mut cache = TS_PAGE_CACHE.lock().unwrap_or_else(|p| p.into_inner());
        cache.insert(cache_key, (Instant::now(), page.clone()));
    }

    Ok(page)
}

#[derive(Debug, Deserialize)]
struct TsPackageDetailResponse {
    #[serde(default)]
    latest: Option<TsPackageLatestRaw>,
}

#[derive(Debug, Deserialize)]
struct TsPackageLatestRaw {
    #[serde(default)]
    version_number: String,
    #[serde(default)]
    download_url: String,
}

// =========================================================================
// NEXUS MODS PUBLIC GRAPHQL v2 API (ZERO API KEY NEEDED FOR ALL 3,000+ GAMES!)
// =========================================================================

#[derive(Debug, Deserialize)]
struct NexusGqlGameNode {
    #[serde(rename = "domainName", default)]
    domain_name: String,
    #[serde(default)]
    name: String,
    #[serde(rename = "modCount", default)]
    mod_count: u64,
}

#[derive(Debug, Deserialize)]
struct NexusGqlGameByDomainData {
    game: Option<NexusGqlGameNode>,
}

#[derive(Debug, Deserialize)]
struct NexusGqlGameByDomainResp {
    data: Option<NexusGqlGameByDomainData>,
}

#[derive(Debug, Deserialize)]
struct NexusGqlGamesNodes {
    #[serde(default)]
    nodes: Vec<NexusGqlGameNode>,
}

#[derive(Debug, Deserialize)]
struct NexusGqlGamesData {
    games: Option<NexusGqlGamesNodes>,
}

#[derive(Debug, Deserialize)]
struct NexusGqlGamesResp {
    data: Option<NexusGqlGamesData>,
}

fn nexus_graphql_post<T: for<'de> Deserialize<'de>>(
    body: &serde_json::Value,
    api_key: &str,
) -> Result<T, String> {
    let mut req = HTTP_AGENT
        .post("https://api.nexusmods.com/v2/graphql")
        .set("Content-Type", "application/json")
        .set("Accept", "application/json");
    let trimmed = api_key.trim();
    if !trimmed.is_empty() {
        req = req.set("apikey", trimmed);
    }
    let payload = serde_json::to_string(body)
        .map_err(|e| format!("Failed serializing GraphQL body: {e}"))?;
    let resp = req
        .send_string(&payload)
        .map_err(|e| format!("Nexus Mods request failed: {e}"))?;
    serde_json::from_reader(resp.into_reader())
        .map_err(|e| format!("Failed parsing Nexus Mods response: {e}"))
}

fn fetch_nexus_game_by_domain(domain: &str, api_key: &str) -> Option<NexusGameMeta> {
    let dom = sanitize_api_slug(domain)?;
    let key = format!("dom:{dom}");
    {
        let mut cache = NEXUS_GAME_CACHE.lock().unwrap_or_else(|p| p.into_inner());
        if let Some((at, val)) = cache.get(&key) {
            if at.elapsed() < GAME_LOOKUP_CACHE_TTL {
                return val.clone();
            }
            cache.remove(&key);
        }
    }

    let body = serde_json::json!({
        "query": "query ($dom: String!) { game(domainName: $dom) { domainName name modCount } }",
        "variables": { "dom": dom }
    });
    let parsed: NexusGqlGameByDomainResp = nexus_graphql_post(&body, api_key).ok()?;
    let meta = parsed.data.and_then(|d| d.game).map(|g| NexusGameMeta {
        domain_name: g.domain_name,
        mod_count: g.mod_count,
    });

    {
        let mut cache = NEXUS_GAME_CACHE.lock().unwrap_or_else(|p| p.into_inner());
        cache.insert(key, (Instant::now(), meta.clone()));
    }
    meta
}

fn find_nexus_game_for_title(
    game_name: &str,
    known_domain: Option<&str>,
    api_key: &str,
) -> Option<NexusGameMeta> {
    if let Some(dom) = known_domain {
        if let Some(meta) = fetch_nexus_game_by_domain(dom, api_key) {
            return Some(meta);
        }
    }

    let norm_key = format!("title:{}", normalize_title_for_matching(game_name));
    {
        let mut cache = NEXUS_GAME_CACHE.lock().unwrap_or_else(|p| p.into_inner());
        if let Some((at, val)) = cache.get(&norm_key) {
            if at.elapsed() < GAME_LOOKUP_CACHE_TTL {
                return val.clone();
            }
            cache.remove(&norm_key);
        }
    }

    let candidates = build_title_search_candidates(game_name);
    let mut best: Option<(i64, NexusGameMeta)> = None;

    for cand in &candidates {
        let body = serde_json::json!({
            "query": "query ($name: String!) { games(filter: { name: [{ value: $name, op: WILDCARD }] }, count: 12) { nodes { domainName name modCount } } }",
            "variables": { "name": cand }
        });
        let Ok(resp) = nexus_graphql_post::<NexusGqlGamesResp>(&body, api_key) else {
            continue;
        };
        let nodes = resp
            .data
            .and_then(|d| d.games)
            .map(|g| g.nodes)
            .unwrap_or_default();
        if nodes.is_empty() {
            continue;
        }
        let target_norm = normalize_title_for_matching(cand);
        let full_norm = normalize_title_for_matching(game_name);

        for node in nodes {
            if node.domain_name.is_empty() {
                continue;
            }
            let node_norm = normalize_title_for_matching(&node.name);
            let s1 = score_title_match(&full_norm, &node_norm, node.mod_count);
            let s2 = score_title_match(&target_norm, &node_norm, node.mod_count);
            let score = match (s1, s2) {
                (Some(a), Some(b)) => Some(a.max(b)),
                (a, b) => a.or(b),
            };
            if let Some(sc) = score {
                if best.as_ref().map(|(bs, _)| sc > *bs).unwrap_or(true) {
                    best = Some((
                        sc,
                        NexusGameMeta {
                            domain_name: node.domain_name,
                            mod_count: node.mod_count,
                        },
                    ));
                }
            }
        }
        // Stop early on exact title match
        if best.as_ref().map(|(s, _)| *s >= 9_000_000).unwrap_or(false) {
            break;
        }
    }

    let found = best.map(|(_, m)| m);
    {
        let mut cache = NEXUS_GAME_CACHE.lock().unwrap_or_else(|p| p.into_inner());
        cache.insert(norm_key, (Instant::now(), found.clone()));
    }
    found
}

/// Live game discovery across ALL 389 Thunderstore communities and ALL 3,000+ Nexus Mods games,
/// returning real mod counts and ordering whichever platform has MORE mods FIRST.
pub fn discover_game_mod_mapping(game: &GameInfo, nexus_api_key: &str) -> ModCommunityMapping {
    let mut map = resolve_game_mod_mapping(game);

    // 1. Live Thunderstore community match & live total_package_count
    if let Some(ts_meta) =
        find_thunderstore_community_for_game(&game.name, map.thunderstore_community.as_deref())
    {
        map.thunderstore_community = Some(ts_meta.identifier.clone());
        map.thunderstore_url = Some(format!("https://thunderstore.io/c/{}/", ts_meta.identifier));
        if ts_meta.total_package_count > 0 {
            map.thunderstore_mod_count = Some(ts_meta.total_package_count);
        }
    }

    // 2. Live Nexus Mods GraphQL game match & live modCount (works WITHOUT API key!)
    if let Some(nx_meta) =
        find_nexus_game_for_title(&game.name, map.nexus_domain.as_deref(), nexus_api_key)
    {
        map.nexus_domain = Some(nx_meta.domain_name.clone());
        map.nexus_url = format!("https://www.nexusmods.com/{}", nx_meta.domain_name);
        if nx_meta.mod_count > 0 {
            map.nexus_mod_count = Some(nx_meta.mod_count);
        }
    }

    map.preferred_platform = pick_preferred_platform(
        map.thunderstore_mod_count,
        map.nexus_mod_count,
        map.thunderstore_community.is_some(),
        map.nexus_domain.is_some(),
    );

    map
}

pub fn get_mod_platform_counts(
    thunderstore_community: Option<&str>,
    nexus_domain: Option<&str>,
    fallback_ts: Option<u64>,
    fallback_nx: Option<u64>,
    nexus_api_key: &str,
) -> ModPlatformCounts {
    let ts_slug = thunderstore_community.and_then(sanitize_api_slug);
    let nx_slug = nexus_domain.and_then(sanitize_api_slug);

    let live_ts = ts_slug.as_deref().and_then(|s| {
        load_thunderstore_communities()
            .into_iter()
            .find(|c| c.identifier.eq_ignore_ascii_case(s))
            .map(|c| c.total_package_count)
    });
    let live_nx = nx_slug
        .as_deref()
        .and_then(|d| fetch_nexus_game_by_domain(d, nexus_api_key).map(|g| g.mod_count));

    let ts_count = live_ts.or(fallback_ts);
    let nx_count = live_nx.or(fallback_nx);
    let preferred_platform = pick_preferred_platform(
        ts_count,
        nx_count,
        ts_slug.is_some(),
        nx_slug.is_some(),
    );

    ModPlatformCounts {
        thunderstore_count: ts_count,
        nexus_count: nx_count,
        preferred_platform,
    }
}

#[derive(Debug, Deserialize)]
struct NexusValidateRaw {
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    is_premium: bool,
    #[serde(default)]
    is_supporter: bool,
}

pub fn validate_nexus_api_key(api_key: &str) -> Result<NexusUserStatus, String> {
    let trimmed = api_key.trim();
    if trimmed.is_empty() {
        return Ok(NexusUserStatus {
            connected: false,
            username: None,
            is_premium: false,
            is_supporter: false,
        });
    }

    let resp = HTTP_AGENT
        .get("https://api.nexusmods.com/v1/users/validate.json")
        .set("apikey", trimmed)
        .set("Accept", "application/json")
        .call()
        .map_err(|e| format!("Nexus Mods rejected this API key or could not be reached: {e}"))?;

    let raw: NexusValidateRaw = serde_json::from_reader(resp.into_reader())
        .map_err(|e| format!("Unexpected Nexus Mods response: {e}"))?;

    Ok(NexusUserStatus {
        connected: true,
        username: raw.name,
        is_premium: raw.is_premium,
        is_supporter: raw.is_supporter,
    })
}

#[derive(Debug, Deserialize)]
struct NexusGqlModNode {
    #[serde(rename = "modId", default)]
    mod_id: u64,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    author: Option<String>,
    #[serde(default)]
    version: Option<String>,
    #[serde(default)]
    summary: Option<String>,
    #[serde(rename = "pictureUrl", default)]
    picture_url: Option<String>,
    #[serde(default)]
    downloads: u64,
    #[serde(default)]
    endorsements: u64,
    #[serde(rename = "updatedAt", default)]
    updated_at: Option<String>,
}

#[derive(Debug, Deserialize)]
struct NexusGqlModsList {
    #[serde(rename = "totalCount", default)]
    total_count: usize,
    #[serde(default)]
    nodes: Vec<NexusGqlModNode>,
}

#[derive(Debug, Deserialize)]
struct NexusGqlModsData {
    mods: Option<NexusGqlModsList>,
}

#[derive(Debug, Deserialize)]
struct NexusGqlModsResp {
    data: Option<NexusGqlModsData>,
}

pub fn browse_nexus_mods(
    domain: &str,
    mode: &str,
    query: &str,
    offset: usize,
    limit: usize,
    api_key: &str,
) -> Result<ModSearchPage, String> {
    let dom = sanitize_api_slug(domain).ok_or_else(|| {
        "Enter a valid Nexus Mods game domain (e.g. skyrimspecialedition, cyberpunk2077)."
            .to_string()
    })?;

    let page_limit = limit.clamp(1, 50);
    let q_trim = query.trim();
    let mode_key = match mode {
        "latest_added" => "latest_added",
        "latest_updated" => "latest_updated",
        _ => "trending",
    };

    let cache_key = format!(
        "{dom}|{mode_key}|{}|{offset}|{page_limit}",
        q_trim.to_ascii_lowercase()
    );
    {
        let mut cache = NEXUS_PAGE_CACHE.lock().unwrap_or_else(|p| p.into_inner());
        if let Some((at, page)) = cache.get(&cache_key) {
            if at.elapsed() < PAGE_CACHE_TTL {
                return Ok(page.clone());
            }
            cache.remove(&cache_key);
        }
    }

    let sort_clause = match mode_key {
        "latest_added" => "[{ createdAt: { direction: DESC } }]",
        "latest_updated" => "[{ updatedAt: { direction: DESC } }]",
        _ => "[{ downloads: { direction: DESC } }]",
    };

    let body = if q_trim.is_empty() {
        let gql = format!(
            "query ($domain: String!, $count: Int!, $offset: Int!) {{ mods(filter: {{ gameDomainName: [{{ value: $domain, op: EQUALS }}], adultContent: [{{ value: false, op: EQUALS }}] }}, sort: {sort_clause}, count: $count, offset: $offset) {{ totalCount nodes {{ modId name author version summary pictureUrl downloads endorsements updatedAt }} }} }}"
        );
        serde_json::json!({
            "query": gql,
            "variables": { "domain": dom, "count": page_limit, "offset": offset }
        })
    } else {
        let gql = format!(
            "query ($domain: String!, $q: String!, $count: Int!, $offset: Int!) {{ mods(filter: {{ gameDomainName: [{{ value: $domain, op: EQUALS }}], name: [{{ value: $q, op: WILDCARD }}], adultContent: [{{ value: false, op: EQUALS }}] }}, sort: {sort_clause}, count: $count, offset: $offset) {{ totalCount nodes {{ modId name author version summary pictureUrl downloads endorsements updatedAt }} }} }}"
        );
        serde_json::json!({
            "query": gql,
            "variables": { "domain": dom, "q": q_trim, "count": page_limit, "offset": offset }
        })
    };

    let resp: NexusGqlModsResp = nexus_graphql_post(&body, api_key)?;
    let list = resp.data.and_then(|d| d.mods).unwrap_or(NexusGqlModsList {
        total_count: 0,
        nodes: Vec::new(),
    });

    let items: Vec<RemoteModPackage> = list
        .nodes
        .into_iter()
        .filter(|m| m.mod_id > 0)
        .map(|m| RemoteModPackage {
            id: format!("nexus:{dom}:{}", m.mod_id),
            source: "nexus".into(),
            name: m.name.unwrap_or_else(|| format!("Mod #{}", m.mod_id)),
            author: m.author.unwrap_or_else(|| "Community Author".into()),
            version: m.version.unwrap_or_else(|| "1.0".into()),
            summary: m.summary.unwrap_or_default(),
            icon_url: m.picture_url.filter(|u| u.starts_with("https://")),
            downloads: m.downloads,
            endorsements: m.endorsements,
            website_url: format!("https://www.nexusmods.com/{dom}/mods/{}", m.mod_id),
            download_url: None,
            dependencies: Vec::new(),
            categories: Vec::new(),
            updated_at: m.updated_at,
        })
        .collect();

    let total = list.total_count;
    let has_more = offset + items.len() < total && !items.is_empty();
    let page = ModSearchPage {
        items,
        total,
        has_more,
    };

    {
        let mut cache = NEXUS_PAGE_CACHE.lock().unwrap_or_else(|p| p.into_inner());
        cache.insert(cache_key, (Instant::now(), page.clone()));
    }

    Ok(page)
}

pub fn open_mod_store_page(url: &str) -> Result<(), String> {
    if !is_allowed_mod_store_url(url) {
        return Err("Only Thunderstore and Nexus Mods HTTPS links can be opened here.".into());
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        std::process::Command::new("rundll32.exe")
            .args(["url.dll,FileProtocolHandler", url.trim()])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed opening store link: {e}"))?;
    }
    Ok(())
}

// =========================================================================
// SAFE MOD EXTRACTION, INSTALL, TOGGLE & UNINSTALL
// =========================================================================

fn load_mods_index_from(path: &Path) -> Vec<InstalledModRecord> {
    fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Vec<InstalledModRecord>>(&raw).ok())
        .unwrap_or_default()
}

fn save_mods_index_to(path: &Path, records: &[InstalledModRecord]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed creating mod index folder: {e}"))?;
    }
    let json = serde_json::to_string_pretty(records)
        .map_err(|e| format!("Failed serializing mod index: {e}"))?;
    fs::write(path, json).map_err(|e| format!("Failed writing mod index: {e}"))
}

fn sanitize_archive_rel_path(path: &Path) -> Option<PathBuf> {
    let mut clean = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::Normal(part) => clean.push(part),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => return None,
        }
    }
    if clean.as_os_str().is_empty() {
        None
    } else {
        Some(clean)
    }
}

fn should_skip_metadata_file(rel: &Path) -> bool {
    if rel.components().count() != 1 {
        return false;
    }
    let name = rel
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    matches!(
        name.as_str(),
        "manifest.json" | "icon.png" | "readme.md" | "changelog.md" | "license" | "license.txt"
    )
}

fn determine_archive_target_path(
    game_root: &Path,
    mod_folder_slug: &str,
    entry_rel: &Path,
    archive_has_bepinex_pack: bool,
    archive_has_bepinex_dir: bool,
    archive_has_mods_dir: bool,
    game_has_bepinex: bool,
) -> Option<PathBuf> {
    let mut comps = entry_rel.components();
    let first = comps.next()?.as_os_str().to_string_lossy().to_ascii_lowercase();
    let rest: PathBuf = comps.collect();

    if archive_has_bepinex_pack {
        if first == "bepinexpack" && !rest.as_os_str().is_empty() {
            return Some(rest);
        }
        return None;
    }

    if archive_has_bepinex_dir {
        if first == "bepinex" {
            return Some(entry_rel.to_path_buf());
        }
        if matches!(first.as_str(), "plugins" | "patchers" | "config" | "core") {
            return Some(Path::new("BepInEx").join(entry_rel));
        }
        if should_skip_metadata_file(entry_rel) {
            return None;
        }
        return Some(
            Path::new("BepInEx")
                .join("plugins")
                .join(mod_folder_slug)
                .join(entry_rel),
        );
    }

    if archive_has_mods_dir {
        if first == "mods" {
            return Some(entry_rel.to_path_buf());
        }
        if should_skip_metadata_file(entry_rel) {
            return None;
        }
        return Some(Path::new("Mods").join(mod_folder_slug).join(entry_rel));
    }

    if matches!(first.as_str(), "plugins" | "patchers" | "config") {
        if rest.as_os_str().is_empty() {
            return None;
        }
        if first == "plugins" {
            return Some(
                Path::new("BepInEx")
                    .join("plugins")
                    .join(mod_folder_slug)
                    .join(rest),
            );
        }
        return Some(Path::new("BepInEx").join(entry_rel));
    }

    if should_skip_metadata_file(entry_rel) {
        return None;
    }

    if game_has_bepinex {
        Some(
            Path::new("BepInEx")
                .join("plugins")
                .join(mod_folder_slug)
                .join(entry_rel),
        )
    } else if game_root.join("Data").is_dir()
        && (game_root.join("SkyrimSE.exe").exists() || game_root.join("Fallout4.exe").exists())
    {
        Some(Path::new("Data").join(entry_rel))
    } else {
        Some(Path::new("Mods").join(mod_folder_slug).join(entry_rel))
    }
}

fn extract_mod_zip_into_game(
    zip_bytes: &[u8],
    game: &GameInfo,
    mod_name: &str,
    author: &str,
    version: &str,
    source: &str,
    website_url: Option<String>,
    index_path: &Path,
) -> Result<ModInstallResult, String> {
    let game_root = Path::new(&game.install_path);
    if !game_root.exists() || !game_root.is_dir() {
        return Err("Game install folder no longer exists on disk.".into());
    }

    let cursor = Cursor::new(zip_bytes);
    let mut archive = ZipArchive::new(cursor)
        .map_err(|e| format!("File is not a valid .zip mod archive: {e}"))?;

    if archive.len() > MAX_MOD_ARCHIVE_FILES {
        return Err(format!(
            "Mod archive contains too many entries ({}, max {MAX_MOD_ARCHIVE_FILES}).",
            archive.len()
        ));
    }

    let mut has_bepinex_pack = false;
    let mut has_bepinex_dir = false;
    let mut has_mods_dir = false;
    let mut total_uncompressed: u64 = 0;

    for i in 0..archive.len() {
        let entry = archive
            .by_index(i)
            .map_err(|e| format!("Corrupt zip entry: {e}"))?;
        let enclosed = entry.enclosed_name().ok_or_else(|| {
            "Blocked unsafe mod archive containing invalid path traversal (..).".to_string()
        })?;
        let Some(clean) = sanitize_archive_rel_path(&enclosed) else {
            return Err("Blocked unsafe path in mod archive.".into());
        };
        if !entry.is_dir() {
            total_uncompressed = total_uncompressed.saturating_add(entry.size());
            if total_uncompressed > MAX_MOD_EXTRACTED_BYTES {
                return Err("Mod archive exceeds the 500 MB safety extraction limit.".into());
            }
        }
        if let Some(first) = clean.components().next() {
            let low = first.as_os_str().to_string_lossy().to_ascii_lowercase();
            if low == "bepinexpack" {
                has_bepinex_pack = true;
            } else if low == "bepinex" {
                has_bepinex_dir = true;
            } else if low == "mods" {
                has_mods_dir = true;
            }
        }
    }

    let game_has_bepinex = game_root.join("BepInEx").is_dir();
    let folder_slug = sanitize_slug(&format!("{author}-{mod_name}"));
    let mut installed_rel_files: Vec<String> = Vec::new();
    let mut installed_bytes: u64 = 0;

    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| format!("Failed reading zip entry: {e}"))?;
        if entry.is_dir() {
            continue;
        }
        let Some(enclosed) = entry.enclosed_name() else {
            continue;
        };
        let Some(clean) = sanitize_archive_rel_path(&enclosed) else {
            continue;
        };
        let Some(target_rel) = determine_archive_target_path(
            game_root,
            &folder_slug,
            &clean,
            has_bepinex_pack,
            has_bepinex_dir,
            has_mods_dir,
            game_has_bepinex,
        ) else {
            continue;
        };

        let dest_abs = game_root.join(&target_rel);
        if let Some(parent) = dest_abs.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed creating mod folder: {e}"))?;
        }

        let mut out = File::create(&dest_abs)
            .map_err(|e| format!("Failed writing mod file {}: {e}", target_rel.display()))?;
        let copied = std::io::copy(&mut entry, &mut out)
            .map_err(|e| format!("Failed extracting mod file {}: {e}", target_rel.display()))?;
        installed_bytes = installed_bytes.saturating_add(copied);
        installed_rel_files.push(target_rel.to_string_lossy().replace('\\', "/"));
    }

    if installed_rel_files.is_empty() {
        return Err("No installable mod files were found inside this archive.".into());
    }

    let mod_id = format!("mod_{}", &Uuid::new_v4().to_string()[..12]);
    let record = InstalledModRecord {
        id: mod_id,
        game_id: game.id.clone(),
        game_path: game.install_path.clone(),
        name: mod_name.to_string(),
        author: author.to_string(),
        version: version.to_string(),
        source: source.to_string(),
        enabled: true,
        installed_at: Utc::now().to_rfc3339(),
        website_url,
        files: installed_rel_files.clone(),
        total_bytes: installed_bytes,
        managed: true,
    };

    let mut index = load_mods_index_from(index_path);
    index.retain(|r| {
        !(r.game_id == game.id
            && r.name.eq_ignore_ascii_case(mod_name)
            && r.author.eq_ignore_ascii_case(author))
    });
    index.push(record.clone());
    save_mods_index_to(index_path, &index)?;

    let install_root = if has_bepinex_pack {
        game_root.to_string_lossy().to_string()
    } else if has_bepinex_dir || game_has_bepinex {
        game_root
            .join("BepInEx")
            .join("plugins")
            .to_string_lossy()
            .to_string()
    } else {
        game_root.join("Mods").to_string_lossy().to_string()
    };

    Ok(ModInstallResult {
        extracted_files: installed_rel_files.len(),
        install_root,
        record,
    })
}

pub fn install_thunderstore_mod(
    game: &GameInfo,
    pkg: &RemoteModPackage,
) -> Result<ModInstallResult, String> {
    let raw_url = pkg.download_url.as_deref().ok_or_else(|| {
        "This package does not provide a direct Thunderstore download URL.".to_string()
    })?;
    if !is_allowed_thunderstore_download_url(raw_url) {
        return Err("Blocked download from non-Thunderstore host.".into());
    }

    let mut resolved_download_url = raw_url.to_string();
    let mut resolved_version = pkg.version.clone();

    // If URL is the Thunderstore experimental package detail endpoint, resolve latest zip download_url
    if raw_url.contains("/api/experimental/package/") {
        let meta_resp = HTTP_AGENT
            .get(raw_url)
            .set("Accept", "application/json")
            .call()
            .map_err(|e| format!("Failed resolving latest package version on Thunderstore: {e}"))?;
        let detail: TsPackageDetailResponse = serde_json::from_reader(meta_resp.into_reader())
            .map_err(|e| format!("Failed parsing Thunderstore package info: {e}"))?;
        let latest = detail
            .latest
            .ok_or_else(|| "Thunderstore package has no downloadable release.".to_string())?;
        if !is_allowed_thunderstore_download_url(&latest.download_url) {
            return Err("Blocked download URL from non-Thunderstore host.".into());
        }
        resolved_download_url = latest.download_url;
        if !latest.version_number.is_empty() {
            resolved_version = latest.version_number;
        }
    }

    let resp = HTTP_AGENT
        .get(&resolved_download_url)
        .call()
        .map_err(|e| format!("Failed downloading mod from Thunderstore: {e}"))?;

    let mut bytes = Vec::new();
    resp.into_reader()
        .take(MAX_MOD_ARCHIVE_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("Download interrupted: {e}"))?;

    if bytes.len() as u64 > MAX_MOD_ARCHIVE_BYTES {
        return Err("Mod archive exceeds the 150 MB direct-download safety limit.".into());
    }

    extract_mod_zip_into_game(
        &bytes,
        game,
        &pkg.name,
        &pkg.author,
        &resolved_version,
        "thunderstore",
        Some(pkg.website_url.clone()),
        &mods_index_path(),
    )
}

pub fn install_local_mod_archive(
    game: &GameInfo,
    zip_path: &str,
    source: &str,
) -> Result<ModInstallResult, String> {
    let path = Path::new(zip_path);
    if !path.exists() || !path.is_file() {
        return Err("Selected mod archive file does not exist.".into());
    }
    let meta = fs::metadata(path).map_err(|e| format!("Cannot read mod file: {e}"))?;
    if meta.len() > MAX_MOD_ARCHIVE_BYTES {
        return Err("Mod archive is larger than 150 MB.".into());
    }
    let bytes = fs::read(path).map_err(|e| format!("Failed reading mod archive: {e}"))?;
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Local Mod")
        .replace('_', " ");

    extract_mod_zip_into_game(
        &bytes,
        game,
        &stem,
        if source == "nexus" {
            "Nexus Mods"
        } else {
            "Local Archive"
        },
        "1.0",
        source,
        None,
        &mods_index_path(),
    )
}

pub fn list_installed_mods(game: &GameInfo) -> Vec<InstalledModRecord> {
    let mut list: Vec<InstalledModRecord> = load_mods_index_from(&mods_index_path())
        .into_iter()
        .filter(|r| r.game_id == game.id)
        .collect();

    let tracked_lower: std::collections::HashSet<String> = list
        .iter()
        .flat_map(|r| r.files.iter().map(|f| f.to_ascii_lowercase()))
        .collect();

    let game_root = Path::new(&game.install_path);
    let scan_dirs = [
        game_root.join("BepInEx").join("plugins"),
        game_root.join("Mods"),
    ];

    for dir in scan_dirs {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let entry_path = entry.path();
            let rel_prefix = entry_path
                .strip_prefix(game_root)
                .ok()
                .map(|p| p.to_string_lossy().replace('\\', "/").to_ascii_lowercase())
                .unwrap_or_default();
            if rel_prefix.is_empty() {
                continue;
            }
            let already_tracked = tracked_lower
                .iter()
                .any(|f| f == &rel_prefix || f.starts_with(&format!("{rel_prefix}/")));
            if already_tracked {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            let size = if entry_path.is_file() {
                entry.metadata().map(|m| m.len()).unwrap_or(0)
            } else {
                walkdir::WalkDir::new(&entry_path)
                    .max_depth(6)
                    .into_iter()
                    .flatten()
                    .filter(|e| e.file_type().is_file())
                    .map(|e| e.metadata().map(|m| m.len()).unwrap_or(0))
                    .fold(0u64, |acc, v| acc.saturating_add(v))
            };
            list.push(InstalledModRecord {
                id: format!("detected_{}", sanitize_slug(&rel_prefix)),
                game_id: game.id.clone(),
                game_path: game.install_path.clone(),
                name,
                author: "Existing on disk".into(),
                version: "—".into(),
                source: "detected".into(),
                enabled: true,
                installed_at: String::new(),
                website_url: None,
                files: vec![rel_prefix],
                total_bytes: size,
                managed: false,
            });
        }
    }

    list.sort_by(|a, b| b.managed.cmp(&a.managed).then(a.name.cmp(&b.name)));
    list
}

fn move_file_safe(src: &Path, dst: &Path) -> Result<(), String> {
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed creating directory: {e}"))?;
    }
    if fs::rename(src, dst).is_ok() {
        return Ok(());
    }
    fs::copy(src, dst).map_err(|e| format!("Failed copying mod file: {e}"))?;
    let _ = fs::remove_file(src);
    Ok(())
}

fn prune_empty_parents(file_path: &Path, stop_at: &Path) {
    let mut cur = file_path.parent();
    while let Some(dir) = cur {
        if dir == stop_at || !dir.starts_with(stop_at) {
            break;
        }
        let is_empty = fs::read_dir(dir)
            .map(|mut it| it.next().is_none())
            .unwrap_or(false);
        if is_empty {
            let _ = fs::remove_dir(dir);
            cur = dir.parent();
        } else {
            break;
        }
    }
}

fn toggle_installed_mod_with_paths(
    game_id: &str,
    mod_id: &str,
    enabled: bool,
    index_path: &Path,
    disabled_root: &Path,
) -> Result<InstalledModRecord, String> {
    let mut index = load_mods_index_from(index_path);
    let rec = index
        .iter_mut()
        .find(|r| r.game_id == game_id && r.id == mod_id)
        .ok_or_else(|| "Managed mod record was not found.".to_string())?;

    if rec.enabled == enabled {
        return Ok(rec.clone());
    }

    let game_root = Path::new(&rec.game_path);
    for rel in &rec.files {
        let rel_path = Path::new(rel);
        let active_path = game_root.join(rel_path);
        let disabled_path = disabled_root.join(rel_path);
        if enabled {
            if disabled_path.exists() {
                move_file_safe(&disabled_path, &active_path)?;
            }
        } else if active_path.exists() {
            move_file_safe(&active_path, &disabled_path)?;
            prune_empty_parents(&active_path, game_root);
        }
    }

    if enabled && disabled_root.exists() {
        let _ = fs::remove_dir_all(disabled_root);
    }

    rec.enabled = enabled;
    let updated = rec.clone();
    save_mods_index_to(index_path, &index)?;
    Ok(updated)
}

pub fn toggle_installed_mod(
    game_id: &str,
    mod_id: &str,
    enabled: bool,
) -> Result<InstalledModRecord, String> {
    let disabled_root = disabled_mods_dir(game_id, mod_id);
    toggle_installed_mod_with_paths(
        game_id,
        mod_id,
        enabled,
        &mods_index_path(),
        &disabled_root,
    )
}

fn uninstall_installed_mod_with_paths(
    game_id: &str,
    mod_id: &str,
    index_path: &Path,
    disabled_root: &Path,
) -> Result<(), String> {
    let mut index = load_mods_index_from(index_path);
    let pos = index
        .iter()
        .position(|r| r.game_id == game_id && r.id == mod_id)
        .ok_or_else(|| "Managed mod record was not found.".to_string())?;
    let rec = index.remove(pos);

    let game_root = Path::new(&rec.game_path);
    for rel in &rec.files {
        let active_path = game_root.join(rel);
        if active_path.exists() {
            let _ = fs::remove_file(&active_path);
            prune_empty_parents(&active_path, game_root);
        }
    }
    if disabled_root.exists() {
        let _ = fs::remove_dir_all(disabled_root);
    }
    save_mods_index_to(index_path, &index)
}

pub fn uninstall_installed_mod(game_id: &str, mod_id: &str) -> Result<(), String> {
    let disabled_root = disabled_mods_dir(game_id, mod_id);
    uninstall_installed_mod_with_paths(game_id, mod_id, &mods_index_path(), &disabled_root)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::GameSource;
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    fn make_zip_bytes(files: &[(&str, &[u8])]) -> Vec<u8> {
        let mut buf = Cursor::new(Vec::new());
        {
            let mut zw = zip::ZipWriter::new(&mut buf);
            let opts = SimpleFileOptions::default();
            for (name, data) in files {
                zw.start_file(*name, opts).unwrap();
                zw.write_all(data).unwrap();
            }
            zw.finish().unwrap();
        }
        buf.into_inner()
    }

    #[test]
    fn maps_popular_games_to_thunderstore_and_nexus() {
        let lc = GameInfo {
            id: "steam_1966720".into(),
            name: "Lethal Company".into(),
            install_path: "C:\\Games\\Lethal Company".into(),
            source: GameSource::Steam,
            steam_app_id: Some("1966720".into()),
            size_bytes: 0,
            matched_profile: None,
            anti_cheat: None,
        };
        let m = resolve_game_mod_mapping(&lc);
        assert_eq!(m.thunderstore_community.as_deref(), Some("lethal-company"));
        assert_eq!(m.nexus_domain.as_deref(), Some("lethalcompany"));
        assert_eq!(m.preferred_platform, "thunderstore");

        let cp = GameInfo {
            id: "steam_1091500".into(),
            name: "Cyberpunk 2077".into(),
            install_path: "C:\\Games\\Cyberpunk 2077".into(),
            source: GameSource::Steam,
            steam_app_id: Some("1091500".into()),
            size_bytes: 0,
            matched_profile: None,
            anti_cheat: None,
        };
        let m2 = resolve_game_mod_mapping(&cp);
        assert!(m2.thunderstore_community.is_none());
        assert_eq!(m2.nexus_domain.as_deref(), Some("cyberpunk2077"));
        assert_eq!(m2.preferred_platform, "nexus");

        let pw = GameInfo {
            id: "steam_1623730".into(),
            name: "Palworld".into(),
            install_path: "C:\\Games\\Palworld".into(),
            source: GameSource::Steam,
            steam_app_id: Some("1623730".into()),
            size_bytes: 0,
            matched_profile: None,
            anti_cheat: None,
        };
        let m3 = resolve_game_mod_mapping(&pw);
        assert_eq!(m3.thunderstore_community.as_deref(), Some("palworld"));
        assert_eq!(m3.nexus_domain.as_deref(), Some("palworld"));
        assert_eq!(m3.preferred_platform, "nexus");
    }

    #[test]
    fn cleans_titles_and_extracts_ts_icon_versions() {
        let cands = build_title_search_candidates("The Witcher 3: Wild Hunt™ Complete Edition");
        assert!(cands.iter().any(|c| c == "The Witcher 3"));
        let ver = extract_version_from_ts_icon(
            "https://ccdn.thunderstore.io/live/repository/icons/notnotnotswipez-MoreCompany-1.14.0.png",
        );
        assert_eq!(ver, "1.14.0");
    }

    #[test]
    fn blocks_zip_slip_path_traversal_archives() {
        let tmp = std::env::temp_dir().join(format!("asorive_mod_slip_{}", Uuid::new_v4()));
        fs::create_dir_all(&tmp).unwrap();
        let game = GameInfo {
            id: "test_slip".into(),
            name: "Test Game".into(),
            install_path: tmp.to_string_lossy().to_string(),
            source: GameSource::Custom,
            steam_app_id: None,
            size_bytes: 0,
            matched_profile: None,
            anti_cheat: None,
        };
        let evil_zip = make_zip_bytes(&[("../../evil.dll", b"nope")]);
        let idx = tmp.join("mods_index.json");
        let res = extract_mod_zip_into_game(
            &evil_zip,
            &game,
            "Evil",
            "Bad",
            "1.0",
            "local",
            None,
            &idx,
        );
        assert!(res.is_err());
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn installs_disables_enables_and_uninstalls_mod_cleanly() {
        let tmp = std::env::temp_dir().join(format!("asorive_mod_rt_{}", Uuid::new_v4()));
        let game_dir = tmp.join("game");
        let disabled_dir = tmp.join("disabled");
        let index_file = tmp.join("mods_index.json");
        fs::create_dir_all(game_dir.join("BepInEx").join("plugins")).unwrap();

        let game = GameInfo {
            id: "test_game_1".into(),
            name: "Lethal Company".into(),
            install_path: game_dir.to_string_lossy().to_string(),
            source: GameSource::Custom,
            steam_app_id: Some("1966720".into()),
            size_bytes: 0,
            matched_profile: None,
            anti_cheat: None,
        };

        let zip_bytes = make_zip_bytes(&[
            ("manifest.json", b"{}"),
            ("CoolMod.dll", b"MOD_PAYLOAD_BYTES"),
            ("assets/sound.wav", b"WAV_DATA"),
        ]);

        let installed = extract_mod_zip_into_game(
            &zip_bytes,
            &game,
            "CoolMod",
            "AuthorA",
            "1.2.3",
            "thunderstore",
            Some("https://thunderstore.io/c/lethal-company/".into()),
            &index_file,
        )
        .expect("should install mod");

        assert_eq!(installed.extracted_files, 2);
        let active_dll = game_dir
            .join("BepInEx")
            .join("plugins")
            .join("AuthorA-CoolMod")
            .join("CoolMod.dll");
        assert!(active_dll.exists());

        let disabled = toggle_installed_mod_with_paths(
            &game.id,
            &installed.record.id,
            false,
            &index_file,
            &disabled_dir,
        )
        .expect("should disable mod");
        assert!(!disabled.enabled);
        assert!(!active_dll.exists());

        let reenabled = toggle_installed_mod_with_paths(
            &game.id,
            &installed.record.id,
            true,
            &index_file,
            &disabled_dir,
        )
        .expect("should re-enable mod");
        assert!(reenabled.enabled);
        assert!(active_dll.exists());

        uninstall_installed_mod_with_paths(
            &game.id,
            &installed.record.id,
            &index_file,
            &disabled_dir,
        )
        .expect("should uninstall mod");
        assert!(!active_dll.exists());
        assert!(load_mods_index_from(&index_file).is_empty());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn enforces_mod_store_url_allowlist() {
        assert!(is_allowed_mod_store_url(
            "https://thunderstore.io/c/lethal-company/"
        ));
        assert!(is_allowed_mod_store_url(
            "https://www.nexusmods.com/cyberpunk2077/mods/107"
        ));
        assert!(!is_allowed_mod_store_url(
            "http://thunderstore.io/c/lethal-company/"
        ));
        assert!(!is_allowed_mod_store_url(
            "https://evil.example.com/payload.exe"
        ));
    }

    #[test]
    #[ignore = "requires live internet access to Thunderstore and Nexus Mods APIs"]
    fn live_thunderstore_and_nexus_public_discovery_and_browsing() {
        // 1. Fast Thunderstore Cyberstorm listing (14 KB, should return 20 items quickly)
        let ts_page = search_thunderstore_mods("lethal-company", "", 0, 20)
            .expect("Thunderstore Cyberstorm listing should succeed");
        assert!(!ts_page.items.is_empty());
        assert!(ts_page.total > 1000);
        assert!(ts_page.has_more);

        // 2. Public Nexus Mods GraphQL browsing (ZERO API key!)
        let nx_page = browse_nexus_mods("cyberpunk2077", "trending", "", 0, 20, "")
            .expect("Nexus GraphQL browsing should work without API key");
        assert!(!nx_page.items.is_empty());
        assert!(nx_page.total > 1000);
        assert!(nx_page.has_more);

        // 3. Dynamic discovery for a game NOT in KNOWN_MOD_GAMES ("Dark Souls III")
        let ds3 = GameInfo {
            id: "steam_374320".into(),
            name: "DARK SOULS™ III".into(),
            install_path: "C:\\Games\\Dark Souls III".into(),
            source: GameSource::Steam,
            steam_app_id: Some("374320".into()),
            size_bytes: 0,
            matched_profile: None,
            anti_cheat: None,
        };
        let discovered = discover_game_mod_mapping(&ds3, "");
        assert_eq!(discovered.nexus_domain.as_deref(), Some("darksouls3"));
        assert!(discovered.nexus_mod_count.unwrap_or(0) > 100);
        assert_eq!(discovered.preferred_platform, "nexus");

        // 4. Dynamic Thunderstore discovery for a game NOT in KNOWN_MOD_GAMES ("20 Minutes Till Dawn")
        let dawn = GameInfo {
            id: "steam_1966900".into(),
            name: "20 Minutes Till Dawn".into(),
            install_path: "C:\\Games\\20 Minutes Till Dawn".into(),
            source: GameSource::Steam,
            steam_app_id: Some("1966900".into()),
            size_bytes: 0,
            matched_profile: None,
            anti_cheat: None,
        };
        let discovered_ts = discover_game_mod_mapping(&dawn, "");
        assert_eq!(
            discovered_ts.thunderstore_community.as_deref(),
            Some("20-minutes-till-dawn")
        );
        assert!(discovered_ts.thunderstore_mod_count.unwrap_or(0) > 10);
    }
}
