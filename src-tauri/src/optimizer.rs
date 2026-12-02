use crate::launcher::{resolve_effective_priority_class, resolve_launch_plan};
use crate::models::{
    AppSettings, CacheCleanupReport, CacheLocationInfo, DriveSpaceInfo, GameConfigFileInfo,
    GameInfo, GameOptimizationState, PowerPlanInfo, SystemOptimizationStatus,
};
use rayon::prelude::*;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, SystemTime};
use walkdir::WalkDir;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const GUID_BALANCED: &str = "381b4222-f694-41f0-9685-ff5bb260df2e";
const GUID_HIGH_PERF: &str = "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c";
const GUID_ULTIMATE_PERF: &str = "e9a4b02-d5df-448d-aa00-03f14749eb61";
const GUID_ULTIMATE_PERF_STD: &str = "e9a42b02-d5df-448d-aa00-03f14749eb61";

const FSO_FLAG: &str = "DISABLEDXMAXIMIZEDWINDOWEDMODE";
const HIGH_DPI_FLAG: &str = "HIGHDPIAWARE";
const SWAP_EFFECT_KEY: &str = "SwapEffectUpgradeEnable";

#[cfg(target_os = "windows")]
const SPI_GETMOUSE: u32 = 0x0003;
#[cfg(target_os = "windows")]
const SPI_SETMOUSE: u32 = 0x0004;
#[cfg(target_os = "windows")]
const SPIF_UPDATEINIFILE: u32 = 0x0001;
#[cfg(target_os = "windows")]
const SPIF_SENDCHANGE: u32 = 0x0002;
#[cfg(target_os = "windows")]
const KMTQAITYPE_WDDM_2_7_CAPS: u32 = 70;

#[cfg(target_os = "windows")]
#[repr(C)]
struct MemoryStatusEx {
    dw_length: u32,
    dw_memory_load: u32,
    ull_total_phys: u64,
    ull_avail_phys: u64,
    ull_total_page_file: u64,
    ull_avail_page_file: u64,
    ull_total_virtual: u64,
    ull_avail_virtual: u64,
    ull_avail_extended_virtual: u64,
}

#[cfg(target_os = "windows")]
#[repr(C)]
#[derive(Clone, Copy, Default)]
struct Luid {
    low_part: u32,
    high_part: i32,
}

#[cfg(target_os = "windows")]
#[repr(C)]
#[derive(Clone, Copy, Default)]
struct D3dkmtAdapterInfo {
    h_adapter: u32,
    adapter_luid: Luid,
    num_of_sources: u32,
    b_precise_present_regions_preferred: i32,
}

#[cfg(target_os = "windows")]
#[repr(C)]
struct D3dkmtEnumAdapters2 {
    num_adapters: u32,
    p_adapters: *mut D3dkmtAdapterInfo,
}

#[cfg(target_os = "windows")]
#[repr(C)]
struct D3dkmtQueryAdapterInfo {
    h_adapter: u32,
    query_type: u32,
    p_private_driver_data: *mut core::ffi::c_void,
    private_driver_data_size: u32,
}

#[cfg(target_os = "windows")]
#[repr(C)]
struct D3dkmtCloseAdapter {
    h_adapter: u32,
}

#[cfg(target_os = "windows")]
extern "system" {
    fn GlobalMemoryStatusEx(lp_buffer: *mut MemoryStatusEx) -> i32;
    fn SystemParametersInfoW(
        ui_action: u32,
        ui_param: u32,
        pv_param: *mut core::ffi::c_void,
        f_win_ini: u32,
    ) -> i32;
    fn LoadLibraryA(lp_lib_file_name: *const u8) -> *mut core::ffi::c_void;
    fn GetProcAddress(
        h_module: *mut core::ffi::c_void,
        lp_proc_name: *const u8,
    ) -> *mut core::ffi::c_void;
    fn GetLogicalDrives() -> u32;
    fn GetDriveTypeW(lp_root_path_name: *const u16) -> u32;
    fn GetDiskFreeSpaceExW(
        lp_directory_name: *const u16,
        lp_free_bytes_available_to_caller: *mut u64,
        lp_total_number_of_bytes: *mut u64,
        lp_total_number_of_free_bytes: *mut u64,
    ) -> i32;
}

#[cfg(target_os = "windows")]
fn read_pc_drives() -> Vec<DriveSpaceInfo> {
    const DRIVE_FIXED: u32 = 3;
    let mask = unsafe { GetLogicalDrives() };
    let mut out = Vec::new();
    for i in 0u32..26 {
        if (mask & (1u32 << i)) == 0 {
            continue;
        }
        let letter_char = (b'A' + i as u8) as char;
        let root_w: [u16; 4] = [letter_char as u16, b':' as u16, b'\\' as u16, 0];
        let dtype = unsafe { GetDriveTypeW(root_w.as_ptr()) };
        if dtype != DRIVE_FIXED {
            continue;
        }
        let mut avail = 0u64;
        let mut total = 0u64;
        let mut free = 0u64;
        let ok = unsafe { GetDiskFreeSpaceExW(root_w.as_ptr(), &mut avail, &mut total, &mut free) };
        if ok != 0 && total > 0 {
            let used = total.saturating_sub(avail);
            let used_pct = ((used as f64 / total as f64) * 100.0).round().clamp(0.0, 100.0) as u8;
            out.push(DriveSpaceInfo {
                letter: format!("{letter_char}:"),
                total_bytes: total,
                free_bytes: avail,
                used_percent: used_pct,
            });
        }
    }
    out
}

#[cfg(not(target_os = "windows"))]
fn read_pc_drives() -> Vec<DriveSpaceInfo> {
    Vec::new()
}

#[cfg(target_os = "windows")]
fn read_ram_mb() -> (u64, u64) {
    let mut mem = MemoryStatusEx {
        dw_length: std::mem::size_of::<MemoryStatusEx>() as u32,
        dw_memory_load: 0,
        ull_total_phys: 0,
        ull_avail_phys: 0,
        ull_total_page_file: 0,
        ull_avail_page_file: 0,
        ull_total_virtual: 0,
        ull_avail_virtual: 0,
        ull_avail_extended_virtual: 0,
    };
    let ok = unsafe { GlobalMemoryStatusEx(&mut mem) };
    if ok != 0 {
        (
            mem.ull_total_phys / (1024 * 1024),
            mem.ull_avail_phys / (1024 * 1024),
        )
    } else {
        (0, 0)
    }
}

#[cfg(not(target_os = "windows"))]
fn read_ram_mb() -> (u64, u64) {
    (0, 0)
}

#[cfg(target_os = "windows")]
fn read_os_build() -> u32 {
    use winreg::enums::HKEY_LOCAL_MACHINE;
    use winreg::RegKey;
    RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(r"SOFTWARE\Microsoft\Windows NT\CurrentVersion")
        .ok()
        .and_then(|k| k.get_value::<String, _>("CurrentBuildNumber").ok())
        .and_then(|s| s.trim().parse::<u32>().ok())
        .unwrap_or(0)
}

#[cfg(not(target_os = "windows"))]
fn read_os_build() -> u32 {
    0
}

#[cfg(target_os = "windows")]
fn read_cpu_name() -> String {
    use winreg::enums::HKEY_LOCAL_MACHINE;
    use winreg::RegKey;
    RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(r"HARDWARE\DESCRIPTION\System\CentralProcessor\0")
        .ok()
        .and_then(|k| k.get_value::<String, _>("ProcessorNameString").ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Windows Processor".into())
}

#[cfg(not(target_os = "windows"))]
fn read_cpu_name() -> String {
    "Processor".into()
}

fn is_virtual_or_basic_gpu(desc: &str) -> bool {
    let low = desc.to_lowercase();
    low.contains("microsoft basic")
        || low.contains("microsoft remote")
        || low.contains("vmware")
        || low.contains("virtualbox")
        || low.contains("hyper-v")
        || low.contains("parsec virtual")
        || low.contains("citrix")
        || low.contains("qxl")
        || low.contains("iddcx")
        || low.contains("rdpdd")
}

#[cfg(target_os = "windows")]
fn read_gpu_names_and_max_feature_score() -> (Vec<String>, u32) {
    use winreg::enums::HKEY_LOCAL_MACHINE;
    use winreg::RegKey;
    let mut gpus = Vec::new();
    let mut max_feature_score = 0u32;
    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    let base = r"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}";
    if let Ok(class_key) = hklm.open_subkey(base) {
        for sub_name in ["0000", "0001", "0002", "0003", "0004", "0005", "0006", "0007"] {
            if let Ok(sub) = class_key.open_subkey(sub_name) {
                if let Ok(desc) = sub.get_value::<String, _>("DriverDesc") {
                    let clean = desc.trim().to_string();
                    if !clean.is_empty() && !clean.to_lowercase().contains("microsoft basic") {
                        if !gpus.iter().any(|g: &String| g.eq_ignore_ascii_case(&clean)) {
                            gpus.push(clean.clone());
                        }
                        if !is_virtual_or_basic_gpu(&clean) {
                            if let Ok(score) = sub.get_value::<u32, _>("FeatureScore") {
                                if score > max_feature_score {
                                    max_feature_score = score;
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    (gpus, max_feature_score)
}

#[cfg(not(target_os = "windows"))]
fn read_gpu_names_and_max_feature_score() -> (Vec<String>, u32) {
    (Vec::new(), 0)
}

#[cfg(target_os = "windows")]
fn read_hags_registry_mode() -> Option<u32> {
    use winreg::enums::HKEY_LOCAL_MACHINE;
    use winreg::RegKey;
    RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(r"SYSTEM\CurrentControlSet\Control\GraphicsDrivers")
        .ok()
        .and_then(|k| k.get_value::<u32, _>("HwSchMode").ok())
}

#[cfg(target_os = "windows")]
fn query_d3dkmt_hags_caps() -> Option<(bool, bool)> {
    type FnEnumAdapters2 = unsafe extern "system" fn(*mut D3dkmtEnumAdapters2) -> i32;
    type FnQueryAdapterInfo = unsafe extern "system" fn(*mut D3dkmtQueryAdapterInfo) -> i32;
    type FnCloseAdapter = unsafe extern "system" fn(*const D3dkmtCloseAdapter) -> i32;

    unsafe {
        let gdi32 = LoadLibraryA(b"gdi32.dll\0".as_ptr());
        if gdi32.is_null() {
            return None;
        }
        let p_enum = GetProcAddress(gdi32, b"D3DKMTEnumAdapters2\0".as_ptr());
        let p_query = GetProcAddress(gdi32, b"D3DKMTQueryAdapterInfo\0".as_ptr());
        let p_close = GetProcAddress(gdi32, b"D3DKMTCloseAdapter\0".as_ptr());
        if p_enum.is_null() || p_query.is_null() || p_close.is_null() {
            return None;
        }

        let enum_adapters: FnEnumAdapters2 = std::mem::transmute(p_enum);
        let query_info: FnQueryAdapterInfo = std::mem::transmute(p_query);
        let close_adapter: FnCloseAdapter = std::mem::transmute(p_close);

        let mut enum_req = D3dkmtEnumAdapters2 {
            num_adapters: 0,
            p_adapters: std::ptr::null_mut(),
        };
        if enum_adapters(&mut enum_req) != 0 || enum_req.num_adapters == 0 {
            return None;
        }

        let count = (enum_req.num_adapters as usize).min(32);
        let mut adapters = vec![D3dkmtAdapterInfo::default(); count];
        enum_req.num_adapters = count as u32;
        enum_req.p_adapters = adapters.as_mut_ptr();
        if enum_adapters(&mut enum_req) != 0 {
            return None;
        }

        let returned = (enum_req.num_adapters as usize).min(adapters.len());
        let mut queried_any = false;
        let mut any_supported = false;
        let mut any_enabled = false;

        for adapter in &adapters[..returned] {
            if adapter.h_adapter == 0 {
                continue;
            }
            let mut caps_val: u32 = 0;
            let mut qai = D3dkmtQueryAdapterInfo {
                h_adapter: adapter.h_adapter,
                query_type: KMTQAITYPE_WDDM_2_7_CAPS,
                p_private_driver_data: (&mut caps_val as *mut u32) as *mut core::ffi::c_void,
                private_driver_data_size: std::mem::size_of::<u32>() as u32,
            };
            if query_info(&mut qai) == 0 {
                queried_any = true;
                if (caps_val & 0x1) != 0 {
                    any_supported = true;
                }
                if (caps_val & 0x2) != 0 {
                    any_enabled = true;
                }
            }
            let close_req = D3dkmtCloseAdapter {
                h_adapter: adapter.h_adapter,
            };
            let _ = close_adapter(&close_req);
        }

        if queried_any {
            Some((any_supported, any_enabled))
        } else {
            None
        }
    }
}

/// Evaluates whether the user's GPU + WDDM driver + Windows version support
/// Hardware-Accelerated GPU Scheduling (HAGS).
pub fn evaluate_hags_support(
    os_build: u32,
    gpu_names: &[String],
    max_feature_score: u32,
    reg_mode: Option<u32>,
    d3dkmt_caps: Option<(bool, bool)>,
) -> (bool, bool, Option<String>) {
    if os_build > 0 && os_build < 19041 {
        return (false, false, Some("os_too_old".into()));
    }

    let has_real_gpu = gpu_names.iter().any(|g| !is_virtual_or_basic_gpu(g));
    let reg_enabled = reg_mode == Some(2);

    if let Some((supported, enabled)) = d3dkmt_caps {
        if supported {
            return (true, enabled || reg_enabled, None);
        }
        let reason = if has_real_gpu {
            "gpu_unsupported"
        } else {
            "no_compatible_gpu"
        };
        return (false, false, Some(reason.into()));
    }

    // Fallback when D3DKMT thunk query is unavailable
    if !has_real_gpu {
        return (false, false, Some("no_compatible_gpu".into()));
    }
    if reg_enabled {
        return (true, true, None);
    }
    // WDDM 2.7+ reports FeatureScore >= 0xD7 (215)
    if max_feature_score >= 0xD7 && reg_mode.is_some() {
        return (true, false, None);
    }
    (false, false, Some("gpu_unsupported".into()))
}

#[cfg(target_os = "windows")]
fn detect_hags_capability(
    os_build: u32,
    gpu_names: &[String],
    max_feature_score: u32,
) -> (bool, bool, Option<String>) {
    let reg_mode = read_hags_registry_mode();
    let d3dkmt_caps = if os_build == 0 || os_build >= 19041 {
        query_d3dkmt_hags_caps()
    } else {
        None
    };
    evaluate_hags_support(os_build, gpu_names, max_feature_score, reg_mode, d3dkmt_caps)
}

#[cfg(not(target_os = "windows"))]
fn detect_hags_capability(
    _os_build: u32,
    _gpu_names: &[String],
    _max_feature_score: u32,
) -> (bool, bool, Option<String>) {
    (false, false, Some("gpu_unsupported".into()))
}

#[cfg(target_os = "windows")]
fn read_game_mode_enabled() -> bool {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    match hkcu
        .open_subkey(r"Software\Microsoft\GameBar")
        .ok()
        .and_then(|k| k.get_value::<u32, _>("AutoGameModeEnabled").ok())
    {
        Some(0) => false,
        _ => true,
    }
}

#[cfg(not(target_os = "windows"))]
fn read_game_mode_enabled() -> bool {
    true
}

#[cfg(target_os = "windows")]
fn read_game_dvr_enabled() -> bool {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let store_on = hkcu
        .open_subkey(r"System\GameConfigStore")
        .ok()
        .and_then(|k| k.get_value::<u32, _>("GameDVR_Enabled").ok())
        .map(|v| v != 0)
        .unwrap_or(false);
    let capture_on = hkcu
        .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\GameDVR")
        .ok()
        .and_then(|k| k.get_value::<u32, _>("AppCaptureEnabled").ok())
        .map(|v| v != 0)
        .unwrap_or(false);
    store_on || capture_on
}

#[cfg(not(target_os = "windows"))]
fn read_game_dvr_enabled() -> bool {
    false
}

pub fn merge_dx_global_setting(existing: &str, key: &str, value: &str) -> String {
    let mut parts: Vec<String> = existing
        .split(';')
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .filter(|entry| {
            entry
                .split_once('=')
                .map(|(k, _)| !k.trim().eq_ignore_ascii_case(key))
                .unwrap_or(true)
        })
        .map(|s| s.to_string())
        .collect();
    parts.push(format!("{key}={value}"));
    format!("{};", parts.join(";"))
}

#[cfg(target_os = "windows")]
fn read_windowed_opt_enabled(os_build: u32) -> bool {
    if os_build < 22000 {
        return false;
    }
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    let raw = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\DirectX\UserGpuPreferences")
        .ok()
        .and_then(|k| k.get_value::<String, _>("DirectXUserGlobalSettings").ok())
        .unwrap_or_default();
    for item in raw.split(';') {
        if let Some((k, v)) = item.split_once('=') {
            if k.trim().eq_ignore_ascii_case(SWAP_EFFECT_KEY) {
                return v.trim() == "1";
            }
        }
    }
    // Windows 11 22H2+ enables Windowed Optimizations by default unless explicitly set to 0
    os_build >= 22621
}

#[cfg(not(target_os = "windows"))]
fn read_windowed_opt_enabled(_os_build: u32) -> bool {
    false
}

#[cfg(target_os = "windows")]
fn read_mouse_accel_disabled() -> bool {
    let mut params = [0i32; 3];
    let ok = unsafe {
        SystemParametersInfoW(
            SPI_GETMOUSE,
            0,
            params.as_mut_ptr() as *mut core::ffi::c_void,
            0,
        )
    };
    if ok != 0 {
        return params[2] == 0;
    }
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Control Panel\Mouse")
        .ok()
        .and_then(|k| k.get_value::<String, _>("MouseSpeed").ok())
        .map(|v| v.trim() == "0")
        .unwrap_or(false)
}

#[cfg(not(target_os = "windows"))]
fn read_mouse_accel_disabled() -> bool {
    false
}

#[cfg(target_os = "windows")]
fn read_visual_effects_reduced() -> bool {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
        .ok()
        .and_then(|k| k.get_value::<u32, _>("EnableTransparency").ok())
        .map(|v| v == 0)
        .unwrap_or(false)
}

#[cfg(not(target_os = "windows"))]
fn read_visual_effects_reduced() -> bool {
    false
}

#[cfg(target_os = "windows")]
fn read_background_apps_disabled() -> bool {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\BackgroundAccessApplications")
        .ok()
        .and_then(|k| k.get_value::<u32, _>("GlobalUserDisabled").ok())
        .map(|v| v != 0)
        .unwrap_or(false)
}

#[cfg(not(target_os = "windows"))]
fn read_background_apps_disabled() -> bool {
    false
}

#[cfg(target_os = "windows")]
fn read_sticky_keys_disabled() -> bool {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    let flags: u32 = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Control Panel\Accessibility\StickyKeys")
        .ok()
        .and_then(|k| k.get_value::<String, _>("Flags").ok())
        .and_then(|s| s.trim().parse::<u32>().ok())
        .unwrap_or(510);
    // Bit 0x4 (4) = SKF_HOTKEYACTIVE (5× Shift popup), Bit 0x1 (1) = SKF_STICKYKEYSON
    (flags & 0x5) == 0
}

#[cfg(not(target_os = "windows"))]
fn read_sticky_keys_disabled() -> bool {
    false
}

#[cfg(target_os = "windows")]
fn read_game_bar_popup_disabled() -> bool {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\GameBar")
        .ok()
        .and_then(|k| k.get_value::<u32, _>("UseNexusForGameBarEnabled").ok())
        .map(|v| v == 0)
        .unwrap_or(false)
}

#[cfg(not(target_os = "windows"))]
fn read_game_bar_popup_disabled() -> bool {
    false
}

#[cfg(target_os = "windows")]
fn read_notifications_silenced() -> bool {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\PushNotifications")
        .ok()
        .and_then(|k| k.get_value::<u32, _>("ToastEnabled").ok())
        .map(|v| v == 0)
        .unwrap_or(false)
}

#[cfg(not(target_os = "windows"))]
fn read_notifications_silenced() -> bool {
    false
}

fn find_ascii_case_insensitive(haystack: &str, needle_lower_ascii: &[u8]) -> Option<usize> {
    let bytes = haystack.as_bytes();
    if needle_lower_ascii.is_empty() || bytes.len() < needle_lower_ascii.len() {
        return None;
    }
    bytes.windows(needle_lower_ascii.len()).position(|w| {
        w.iter()
            .zip(needle_lower_ascii.iter())
            .all(|(a, b)| a.to_ascii_lowercase() == *b)
    })
}

pub fn parse_powercfg_scheme_line(line: &str) -> Option<(String, String)> {
    let guid_pos = find_ascii_case_insensitive(line, b"guid:")?;
    let rest = line.get(guid_pos + 5..)?.trim();
    let guid = rest.split_whitespace().next()?.trim().to_lowercase();
    if guid.len() < 32 || !guid.contains('-') {
        return None;
    }
    let name = if let (Some(lp), Some(rp)) = (rest.find('('), rest.rfind(')')) {
        if rp > lp + 1 {
            rest.get(lp + 1..rp)
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| guid.clone())
        } else {
            guid.clone()
        }
    } else {
        guid.clone()
    };
    Some((guid, name))
}

#[cfg(target_os = "windows")]
fn query_power_plans() -> (String, String, bool, bool, bool, Vec<PowerPlanInfo>) {
    let active_out = Command::new("powercfg.exe")
        .arg("/GETACTIVESCHEME")
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
        .unwrap_or_default();

    let (active_guid, active_name) = active_out
        .lines()
        .find_map(parse_powercfg_scheme_line)
        .unwrap_or_else(|| (GUID_BALANCED.into(), "Balanced".into()));

    let list_out = Command::new("powercfg.exe")
        .arg("/LIST")
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
        .unwrap_or_default();

    let mut has_high = false;
    let mut has_ultimate = false;
    let mut plans = Vec::new();
    for line in list_out.lines() {
        if let Some((g, n)) = parse_powercfg_scheme_line(line) {
            let nl = n.to_lowercase();
            let is_ult = g == GUID_ULTIMATE_PERF_STD
                || g == GUID_ULTIMATE_PERF
                || nl.contains("ultimate");
            if is_ult {
                has_ultimate = true;
                has_high = true;
            } else if g == GUID_HIGH_PERF || nl.contains("high performance") {
                has_high = true;
            }
            let is_active = g == active_guid || line.trim_end().ends_with('*');
            if !plans.iter().any(|p: &PowerPlanInfo| p.guid == g) {
                plans.push(PowerPlanInfo {
                    guid: g,
                    name: n,
                    is_active,
                });
            }
        }
    }

    if plans.is_empty() {
        plans.push(PowerPlanInfo {
            guid: active_guid.clone(),
            name: active_name.clone(),
            is_active: true,
        });
    }

    let name_low = active_name.to_lowercase();
    let is_high = active_guid == GUID_HIGH_PERF
        || active_guid == GUID_ULTIMATE_PERF_STD
        || active_guid == GUID_ULTIMATE_PERF
        || name_low.contains("high performance")
        || name_low.contains("ultimate");

    (active_guid, active_name, is_high, has_high, has_ultimate, plans)
}

#[cfg(not(target_os = "windows"))]
fn query_power_plans() -> (String, String, bool, bool, bool, Vec<PowerPlanInfo>) {
    (
        GUID_BALANCED.into(),
        "Balanced".into(),
        false,
        false,
        false,
        Vec::new(),
    )
}

fn cache_targets_by_id(target_id: &str) -> Vec<(String, String, Vec<PathBuf>, Option<Duration>)> {
    let mut out = Vec::new();
    if let Some(local) = dirs::data_local_dir() {
        if target_id == "all" || target_id == "d3d" {
            let dirs = vec![local.join("D3DSCache")];
            out.push(("d3d".into(), "DirectX Shader Cache".into(), dirs, None));
        }
        if target_id == "all" || target_id == "nvidia" {
            let dirs = vec![local.join(r"NVIDIA\DXCache"), local.join(r"NVIDIA\GLCache")];
            out.push(("nvidia".into(), "NVIDIA Shader Cache".into(), dirs, None));
        }
        if target_id == "all" || target_id == "amd" {
            let dirs = vec![local.join(r"AMD\DxCache"), local.join(r"AMD\GLCache")];
            out.push(("amd".into(), "AMD Shader Cache".into(), dirs, None));
        }
    }
    if target_id == "all" || target_id == "temp" {
        out.push((
            "temp".into(),
            "Windows Temp".into(),
            vec![std::env::temp_dir()],
            Some(Duration::from_secs(3600)),
        ));
    }
    out
}

fn measure_dir_bytes(dir: &Path, max_files: usize) -> u64 {
    if !dir.exists() || !dir.is_dir() {
        return 0;
    }
    let mut total = 0u64;
    let mut count = 0usize;
    for entry in WalkDir::new(dir)
        .max_depth(4)
        .follow_links(false)
        .into_iter()
        .flatten()
    {
        if entry.file_type().is_file() {
            total = total.saturating_add(entry.metadata().map(|m| m.len()).unwrap_or(0));
            count += 1;
            if count >= max_files {
                break;
            }
        }
    }
    total
}

pub fn get_system_optimization_status() -> SystemOptimizationStatus {
    let cpu_name = read_cpu_name();
    let cpu_logical_cores = std::thread::available_parallelism()
        .map(|n| n.get() as u32)
        .unwrap_or(4);
    let os_build = read_os_build();
    let (gpu_names, max_feature_score) = read_gpu_names_and_max_feature_score();
    let (total_ram_mb, available_ram_mb) = read_ram_mb();
    let game_mode_enabled = read_game_mode_enabled();
    let game_dvr_enabled = read_game_dvr_enabled();
    let (hags_supported, hags_enabled, hags_unsupported_reason) =
        detect_hags_capability(os_build, &gpu_names, max_feature_score);
    let windowed_opt_supported = os_build >= 22000;
    let windowed_opt_enabled = read_windowed_opt_enabled(os_build);
    let mouse_accel_disabled = read_mouse_accel_disabled();
    let visual_effects_reduced = read_visual_effects_reduced();
    let background_apps_disabled = read_background_apps_disabled();
    let sticky_keys_disabled = read_sticky_keys_disabled();
    let game_bar_popup_disabled = read_game_bar_popup_disabled();
    let notifications_silenced = read_notifications_silenced();
    let drives = read_pc_drives();
    let (
        active_power_plan_guid,
        active_power_plan_name,
        is_high_perf_power,
        has_high_perf_plan,
        has_ultimate_perf_plan,
        power_plans,
    ) = query_power_plans();

    let mut shader_cache_bytes = 0u64;
    let mut temp_cache_bytes = 0u64;
    let mut cache_breakdown = Vec::new();
    for (id, label, dirs, _) in cache_targets_by_id("all") {
        let bytes: u64 = dirs
            .iter()
            .filter(|d| d.exists() && d.is_dir())
            .map(|d| measure_dir_bytes(d, 3500))
            .sum();
        if id == "temp" {
            temp_cache_bytes = bytes;
        } else {
            shader_cache_bytes = shader_cache_bytes.saturating_add(bytes);
        }
        if bytes > 0 || id == "d3d" || id == "temp" {
            cache_breakdown.push(CacheLocationInfo { id, label, bytes });
        }
    }

    let mut score = 0u8;
    let mut max_score = 4u8; // Game Mode, Game DVR, Power Plan, Caches
    if game_mode_enabled {
        score += 1;
    }
    if !game_dvr_enabled {
        score += 1;
    }
    if is_high_perf_power {
        score += 1;
    }
    if shader_cache_bytes.saturating_add(temp_cache_bytes) < 1_500_000_000 {
        score += 1;
    }
    if hags_supported {
        max_score += 1;
        if hags_enabled {
            score += 1;
        }
    }
    if windowed_opt_supported {
        max_score += 1;
        if windowed_opt_enabled {
            score += 1;
        }
    }

    SystemOptimizationStatus {
        cpu_name,
        cpu_logical_cores,
        gpu_names,
        total_ram_mb,
        available_ram_mb,
        os_build,
        game_mode_enabled,
        game_dvr_enabled,
        hags_supported,
        hags_enabled,
        hags_unsupported_reason,
        windowed_opt_supported,
        windowed_opt_enabled,
        mouse_accel_disabled,
        visual_effects_reduced,
        background_apps_disabled,
        sticky_keys_disabled,
        game_bar_popup_disabled,
        notifications_silenced,
        active_power_plan_guid,
        active_power_plan_name,
        is_high_perf_power,
        has_high_perf_plan,
        has_ultimate_perf_plan,
        power_plans,
        shader_cache_bytes,
        temp_cache_bytes,
        cache_breakdown,
        drives,
        readiness_score: score,
        readiness_max: max_score,
    }
}

pub fn set_windows_game_mode(enabled: bool) -> Result<SystemOptimizationStatus, String> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (key, _) = hkcu
            .create_subkey(r"Software\Microsoft\GameBar")
            .map_err(|e| format!("Could not update Game Mode setting: {e}"))?;
        let val: u32 = if enabled { 1 } else { 0 };
        key.set_value("AutoGameModeEnabled", &val)
            .map_err(|e| format!("Failed writing AutoGameModeEnabled: {e}"))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = enabled;
    }
    Ok(get_system_optimization_status())
}

pub fn set_game_dvr_disabled(disabled: bool) -> Result<SystemOptimizationStatus, String> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let val: u32 = if disabled { 0 } else { 1 };
        if let Ok((k1, _)) = hkcu.create_subkey(r"System\GameConfigStore") {
            let _ = k1.set_value("GameDVR_Enabled", &val);
        }
        if let Ok((k2, _)) =
            hkcu.create_subkey(r"Software\Microsoft\Windows\CurrentVersion\GameDVR")
        {
            let _ = k2.set_value("AppCaptureEnabled", &val);
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = disabled;
    }
    Ok(get_system_optimization_status())
}

pub fn set_windowed_optimizations(enabled: bool) -> Result<SystemOptimizationStatus, String> {
    #[cfg(target_os = "windows")]
    {
        let os_build = read_os_build();
        if os_build > 0 && os_build < 22000 {
            return Err("Optimizations for windowed games requires Windows 11.".into());
        }
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (key, _) = hkcu
            .create_subkey(r"Software\Microsoft\DirectX\UserGpuPreferences")
            .map_err(|e| format!("Could not open DirectX preferences: {e}"))?;
        let existing = key
            .get_value::<String, _>("DirectXUserGlobalSettings")
            .unwrap_or_default();
        let next = merge_dx_global_setting(&existing, SWAP_EFFECT_KEY, if enabled { "1" } else { "0" });
        key.set_value("DirectXUserGlobalSettings", &next)
            .map_err(|e| format!("Failed updating Windowed Game Optimizations: {e}"))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = enabled;
    }
    Ok(get_system_optimization_status())
}

pub fn set_mouse_acceleration_disabled(disabled: bool) -> Result<SystemOptimizationStatus, String> {
    #[cfg(target_os = "windows")]
    {
        let mut params = if disabled { [0i32, 0, 0] } else { [6i32, 10, 1] };
        let ok = unsafe {
            SystemParametersInfoW(
                SPI_SETMOUSE,
                0,
                params.as_mut_ptr() as *mut core::ffi::c_void,
                SPIF_UPDATEINIFILE | SPIF_SENDCHANGE,
            )
        };
        if ok == 0 {
            return Err("Windows did not allow updating mouse acceleration.".into());
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = disabled;
    }
    Ok(get_system_optimization_status())
}

pub fn set_visual_effects_reduced(reduced: bool) -> Result<SystemOptimizationStatus, String> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (pers, _) = hkcu
            .create_subkey(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
            .map_err(|e| format!("Could not open Windows Personalize settings: {e}"))?;
        let val: u32 = if reduced { 0 } else { 1 };
        pers.set_value("EnableTransparency", &val)
            .map_err(|e| format!("Failed writing EnableTransparency: {e}"))?;
        if let Ok((wm, _)) = hkcu.create_subkey(r"Control Panel\Desktop\WindowMetrics") {
            let _ = wm.set_value("MinAnimate", if reduced { &"0" } else { &"1" });
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = reduced;
    }
    Ok(get_system_optimization_status())
}

pub fn set_background_apps_disabled(disabled: bool) -> Result<SystemOptimizationStatus, String> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (key, _) = hkcu
            .create_subkey(r"Software\Microsoft\Windows\CurrentVersion\BackgroundAccessApplications")
            .map_err(|e| format!("Could not open Background Apps settings: {e}"))?;
        let val: u32 = if disabled { 1 } else { 0 };
        key.set_value("GlobalUserDisabled", &val)
            .map_err(|e| format!("Failed writing GlobalUserDisabled: {e}"))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = disabled;
    }
    Ok(get_system_optimization_status())
}

pub fn set_sticky_keys_disabled(disabled: bool) -> Result<SystemOptimizationStatus, String> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (key, _) = hkcu
            .create_subkey(r"Control Panel\Accessibility\StickyKeys")
            .map_err(|e| format!("Could not open Sticky Keys settings: {e}"))?;
        let val = if disabled { "506" } else { "510" };
        key.set_value("Flags", &val)
            .map_err(|e| format!("Failed writing StickyKeys Flags: {e}"))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = disabled;
    }
    Ok(get_system_optimization_status())
}

pub fn set_game_bar_popup_disabled(disabled: bool) -> Result<SystemOptimizationStatus, String> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (key, _) = hkcu
            .create_subkey(r"Software\Microsoft\GameBar")
            .map_err(|e| format!("Could not open Game Bar settings: {e}"))?;
        let val: u32 = if disabled { 0 } else { 1 };
        key.set_value("UseNexusForGameBarEnabled", &val)
            .map_err(|e| format!("Failed writing UseNexusForGameBarEnabled: {e}"))?;
        let _ = key.set_value("ShowStartupPanel", &val);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = disabled;
    }
    Ok(get_system_optimization_status())
}

pub fn set_notifications_silenced(silenced: bool) -> Result<SystemOptimizationStatus, String> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (key, _) = hkcu
            .create_subkey(r"Software\Microsoft\Windows\CurrentVersion\PushNotifications")
            .map_err(|e| format!("Could not open Windows PushNotifications settings: {e}"))?;
        let val: u32 = if silenced { 0 } else { 1 };
        key.set_value("ToastEnabled", &val)
            .map_err(|e| format!("Failed writing ToastEnabled: {e}"))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = silenced;
    }
    Ok(get_system_optimization_status())
}

fn is_valid_guid(guid: &str) -> bool {
    let trimmed = guid.trim();
    trimmed.len() >= 32
        && trimmed.len() <= 40
        && trimmed
            .chars()
            .all(|c| c.is_ascii_hexdigit() || c == '-')
}

pub fn activate_power_plan_guid(guid: &str) -> Result<SystemOptimizationStatus, String> {
    if !is_valid_guid(guid) {
        return Err("Invalid Windows power plan GUID.".into());
    }
    #[cfg(target_os = "windows")]
    {
        let st = Command::new("powercfg.exe")
            .args(["/SETACTIVE", guid.trim()])
            .creation_flags(CREATE_NO_WINDOW)
            .status()
            .map_err(|e| format!("Failed running powercfg: {e}"))?;
        if !st.success() {
            return Err("Windows could not activate the selected power plan.".into());
        }
    }
    Ok(get_system_optimization_status())
}

pub fn unlock_ultimate_performance_plan() -> Result<SystemOptimizationStatus, String> {
    #[cfg(target_os = "windows")]
    {
        let (_, _, _, _, _, plans) = query_power_plans();
        let existing_ult = plans
            .iter()
            .find(|p| {
                p.guid == GUID_ULTIMATE_PERF_STD
                    || p.guid == GUID_ULTIMATE_PERF
                    || p.name.to_lowercase().contains("ultimate")
            })
            .map(|p| p.guid.clone());

        let target_guid = match existing_ult {
            Some(g) => g,
            None => {
                let dup = Command::new("powercfg.exe")
                    .args(["-duplicatescheme", GUID_ULTIMATE_PERF_STD])
                    .creation_flags(CREATE_NO_WINDOW)
                    .output()
                    .map_err(|e| format!("Could not unlock Ultimate Performance plan: {e}"))?;
                let stdout = String::from_utf8_lossy(&dup.stdout).to_string();
                stdout
                    .lines()
                    .find_map(parse_powercfg_scheme_line)
                    .map(|(g, _)| g)
                    .ok_or_else(|| {
                        "Windows did not allow creating the Ultimate Performance plan on this device."
                            .to_string()
                    })?
            }
        };

        let st = Command::new("powercfg.exe")
            .args(["/SETACTIVE", &target_guid])
            .creation_flags(CREATE_NO_WINDOW)
            .status()
            .map_err(|e| format!("Failed activating Ultimate Performance plan: {e}"))?;
        if !st.success() {
            return Err("Could not activate Ultimate Performance power plan.".into());
        }
    }
    Ok(get_system_optimization_status())
}

pub fn set_power_plan_mode(high_perf: bool) -> Result<SystemOptimizationStatus, String> {
    #[cfg(target_os = "windows")]
    {
        if !high_perf {
            let st = Command::new("powercfg.exe")
                .args(["/SETACTIVE", GUID_BALANCED])
                .creation_flags(CREATE_NO_WINDOW)
                .status()
                .map_err(|e| format!("Failed running powercfg: {e}"))?;
            if !st.success() {
                return Err("Windows could not activate Balanced power plan.".into());
            }
        } else {
            let list_out = Command::new("powercfg.exe")
                .arg("/LIST")
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .ok()
                .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
                .unwrap_or_default();

            let mut target_guid: Option<String> = None;
            for line in list_out.lines() {
                if let Some((g, n)) = parse_powercfg_scheme_line(line) {
                    let nl = n.to_lowercase();
                    if g == GUID_ULTIMATE_PERF_STD || nl.contains("ultimate") {
                        target_guid = Some(g);
                        break;
                    }
                    if target_guid.is_none()
                        && (g == GUID_HIGH_PERF || nl.contains("high performance"))
                    {
                        target_guid = Some(g);
                    }
                }
            }

            let guid = match target_guid {
                Some(g) => g,
                None => {
                    let dup = Command::new("powercfg.exe")
                        .args(["-duplicatescheme", GUID_HIGH_PERF])
                        .creation_flags(CREATE_NO_WINDOW)
                        .output()
                        .map_err(|e| format!("Could not create High Performance plan: {e}"))?;
                    let stdout = String::from_utf8_lossy(&dup.stdout).to_string();
                    stdout
                        .lines()
                        .find_map(parse_powercfg_scheme_line)
                        .map(|(g, _)| g)
                        .unwrap_or_else(|| GUID_HIGH_PERF.to_string())
                }
            };

            let st = Command::new("powercfg.exe")
                .args(["/SETACTIVE", &guid])
                .creation_flags(CREATE_NO_WINDOW)
                .status()
                .map_err(|e| format!("Failed activating power plan: {e}"))?;
            if !st.success() {
                return Err(
                    "Windows did not allow switching to High Performance power plan on this device (Modern Standby may lock custom power schemes)."
                        .into(),
                );
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = high_perf;
    }
    Ok(get_system_optimization_status())
}

pub fn apply_optimization_profile(profile: &str) -> Result<SystemOptimizationStatus, String> {
    let norm = profile.trim().to_lowercase();
    let os_build = read_os_build();
    match norm.as_str() {
        "quality" => {
            let _ = set_windows_game_mode(true);
            if os_build >= 22000 {
                let _ = set_windowed_optimizations(true);
            }
            let _ = set_visual_effects_reduced(false);
            let _ = set_background_apps_disabled(false);
            let _ = set_power_plan_mode(false);
        }
        "performance" => {
            let _ = set_windows_game_mode(true);
            let _ = set_game_dvr_disabled(true);
            if os_build >= 22000 {
                let _ = set_windowed_optimizations(true);
            }
            let _ = set_mouse_acceleration_disabled(true);
            let _ = set_visual_effects_reduced(true);
            let _ = set_background_apps_disabled(true);
            let _ = set_sticky_keys_disabled(true);
            let _ = set_game_bar_popup_disabled(true);
            let _ = set_power_plan_mode(true);
        }
        _ => {
            // balanced
            let _ = set_windows_game_mode(true);
            let _ = set_game_dvr_disabled(true);
            if os_build >= 22000 {
                let _ = set_windowed_optimizations(true);
            }
            let _ = set_visual_effects_reduced(false);
            let _ = set_background_apps_disabled(false);
        }
    }
    Ok(get_system_optimization_status())
}

pub fn open_windows_tool(tool_id: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        match tool_id {
            "graphics" => {
                Command::new("rundll32.exe")
                    .args([
                        "url.dll,FileProtocolHandler",
                        "ms-settings:display-advancedgraphics",
                    ])
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn()
                    .map_err(|e| format!("Could not open Windows Graphics Settings: {e}"))?;
            }
            "gamemode" => {
                Command::new("rundll32.exe")
                    .args(["url.dll,FileProtocolHandler", "ms-settings:gaming-gamemode"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn()
                    .map_err(|e| format!("Could not open Game Mode settings: {e}"))?;
            }
            "display" => {
                Command::new("rundll32.exe")
                    .args(["url.dll,FileProtocolHandler", "ms-settings:display-advanced"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn()
                    .map_err(|e| format!("Could not open Display settings: {e}"))?;
            }
            "startup" => {
                Command::new("rundll32.exe")
                    .args(["url.dll,FileProtocolHandler", "ms-settings:startupapps"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn()
                    .map_err(|e| format!("Could not open Startup Apps: {e}"))?;
            }
            "power" => {
                Command::new("control.exe")
                    .arg("powercfg.cpl")
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn()
                    .map_err(|e| format!("Could not open Power Options: {e}"))?;
            }
            "storage" => {
                Command::new("rundll32.exe")
                    .args(["url.dll,FileProtocolHandler", "ms-settings:storagesense"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn()
                    .map_err(|e| format!("Could not open Storage Sense: {e}"))?;
            }
            "sound" => {
                Command::new("rundll32.exe")
                    .args(["url.dll,FileProtocolHandler", "ms-settings:sound"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn()
                    .map_err(|e| format!("Could not open Sound settings: {e}"))?;
            }
            "appsfeatures" => {
                Command::new("rundll32.exe")
                    .args(["url.dll,FileProtocolHandler", "ms-settings:appsfeatures"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn()
                    .map_err(|e| format!("Could not open Installed Apps settings: {e}"))?;
            }
            _ => return Err("Unknown Windows tool requested.".into()),
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = tool_id;
        Err("Only available on Windows.".into())
    }
}

pub fn open_windows_graphics_settings() -> Result<(), String> {
    open_windows_tool("graphics")
}

pub fn flush_dns_cache() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let st = Command::new("ipconfig.exe")
            .arg("/flushdns")
            .creation_flags(CREATE_NO_WINDOW)
            .status()
            .map_err(|e| format!("Failed running ipconfig: {e}"))?;
        if !st.success() {
            return Err("Windows DNS cache flush did not succeed.".into());
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Only available on Windows.".into())
    }
}

pub fn clean_stale_files_in_dir(
    dir: &Path,
    min_age: Option<Duration>,
    report: &mut CacheCleanupReport,
) {
    if !dir.exists() || !dir.is_dir() {
        return;
    }
    let now = SystemTime::now();
    for entry in WalkDir::new(dir)
        .max_depth(4)
        .follow_links(false)
        .into_iter()
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if let Some(age) = min_age {
            if let Ok(modified) = meta.modified() {
                if now.duration_since(modified).unwrap_or_default() < age {
                    continue;
                }
            }
        }
        let len = meta.len();
        match fs::remove_file(entry.path()) {
            Ok(_) => {
                report.removed_files += 1;
                report.freed_bytes = report.freed_bytes.saturating_add(len);
            }
            Err(_) => {
                report.skipped_files += 1;
            }
        }
    }
}

pub fn clean_cache_target(target_id: &str) -> CacheCleanupReport {
    let mut report = CacheCleanupReport {
        removed_files: 0,
        skipped_files: 0,
        freed_bytes: 0,
    };
    for (_, _, dirs, min_age) in cache_targets_by_id(target_id) {
        for dir in dirs {
            clean_stale_files_in_dir(&dir, min_age, &mut report);
        }
    }
    report
}

pub fn clean_shader_and_temp_caches() -> CacheCleanupReport {
    clean_cache_target("all")
}

#[cfg(target_os = "windows")]
fn read_gpu_pref_mode(exe_path: &str) -> u8 {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    let raw = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\DirectX\UserGpuPreferences")
        .ok()
        .and_then(|k| k.get_value::<String, _>(exe_path).ok())
        .unwrap_or_default()
        .to_lowercase();
    if raw.contains("gpupreference=2") {
        2
    } else if raw.contains("gpupreference=1") {
        1
    } else {
        0
    }
}

#[cfg(not(target_os = "windows"))]
fn read_gpu_pref_mode(_exe_path: &str) -> u8 {
    0
}

#[cfg(target_os = "windows")]
fn read_compat_layer_flag(exe_path: &str, flag: &str) -> bool {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\Windows NT\CurrentVersion\AppCompatFlags\Layers")
        .ok()
        .and_then(|k| k.get_value::<String, _>(exe_path).ok())
        .map(|val| {
            val.split_whitespace()
                .any(|tok| tok.eq_ignore_ascii_case(flag))
        })
        .unwrap_or(false)
}

#[cfg(not(target_os = "windows"))]
fn read_compat_layer_flag(_exe_path: &str, _flag: &str) -> bool {
    false
}

pub fn merge_compat_layer_flag(existing: &str, flag: &str, enable: bool) -> String {
    let mut tokens: Vec<String> = existing
        .split_whitespace()
        .filter(|t| !t.eq_ignore_ascii_case(flag) && *t != "~")
        .map(|t| t.to_string())
        .collect();
    if enable {
        tokens.push(flag.to_string());
    }
    if tokens.is_empty() {
        String::new()
    } else {
        format!("~ {}", tokens.join(" "))
    }
}

pub fn set_game_gpu_preference_mode(exe_path: &str, mode: u8) -> Result<(), String> {
    let trimmed = exe_path.trim();
    if trimmed.is_empty() {
        return Err("No game executable path specified.".into());
    }
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (key, _) = hkcu
            .create_subkey(r"Software\Microsoft\DirectX\UserGpuPreferences")
            .map_err(|e| format!("Failed opening DirectX GPU Preferences key: {e}"))?;
        match mode {
            2 => {
                key.set_value(trimmed, &"GpuPreference=2;")
                    .map_err(|e| format!("Failed setting High-Performance GPU preference: {e}"))?;
            }
            1 => {
                key.set_value(trimmed, &"GpuPreference=1;")
                    .map_err(|e| format!("Failed setting Power-Saving GPU preference: {e}"))?;
            }
            _ => {
                let _ = key.delete_value(trimmed);
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = mode;
    }
    Ok(())
}

pub fn set_game_gpu_preference(exe_path: &str, high_perf: bool) -> Result<(), String> {
    set_game_gpu_preference_mode(exe_path, if high_perf { 2 } else { 0 })
}

fn set_compat_layer_flag(exe_path: &str, flag: &str, enable: bool) -> Result<(), String> {
    let trimmed = exe_path.trim();
    if trimmed.is_empty() {
        return Err("No game executable path specified.".into());
    }
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (key, _) = hkcu
            .create_subkey(r"Software\Microsoft\Windows NT\CurrentVersion\AppCompatFlags\Layers")
            .map_err(|e| format!("Failed opening AppCompatFlags key: {e}"))?;
        let existing = key.get_value::<String, _>(trimmed).unwrap_or_default();
        let next = merge_compat_layer_flag(&existing, flag, enable);
        if next.is_empty() {
            let _ = key.delete_value(trimmed);
        } else {
            key.set_value(trimmed, &next)
                .map_err(|e| format!("Failed updating Windows compatibility flag: {e}"))?;
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (flag, enable);
    }
    Ok(())
}

pub fn set_game_fullscreen_opt(exe_path: &str, disable_fso: bool) -> Result<(), String> {
    set_compat_layer_flag(exe_path, FSO_FLAG, disable_fso)
}

pub fn set_game_high_dpi_override(exe_path: &str, enabled: bool) -> Result<(), String> {
    set_compat_layer_flag(exe_path, HIGH_DPI_FLAG, enabled)
}

fn compact_alnum(s: &str) -> String {
    s.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_lowercase())
        .collect()
}

fn is_interesting_config_file(fname_lower: &str) -> bool {
    matches!(
        fname_lower,
        "engine.ini"
            | "gameusersettings.ini"
            | "scalability.ini"
            | "input.ini"
            | "config.cfg"
            | "autoexec.cfg"
            | "video.txt"
            | "settings.ini"
            | "settings.cfg"
            | "settings.xml"
            | "graphics.ini"
            | "user.cfg"
            | "system.cfg"
            | "usersettings.json"
            | "config.ini"
            | "prefs.ini"
    )
}

pub fn find_game_config_files(game: &GameInfo) -> Vec<GameConfigFileInfo> {
    let mut found = Vec::new();
    let mut seen = std::collections::HashSet::new();

    let name_compact = compact_alnum(&game.name);
    let folder_compact = Path::new(&game.install_path)
        .file_name()
        .and_then(|s| s.to_str())
        .map(compact_alnum)
        .unwrap_or_default();

    let mut push_if_new = |path: PathBuf, source: &str| {
        if found.len() >= 8 {
            return;
        }
        if !path.is_file() {
            return;
        }
        let key = path.to_string_lossy().to_lowercase();
        if seen.insert(key) {
            let name = path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("config")
                .to_string();
            found.push(GameConfigFileInfo {
                name,
                path: path.to_string_lossy().to_string(),
                source: source.to_string(),
            });
        }
    };

    let matches_game_dir = |dir_name: &str| -> bool {
        let c = compact_alnum(dir_name);
        if c.len() < 4 {
            return false;
        }
        (!name_compact.is_empty() && (c.contains(&name_compact) || name_compact.contains(&c)))
            || (!folder_compact.is_empty()
                && (c.contains(&folder_compact) || folder_compact.contains(&c)))
    };

    // 1. %LOCALAPPDATA%\<Game>\Saved\Config\{WindowsNoEditor,Windows,WinGDK}
    if let Some(local) = dirs::data_local_dir() {
        if let Ok(entries) = fs::read_dir(&local) {
            for entry in entries.flatten() {
                let p = entry.path();
                if !p.is_dir() {
                    continue;
                }
                let dname = entry.file_name().to_string_lossy().to_string();
                if !matches_game_dir(&dname) {
                    continue;
                }
                for sub in [
                    r"Saved\Config\WindowsNoEditor",
                    r"Saved\Config\Windows",
                    r"Saved\Config\WinGDK",
                    "Config",
                    "",
                ] {
                    let target = if sub.is_empty() { p.clone() } else { p.join(sub) };
                    if let Ok(files) = fs::read_dir(&target) {
                        for fe in files.flatten() {
                            let fp = fe.path();
                            let fl = fe.file_name().to_string_lossy().to_lowercase();
                            if is_interesting_config_file(&fl) {
                                push_if_new(fp, "AppData");
                            }
                        }
                    }
                }
            }
        }
    }

    // 2. Documents\My Games\<Game>
    if let Some(docs) = dirs::document_dir() {
        let my_games = docs.join("My Games");
        if let Ok(entries) = fs::read_dir(&my_games) {
            for entry in entries.flatten() {
                let p = entry.path();
                if !p.is_dir() {
                    continue;
                }
                let dname = entry.file_name().to_string_lossy().to_string();
                if !matches_game_dir(&dname) {
                    continue;
                }
                for fe in WalkDir::new(&p)
                    .max_depth(2)
                    .follow_links(false)
                    .into_iter()
                    .flatten()
                {
                    if fe.file_type().is_file() {
                        let fl = fe.file_name().to_string_lossy().to_lowercase();
                        if is_interesting_config_file(&fl) {
                            push_if_new(fe.into_path(), "My Games");
                        }
                    }
                }
            }
        }
    }

    // 3. Shallow scan inside the game install directory (depth <= 2)
    let install_root = Path::new(&game.install_path);
    if install_root.exists() && install_root.is_dir() {
        for fe in WalkDir::new(install_root)
            .max_depth(2)
            .follow_links(false)
            .into_iter()
            .flatten()
        {
            if fe.file_type().is_file() {
                let fl = fe.file_name().to_string_lossy().to_lowercase();
                if is_interesting_config_file(&fl) {
                    push_if_new(fe.into_path(), "Install Dir");
                }
            }
        }
    }

    found
}

pub fn recommended_args_for_engine(engine_hint: Option<&str>) -> Vec<String> {
    match engine_hint {
        Some("Unreal Engine") => vec![
            "-dx12".into(),
            "-dx11".into(),
            "-USEALLAVAILABLECORES".into(),
            "-NoSplash".into(),
            "-notexturestreaming".into(),
        ],
        Some("Source Engine") => vec![
            "-novid".into(),
            "-high".into(),
            "-fullscreen".into(),
            "-nojoy".into(),
            "-vulkan".into(),
        ],
        Some("Unity") => vec![
            "-force-d3d11".into(),
            "-window-mode exclusive".into(),
            "-screen-fullscreen 1".into(),
        ],
        Some("REDengine") => vec![
            "--launcher-skip".into(),
            "-skipStartScreen".into(),
            "-modded".into(),
        ],
        _ => vec![
            "-novid".into(),
            "-dx12".into(),
            "-dx11".into(),
            "-windowed".into(),
        ],
    }
}

pub fn inspect_game_optimization(game: &GameInfo, settings: &AppSettings) -> GameOptimizationState {
    let plan = resolve_launch_plan(game, settings);
    let ov = settings.game_details_overrides.get(&game.id);
    let effective_exe = ov
        .and_then(|o| o.launch_exe.as_deref())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .or_else(|| plan.detected_exe.clone());

    let gpu_preference = effective_exe
        .as_deref()
        .map(read_gpu_pref_mode)
        .unwrap_or(0);
    let high_perf_gpu = gpu_preference == 2;
    let disable_fullscreen_opt = effective_exe
        .as_deref()
        .map(|p| read_compat_layer_flag(p, FSO_FLAG))
        .unwrap_or(false);
    let high_dpi_override = effective_exe
        .as_deref()
        .map(|p| read_compat_layer_flag(p, HIGH_DPI_FLAG))
        .unwrap_or(false);
    let priority_class = ov
        .map(resolve_effective_priority_class)
        .unwrap_or("normal")
        .to_string();
    let cpu_affinity = ov
        .and_then(|o| o.cpu_affinity.clone())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "all".into());
    let env_vars = ov.and_then(|o| o.env_vars.clone()).unwrap_or_default();
    let recommended_args = recommended_args_for_engine(plan.engine_hint.as_deref());
    let config_files = find_game_config_files(game);

    GameOptimizationState {
        game_id: game.id.clone(),
        detected_exe: plan.detected_exe,
        effective_exe,
        launch_method: plan.method,
        engine_hint: plan.engine_hint,
        high_perf_gpu,
        gpu_preference,
        disable_fullscreen_opt,
        high_dpi_override,
        high_priority_launch: priority_class != "normal",
        priority_class,
        cpu_affinity,
        env_vars,
        launch_args: ov
            .and_then(|o| o.launch_args.clone())
            .unwrap_or_default(),
        recommended_args,
        config_files,
    }
}

pub fn inspect_games_optimization_batch(
    games: &[GameInfo],
    settings: &AppSettings,
) -> Vec<GameOptimizationState> {
    games
        .par_iter()
        .map(|g| inspect_game_optimization(g, settings))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::GameSource;
    use uuid::Uuid;

    #[test]
    fn parses_powercfg_guid_and_friendly_name() {
        let line = "Power Scheme GUID: 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance) *";
        let (guid, name) = parse_powercfg_scheme_line(line).expect("should parse");
        assert_eq!(guid, "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c");
        assert_eq!(name, "High performance");

        // Localized Turkish Windows output where `.to_lowercase()` expands 'İ' (2 -> 3 UTF-8 bytes)
        let tr_line = "Güç Düzeni İD / GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Dengeli) *";
        let (tr_guid, tr_name) = parse_powercfg_scheme_line(tr_line).expect("should parse Turkish UTF-8 safely");
        assert_eq!(tr_guid, "381b4222-f694-41f0-9685-ff5bb260df2e");
        assert_eq!(tr_name, "Dengeli");
    }

    #[test]
    fn reads_system_optimization_status_without_panicking() {
        let status = get_system_optimization_status();
        assert!(status.readiness_max > 0);
        assert!(status.readiness_score <= status.readiness_max);
    }

    #[test]
    fn merges_and_removes_compat_layer_flags_cleanly() {
        let added = merge_compat_layer_flag("~ HIGHDPIAWARE", FSO_FLAG, true);
        assert_eq!(added, "~ HIGHDPIAWARE DISABLEDXMAXIMIZEDWINDOWEDMODE");
        let removed = merge_compat_layer_flag(&added, FSO_FLAG, false);
        assert_eq!(removed, "~ HIGHDPIAWARE");
        let empty = merge_compat_layer_flag("~ DISABLEDXMAXIMIZEDWINDOWEDMODE", FSO_FLAG, false);
        assert_eq!(empty, "");
    }

    #[test]
    fn merges_directx_global_settings_without_losing_other_flags() {
        let merged = merge_dx_global_setting("VRROptimizeEnable=1;AutoHDREnable=1;", SWAP_EFFECT_KEY, "1");
        assert_eq!(merged, "VRROptimizeEnable=1;AutoHDREnable=1;SwapEffectUpgradeEnable=1;");
        let toggled_off = merge_dx_global_setting(&merged, SWAP_EFFECT_KEY, "0");
        assert_eq!(toggled_off, "VRROptimizeEnable=1;AutoHDREnable=1;SwapEffectUpgradeEnable=0;");
    }

    #[test]
    fn evaluates_hags_support_across_os_drivers_and_virtual_gpus() {
        let real = vec!["NVIDIA GeForce RTX 4070".to_string()];
        let virt = vec!["VMware SVGA 3D".to_string()];

        // Old Windows 10 build < 19041
        let (sup, en, reason) = evaluate_hags_support(18363, &real, 0xD7, Some(1), Some((true, false)));
        assert!(!sup && !en);
        assert_eq!(reason.as_deref(), Some("os_too_old"));

        // Real GPU with D3DKMT HwSchSupported = true, disabled
        let (sup, en, reason) = evaluate_hags_support(22631, &real, 0xE2, Some(1), Some((true, false)));
        assert!(sup && !en && reason.is_none());

        // Real older GPU with D3DKMT HwSchSupported = false
        let (sup, en, reason) = evaluate_hags_support(22631, &real, 0xD6, None, Some((false, false)));
        assert!(!sup && !en);
        assert_eq!(reason.as_deref(), Some("gpu_unsupported"));

        // Virtual/basic GPU without HAGS support
        let (sup, en, reason) = evaluate_hags_support(22631, &virt, 0xD7, None, Some((false, false)));
        assert!(!sup && !en);
        assert_eq!(reason.as_deref(), Some("no_compatible_gpu"));
    }

    #[test]
    fn discovers_config_files_in_game_install_folder() {
        let tmp = std::env::temp_dir().join(format!("asorive_cfg_test_{}", Uuid::new_v4()));
        fs::create_dir_all(tmp.join("Config")).unwrap();
        let cfg_file = tmp.join("Config").join("GameUserSettings.ini");
        fs::write(&cfg_file, "[/Script/Engine.GameUserSettings]\n").unwrap();

        let game = GameInfo {
            id: "custom_cfg".into(),
            name: "UniqueTestTitle999".into(),
            install_path: tmp.to_string_lossy().to_string(),
            source: GameSource::Custom,
            steam_app_id: None,
            size_bytes: 1000,
            matched_profile: None,
            anti_cheat: None,
        };
        let found = find_game_config_files(&game);
        assert!(found.iter().any(|c| c.name == "GameUserSettings.ini"));
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn cleans_stale_cache_files_without_touching_fresh_ones() {
        let tmp = std::env::temp_dir().join(format!("asorive_cache_test_{}", Uuid::new_v4()));
        fs::create_dir_all(&tmp).unwrap();
        let file = tmp.join("shader.bin");
        fs::write(&file, vec![9u8; 4096]).unwrap();

        let mut rep_skip = CacheCleanupReport {
            removed_files: 0,
            skipped_files: 0,
            freed_bytes: 0,
        };
        clean_stale_files_in_dir(&tmp, Some(Duration::from_secs(3600)), &mut rep_skip);
        assert_eq!(rep_skip.removed_files, 0);
        assert!(file.exists());

        let mut rep_clean = CacheCleanupReport {
            removed_files: 0,
            skipped_files: 0,
            freed_bytes: 0,
        };
        clean_stale_files_in_dir(&tmp, None, &mut rep_clean);
        assert_eq!(rep_clean.removed_files, 1);
        assert_eq!(rep_clean.freed_bytes, 4096);
        assert!(!file.exists());

        let _ = fs::remove_dir_all(&tmp);
    }
}
