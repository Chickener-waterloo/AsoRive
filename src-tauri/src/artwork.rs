use crate::models::GameInfo;
use crate::settings::app_data_root;
use crate::steam::find_steam_root;
use rayon::prelude::*;
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize)]
pub struct GamePhotoCandidate {
    pub id: String,
    pub label: String,
    pub data_uri: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct GamePhotoAssets {
    pub photos: Vec<GamePhotoCandidate>,
    pub logos: Vec<GamePhotoCandidate>,
    pub has_custom_saved: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct SeparatedTileArt {
    pub hero: Option<String>,
    pub logo: Option<String>,
    pub has_custom: bool,
}

const BASE64_CHARS: &[u8; 64] =
    b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub(crate) fn encode_base64(input: &[u8]) -> String {
    let mut out = String::with_capacity(((input.len() + 2) / 3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;

        out.push(BASE64_CHARS[((triple >> 18) & 0x3F) as usize] as char);
        out.push(BASE64_CHARS[((triple >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            out.push(BASE64_CHARS[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(BASE64_CHARS[(triple & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    let raw = input
        .split_once(',')
        .map(|(_, b)| b)
        .unwrap_or(input)
        .trim();
    let mut out = Vec::with_capacity((raw.len() * 3) / 4);
    let mut buf: u32 = 0;
    let mut bits: u8 = 0;

    for b in raw.bytes() {
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' | b'\r' | b'\n' | b' ' | b'\t' => continue,
            _ => return Err("Invalid base64 image data.".into()),
        };
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xFF) as u8);
        }
    }
    Ok(out)
}

pub fn custom_artwork_dir() -> PathBuf {
    app_data_root().join("Artwork")
}

pub fn custom_platform_icons_dir() -> PathBuf {
    app_data_root().join("PlatformIcons")
}

pub fn custom_floating_logos_dir() -> PathBuf {
    app_data_root().join("FloatingLogos")
}

pub(crate) fn sanitize_id(id: &str) -> String {
    id.chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '_' || c == '-' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

fn mime_for_ext(path: &Path) -> Option<&'static str> {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .as_deref()
    {
        Some("jpg") | Some("jpeg") => Some("image/jpeg"),
        Some("png") => Some("image/png"),
        Some("webp") => Some("image/webp"),
        _ => None,
    }
}

pub(crate) fn read_image_as_data_uri(path: &Path) -> Option<String> {
    let mime = mime_for_ext(path)?;
    let meta = fs::metadata(path).ok()?;
    if meta.len() == 0 || meta.len() > 8 * 1024 * 1024 {
        return None;
    }
    let bytes = fs::read(path).ok()?;
    Some(format!("data:{mime};base64,{}", encode_base64(&bytes)))
}

pub(crate) fn find_custom_saved_artwork(game_id: &str) -> Option<PathBuf> {
    let dir = custom_artwork_dir();
    let base = sanitize_id(game_id);
    for ext in ["jpg", "jpeg", "png", "webp"] {
        let p = dir.join(format!("{base}.{ext}"));
        if p.exists() && p.is_file() {
            return Some(p);
        }
    }
    None
}

/// Scores Steam librarycache artwork filenames so portrait box art always wins
/// over wide banners, hero backgrounds, blur masks, or tiny 1 KB icon hashes.
fn score_steam_art_file(path: &Path, size_bytes: u64) -> Option<u32> {
    mime_for_ext(path)?;
    let name = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();

    // Never pick blur masks or tiny icon thumbnails (< 4 KB)
    if name.contains("blur") || size_bytes < 4096 {
        return None;
    }

    if name.contains("library_600x900_2x") {
        Some(100)
    } else if name.contains("library_600x900") {
        Some(95)
    } else if name.contains("library_capsule_2x") {
        Some(92)
    } else if name.contains("library_capsule") {
        Some(90)
    } else if name.contains("library_header") {
        Some(75)
    } else if name == "header.jpg" || name == "header.png" || name.ends_with("_header.jpg") {
        Some(70)
    } else if name.contains("capsule_616x353") || name.contains("capsule") {
        Some(65)
    } else if name.contains("library_hero") {
        Some(55)
    } else if name.contains("logo") {
        Some(20)
    } else {
        Some(40)
    }
}

/// Discovers official Steam box art in BOTH legacy flat files (`<appid>_library_600x900.jpg`)
/// and modern hashed subdirectories (`<appid>/<sha1-hash>/library_capsule.jpg`, `library_600x900.jpg`, etc.).
fn find_local_steam_artwork(app_id: &str) -> Option<PathBuf> {
    let steam_root = find_steam_root()?;
    let cache = steam_root.join("appcache").join("librarycache");
    if !cache.exists() {
        return None;
    }

    let mut best: Option<(u32, u64, PathBuf)> = None;
    let mut consider = |path: PathBuf| {
        if let Ok(meta) = fs::metadata(&path) {
            if meta.is_file() {
                let len = meta.len();
                if let Some(score) = score_steam_art_file(&path, len) {
                    let replace = match &best {
                        None => true,
                        Some((best_score, best_len, _)) => {
                            score > *best_score || (score == *best_score && len > *best_len)
                        }
                    };
                    if replace {
                        best = Some((score, len, path));
                    }
                }
            }
        }
    };

    // 1. Walk modern `<cache>/<appid>/` including SHA-1 hash subdirectories
    let app_dir = cache.join(app_id);
    if app_dir.is_dir() {
        for entry in WalkDir::new(&app_dir).max_depth(3).into_iter().flatten() {
            if entry.file_type().is_file() {
                consider(entry.into_path());
            }
        }
    }

    // 2. Check legacy flat files directly inside `<cache>/`
    let flat_candidates = [
        cache.join(format!("{app_id}_library_600x900_2x.jpg")),
        cache.join(format!("{app_id}_library_600x900.jpg")),
        cache.join(format!("{app_id}_library_capsule_2x.jpg")),
        cache.join(format!("{app_id}_library_capsule.jpg")),
        cache.join(format!("{app_id}_library_header.jpg")),
        cache.join(format!("{app_id}_header.jpg")),
        cache.join(format!("{app_id}_library_hero.jpg")),
    ];
    for p in flat_candidates {
        if p.exists() {
            consider(p);
        }
    }

    best.map(|(_, _, path)| path)
}

fn find_xbox_config_artwork(root: &Path) -> Option<PathBuf> {
    let xml = fs::read_to_string(root.join("MicrosoftGame.config")).ok()?;
    for attr in [
        "Square480x480Logo=\"",
        "SplashScreenImage=\"",
        "StoreLogo=\"",
        "Square150x150Logo=\"",
    ] {
        if let Some(pos) = xml.find(attr) {
            let rest = &xml[pos + attr.len()..];
            if let Some(end) = rest.find('"') {
                let rel = rest[..end].replace('/', "\\");
                let candidate = root.join(rel);
                if candidate.exists() && candidate.is_file() {
                    return Some(candidate);
                }
            }
        }
    }
    None
}

fn find_folder_cover_artwork(install_path: &str) -> Option<PathBuf> {
    let root = Path::new(install_path);
    if !root.exists() {
        return None;
    }

    if let Some(xbox_art) = find_xbox_config_artwork(root) {
        return Some(xbox_art);
    }

    let names = [
        "cover.jpg",
        "cover.png",
        "cover.webp",
        "poster.jpg",
        "poster.png",
        "boxart.jpg",
        "boxart.png",
        "header.jpg",
        "banner.jpg",
        "banner.png",
        "splash.jpg",
        "splash.png",
        "folder.jpg",
    ];
    for name in names {
        let p = root.join(name);
        if p.exists() && p.is_file() {
            return Some(p);
        }
    }

    // Check top-level GOG/launcher images (e.g. goggame-*.jpg/png or splash art > 12 KB)
    if let Ok(entries) = fs::read_dir(root) {
        for entry in entries.flatten() {
            let p = entry.path();
            if !p.is_file() || mime_for_ext(&p).is_none() {
                continue;
            }
            let name = p
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_lowercase();
            let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
            if size >= 12 * 1024
                && (name.starts_with("goggame")
                    || name.contains("cover")
                    || name.contains("splash")
                    || name.contains("poster")
                    || name.contains("banner"))
            {
                return Some(p);
            }
        }
    }

    None
}

/// Resolves the best local cover artwork for a game as a data URI:
/// 1. User-chosen custom artwork saved for this game
/// 2. Official Steam local librarycache box art (including hashed subfolders!)
/// 3. Locally cached SteamGridDB / online portrait artwork for non-Steam games
/// 4. Cover image sitting inside the game's installation folder
pub fn resolve_local_artwork(game: &GameInfo) -> Option<String> {
    if let Some(p) = find_custom_saved_artwork(&game.id) {
        if let Some(uri) = read_image_as_data_uri(&p) {
            return Some(uri);
        }
    }

    if let Some(ref app_id) = game.steam_app_id {
        if let Some(p) = find_local_steam_artwork(app_id) {
            if let Some(uri) = read_image_as_data_uri(&p) {
                return Some(uri);
            }
        }
    }

    if let Some(p) = crate::steamgriddb::find_cached_online_artwork(&game.id) {
        if let Some(uri) = read_image_as_data_uri(&p) {
            return Some(uri);
        }
    }

    if let Some(p) = find_folder_cover_artwork(&game.install_path) {
        if let Some(uri) = read_image_as_data_uri(&p) {
            return Some(uri);
        }
    }

    None
}

/// Resolves local artwork for an entire game library in parallel in a single IPC call.
pub fn resolve_artwork_batch(games: &[GameInfo]) -> HashMap<String, Option<String>> {
    games
        .par_iter()
        .map(|g| (g.id.clone(), resolve_local_artwork(g)))
        .collect()
}

/// Finds separated local textless key art (`library_hero`) and transparent game title logo (`logo.png`)
/// from Steam's librarycache so tiles can render the title floating in 3D independently of cover art.
fn find_local_steam_hero_and_logo(app_id: &str) -> (Option<PathBuf>, Option<PathBuf>) {
    let Some(steam_root) = find_steam_root() else {
        return (None, None);
    };
    let cache = steam_root.join("appcache").join("librarycache");
    if !cache.exists() {
        return (None, None);
    }

    let mut best_hero: Option<(u32, u64, PathBuf)> = None;
    let mut best_logo: Option<(u32, u64, PathBuf)> = None;

    let mut consider = |path: PathBuf| {
        if mime_for_ext(&path).is_none() {
            return;
        }
        let Ok(meta) = fs::metadata(&path) else {
            return;
        };
        if !meta.is_file() || meta.len() < 2048 || meta.len() > 8 * 1024 * 1024 {
            return;
        }
        let len = meta.len();
        let name = path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_lowercase();
        if name.contains("blur") {
            return;
        }

        if name.contains("library_hero") {
            let score = if name.contains("2x") { 100 } else { 90 };
            let replace = match &best_hero {
                None => true,
                Some((bs, bl, _)) => score > *bs || (score == *bs && len > *bl),
            };
            if replace {
                best_hero = Some((score, len, path));
            }
        } else if name.contains("logo") {
            let score = if name.contains("2x") && name.ends_with(".png") {
                100
            } else if name.ends_with(".png") {
                92
            } else {
                70
            };
            let replace = match &best_logo {
                None => true,
                Some((bs, bl, _)) => score > *bs || (score == *bs && len > *bl),
            };
            if replace {
                best_logo = Some((score, len, path));
            }
        }
    };

    let app_dir = cache.join(app_id);
    if app_dir.is_dir() {
        for entry in WalkDir::new(&app_dir).max_depth(3).into_iter().flatten() {
            if entry.file_type().is_file() {
                consider(entry.into_path());
            }
        }
    }

    for suffix in [
        "library_hero_2x.jpg",
        "library_hero.jpg",
        "library_hero.png",
        "logo_2x.png",
        "logo.png",
    ] {
        let p = cache.join(format!("{app_id}_{suffix}"));
        if p.is_file() {
            consider(p);
        }
    }

    (
        best_hero.map(|(_, _, p)| p),
        best_logo.map(|(_, _, p)| p),
    )
}

pub fn resolve_local_separated_art(game: &GameInfo) -> SeparatedTileArt {
    let has_custom = find_custom_saved_artwork(&game.id).is_some();
    let (mut hero_path, mut logo_path) = match &game.steam_app_id {
        Some(app_id) => find_local_steam_hero_and_logo(app_id),
        None => (None, None),
    };

    // Prefer a cached vertical textless `no_logo` SteamGridDB portrait cover over wide hero art
    if let Some(nologo) = crate::steamgriddb::find_cached_nologo_grid(&game.id) {
        hero_path = Some(nologo);
    }

    let (cached_hero, cached_logo) = crate::steamgriddb::find_cached_separated_art(&game.id);
    if hero_path.is_none() {
        hero_path = cached_hero;
    }
    if logo_path.is_none() {
        logo_path = cached_logo;
    }

    SeparatedTileArt {
        hero: hero_path.and_then(|p| read_image_as_data_uri(&p)),
        logo: logo_path.and_then(|p| read_image_as_data_uri(&p)),
        has_custom,
    }
}

pub fn resolve_separated_art_batch(games: &[GameInfo]) -> HashMap<String, SeparatedTileArt> {
    games
        .par_iter()
        .map(|g| (g.id.clone(), resolve_local_separated_art(g)))
        .collect()
}

pub fn save_custom_artwork(game_id: &str, source_image_path: &str) -> Result<String, String> {
    let src = Path::new(source_image_path);
    if !src.exists() || !src.is_file() {
        return Err("Selected image file does not exist.".into());
    }
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();
    if !matches!(ext.as_str(), "jpg" | "jpeg" | "png" | "webp") {
        return Err("Unsupported image format. Please choose a JPG, PNG, or WebP image.".into());
    }

    let dir = custom_artwork_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create artwork cache dir: {e}"))?;

    let base = sanitize_id(game_id);
    for old_ext in ["jpg", "jpeg", "png", "webp"] {
        let old = dir.join(format!("{base}.{old_ext}"));
        if old.exists() {
            let _ = fs::remove_file(old);
        }
    }

    let dst = dir.join(format!("{base}.{ext}"));
    fs::copy(src, &dst).map_err(|e| format!("Failed to save custom artwork: {e}"))?;

    read_image_as_data_uri(&dst).ok_or_else(|| "Saved artwork could not be read back.".into())
}

pub fn save_custom_platform_icon(
    game_id: &str,
    source_image_path: &str,
) -> Result<String, String> {
    let src = Path::new(source_image_path);
    if !src.exists() || !src.is_file() {
        return Err("Selected icon image does not exist.".into());
    }
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();
    if !matches!(ext.as_str(), "jpg" | "jpeg" | "png" | "webp") {
        return Err("Please choose a PNG, JPG, or WebP icon image.".into());
    }

    let dir = custom_platform_icons_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create platform icons dir: {e}"))?;

    let base = sanitize_id(game_id);
    for old_ext in ["jpg", "jpeg", "png", "webp"] {
        let old = dir.join(format!("{base}.{old_ext}"));
        if old.exists() {
            let _ = fs::remove_file(old);
        }
    }

    let dst = dir.join(format!("{base}.{ext}"));
    fs::copy(src, &dst).map_err(|e| format!("Failed to save platform icon: {e}"))?;

    read_image_as_data_uri(&dst).ok_or_else(|| "Saved platform icon could not be read back.".into())
}

pub fn remove_custom_platform_icon(game_id: &str) {
    let dir = custom_platform_icons_dir();
    let base = sanitize_id(game_id);
    for ext in ["jpg", "jpeg", "png", "webp"] {
        let old = dir.join(format!("{base}.{ext}"));
        if old.exists() {
            let _ = fs::remove_file(old);
        }
    }
}

pub fn load_all_custom_platform_icons() -> HashMap<String, String> {
    let dir = custom_platform_icons_dir();
    let mut map = HashMap::new();
    let Ok(entries) = fs::read_dir(&dir) else {
        return map;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        if let Some(uri) = read_image_as_data_uri(&path) {
            map.insert(stem.to_string(), uri);
        }
    }
    map
}

pub fn save_custom_floating_logo_data_uri(
    game_id: &str,
    data_uri: &str,
) -> Result<String, String> {
    let bytes = decode_base64(data_uri)?;
    if bytes.is_empty() || bytes.len() > 8 * 1024 * 1024 {
        return Err("Logo image is empty or exceeds 8 MB.".into());
    }

    let (mime, ext) = if bytes.len() >= 8
        && bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A])
    {
        ("image/png", "png")
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        ("image/webp", "webp")
    } else if bytes.len() >= 3 && bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        ("image/jpeg", "jpg")
    } else {
        ("image/png", "png")
    };

    let dir = custom_floating_logos_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("Failed creating FloatingLogos dir: {e}"))?;

    let base = sanitize_id(game_id);
    for old_ext in ["png", "jpg", "jpeg", "webp"] {
        let old = dir.join(format!("{base}.{old_ext}"));
        if old.exists() {
            let _ = fs::remove_file(old);
        }
    }

    let dst = dir.join(format!("{base}.{ext}"));
    fs::write(&dst, &bytes).map_err(|e| format!("Failed saving custom floating logo: {e}"))?;
    Ok(format!("data:{mime};base64,{}", encode_base64(&bytes)))
}

pub fn remove_custom_floating_logo(game_id: &str) {
    let dir = custom_floating_logos_dir();
    let base = sanitize_id(game_id);
    for ext in ["png", "jpg", "jpeg", "webp"] {
        let old = dir.join(format!("{base}.{ext}"));
        if old.exists() {
            let _ = fs::remove_file(old);
        }
    }
}

pub fn load_all_custom_floating_logos() -> HashMap<String, String> {
    let dir = custom_floating_logos_dir();
    let mut map = HashMap::new();
    let Ok(entries) = fs::read_dir(&dir) else {
        return map;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        if let Some(uri) = read_image_as_data_uri(&path) {
            map.insert(stem.to_string(), uri);
        }
    }
    map
}

pub fn read_image_file_data_uri(image_path: &str) -> Result<String, String> {
    let p = Path::new(image_path);
    if !p.exists() || !p.is_file() {
        return Err("Selected image file does not exist.".into());
    }
    read_image_as_data_uri(p)
        .ok_or_else(|| "Unsupported or unreadable image file (choose PNG, JPG, or WebP under 8 MB).".into())
}

pub fn save_custom_artwork_png_base64(
    game_id: &str,
    data_uri_or_b64: &str,
) -> Result<String, String> {
    let bytes = decode_base64(data_uri_or_b64)?;
    if bytes.is_empty() || bytes.len() > 12 * 1024 * 1024 {
        return Err("Rendered cover image is empty or exceeds 12 MB.".into());
    }

    let dir = custom_artwork_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("Failed creating artwork cache dir: {e}"))?;

    let base = sanitize_id(game_id);
    for old_ext in ["jpg", "jpeg", "png", "webp"] {
        let old = dir.join(format!("{base}.{old_ext}"));
        if old.exists() {
            let _ = fs::remove_file(old);
        }
    }

    let dst = dir.join(format!("{base}.png"));
    fs::write(&dst, &bytes).map_err(|e| format!("Failed saving crafted cover: {e}"))?;
    Ok(format!("data:image/png;base64,{}", encode_base64(&bytes)))
}

pub fn reset_custom_artwork(game: &GameInfo) -> Option<String> {
    let dir = custom_artwork_dir();
    let base = sanitize_id(&game.id);
    for old_ext in ["jpg", "jpeg", "png", "webp"] {
        let old = dir.join(format!("{base}.{old_ext}"));
        if old.exists() {
            let _ = fs::remove_file(old);
        }
    }
    resolve_local_artwork(game)
}

/// Discovers local game photos (textless Steam hero art, capsules, headers, install-dir covers)
/// and official transparent game title logos (`logo.png`) for the Cover Studio editor.
/// When `textless_only` is true (3D floating tile mode), filters out text-bearing posters/headers
/// so only pure textless game art is listed.
pub fn list_game_photo_assets(game: &GameInfo, textless_only: bool) -> GamePhotoAssets {
    let has_custom_saved = find_custom_saved_artwork(&game.id).is_some();
    let mut photo_entries: Vec<(u32, String, PathBuf)> = Vec::new();
    let mut logo_entries: Vec<(u32, String, PathBuf)> = Vec::new();
    let mut seen_paths = std::collections::HashSet::<String>::new();

    let mut add_path = |path: PathBuf| {
        let norm = path.to_string_lossy().to_lowercase();
        if !seen_paths.insert(norm) || mime_for_ext(&path).is_none() {
            return;
        }
        let Ok(meta) = fs::metadata(&path) else {
            return;
        };
        if !meta.is_file() || meta.len() < 3072 || meta.len() > 8 * 1024 * 1024 {
            return;
        }
        let name = path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_lowercase();
        if name.contains("blur") {
            return;
        }

        if name.contains("logo") {
            let score = if name.contains("2x") {
                100
            } else if name.ends_with(".png") {
                90
            } else {
                70
            };
            let label = if name.contains("2x") {
                "Official Logo HD"
            } else {
                "Official Logo"
            };
            logo_entries.push((score, label.to_string(), path));
        } else {
            if textless_only && !name.contains("library_hero") {
                return;
            }
            // Prefer textless hero art FIRST in the Cover Studio because users can place any logo on it!
            let (score, label) = if name.contains("library_hero") {
                (110, "Game Key Art")
            } else if name.contains("library_600x900_2x") {
                (95, "Official Poster HD")
            } else if name.contains("library_600x900") {
                (90, "Official Poster")
            } else if name.contains("library_capsule") {
                (85, "Capsule Art")
            } else if name.contains("header") {
                (75, "Header Banner")
            } else if name.contains("capsule") {
                (70, "Store Banner")
            } else if name.contains("splash") {
                (80, "Splash Art")
            } else {
                (60, "Game Photo")
            };
            photo_entries.push((score, label.to_string(), path));
        }
    };

    if let Some(ref app_id) = game.steam_app_id {
        if let Some(steam_root) = find_steam_root() {
            let cache = steam_root.join("appcache").join("librarycache");
            let app_dir = cache.join(app_id);
            if app_dir.is_dir() {
                for entry in WalkDir::new(&app_dir).max_depth(3).into_iter().flatten() {
                    if entry.file_type().is_file() {
                        add_path(entry.into_path());
                    }
                }
            }
            for suffix in [
                "library_hero.jpg",
                "library_hero.png",
                "logo.png",
                "library_600x900.jpg",
                "library_capsule.jpg",
                "header.jpg",
            ] {
                let p = cache.join(format!("{app_id}_{suffix}"));
                if p.is_file() {
                    add_path(p);
                }
            }
        }
    }

    if let Some(folder_art) = find_folder_cover_artwork(&game.install_path) {
        add_path(folder_art);
    }

    photo_entries.sort_by(|a, b| b.0.cmp(&a.0));
    logo_entries.sort_by(|a, b| b.0.cmp(&a.0));

    let photos: Vec<GamePhotoCandidate> = photo_entries
        .into_iter()
        .take(6)
        .enumerate()
        .filter_map(|(i, (_, label, path))| {
            read_image_as_data_uri(&path).map(|data_uri| GamePhotoCandidate {
                id: format!("game_photo_{i}"),
                label,
                data_uri,
            })
        })
        .collect();

    let logos: Vec<GamePhotoCandidate> = logo_entries
        .into_iter()
        .take(3)
        .enumerate()
        .filter_map(|(i, (_, label, path))| {
            read_image_as_data_uri(&path).map(|data_uri| GamePhotoCandidate {
                id: format!("game_logo_{i}"),
                label,
                data_uri,
            })
        })
        .collect();

    GamePhotoAssets {
        photos,
        logos,
        has_custom_saved,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn steam_artwork_scoring_prefers_portrait_capsule_over_blur_and_tiny_icons() {
        assert!(score_steam_art_file(Path::new("tiny_hash.jpg"), 900).is_none());
        assert!(score_steam_art_file(Path::new("library_hero_blur.jpg"), 20_000).is_none());
        let capsule = score_steam_art_file(Path::new("library_capsule.jpg"), 58_000).unwrap();
        let hero = score_steam_art_file(Path::new("library_hero.jpg"), 217_000).unwrap();
        let box600 = score_steam_art_file(Path::new("library_600x900.jpg"), 45_000).unwrap();
        assert!(box600 > capsule);
        assert!(capsule > hero);
    }

    #[test]
    fn base64_encode_decode_roundtrip() {
        let sample = b"AsoRive PNG cover bytes \x00\x01\x7f\x80\xff!";
        let encoded = format!("data:image/png;base64,{}", encode_base64(sample));
        let decoded = decode_base64(&encoded).unwrap();
        assert_eq!(decoded, sample);
    }
}
