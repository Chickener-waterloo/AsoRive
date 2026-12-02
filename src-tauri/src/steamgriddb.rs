use crate::artwork::{
    encode_base64, find_custom_saved_artwork, read_image_as_data_uri, sanitize_id, SeparatedTileArt,
};
use crate::models::GameInfo;
use crate::settings::app_data_root;
use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Read;
use std::path::PathBuf;
use std::time::Duration;

const SGDB_API_BASE: &str = "https://www.steamgriddb.com/api/v2";
const MAX_IMAGE_BYTES: usize = 8 * 1024 * 1024;

static HTTP_AGENT: Lazy<ureq::Agent> = Lazy::new(|| {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(5))
        .timeout_read(Duration::from_secs(9))
        .timeout_write(Duration::from_secs(5))
        .user_agent("AsoRive/0.0.1 (+https://github.com/asorive)")
        .build()
});

#[derive(Debug, Clone, Serialize)]
pub struct RemoteArtItem {
    pub id: String,
    pub label: String,
    pub thumb_url: String,
    pub full_url: String,
    pub width: u32,
    pub height: u32,
    pub style: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct SteamGridDbAssetsResponse {
    pub has_api_key: bool,
    pub source: String,
    pub matched_game_name: Option<String>,
    pub matched_game_id: Option<u64>,
    pub grids: Vec<RemoteArtItem>,
    pub heroes: Vec<RemoteArtItem>,
    pub logos: Vec<RemoteArtItem>,
    pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
struct SgdbEnvelope<T> {
    success: bool,
    data: Option<T>,
}

#[derive(Debug, Deserialize)]
struct SgdbGame {
    id: u64,
    name: String,
    #[serde(default)]
    verified: bool,
}

#[derive(Debug, Clone, Deserialize)]
struct SgdbAsset {
    id: u64,
    #[serde(default)]
    score: i64,
    #[serde(default)]
    style: String,
    #[serde(default)]
    width: u32,
    #[serde(default)]
    height: u32,
    url: String,
    #[serde(default)]
    thumb: String,
}

#[derive(Debug, Deserialize)]
struct SteamStoreSearchResp {
    #[serde(default)]
    items: Vec<SteamStoreSearchItem>,
}

#[derive(Debug, Deserialize)]
struct SteamStoreSearchItem {
    id: u64,
    name: String,
}

pub fn online_artwork_cache_dir() -> PathBuf {
    app_data_root().join("ArtworkCache")
}

/// Checks if we already have a locally cached online cover for this game.
/// Prefers SteamGridDB covers (`sgdb_<id>`) over fallback store covers (`store_<id>`).
pub fn find_cached_online_artwork(game_id: &str) -> Option<PathBuf> {
    let dir = online_artwork_cache_dir();
    let base = sanitize_id(game_id);
    for prefix in ["sgdb_", "store_"] {
        for ext in ["jpg", "png", "webp"] {
            let p = dir.join(format!("{prefix}{base}.{ext}"));
            if p.is_file() {
                return Some(p);
            }
        }
    }
    None
}

fn find_cached_sgdb_artwork(game_id: &str) -> Option<PathBuf> {
    let dir = online_artwork_cache_dir();
    let base = sanitize_id(game_id);
    for ext in ["jpg", "png", "webp"] {
        let p = dir.join(format!("sgdb_{base}.{ext}"));
        if p.is_file() {
            return Some(p);
        }
    }
    None
}

fn find_cached_by_prefixes(game_id: &str, prefixes: &[&str]) -> Option<PathBuf> {
    let dir = online_artwork_cache_dir();
    let base = sanitize_id(game_id);
    for prefix in prefixes {
        for ext in ["png", "jpg", "webp"] {
            let p = dir.join(format!("{prefix}{base}.{ext}"));
            if p.is_file() {
                return Some(p);
            }
        }
    }
    None
}

pub fn find_cached_separated_art(game_id: &str) -> (Option<PathBuf>, Option<PathBuf>) {
    (
        find_cached_by_prefixes(game_id, &["sgdb_nologo_", "sgdb_hero_", "store_hero_"]),
        find_cached_by_prefixes(game_id, &["sgdb_logo_", "store_logo_"]),
    )
}

pub fn find_cached_nologo_grid(game_id: &str) -> Option<PathBuf> {
    find_cached_by_prefixes(game_id, &["sgdb_nologo_"])
}

fn save_cached_online_artwork(
    game_id: &str,
    prefix: &str,
    ext: &str,
    bytes: &[u8],
) -> Result<PathBuf, String> {
    let dir = online_artwork_cache_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("Failed creating ArtworkCache dir: {e}"))?;
    let base = sanitize_id(game_id);
    for old_ext in ["jpg", "png", "webp"] {
        let old = dir.join(format!("{prefix}{base}.{old_ext}"));
        if old.exists() {
            let _ = fs::remove_file(old);
        }
    }
    let dst = dir.join(format!("{prefix}{base}.{ext}"));
    fs::write(&dst, bytes).map_err(|e| format!("Failed writing cached artwork: {e}"))?;
    Ok(dst)
}

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for b in input.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{:02X}", b));
        }
    }
    out
}

pub fn clean_game_search_name(raw: &str) -> String {
    let mut s = raw
        .replace(['™', '®', '©'], "")
        .replace('_', " ")
        .trim()
        .to_string();

    // Strip common launcher suffixes like "(PC)", "[GOG]", "- Windows", etc.
    for suffix in [
        " (PC)",
        " [PC]",
        " (Windows)",
        " - Windows",
        " (GOG)",
        " [GOG]",
        " (Epic)",
        " Windows 10 Edition",
    ] {
        if s.to_lowercase().ends_with(&suffix.to_lowercase()) {
            let new_len = s.len().saturating_sub(suffix.len());
            s.truncate(new_len);
            s = s.trim().to_string();
        }
    }

    // Collapse multiple spaces
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn normalize_title_key(s: &str) -> String {
    clean_game_search_name(s)
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { ' ' })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn score_title_match(query: &str, candidate: &str) -> u32 {
    let q = normalize_title_key(query);
    let c = normalize_title_key(candidate);
    if q.is_empty() || c.is_empty() {
        return 0;
    }
    if q == c {
        return 100;
    }
    if c.starts_with(&q) || q.starts_with(&c) {
        let shorter = q.len().min(c.len()) as f32;
        let longer = q.len().max(c.len()) as f32;
        return 75 + ((shorter / longer) * 20.0) as u32;
    }

    let q_words: HashSet<&str> = q.split_whitespace().collect();
    let c_words: HashSet<&str> = c.split_whitespace().collect();
    let inter = q_words.intersection(&c_words).count() as f32;
    let union = q_words.union(&c_words).count().max(1) as f32;
    ((inter / union) * 85.0) as u32
}

pub fn is_allowed_artwork_url(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://") else {
        return false;
    };
    let host = rest
        .split('/')
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    matches!(
        host.as_str(),
        "cdn2.steamgriddb.com"
            | "cdn.steamgriddb.com"
            | "shared.fastly.steamstatic.com"
            | "shared.akamai.steamstatic.com"
            | "cdn.cloudflare.steamstatic.com"
            | "cdn.akamai.steamstatic.com"
            | "steamcdn-a.akamaihd.net"
    )
}

fn detect_image_mime_and_ext(bytes: &[u8]) -> Option<(&'static str, &'static str)> {
    if bytes.len() < 12 {
        return None;
    }
    if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        Some(("image/png", "png"))
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some(("image/jpeg", "jpg"))
    } else if &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some(("image/webp", "webp"))
    } else {
        None
    }
}

fn download_remote_image_bytes(
    url: &str,
) -> Result<(Vec<u8>, &'static str, &'static str), String> {
    if !is_allowed_artwork_url(url) {
        return Err("Blocked artwork URL from untrusted host.".into());
    }
    let resp = HTTP_AGENT
        .get(url)
        .call()
        .map_err(|e| format!("Failed downloading image: {e}"))?;

    let mut bytes = Vec::new();
    resp.into_reader()
        .take((MAX_IMAGE_BYTES + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("Failed reading image response: {e}"))?;

    if bytes.len() > MAX_IMAGE_BYTES {
        return Err("Remote artwork exceeds 8 MB limit.".into());
    }
    let (mime, ext) = detect_image_mime_and_ext(&bytes)
        .ok_or_else(|| "Remote file is not a valid PNG, JPEG, or WebP image.".to_string())?;
    Ok((bytes, mime, ext))
}

pub fn fetch_remote_image_data_uri(url: &str) -> Result<String, String> {
    let (bytes, mime, _) = download_remote_image_bytes(url)?;
    Ok(format!("data:{mime};base64,{}", encode_base64(&bytes)))
}

fn sgdb_get_json<T: for<'de> Deserialize<'de>>(api_key: &str, path: &str) -> Result<T, String> {
    let url = format!("{SGDB_API_BASE}{path}");
    let key = api_key.trim();
    if key.is_empty() {
        return Err("SteamGridDB API key is empty.".into());
    }

    match HTTP_AGENT
        .get(&url)
        .set("Authorization", &format!("Bearer {key}"))
        .set("Accept", "application/json")
        .call()
    {
        Ok(resp) => {
            let text = resp
                .into_string()
                .map_err(|e| format!("Failed reading SteamGridDB response: {e}"))?;
            let env: SgdbEnvelope<T> = serde_json::from_str(&text)
                .map_err(|e| format!("Invalid SteamGridDB JSON: {e}"))?;
            if !env.success {
                return Err("SteamGridDB reported an unsuccessful response.".into());
            }
            env.data
                .ok_or_else(|| "SteamGridDB returned no data.".into())
        }
        Err(ureq::Error::Status(401, _)) | Err(ureq::Error::Status(403, _)) => Err(
            "Invalid SteamGridDB API key — check your key at steamgriddb.com/profile/preferences/api."
                .into(),
        ),
        Err(ureq::Error::Status(404, _)) => Err("Not found on SteamGridDB.".into()),
        Err(ureq::Error::Status(429, _)) => {
            Err("SteamGridDB rate limit reached — please wait a moment and try again.".into())
        }
        Err(e) => Err(format!("Could not reach SteamGridDB: {e}")),
    }
}

pub fn validate_api_key(api_key: &str) -> Result<(), String> {
    let key = api_key.trim();
    if key.is_empty() {
        return Ok(());
    }
    let _: Vec<SgdbGame> = sgdb_get_json(key, "/search/autocomplete/Portal")?;
    Ok(())
}

fn resolve_sgdb_game(
    api_key: &str,
    query: &str,
    steam_app_id: Option<&str>,
) -> Result<Option<SgdbGame>, String> {
    // Direct exact lookup when we already know the Steam AppID and user didn't type a custom query
    if let Some(app_id) = steam_app_id {
        if let Ok(game) = sgdb_get_json::<SgdbGame>(api_key, &format!("/games/steam/{app_id}")) {
            return Ok(Some(game));
        }
    }

    let cleaned = clean_game_search_name(query);
    if cleaned.is_empty() {
        return Ok(None);
    }

    let encoded = percent_encode(&cleaned);
    let results: Vec<SgdbGame> =
        sgdb_get_json(api_key, &format!("/search/autocomplete/{encoded}"))?;
    if results.is_empty() {
        return Ok(None);
    }

    let best = results.into_iter().max_by_key(|g| {
        let base = score_title_match(&cleaned, &g.name);
        let verified_bonus = if g.verified { 6 } else { 0 };
        base + verified_bonus
    });
    Ok(best)
}

fn fetch_sgdb_grids(api_key: &str, sgdb_id: u64) -> Vec<SgdbAsset> {
    let mut items = sgdb_get_json::<Vec<SgdbAsset>>(
        api_key,
        &format!(
            "/grids/game/{sgdb_id}?dimensions=600x900,342x482,660x930&types=static&nsfw=false&humor=false"
        ),
    )
    .unwrap_or_default();

    if items.is_empty() {
        items = sgdb_get_json::<Vec<SgdbAsset>>(
            api_key,
            &format!("/grids/game/{sgdb_id}?types=static&nsfw=false&humor=false"),
        )
        .unwrap_or_default();
    }

    // Prefer crisp vertical portrait grids (600x900) and highest community score
    items.sort_by(|a, b| {
        let a_portrait = a.height > a.width;
        let b_portrait = b.height > b.width;
        b_portrait
            .cmp(&a_portrait)
            .then_with(|| (b.width == 600 && b.height == 900).cmp(&(a.width == 600 && a.height == 900)))
            .then_with(|| b.score.cmp(&a.score))
    });
    items
}

fn fetch_sgdb_heroes(api_key: &str, sgdb_id: u64) -> Vec<SgdbAsset> {
    let mut items = sgdb_get_json::<Vec<SgdbAsset>>(
        api_key,
        &format!("/heroes/game/{sgdb_id}?types=static&nsfw=false&humor=false"),
    )
    .unwrap_or_default();
    // Prefer sharp clean game art over pre-blurred backgrounds
    let sharp: Vec<SgdbAsset> = items
        .iter()
        .filter(|a| !a.style.eq_ignore_ascii_case("blurred"))
        .cloned()
        .collect();
    if !sharp.is_empty() {
        items = sharp;
    }
    items.sort_by(|a, b| b.score.cmp(&a.score));
    items
}

fn filter_strict_nologo_grids(items: Vec<SgdbAsset>) -> Vec<SgdbAsset> {
    let mut clean: Vec<SgdbAsset> = items
        .into_iter()
        .filter(|a| a.style.eq_ignore_ascii_case("no_logo"))
        .collect();
    clean.sort_by(|a, b| {
        let a_portrait = a.height > a.width;
        let b_portrait = b.height > b.width;
        b_portrait
            .cmp(&a_portrait)
            .then_with(|| (b.width == 600 && b.height == 900).cmp(&(a.width == 600 && a.height == 900)))
            .then_with(|| b.score.cmp(&a.score))
    });
    clean
}

/// Fetches SteamGridDB portrait vertical grids specifically flagged `styles=no_logo`
/// (zero baked-in title text, ideal 600x900 framing for tiles with a floating 3D title).
fn fetch_sgdb_nologo_grids(api_key: &str, sgdb_id: u64) -> Vec<SgdbAsset> {
    let items = sgdb_get_json::<Vec<SgdbAsset>>(
        api_key,
        &format!(
            "/grids/game/{sgdb_id}?styles=no_logo&dimensions=600x900,342x482,660x930&types=static&nsfw=false&humor=false"
        ),
    )
    .unwrap_or_default();
    filter_strict_nologo_grids(items)
}

/// Fetches official textless in-game screenshots from Steam's public appdetails API
/// as clean text-free game art whenever `library_hero.jpg` isn't available or in 3D mode.
fn lookup_steam_store_screenshots(app_id: u64, limit: usize) -> Vec<String> {
    let url = format!(
        "https://store.steampowered.com/api/appdetails?appids={app_id}&filters=screenshots"
    );
    let Ok(resp) = HTTP_AGENT.get(&url).call() else {
        return Vec::new();
    };
    let Ok(text) = resp.into_string() else {
        return Vec::new();
    };
    let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) else {
        return Vec::new();
    };
    let Some(entry) = v.get(app_id.to_string()) else {
        return Vec::new();
    };
    if !entry.get("success").and_then(|s| s.as_bool()).unwrap_or(false) {
        return Vec::new();
    }
    let Some(shots) = entry
        .get("data")
        .and_then(|d| d.get("screenshots"))
        .and_then(|s| s.as_array())
    else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for shot in shots.iter().take(limit.max(1) * 2) {
        if let Some(u) = shot
            .get("path_thumbnail")
            .or_else(|| shot.get("path_full"))
            .and_then(|x| x.as_str())
        {
            if is_allowed_artwork_url(u) {
                out.push(u.to_string());
                if out.len() >= limit {
                    break;
                }
            }
        }
    }
    out
}

fn lookup_steam_store_screenshot(app_id: u64) -> Option<String> {
    lookup_steam_store_screenshots(app_id, 1).into_iter().next()
}

fn fetch_sgdb_logos(api_key: &str, sgdb_id: u64) -> Vec<SgdbAsset> {
    let mut items = sgdb_get_json::<Vec<SgdbAsset>>(
        api_key,
        &format!("/logos/game/{sgdb_id}?types=static&nsfw=false&humor=false"),
    )
    .unwrap_or_default();
    items.sort_by(|a, b| b.score.cmp(&a.score));
    items
}

fn to_remote_art_items(prefix: &str, label_kind: &str, assets: Vec<SgdbAsset>, limit: usize) -> Vec<RemoteArtItem> {
    assets
        .into_iter()
        .filter(|a| is_allowed_artwork_url(&a.url))
        .take(limit)
        .enumerate()
        .map(|(idx, a)| {
            let thumb = if is_allowed_artwork_url(&a.thumb) {
                a.thumb
            } else {
                a.url.clone()
            };
            let style_tag = if a.style.is_empty() {
                label_kind.to_string()
            } else {
                let pretty = a.style.replace('_', " ");
                let mut ch = pretty.chars();
                match ch.next() {
                    Some(first) => format!("{}{}", first.to_uppercase(), ch.as_str()),
                    None => label_kind.to_string(),
                }
            };
            RemoteArtItem {
                id: format!("{prefix}_{}_{idx}", a.id),
                label: style_tag,
                thumb_url: thumb,
                full_url: a.url,
                width: a.width,
                height: a.height,
                style: a.style,
            }
        })
        .collect()
}

/// Zero-config fallback for non-Steam multi-platform games when no SteamGridDB API key is set:
/// queries Steam's official public Store Search JSON API with strict normalized title matching.
fn lookup_steam_store_appid(game_name: &str) -> Option<(u64, String)> {
    let cleaned = clean_game_search_name(game_name);
    if cleaned.len() < 2 {
        return None;
    }
    let encoded = percent_encode(&cleaned);
    let url = format!(
        "https://store.steampowered.com/api/storesearch/?term={encoded}&l=english&cc=US"
    );
    let resp = HTTP_AGENT.get(&url).call().ok()?;
    let text = resp.into_string().ok()?;
    let parsed: SteamStoreSearchResp = serde_json::from_str(&text).ok()?;

    let mut best: Option<(u32, u64, String)> = None;
    for item in parsed.items {
        let score = score_title_match(&cleaned, &item.name);
        if score >= 72 {
            let replace = match &best {
                None => true,
                Some((bs, _, _)) => score > *bs,
            };
            if replace {
                best = Some((score, item.id, item.name));
            }
        }
    }
    best.map(|(_, id, name)| (id, name))
}

fn fetch_best_cover_for_game(game: &GameInfo, api_key: &str) -> Option<String> {
    // Never overwrite user's hand-crafted or custom-uploaded cover
    if find_custom_saved_artwork(&game.id).is_some() {
        return None;
    }

    let trimmed_key = api_key.trim();

    // 1. Primary path: Official SteamGridDB API v2 (covers ALL platforms & exclusives!)
    if !trimmed_key.is_empty() {
        if let Some(cached) = find_cached_sgdb_artwork(&game.id) {
            return read_image_as_data_uri(&cached);
        }

        if let Ok(Some(sgdb_game)) =
            resolve_sgdb_game(trimmed_key, &game.name, game.steam_app_id.as_deref())
        {
            let grids = fetch_sgdb_grids(trimmed_key, sgdb_game.id);
            for grid in grids.into_iter().take(3) {
                let candidate_urls = [grid.url.as_str(), grid.thumb.as_str()];
                for url in candidate_urls {
                    if let Ok((bytes, mime, ext)) = download_remote_image_bytes(url) {
                        let _ = save_cached_online_artwork(&game.id, "sgdb_", ext, &bytes);
                        return Some(format!("data:{mime};base64,{}", encode_base64(&bytes)));
                    }
                }
            }
        }
    }

    // 2. Fallback path (no API key yet or SteamGridDB returned no grid): check existing cache first
    if let Some(cached) = find_cached_online_artwork(&game.id) {
        return read_image_as_data_uri(&cached);
    }

    // 3. Public Steam Store catalog fallback for multi-platform games (Epic/GOG/EA/Ubisoft/Xbox)
    if game.steam_app_id.is_none() {
        if let Some((app_id, _)) = lookup_steam_store_appid(&game.name) {
            let urls = [
                format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{app_id}/library_600x900_2x.jpg"),
                format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{app_id}/library_600x900.jpg"),
                format!("https://cdn.cloudflare.steamstatic.com/steam/apps/{app_id}/library_600x900.jpg"),
                format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{app_id}/header.jpg"),
            ];
            for url in urls {
                if let Ok((bytes, mime, ext)) = download_remote_image_bytes(&url) {
                    let _ = save_cached_online_artwork(&game.id, "store_", ext, &bytes);
                    return Some(format!("data:{mime};base64,{}", encode_base64(&bytes)));
                }
            }
        }
    }

    None
}

/// Fetches portrait tile covers from SteamGridDB (with automatic fallback) for non-Steam games
/// using a polite 4-worker parallel pool and caches every downloaded cover locally on disk.
pub fn fetch_online_artwork_batch(
    games: &[GameInfo],
    api_key: &str,
) -> HashMap<String, String> {
    if games.is_empty() {
        return HashMap::new();
    }

    let pool = rayon::ThreadPoolBuilder::new()
        .num_threads(4)
        .build()
        .ok();

    let run = || {
        use rayon::prelude::*;
        games
            .par_iter()
            .filter_map(|g| {
                fetch_best_cover_for_game(g, api_key).map(|uri| (g.id.clone(), uri))
            })
            .collect::<HashMap<String, String>>()
    };

    if let Some(p) = pool {
        p.install(run)
    } else {
        run()
    }
}

fn fetch_separated_for_game(game: &GameInfo, api_key: &str) -> Option<SeparatedTileArt> {
    let has_custom = find_custom_saved_artwork(&game.id).is_some();
    let trimmed_key = api_key.trim();

    let mut hero_uri: Option<String> = None;
    let mut logo_uri: Option<String> = None;

    // 1. Primary: SteamGridDB textless portrait `no_logo` Grids → Heroes + transparent Logos
    if !trimmed_key.is_empty() {
        if let Some(p) = find_cached_by_prefixes(&game.id, &["sgdb_nologo_", "sgdb_hero_"]) {
            hero_uri = read_image_as_data_uri(&p);
        }
        if let Some(p) = find_cached_by_prefixes(&game.id, &["sgdb_logo_"]) {
            logo_uri = read_image_as_data_uri(&p);
        }

        if hero_uri.is_none() || logo_uri.is_none() {
            if let Ok(Some(matched)) =
                resolve_sgdb_game(trimmed_key, &game.name, game.steam_app_id.as_deref())
            {
                if hero_uri.is_none() {
                    // First try vertical textless `no_logo` portrait grids (best framing + zero text!)
                    let nologo = fetch_sgdb_nologo_grids(trimmed_key, matched.id);
                    for g in nologo.into_iter().take(2) {
                        for url in [g.url.as_str(), g.thumb.as_str()] {
                            if let Ok((bytes, mime, ext)) = download_remote_image_bytes(url) {
                                let _ = save_cached_online_artwork(
                                    &game.id,
                                    "sgdb_nologo_",
                                    ext,
                                    &bytes,
                                );
                                hero_uri =
                                    Some(format!("data:{mime};base64,{}", encode_base64(&bytes)));
                                break;
                            }
                        }
                        if hero_uri.is_some() {
                            break;
                        }
                    }

                    // Otherwise fall back to SteamGridDB textless Heroes (key art)
                    if hero_uri.is_none() {
                        let heroes = fetch_sgdb_heroes(trimmed_key, matched.id);
                        for h in heroes.into_iter().take(2) {
                            for url in [h.url.as_str(), h.thumb.as_str()] {
                                if let Ok((bytes, mime, ext)) = download_remote_image_bytes(url) {
                                    let _ = save_cached_online_artwork(
                                        &game.id,
                                        "sgdb_hero_",
                                        ext,
                                        &bytes,
                                    );
                                    hero_uri = Some(format!(
                                        "data:{mime};base64,{}",
                                        encode_base64(&bytes)
                                    ));
                                    break;
                                }
                            }
                            if hero_uri.is_some() {
                                break;
                            }
                        }
                    }
                }

                if logo_uri.is_none() {
                    let logos = fetch_sgdb_logos(trimmed_key, matched.id);
                    for l in logos.into_iter().take(2) {
                        for url in [l.url.as_str(), l.thumb.as_str()] {
                            if let Ok((bytes, mime, ext)) = download_remote_image_bytes(url) {
                                let _ = save_cached_online_artwork(
                                    &game.id,
                                    "sgdb_logo_",
                                    ext,
                                    &bytes,
                                );
                                logo_uri =
                                    Some(format!("data:{mime};base64,{}", encode_base64(&bytes)));
                                break;
                            }
                        }
                        if logo_uri.is_some() {
                            break;
                        }
                    }
                }
            }
        }
    }

    // 2. Fallback: existing disk cache or Steam public CDN `library_hero.jpg` / Screenshot + `logo.png`
    if hero_uri.is_none() {
        if let Some(p) = find_cached_by_prefixes(&game.id, &["store_hero_"]) {
            hero_uri = read_image_as_data_uri(&p);
        }
    }
    if logo_uri.is_none() {
        if let Some(p) = find_cached_by_prefixes(&game.id, &["store_logo_"]) {
            logo_uri = read_image_as_data_uri(&p);
        }
    }

    if hero_uri.is_none() || logo_uri.is_none() {
        let resolved_appid = game
            .steam_app_id
            .as_deref()
            .and_then(|s| s.parse::<u64>().ok())
            .or_else(|| lookup_steam_store_appid(&game.name).map(|(id, _)| id));

        if let Some(app_id) = resolved_appid {
            let base = format!(
                "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{app_id}"
            );
            if hero_uri.is_none() {
                for suffix in ["library_hero_2x.jpg", "library_hero.jpg"] {
                    let url = format!("{base}/{suffix}");
                    if let Ok((bytes, mime, ext)) = download_remote_image_bytes(&url) {
                        let _ =
                            save_cached_online_artwork(&game.id, "store_hero_", ext, &bytes);
                        hero_uri =
                            Some(format!("data:{mime};base64,{}", encode_base64(&bytes)));
                        break;
                    }
                }
            }
            if hero_uri.is_none() {
                if let Some(shot_url) = lookup_steam_store_screenshot(app_id) {
                    if let Ok((bytes, mime, ext)) = download_remote_image_bytes(&shot_url) {
                        let _ =
                            save_cached_online_artwork(&game.id, "store_hero_", ext, &bytes);
                        hero_uri =
                            Some(format!("data:{mime};base64,{}", encode_base64(&bytes)));
                    }
                }
            }
            if logo_uri.is_none() {
                for suffix in ["logo_2x.png", "logo.png"] {
                    let url = format!("{base}/{suffix}");
                    if let Ok((bytes, mime, ext)) = download_remote_image_bytes(&url) {
                        let _ =
                            save_cached_online_artwork(&game.id, "store_logo_", ext, &bytes);
                        logo_uri =
                            Some(format!("data:{mime};base64,{}", encode_base64(&bytes)));
                        break;
                    }
                }
            }
        }
    }

    if hero_uri.is_none() && logo_uri.is_none() {
        return None;
    }

    Some(SeparatedTileArt {
        hero: hero_uri,
        logo: logo_uri,
        has_custom,
    })
}

/// Fetches textless hero backgrounds and transparent game logos online in parallel (4 workers)
/// when the user enables Interactive Floating Tile Titles in Settings.
pub fn fetch_separated_online_art_batch(
    games: &[GameInfo],
    api_key: &str,
) -> HashMap<String, SeparatedTileArt> {
    if games.is_empty() {
        return HashMap::new();
    }

    let pool = rayon::ThreadPoolBuilder::new()
        .num_threads(4)
        .build()
        .ok();

    let run = || {
        use rayon::prelude::*;
        games
            .par_iter()
            .filter_map(|g| {
                fetch_separated_for_game(g, api_key).map(|art| (g.id.clone(), art))
            })
            .collect::<HashMap<String, SeparatedTileArt>>()
    };

    if let Some(p) = pool {
        p.install(run)
    } else {
        run()
    }
}

/// Searches SteamGridDB for Grids (posters), Heroes (textless key art), and Official Logos
/// for the Cover Studio editor. When `textless_only` is true (3D Floating Title mode),
/// strips all text-bearing grids/posters/headers so ONLY pure textless game art is returned.
pub fn search_steamgriddb_assets(
    game: &GameInfo,
    custom_query: Option<&str>,
    api_key: &str,
    textless_only: bool,
) -> SteamGridDbAssetsResponse {
    let trimmed_key = api_key.trim();
    let custom_q = custom_query.map(|s| s.trim()).filter(|s| !s.is_empty());
    let effective_query = custom_q.unwrap_or(&game.name);

    if !trimmed_key.is_empty() {
        let steam_id_hint = if custom_q.is_some() {
            None
        } else {
            game.steam_app_id.as_deref()
        };

        match resolve_sgdb_game(trimmed_key, effective_query, steam_id_hint) {
            Ok(Some(matched)) => {
                let sgdb_id = matched.id;
                let (grids_raw, heroes_raw, logos_raw) = std::thread::scope(|s| {
                    let t_grids = s.spawn(|| {
                        if textless_only {
                            fetch_sgdb_nologo_grids(trimmed_key, sgdb_id)
                        } else {
                            fetch_sgdb_grids(trimmed_key, sgdb_id)
                        }
                    });
                    let t_heroes = s.spawn(|| fetch_sgdb_heroes(trimmed_key, sgdb_id));
                    let t_logos = s.spawn(|| fetch_sgdb_logos(trimmed_key, sgdb_id));
                    (
                        t_grids.join().unwrap_or_default(),
                        t_heroes.join().unwrap_or_default(),
                        t_logos.join().unwrap_or_default(),
                    )
                });

                return SteamGridDbAssetsResponse {
                    has_api_key: true,
                    source: "steamgriddb".into(),
                    matched_game_name: Some(matched.name),
                    matched_game_id: Some(sgdb_id),
                    grids: to_remote_art_items(
                        "sgdb_grid",
                        if textless_only { "No-Logo Art" } else { "Grid" },
                        grids_raw,
                        8,
                    ),
                    heroes: to_remote_art_items("sgdb_hero", "Key Art", heroes_raw, 6),
                    logos: to_remote_art_items("sgdb_logo", "Logo", logos_raw, 6),
                    error: None,
                };
            }
            Ok(None) => {
                return SteamGridDbAssetsResponse {
                    has_api_key: true,
                    source: "steamgriddb".into(),
                    matched_game_name: None,
                    matched_game_id: None,
                    grids: Vec::new(),
                    heroes: Vec::new(),
                    logos: Vec::new(),
                    error: Some(format!("No SteamGridDB match found for \"{effective_query}\".")),
                };
            }
            Err(err) => {
                return SteamGridDbAssetsResponse {
                    has_api_key: true,
                    source: "steamgriddb".into(),
                    matched_game_name: None,
                    matched_game_id: None,
                    grids: Vec::new(),
                    heroes: Vec::new(),
                    logos: Vec::new(),
                    error: Some(err),
                };
            }
        }
    }

    // No SteamGridDB API key configured yet — check Steam public Store catalog for free fallback art
    let fallback_match = if custom_q.is_none() {
        game.steam_app_id
            .as_deref()
            .and_then(|s| s.parse::<u64>().ok())
            .map(|id| (id, game.name.clone()))
            .or_else(|| lookup_steam_store_appid(effective_query))
    } else {
        lookup_steam_store_appid(effective_query)
    };

    if let Some((app_id, matched_name)) = fallback_match {
        let base = format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{app_id}");
        let poster_url = format!("{base}/library_600x900_2x.jpg");
        let hero_url = format!("{base}/library_hero.jpg");
        let header_url = format!("{base}/header.jpg");
        let logo_url = format!("{base}/logo.png");

        let mut grids = Vec::new();
        let mut heroes = Vec::new();
        let mut logos = Vec::new();

        let check_exists = |u: &str| -> bool {
            HTTP_AGENT
                .head(u)
                .call()
                .map(|r| r.status() == 200)
                .unwrap_or(false)
        };

        let (has_poster, has_hero, has_header, has_logo, shots) = std::thread::scope(|s| {
            let a = s.spawn(|| !textless_only && check_exists(&poster_url));
            let b = s.spawn(|| check_exists(&hero_url));
            let c = s.spawn(|| !textless_only && check_exists(&header_url));
            let d = s.spawn(|| check_exists(&logo_url));
            let e = s.spawn(|| {
                if textless_only {
                    lookup_steam_store_screenshots(app_id, 4)
                } else {
                    Vec::new()
                }
            });
            (
                a.join().unwrap_or(false),
                b.join().unwrap_or(false),
                c.join().unwrap_or(false),
                d.join().unwrap_or(false),
                e.join().unwrap_or_default(),
            )
        });

        if has_poster {
            grids.push(RemoteArtItem {
                id: format!("steam_poster_{app_id}"),
                label: "Official Poster".into(),
                thumb_url: poster_url.clone(),
                full_url: poster_url,
                width: 600,
                height: 900,
                style: "official".into(),
            });
        }
        if has_hero {
            heroes.push(RemoteArtItem {
                id: format!("steam_hero_{app_id}"),
                label: "Key Art".into(),
                thumb_url: hero_url.clone(),
                full_url: hero_url,
                width: 1920,
                height: 620,
                style: "official".into(),
            });
        }
        if has_header {
            heroes.push(RemoteArtItem {
                id: format!("steam_header_{app_id}"),
                label: "Header Art".into(),
                thumb_url: header_url.clone(),
                full_url: header_url,
                width: 460,
                height: 215,
                style: "official".into(),
            });
        }
        for (idx, shot_url) in shots.into_iter().enumerate() {
            heroes.push(RemoteArtItem {
                id: format!("steam_shot_{app_id}_{idx}"),
                label: format!("Game Art {}", idx + 1),
                thumb_url: shot_url.clone(),
                full_url: shot_url,
                width: 1280,
                height: 720,
                style: "screenshot".into(),
            });
        }
        if has_logo {
            logos.push(RemoteArtItem {
                id: format!("steam_logo_{app_id}"),
                label: "Official Logo".into(),
                thumb_url: logo_url.clone(),
                full_url: logo_url,
                width: 600,
                height: 200,
                style: "official".into(),
            });
        }

        return SteamGridDbAssetsResponse {
            has_api_key: false,
            source: "steam_catalog_fallback".into(),
            matched_game_name: Some(matched_name),
            matched_game_id: Some(app_id),
            grids,
            heroes,
            logos,
            error: None,
        };
    }

    SteamGridDbAssetsResponse {
        has_api_key: false,
        source: "none".into(),
        matched_game_name: None,
        matched_game_id: None,
        grids: Vec::new(),
        heroes: Vec::new(),
        logos: Vec::new(),
        error: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn title_cleaning_and_matching_scores_accurately() {
        assert_eq!(clean_game_search_name("Cyberpunk 2077™ (GOG)"), "Cyberpunk 2077");
        assert_eq!(clean_game_search_name("Alan_Wake_2 [PC]"), "Alan Wake 2");
        assert_eq!(score_title_match("Cyberpunk 2077", "Cyberpunk 2077"), 100);
        assert!(score_title_match("Hades", "Hades II") < 100);
        assert!(score_title_match("Grand Theft Auto V", "Grand Theft Auto V Enhanced") >= 80);
        assert!(score_title_match("Valorant", "Portal 2") < 20);
    }

    #[test]
    fn allowed_artwork_url_blocks_untrusted_hosts() {
        assert!(is_allowed_artwork_url("https://cdn2.steamgriddb.com/grid/abc.png"));
        assert!(is_allowed_artwork_url("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1091500/library_600x900.jpg"));
        assert!(!is_allowed_artwork_url("http://cdn2.steamgriddb.com/grid/abc.png"));
        assert!(!is_allowed_artwork_url("https://evil.example.com/a.png"));
        assert!(!is_allowed_artwork_url("file:///C:/Windows/win.ini"));
    }

    #[test]
    fn detects_png_jpeg_and_webp_magic_bytes() {
        assert_eq!(
            detect_image_mime_and_ext(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0]),
            Some(("image/png", "png"))
        );
        assert_eq!(
            detect_image_mime_and_ext(&[0xFF, 0xD8, 0xFF, 0xE0, 0, 0, 0, 0, 0, 0, 0, 0]),
            Some(("image/jpeg", "jpg"))
        );
        assert_eq!(
            detect_image_mime_and_ext(b"RIFF1234WEBP"),
            Some(("image/webp", "webp"))
        );
        assert_eq!(detect_image_mime_and_ext(b"<html>not img</html>"), None);
    }

    #[test]
    fn strict_nologo_filter_removes_all_text_bearing_steamgriddb_grids() {
        let raw = vec![
            SgdbAsset {
                id: 1,
                score: 90,
                style: "alternate".into(),
                width: 600,
                height: 900,
                url: "https://cdn2.steamgriddb.com/grid/text1.png".into(),
                thumb: String::new(),
            },
            SgdbAsset {
                id: 2,
                score: 40,
                style: "no_logo".into(),
                width: 600,
                height: 900,
                url: "https://cdn2.steamgriddb.com/grid/clean.png".into(),
                thumb: String::new(),
            },
            SgdbAsset {
                id: 3,
                score: 120,
                style: "white_logo".into(),
                width: 600,
                height: 900,
                url: "https://cdn2.steamgriddb.com/grid/text2.png".into(),
                thumb: String::new(),
            },
        ];
        let filtered = filter_strict_nologo_grids(raw);
        assert_eq!(filtered.len(), 1);
        assert_eq!(filtered[0].id, 2);
    }
}
