use flate2::write::GzEncoder;
use flate2::Compression;
use std::env;
use std::fs::{self, File};
use std::io::Write;
use std::path::PathBuf;

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let app_exe = manifest_dir
        .join("..")
        .join("src-tauri")
        .join("target")
        .join("release")
        .join("asorive.exe");

    println!("cargo:rerun-if-changed={}", app_exe.display());

    if !app_exe.exists() {
        panic!(
            "Expected compiled app binary at {}. Build asorive.exe first!",
            app_exe.display()
        );
    }

    let raw_bytes = fs::read(&app_exe).expect("Failed to read asorive.exe");
    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    let gz_path = out_dir.join("asorive.exe.gz");

    let out_file = File::create(&gz_path).expect("Failed to create compressed payload file");
    let mut encoder = GzEncoder::new(out_file, Compression::best());
    encoder
        .write_all(&raw_bytes)
        .expect("Failed to compress asorive.exe");
    encoder.finish().expect("Failed to finalize gzip payload");

    tauri_build::build();
}
