use crate::models::{
    AppSettings, PurgeAllReport, QuarantineBatch, QuarantineEntry, RemovalMode, RestoreReport,
    TrimReport, TrimRequest,
};
use crate::settings::{load_settings, save_settings};
use chrono::Utc;
use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;

fn move_file_cross_drive(src: &Path, dst: &Path) -> Result<(), String> {
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create destination folder: {e}"))?;
    }

    if fs::rename(src, dst).is_ok() {
        return Ok(());
    }

    // Fallback for cross-drive moves (e.g., D: -> C:): copy, verify size, remove source
    let expected_len = fs::metadata(src)
        .map_err(|e| format!("Failed to stat source file: {e}"))?
        .len();
    let copied = fs::copy(src, dst).map_err(|e| format!("Failed to copy file across drives: {e}"))?;
    if copied != expected_len {
        let _ = fs::remove_file(dst);
        return Err(format!(
            "Cross-drive copy size mismatch (expected {expected_len}, copied {copied})"
        ));
    }
    fs::remove_file(src).map_err(|e| format!("Copied file but failed to remove original: {e}"))?;
    Ok(())
}

fn ensure_inside_canon_root(canon_root: &Path, target: &Path) -> Result<PathBuf, String> {
    let canon_target = fs::canonicalize(target)
        .map_err(|e| format!("File not found or inaccessible: {e}"))?;
    if !canon_target.starts_with(canon_root) {
        return Err("Refused to modify file outside the selected game folder.".into());
    }
    Ok(canon_target)
}

fn write_batch_manifest(batch_dir: &Path, batch: &QuarantineBatch) -> Result<(), String> {
    let manifest_path = batch_dir.join("manifest.json");
    let json = serde_json::to_string_pretty(batch)
        .map_err(|e| format!("Failed to serialize quarantine manifest: {e}"))?;
    fs::write(manifest_path, json).map_err(|e| format!("Failed to write quarantine manifest: {e}"))
}

pub fn execute_trim(req: &TrimRequest, settings: &mut AppSettings) -> Result<TrimReport, String> {
    let game_root = Path::new(&req.game_path);
    if !game_root.exists() || !game_root.is_dir() {
        return Err("Game directory no longer exists.".into());
    }
    if req.files.is_empty() {
        return Err("No files selected to trim.".into());
    }
    let canon_root = fs::canonicalize(game_root)
        .map_err(|e| format!("Invalid game directory: {e}"))?;

    let mut processed_count = 0usize;
    let mut failed_count = 0usize;
    let mut bytes_reclaimed = 0u64;
    let mut errors: Vec<String> = Vec::new();

    let batch_id = if req.mode == RemovalMode::Quarantine {
        Some(format!(
            "{}_{}",
            Utc::now().format("%Y%m%d_%H%M%S"),
            &Uuid::new_v4().to_string()[..8]
        ))
    } else {
        None
    };

    let quarantine_batch_dir = batch_id
        .as_ref()
        .map(|id| PathBuf::from(&settings.quarantine_dir).join(id));

    if let Some(ref qdir) = quarantine_batch_dir {
        fs::create_dir_all(qdir)
            .map_err(|e| format!("Failed to create quarantine folder: {e}"))?;
    }

    let mut quarantine_entries: Vec<QuarantineEntry> = Vec::new();
    let mut seen_canon_paths: std::collections::HashSet<PathBuf> =
        std::collections::HashSet::with_capacity(req.files.len());

    for file in &req.files {
        let src = Path::new(&file.full_path);
        let canon_src = match ensure_inside_canon_root(&canon_root, src) {
            Ok(p) => p,
            Err(e) => {
                failed_count += 1;
                errors.push(format!("{}: {}", file.relative_path, e));
                continue;
            }
        };
        if !seen_canon_paths.insert(canon_src.clone()) {
            continue;
        }

        let size = match fs::metadata(&canon_src) {
            Ok(m) => m.len(),
            Err(e) => {
                failed_count += 1;
                errors.push(format!("{}: failed to read size ({e})", file.relative_path));
                continue;
            }
        };

        let action_res: Result<Option<PathBuf>, String> = match req.mode {
            RemovalMode::Quarantine => {
                if let Some(qdir) = quarantine_batch_dir.as_ref() {
                    let safe_rel = file.relative_path.replace('/', std::path::MAIN_SEPARATOR_STR);
                    let dst = qdir.join("files").join(&safe_rel);
                    move_file_cross_drive(&canon_src, &dst).map(|_| Some(dst))
                } else {
                    Err("Quarantine batch directory was not initialized.".into())
                }
            }
            RemovalMode::RecycleBin => trash::delete(&canon_src)
                .map(|_| None)
                .map_err(|e| format!("Recycle Bin error: {e}")),
            RemovalMode::Permanent => fs::remove_file(&canon_src)
                .map(|_| None)
                .map_err(|e| format!("Delete error: {e}")),
        };

        match action_res {
            Ok(maybe_qpath) => {
                let mut stub_created = false;
                if req.create_video_stubs && file.is_video {
                    if fs::write(&canon_src, &[]).is_ok() {
                        stub_created = true;
                    }
                }

                if let Some(qpath) = maybe_qpath {
                    quarantine_entries.push(QuarantineEntry {
                        original_path: file.full_path.clone(),
                        relative_path: file.relative_path.clone(),
                        quarantine_path: qpath.to_string_lossy().to_string(),
                        size_bytes: size,
                        category: file.category.clone(),
                        stub_created,
                        restored: false,
                    });
                }

                processed_count += 1;
                bytes_reclaimed = bytes_reclaimed.saturating_add(size);
            }
            Err(e) => {
                failed_count += 1;
                errors.push(format!("{}: {}", file.relative_path, e));
            }
        }
    }

    let final_batch_id = if let (Some(id), Some(qdir)) = (batch_id, quarantine_batch_dir) {
        if quarantine_entries.is_empty() {
            let _ = fs::remove_dir_all(&qdir);
            None
        } else {
            let batch = QuarantineBatch {
                batch_id: id.clone(),
                game_id: req.game_id.clone(),
                game_name: req.game_name.clone(),
                game_path: req.game_path.clone(),
                created_at: Utc::now().to_rfc3339(),
                total_bytes: bytes_reclaimed,
                entries: quarantine_entries,
            };
            write_batch_manifest(&qdir, &batch)?;
            Some(id)
        }
    } else {
        None
    };

    if bytes_reclaimed > 0 {
        settings.total_lifetime_saved_bytes = settings
            .total_lifetime_saved_bytes
            .saturating_add(bytes_reclaimed);
        let _ = save_settings(settings);
    }

    Ok(TrimReport {
        batch_id: final_batch_id,
        mode: req.mode.clone(),
        processed_count,
        failed_count,
        bytes_reclaimed,
        errors,
    })
}

pub fn list_quarantine_batches(settings: &AppSettings) -> Vec<QuarantineBatch> {
    let qroot = Path::new(&settings.quarantine_dir);
    let mut batches = Vec::new();
    if let Ok(entries) = fs::read_dir(qroot) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                let manifest = p.join("manifest.json");
                if let Ok(raw) = fs::read_to_string(&manifest) {
                    if let Ok(batch) = serde_json::from_str::<QuarantineBatch>(&raw) {
                        batches.push(batch);
                    }
                }
            }
        }
    }
    batches.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    batches
}

fn cleanup_empty_parents(start: &Path, stop_at: &Path) {
    let mut cur = start.parent();
    while let Some(dir) = cur {
        if dir == stop_at || !dir.starts_with(stop_at) {
            break;
        }
        if fs::remove_dir(dir).is_err() {
            break;
        }
        cur = dir.parent();
    }
}

pub fn restore_quarantine(
    batch_id: &str,
    only_relative_path: Option<&str>,
) -> Result<RestoreReport, String> {
    let mut settings = load_settings();
    let report = restore_quarantine_with_settings(batch_id, only_relative_path, &mut settings)?;
    if report.bytes_restored > 0 {
        let _ = save_settings(&settings);
    }
    Ok(report)
}

pub fn restore_quarantine_with_settings(
    batch_id: &str,
    only_relative_path: Option<&str>,
    settings: &mut AppSettings,
) -> Result<RestoreReport, String> {
    let batch_dir = PathBuf::from(&settings.quarantine_dir).join(batch_id);
    let manifest_path = batch_dir.join("manifest.json");

    let raw = fs::read_to_string(&manifest_path)
        .map_err(|_| format!("Quarantine batch '{batch_id}' not found."))?;
    let mut batch: QuarantineBatch = serde_json::from_str(&raw)
        .map_err(|e| format!("Corrupted quarantine manifest: {e}"))?;

    let mut restored_count = 0usize;
    let mut failed_count = 0usize;
    let mut bytes_restored = 0u64;
    let mut errors = Vec::new();

    for entry in &mut batch.entries {
        if entry.restored {
            continue;
        }
        if let Some(target_rel) = only_relative_path {
            if entry.relative_path != target_rel {
                continue;
            }
        }

        let qpath = Path::new(&entry.quarantine_path);
        let orig = Path::new(&entry.original_path);

        if !qpath.exists() {
            failed_count += 1;
            errors.push(format!("{}: backup file missing in quarantine", entry.relative_path));
            continue;
        }

        // Remove 0-byte stub (or existing file) at destination before restoring
        if orig.exists() {
            let _ = fs::remove_file(orig);
        }

        match move_file_cross_drive(qpath, orig) {
            Ok(()) => {
                cleanup_empty_parents(qpath, &batch_dir);
                entry.restored = true;
                restored_count += 1;
                bytes_restored = bytes_restored.saturating_add(entry.size_bytes);
            }
            Err(e) => {
                failed_count += 1;
                errors.push(format!("{}: {e}", entry.relative_path));
            }
        }
    }

    let remaining_active = batch.entries.iter().any(|e| !e.restored);
    if !remaining_active {
        let _ = fs::remove_dir_all(&batch_dir);
    } else {
        batch.total_bytes = batch
            .entries
            .iter()
            .filter(|e| !e.restored)
            .map(|e| e.size_bytes)
            .sum();
        write_batch_manifest(&batch_dir, &batch)?;
    }

    if bytes_restored > 0 {
        settings.total_lifetime_saved_bytes = settings
            .total_lifetime_saved_bytes
            .saturating_sub(bytes_restored);
    }

    Ok(RestoreReport {
        restored_count,
        failed_count,
        bytes_restored,
        errors,
    })
}

pub fn purge_quarantine_batch(batch_id: &str) -> Result<u64, String> {
    let settings = load_settings();
    let batch_dir = PathBuf::from(&settings.quarantine_dir).join(batch_id);
    if !batch_dir.exists() {
        return Err("Quarantine batch not found.".into());
    }
    let manifest_path = batch_dir.join("manifest.json");
    let freed_bytes = fs::read_to_string(&manifest_path)
        .ok()
        .and_then(|s| serde_json::from_str::<QuarantineBatch>(&s).ok())
        .map(|b| {
            b.entries
                .iter()
                .filter(|e| !e.restored)
                .map(|e| e.size_bytes)
                .sum::<u64>()
        })
        .unwrap_or(0);

    fs::remove_dir_all(&batch_dir)
        .map_err(|e| format!("Failed to permanently purge quarantine batch: {e}"))?;
    Ok(freed_bytes)
}

pub fn purge_all_quarantine_batches_with_settings(
    settings: &AppSettings,
) -> Result<PurgeAllReport, String> {
    let q_root = PathBuf::from(&settings.quarantine_dir);
    if !q_root.exists() {
        return Ok(PurgeAllReport {
            purged_batches: 0,
            failed_count: 0,
            freed_bytes: 0,
        });
    }

    let entries = fs::read_dir(&q_root)
        .map_err(|e| format!("Failed reading quarantine folder: {e}"))?;

    let mut purged_batches = 0usize;
    let mut failed_count = 0usize;
    let mut freed_bytes = 0u64;

    for entry in entries.flatten() {
        let batch_dir = entry.path();
        if !batch_dir.is_dir() {
            continue;
        }
        let manifest_path = batch_dir.join("manifest.json");
        if !manifest_path.is_file() {
            continue;
        }

        let batch_bytes = fs::read_to_string(&manifest_path)
            .ok()
            .and_then(|s| serde_json::from_str::<QuarantineBatch>(&s).ok())
            .map(|b| {
                b.entries
                    .iter()
                    .filter(|e| !e.restored)
                    .map(|e| e.size_bytes)
                    .fold(0u64, |acc, v| acc.saturating_add(v))
            })
            .unwrap_or(0);

        match fs::remove_dir_all(&batch_dir) {
            Ok(()) => {
                purged_batches += 1;
                freed_bytes = freed_bytes.saturating_add(batch_bytes);
            }
            Err(_) => {
                failed_count += 1;
            }
        }
    }

    Ok(PurgeAllReport {
        purged_batches,
        failed_count,
        freed_bytes,
    })
}

pub fn purge_all_quarantine_batches() -> Result<PurgeAllReport, String> {
    let settings = load_settings();
    purge_all_quarantine_batches_with_settings(&settings)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::TrimFileInput;

    #[test]
    fn quarantine_with_stub_and_full_restore_roundtrip() {
        let tmp = std::env::temp_dir().join(format!("gametrim_q_test_{}", Uuid::new_v4()));
        let game_dir = tmp.join("MockGame");
        let q_dir = tmp.join("Quarantine");
        fs::create_dir_all(game_dir.join("movies")).unwrap();
        fs::create_dir_all(&q_dir).unwrap();

        let video_path = game_dir.join("movies/sony_logo.bk2");
        let original_bytes = vec![42u8; 65536];
        fs::write(&video_path, &original_bytes).unwrap();

        let mut settings = AppSettings {
            keep_languages: vec!["en".into()],
            quarantine_dir: q_dir.to_string_lossy().to_string(),
            default_removal_mode: RemovalMode::Quarantine,
            create_video_stubs_by_default: true,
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
            game_platform_overrides: std::collections::HashMap::new(),
            enabled_platforms: crate::models::default_enabled_platforms(),
            steamgriddb_api_key: String::new(),
            floating_tile_logos: false,
            game_floating_titles: std::collections::HashMap::new(),
            ui_language: "en".into(),
            ..AppSettings::default()
        };

        let req = TrimRequest {
            game_id: "mock_1".into(),
            game_name: "Mock Game".into(),
            game_path: game_dir.to_string_lossy().to_string(),
            files: vec![TrimFileInput {
                full_path: video_path.to_string_lossy().to_string(),
                relative_path: "movies/sony_logo.bk2".into(),
                category: "boot_videos".into(),
                is_video: true,
            }],
            mode: RemovalMode::Quarantine,
            create_video_stubs: true,
        };

        let report = execute_trim(&req, &mut settings).unwrap();
        assert_eq!(report.processed_count, 1);
        assert_eq!(report.bytes_reclaimed, 65536);
        assert!(report.batch_id.is_some());
        // Stub file should exist and be 0 bytes
        assert_eq!(fs::metadata(&video_path).unwrap().len(), 0);

        let batches = list_quarantine_batches(&settings);
        assert_eq!(batches.len(), 1);
        assert_eq!(batches[0].entries[0].stub_created, true);

        // Verify full restore replaces the 0-byte stub and restores original bytes identically
        let batch_id = report.batch_id.unwrap();
        let restored = restore_quarantine_with_settings(&batch_id, None, &mut settings).unwrap();
        assert_eq!(restored.restored_count, 1);
        assert_eq!(restored.bytes_restored, 65536);
        assert_eq!(fs::read(&video_path).unwrap(), original_bytes);
        assert!(list_quarantine_batches(&settings).is_empty());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn purges_all_quarantine_batches_while_preserving_unrelated_folders() {
        let tmp = std::env::temp_dir().join(format!("asorive_q_purge_all_{}", Uuid::new_v4()));
        let game_dir = tmp.join("game");
        let q_dir = tmp.join("quarantine");
        let unrelated = q_dir.join("keep_me");
        fs::create_dir_all(&game_dir).unwrap();
        fs::create_dir_all(&unrelated).unwrap();
        fs::write(unrelated.join("notes.txt"), b"safe").unwrap();

        let f1 = game_dir.join("a.bk2");
        let f2 = game_dir.join("b.bk2");
        fs::write(&f1, vec![1u8; 4096]).unwrap();
        fs::write(&f2, vec![2u8; 8192]).unwrap();

        let mut settings = AppSettings::default();
        settings.quarantine_dir = q_dir.to_string_lossy().to_string();

        for (name, path) in [("a.bk2", &f1), ("b.bk2", &f2)] {
            let req = TrimRequest {
                game_id: "g1".into(),
                game_name: "Test".into(),
                game_path: game_dir.to_string_lossy().to_string(),
                files: vec![TrimFileInput {
                    full_path: path.to_string_lossy().to_string(),
                    relative_path: name.into(),
                    category: "boot_videos".into(),
                    is_video: true,
                }],
                mode: RemovalMode::Quarantine,
                create_video_stubs: false,
            };
            execute_trim(&req, &mut settings).unwrap();
        }
        assert_eq!(list_quarantine_batches(&settings).len(), 2);

        let report = purge_all_quarantine_batches_with_settings(&settings).unwrap();
        assert_eq!(report.purged_batches, 2);
        assert_eq!(report.failed_count, 0);
        assert_eq!(report.freed_bytes, 4096 + 8192);
        assert!(list_quarantine_batches(&settings).is_empty());
        assert!(unrelated.join("notes.txt").exists());

        let _ = fs::remove_dir_all(&tmp);
    }
}
