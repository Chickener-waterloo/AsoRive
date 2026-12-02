use crate::settings::app_data_root;
use std::fs;
use std::path::PathBuf;
use tauri::Manager;

type Rgb = [f32; 3];

struct IconPalette {
    bg_a: Rgb,
    bg_b: Rgb,
    aura: Rgb,
    edge_hi: Rgb,
    facets: [Rgb; 16],
}

fn parse_hex_color(id: &str) -> Option<[f32; 3]> {
    let s = id.trim();
    if s.len() != 7 || !s.is_ascii() || !s.starts_with('#') {
        return None;
    }
    let r = u8::from_str_radix(&s[1..3], 16).ok()? as f32;
    let g = u8::from_str_radix(&s[3..5], 16).ok()? as f32;
    let b = u8::from_str_radix(&s[5..7], 16).ok()? as f32;
    Some([r, g, b])
}

fn rgb_to_hsl(rgb: [f32; 3]) -> (f32, f32, f32) {
    let r = rgb[0] / 255.0;
    let g = rgb[1] / 255.0;
    let b = rgb[2] / 255.0;
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let l = (max + min) * 0.5;
    if (max - min).abs() < 1e-6 {
        return (0.0, 0.0, l);
    }
    let d = max - min;
    let s = if l > 0.5 {
        d / (2.0 - max - min)
    } else {
        d / (max + min)
    };
    let mut h = if (max - r).abs() < 1e-6 {
        (g - b) / d + if g < b { 6.0 } else { 0.0 }
    } else if (max - g).abs() < 1e-6 {
        (b - r) / d + 2.0
    } else {
        (r - g) / d + 4.0
    };
    h *= 60.0;
    (h, s, l)
}

fn hsl_to_rgb(h: f32, s: f32, l: f32) -> [f32; 3] {
    let hn = (((h % 360.0) + 360.0) % 360.0) / 360.0;
    let sn = s.clamp(0.0, 1.0);
    let ln = l.clamp(0.0, 1.0);
    if sn <= 1e-5 {
        let v = ln * 255.0;
        return [v, v, v];
    }
    let q = if ln < 0.5 {
        ln * (1.0 + sn)
    } else {
        ln + sn - ln * sn
    };
    let p = 2.0 * ln - q;
    let hue2rgb = |mut t: f32| -> f32 {
        if t < 0.0 {
            t += 1.0;
        }
        if t > 1.0 {
            t -= 1.0;
        }
        if t < 1.0 / 6.0 {
            p + (q - p) * 6.0 * t
        } else if t < 0.5 {
            q
        } else if t < 2.0 / 3.0 {
            p + (q - p) * (2.0 / 3.0 - t) * 6.0
        } else {
            p
        }
    };
    [
        hue2rgb(hn + 1.0 / 3.0) * 255.0,
        hue2rgb(hn) * 255.0,
        hue2rgb(hn - 1.0 / 3.0) * 255.0,
    ]
}

fn palette_from_hex(rgb: [f32; 3]) -> IconPalette {
    let (h, s_raw, l_raw) = rgb_to_hsl(rgb);
    let s = if s_raw < 0.08 {
        s_raw
    } else {
        s_raw.clamp(0.45, 0.95)
    };
    let l = l_raw.clamp(0.36, 0.62);
    let sh = |dh: f32, ds: f32, dl: f32| -> Rgb {
        hsl_to_rgb(h + dh, (s + ds).clamp(0.0, 1.0), (l + dl).clamp(0.05, 0.96))
    };

    IconPalette {
        bg_a: hsl_to_rgb(h, s.min(0.55), 0.07),
        bg_b: hsl_to_rgb(h, s.min(0.6), 0.14),
        aura: rgb,
        edge_hi: sh(4.0, -0.06, 0.36),
        facets: [
            sh(6.0, -0.08, 0.36),
            sh(6.0, 0.0, 0.18),
            sh(4.0, -0.02, 0.25),
            rgb,
            sh(2.0, 0.0, 0.06),
            sh(-4.0, 0.02, -0.08),
            sh(-6.0, 0.03, -0.15),
            sh(-8.0, 0.03, -0.22),
            sh(-4.0, 0.02, -0.12),
            sh(-8.0, 0.03, -0.25),
            sh(-10.0, 0.04, -0.32),
            sh(-10.0, 0.04, -0.30),
            sh(4.0, -0.02, 0.22),
            sh(2.0, 0.0, 0.10),
            sh(-2.0, 0.02, -0.04),
            sh(-6.0, 0.03, -0.15),
        ],
    }
}

pub fn normalize_color_slug(id: &str) -> String {
    let trimmed = id.trim().to_ascii_lowercase();
    if parse_hex_color(&trimmed).is_some() {
        return format!("hex-{}", &trimmed[1..]);
    }
    match trimmed.as_str() {
        "sapphire" => "sapphire".to_string(),
        "emerald" => "emerald".to_string(),
        "ruby" => "ruby".to_string(),
        "topaz" => "topaz".to_string(),
        "cyan" => "cyan".to_string(),
        _ => "amethyst".to_string(),
    }
}

fn palette_for(id: &str) -> IconPalette {
    if let Some(rgb) = parse_hex_color(id) {
        return palette_from_hex(rgb);
    }
    match id.trim().to_ascii_lowercase().as_str() {
        "sapphire" => IconPalette {
            bg_a: [10.0, 16.0, 32.0],
            bg_b: [16.0, 28.0, 56.0],
            aura: [59.0, 130.0, 246.0],
            edge_hi: [219.0, 234.0, 254.0],
            facets: [
                [219.0, 234.0, 254.0],
                [96.0, 165.0, 250.0],
                [147.0, 197.0, 253.0],
                [59.0, 130.0, 246.0],
                [76.0, 148.0, 252.0],
                [37.0, 99.0, 235.0],
                [29.0, 78.0, 216.0],
                [30.0, 64.0, 175.0],
                [37.0, 99.0, 235.0],
                [30.0, 58.0, 138.0],
                [20.0, 38.0, 102.0],
                [23.0, 37.0, 84.0],
                [147.0, 197.0, 253.0],
                [96.0, 165.0, 250.0],
                [59.0, 130.0, 246.0],
                [29.0, 78.0, 216.0],
            ],
        },
        "emerald" => IconPalette {
            bg_a: [8.0, 22.0, 18.0],
            bg_b: [14.0, 42.0, 34.0],
            aura: [16.0, 185.0, 129.0],
            edge_hi: [209.0, 250.0, 229.0],
            facets: [
                [209.0, 250.0, 229.0],
                [52.0, 211.0, 153.0],
                [110.0, 231.0, 183.0],
                [16.0, 185.0, 129.0],
                [32.0, 198.0, 142.0],
                [5.0, 150.0, 105.0],
                [4.0, 120.0, 87.0],
                [6.0, 95.0, 70.0],
                [5.0, 150.0, 105.0],
                [6.0, 78.0, 59.0],
                [3.0, 54.0, 41.0],
                [2.0, 44.0, 34.0],
                [110.0, 231.0, 183.0],
                [52.0, 211.0, 153.0],
                [16.0, 185.0, 129.0],
                [4.0, 120.0, 87.0],
            ],
        },
        "ruby" => IconPalette {
            bg_a: [28.0, 8.0, 14.0],
            bg_b: [52.0, 14.0, 26.0],
            aura: [244.0, 63.0, 94.0],
            edge_hi: [255.0, 228.0, 230.0],
            facets: [
                [255.0, 228.0, 230.0],
                [251.0, 113.0, 133.0],
                [253.0, 164.0, 175.0],
                [244.0, 63.0, 94.0],
                [248.0, 86.0, 114.0],
                [225.0, 29.0, 72.0],
                [190.0, 18.0, 60.0],
                [159.0, 18.0, 57.0],
                [225.0, 29.0, 72.0],
                [136.0, 19.0, 55.0],
                [92.0, 10.0, 34.0],
                [76.0, 5.0, 25.0],
                [253.0, 164.0, 175.0],
                [251.0, 113.0, 133.0],
                [244.0, 63.0, 94.0],
                [190.0, 18.0, 60.0],
            ],
        },
        "topaz" => IconPalette {
            bg_a: [26.0, 16.0, 6.0],
            bg_b: [48.0, 28.0, 10.0],
            aura: [245.0, 158.0, 11.0],
            edge_hi: [254.0, 243.0, 199.0],
            facets: [
                [254.0, 243.0, 199.0],
                [251.0, 191.0, 36.0],
                [252.0, 211.0, 77.0],
                [245.0, 158.0, 11.0],
                [248.0, 174.0, 24.0],
                [217.0, 119.0, 6.0],
                [180.0, 83.0, 9.0],
                [146.0, 64.0, 14.0],
                [217.0, 119.0, 6.0],
                [120.0, 53.0, 15.0],
                [86.0, 34.0, 8.0],
                [69.0, 26.0, 3.0],
                [252.0, 211.0, 77.0],
                [251.0, 191.0, 36.0],
                [245.0, 158.0, 11.0],
                [180.0, 83.0, 9.0],
            ],
        },
        "cyan" => IconPalette {
            bg_a: [8.0, 20.0, 28.0],
            bg_b: [12.0, 36.0, 48.0],
            aura: [6.0, 182.0, 212.0],
            edge_hi: [207.0, 250.0, 254.0],
            facets: [
                [207.0, 250.0, 254.0],
                [34.0, 211.0, 238.0],
                [103.0, 232.0, 249.0],
                [6.0, 182.0, 212.0],
                [20.0, 198.0, 228.0],
                [8.0, 145.0, 178.0],
                [14.0, 116.0, 144.0],
                [21.0, 94.0, 117.0],
                [8.0, 145.0, 178.0],
                [22.0, 78.0, 99.0],
                [12.0, 60.0, 78.0],
                [8.0, 51.0, 68.0],
                [103.0, 232.0, 249.0],
                [34.0, 211.0, 238.0],
                [6.0, 182.0, 212.0],
                [14.0, 116.0, 144.0],
            ],
        },
        // Default: Amethyst
        _ => IconPalette {
            bg_a: [14.0, 9.0, 26.0],
            bg_b: [28.0, 18.0, 50.0],
            aura: [168.0, 85.0, 247.0],
            edge_hi: [250.0, 232.0, 255.0],
            facets: [
                [236.0, 200.0, 255.0],
                [204.0, 134.0, 252.0],
                [222.0, 168.0, 255.0],
                [168.0, 85.0, 247.0],
                [176.0, 98.0, 250.0],
                [147.0, 51.0, 234.0],
                [126.0, 34.0, 206.0],
                [107.0, 33.0, 168.0],
                [109.0, 40.0, 217.0],
                [91.0, 33.0, 182.0],
                [68.0, 20.0, 128.0],
                [76.0, 29.0, 149.0],
                [216.0, 150.0, 255.0],
                [184.0, 96.0, 252.0],
                [152.0, 62.0, 238.0],
                [126.0, 38.0, 214.0],
            ],
        },
    }
}

const V_TOP: [f32; 2] = [0.5, 0.12];
const V_UL: [f32; 2] = [0.22, 0.34];
const V_UR: [f32; 2] = [0.78, 0.34];
const V_LL: [f32; 2] = [0.22, 0.66];
const V_LR: [f32; 2] = [0.78, 0.66];
const V_BOT: [f32; 2] = [0.5, 0.88];
const V_IT: [f32; 2] = [0.5, 0.28];
const V_IL: [f32; 2] = [0.35, 0.42];
const V_IR: [f32; 2] = [0.65, 0.42];
const V_IBL: [f32; 2] = [0.37, 0.60];
const V_IBR: [f32; 2] = [0.63, 0.60];
const V_IB: [f32; 2] = [0.5, 0.72];

const FACET_TRIS: [[[f32; 2]; 3]; 16] = [
    [V_TOP, V_UL, V_IT],
    [V_TOP, V_IT, V_UR],
    [V_UL, V_IL, V_IT],
    [V_UR, V_IT, V_IR],
    [V_UL, V_LL, V_IL],
    [V_LL, V_IBL, V_IL],
    [V_UR, V_IR, V_LR],
    [V_LR, V_IR, V_IBR],
    [V_LL, V_BOT, V_IBL],
    [V_IBL, V_BOT, V_IB],
    [V_LR, V_IBR, V_BOT],
    [V_IBR, V_IB, V_BOT],
    [V_IT, V_IL, V_IR],
    [V_IL, V_IBL, V_IR],
    [V_IR, V_IBL, V_IBR],
    [V_IBL, V_IB, V_IBR],
];

const EDGES: [[[f32; 2]; 2]; 18] = [
    [V_TOP, V_UL],
    [V_UL, V_LL],
    [V_LL, V_BOT],
    [V_BOT, V_LR],
    [V_LR, V_UR],
    [V_UR, V_TOP],
    [V_IT, V_IL],
    [V_IL, V_IBL],
    [V_IBL, V_IB],
    [V_IB, V_IBR],
    [V_IBR, V_IR],
    [V_IR, V_IT],
    [V_TOP, V_IT],
    [V_UL, V_IL],
    [V_UR, V_IR],
    [V_LL, V_IBL],
    [V_LR, V_IBR],
    [V_BOT, V_IB],
];

#[inline]
fn point_in_tri(px: f32, py: f32, a: [f32; 2], b: [f32; 2], c: [f32; 2]) -> bool {
    let v0x = c[0] - a[0];
    let v0y = c[1] - a[1];
    let v1x = b[0] - a[0];
    let v1y = b[1] - a[1];
    let v2x = px - a[0];
    let v2y = py - a[1];
    let dot00 = v0x * v0x + v0y * v0y;
    let dot01 = v0x * v1x + v0y * v1y;
    let dot02 = v0x * v2x + v0y * v2y;
    let dot11 = v1x * v1x + v1y * v1y;
    let dot12 = v1x * v2x + v1y * v2y;
    let denom = dot00 * dot11 - dot01 * dot01;
    if denom.abs() < 1e-8 {
        return false;
    }
    let inv = 1.0 / denom;
    let u = (dot11 * dot02 - dot01 * dot12) * inv;
    let v = (dot00 * dot12 - dot01 * dot02) * inv;
    u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001
}

#[inline]
fn dist_to_segment(px: f32, py: f32, a: [f32; 2], b: [f32; 2]) -> f32 {
    let dx = b[0] - a[0];
    let dy = b[1] - a[1];
    let l2 = dx * dx + dy * dy;
    let t = if l2 > 0.0 {
        (((px - a[0]) * dx + (py - a[1]) * dy) / l2).clamp(0.0, 1.0)
    } else {
        0.0
    };
    let rx = px - (a[0] + t * dx);
    let ry = py - (a[1] + t * dy);
    (rx * rx + ry * ry).sqrt()
}

/// Renders the faceted crystal emblem as an RGBA8 buffer (`size * size * 4` bytes)
/// using supersampling for sharp crystal bevels at any resolution.
pub fn render_crystal_rgba(color_id: &str, size: u32) -> Vec<u8> {
    let pal = palette_for(color_id);
    let mut out = vec![0u8; (size * size * 4) as usize];
    let s_f = size as f32;
    let cx = s_f * 0.5;
    let cy = s_f * 0.5;
    let pad = s_f * 0.055;
    let rad = s_f * 0.22;
    let samples: u32 = if size <= 64 { 3 } else { 2 };
    let samples_f = samples as f32;
    let inv_n = 1.0 / ((samples * samples) as f32);
    let edge_w = (1.15 / s_f).max(0.008);

    for y in 0..size {
        for x in 0..size {
            let qx = (x as f32 + 0.5 - cx).abs() - (cx - pad - rad);
            let qy = (y as f32 + 0.5 - cy).abs() - (cy - pad - rad);
            let ox = qx.max(0.0);
            let oy = qy.max(0.0);
            let dist_sq = (ox * ox + oy * oy).sqrt() + qx.max(qy).min(0.0) - rad;
            let alpha_bg = (0.5 - dist_sq).clamp(0.0, 1.0);

            if alpha_bg <= 0.0 {
                continue;
            }

            let mut sum_r = 0.0f32;
            let mut sum_g = 0.0f32;
            let mut sum_b = 0.0f32;

            for sy in 0..samples {
                for sx in 0..samples {
                    let nx = (x as f32 + (sx as f32 + 0.5) / samples_f) / s_f;
                    let ny = (y as f32 + (sy as f32 + 0.5) / samples_f) / s_f;

                    let t = (nx + ny) * 0.5;
                    let mut sr = pal.bg_a[0] + (pal.bg_b[0] - pal.bg_a[0]) * t;
                    let mut sg = pal.bg_a[1] + (pal.bg_b[1] - pal.bg_a[1]) * t;
                    let mut sb = pal.bg_a[2] + (pal.bg_b[2] - pal.bg_a[2]) * t;

                    let dcx = nx - 0.5;
                    let dcy = ny - 0.5;
                    let dist_c = (dcx * dcx + dcy * dcy).sqrt();
                    let aura_base = (1.0 - dist_c / 0.46).max(0.0);
                    let aura = aura_base * aura_base * 0.42;
                    sr += pal.aura[0] * aura;
                    sg += pal.aura[1] * aura;
                    sb += pal.aura[2] * aura;

                    let mut inside = false;
                    for (idx, tri) in FACET_TRIS.iter().enumerate() {
                        if point_in_tri(nx, ny, tri[0], tri[1], tri[2]) {
                            sr = pal.facets[idx][0];
                            sg = pal.facets[idx][1];
                            sb = pal.facets[idx][2];
                            inside = true;
                            break;
                        }
                    }

                    if inside {
                        let mut min_d = 1.0f32;
                        for edge in &EDGES {
                            let d = dist_to_segment(nx, ny, edge[0], edge[1]);
                            if d < min_d {
                                min_d = d;
                            }
                        }
                        if min_d < edge_w {
                            let e_mix = (1.0 - min_d / edge_w) * 0.48;
                            sr = sr * (1.0 - e_mix) + pal.edge_hi[0] * e_mix;
                            sg = sg * (1.0 - e_mix) + pal.edge_hi[1] * e_mix;
                            sb = sb * (1.0 - e_mix) + pal.edge_hi[2] * e_mix;
                        }
                    }

                    let gx = nx - 0.35;
                    let gy = ny - 0.34;
                    let g_dist = (gx * gx + gy * gy).sqrt();
                    if g_dist < 0.055 {
                        let g_base = (1.0 - g_dist / 0.055).max(0.0);
                        let g_mix = g_base * g_base * 0.85;
                        sr = sr * (1.0 - g_mix) + 255.0 * g_mix;
                        sg = sg * (1.0 - g_mix) + 250.0 * g_mix;
                        sb = sb * (1.0 - g_mix) + 255.0 * g_mix;
                    }

                    sum_r += sr.min(255.0);
                    sum_g += sg.min(255.0);
                    sum_b += sb.min(255.0);
                }
            }

            let idx = ((y * size + x) * 4) as usize;
            out[idx] = (sum_r * inv_n).round().clamp(0.0, 255.0) as u8;
            out[idx + 1] = (sum_g * inv_n).round().clamp(0.0, 255.0) as u8;
            out[idx + 2] = (sum_b * inv_n).round().clamp(0.0, 255.0) as u8;
            out[idx + 3] = (alpha_bg * 255.0).round().clamp(0.0, 255.0) as u8;
        }
    }

    out
}

/// Encodes an RGBA8 image into a 32-bit BGRA DIB entry for a Windows `.ico` container.
fn encode_ico_dib(rgba: &[u8], size: u32) -> Vec<u8> {
    let and_row_bytes = ((size + 31) / 32) * 4;
    let xor_bytes = size * size * 4;
    let and_bytes = and_row_bytes * size;
    let mut buf = Vec::with_capacity((40 + xor_bytes + and_bytes) as usize);

    // BITMAPINFOHEADER (40 bytes)
    buf.extend_from_slice(&40u32.to_le_bytes()); // biSize
    buf.extend_from_slice(&(size as i32).to_le_bytes()); // biWidth
    buf.extend_from_slice(&((size * 2) as i32).to_le_bytes()); // biHeight (XOR + AND)
    buf.extend_from_slice(&1u16.to_le_bytes()); // biPlanes
    buf.extend_from_slice(&32u16.to_le_bytes()); // biBitCount
    buf.extend_from_slice(&0u32.to_le_bytes()); // biCompression = BI_RGB
    buf.extend_from_slice(&xor_bytes.to_le_bytes()); // biSizeImage
    buf.extend_from_slice(&0i32.to_le_bytes()); // biXPelsPerMeter
    buf.extend_from_slice(&0i32.to_le_bytes()); // biYPelsPerMeter
    buf.extend_from_slice(&0u32.to_le_bytes()); // biClrUsed
    buf.extend_from_slice(&0u32.to_le_bytes()); // biClrImportant

    // Bottom-up BGRA XOR bitmap
    for y in (0..size).rev() {
        for x in 0..size {
            let p = ((y * size + x) * 4) as usize;
            buf.push(rgba[p + 2]); // B
            buf.push(rgba[p + 1]); // G
            buf.push(rgba[p]); // R
            buf.push(rgba[p + 3]); // A
        }
    }

    // Bottom-up 1-bpp AND transparency mask
    for y in (0..size).rev() {
        let mut row = vec![0u8; and_row_bytes as usize];
        for x in 0..size {
            let a = rgba[((y * size + x) * 4 + 3) as usize];
            if a < 128 {
                let byte_i = (x / 8) as usize;
                let bit_i = 7 - (x % 8);
                row[byte_i] |= 1u8 << bit_i;
            }
        }
        buf.extend_from_slice(&row);
    }

    buf
}

/// Builds a valid multi-resolution Windows `.ico` byte buffer (32px, 48px, 128px).
pub fn build_theme_ico_bytes(color_id: &str) -> Vec<u8> {
    let sizes: [u32; 3] = [32, 48, 128];
    let payloads: Vec<Vec<u8>> = sizes
        .iter()
        .map(|&s| {
            let rgba = render_crystal_rgba(color_id, s);
            encode_ico_dib(&rgba, s)
        })
        .collect();

    let count = sizes.len() as u16;
    let total_size: usize = 6 + 16 * sizes.len() + payloads.iter().map(Vec::len).sum::<usize>();
    let mut ico = Vec::with_capacity(total_size);

    // ICONDIR header
    ico.extend_from_slice(&0u16.to_le_bytes()); // reserved
    ico.extend_from_slice(&1u16.to_le_bytes()); // type = ICO
    ico.extend_from_slice(&count.to_le_bytes());

    let mut offset: u32 = (6 + 16 * sizes.len()) as u32;
    for (i, &s) in sizes.iter().enumerate() {
        let dim = if s >= 256 { 0u8 } else { s as u8 };
        let len = payloads[i].len() as u32;
        ico.push(dim); // bWidth
        ico.push(dim); // bHeight
        ico.push(0); // bColorCount
        ico.push(0); // bReserved
        ico.extend_from_slice(&1u16.to_le_bytes()); // wPlanes
        ico.extend_from_slice(&32u16.to_le_bytes()); // wBitCount
        ico.extend_from_slice(&len.to_le_bytes()); // dwBytesInRes
        ico.extend_from_slice(&offset.to_le_bytes()); // dwImageOffset
        offset += len;
    }

    for payload in payloads {
        ico.extend_from_slice(&payload);
    }

    ico
}

/// Writes (or reuses) a color-named `.ico` under `%LOCALAPPDATA%\AsoRive\Icons\asorive-<color>.ico`.
/// Distinct filenames per color ensure Windows Explorer updates shortcut icons immediately without icon cache staleness.
pub fn ensure_theme_ico_file(color_id: &str) -> Result<PathBuf, String> {
    let slug = normalize_color_slug(color_id);
    let dir = app_data_root().join("Icons");
    fs::create_dir_all(&dir).map_err(|e| format!("Failed creating icon cache folder: {e}"))?;
    let path = dir.join(format!("asorive-{slug}.ico"));
    if !path.exists() {
        let bytes = build_theme_ico_bytes(color_id);
        fs::write(&path, bytes).map_err(|e| format!("Failed writing theme icon: {e}"))?;
    }
    Ok(path)
}

/// Immediately updates the live native Windows window & taskbar icon to the chosen gem color.
pub fn apply_window_icon(app: &tauri::AppHandle, color_id: &str) {
    let rgba = render_crystal_rgba(color_id, 64);
    let image = tauri::image::Image::new_owned(rgba, 64, 64);
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_icon(image);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_valid_ico_for_all_gem_colors() {
        for color in [
            "amethyst",
            "sapphire",
            "emerald",
            "ruby",
            "topaz",
            "cyan",
            "#ff2ea6",
            "#00e5a0",
        ] {
            let ico = build_theme_ico_bytes(color);
            // ICONDIR header: reserved=0, type=1, count=3
            assert_eq!(&ico[0..6], &[0, 0, 1, 0, 3, 0]);
            // First entry is 32x32, 32bpp
            assert_eq!(ico[6], 32);
            assert_eq!(ico[7], 32);
            assert_eq!(u16::from_le_bytes([ico[12], ico[13]]), 32);
            // Total size > 70 KB (32px + 48px + 128px DIBs)
            assert!(ico.len() > 70_000, "ICO for {color} unexpectedly small: {}", ico.len());
        }
    }
}
