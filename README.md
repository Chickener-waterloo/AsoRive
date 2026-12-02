<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.svg">
  <img alt="AsoRive — Carving Breathing Room for Play" src=".github/assets/banner-light.svg" width="100%">
</picture>

<br />
<br />

[Download](https://github.com/Chickener-waterloo/AsoRive/releases/latest) • [Features](#features) • [Mod Manager](#built-in-mod-manager) • [PC Optimizer](#whole-pc-gaming-optimizer) • [Build from Source](#building-from-source) • [Security & Signing](SECURITY.md)

<br />

[![Latest Release](https://img.shields.io/github/v/release/Chickener-waterloo/AsoRive?style=for-the-badge&color=a855f7&labelColor=130d24&logo=github)](https://github.com/Chickener-waterloo/AsoRive/releases/latest)
[![Build Status](https://img.shields.io/github/actions/workflow/status/Chickener-waterloo/AsoRive/release.yml?style=for-the-badge&color=10b981&labelColor=130d24&label=CI%20Build&logo=githubactions&logoColor=white)](https://github.com/Chickener-waterloo/AsoRive/actions/workflows/release.yml)
[![Platform](https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-38bdf8?style=for-the-badge&labelColor=130d24&logo=windows&logoColor=white)](#installation)
[![License](https://img.shields.io/github/license/Chickener-waterloo/AsoRive?style=for-the-badge&color=c084fc&labelColor=130d24)](LICENSE)
[![Telemetry](https://img.shields.io/badge/Telemetry-Zero-34d399?style=for-the-badge&labelColor=130d24)](#privacy-policy)
[![Vibe Coded](https://img.shields.io/badge/Vibe-Coded-e879f9?style=for-the-badge&labelColor=130d24)](#about)

<br />

Open-source native Windows desktop companion **vibe coded** with **Tauri v2 (Rust + React/TypeScript)** to reclaim gigabytes of game storage safely, tune your entire PC for gaming, and manage mods from **Thunderstore** & **Nexus Mods** — all in one zero-telemetry app.

`Windows 10/11` `Steam` `Epic Games` `GOG` `Xbox` `Thunderstore` `Nexus Mods` `Controller Ready` `Vibe Coded`

<br />

<img src=".github/assets/preview-showcase.svg" alt="AsoRive Interface Showcase" width="100%" />

</div>

<br />

<a id="about"></a>

> [!NOTE]
> **Full transparency:** This project was **vibe coded** with AI assistance. Everything is open source, automated tests are included, and file trimming defaults to reversible Quarantine backups — feel free to inspect the code, report bugs, or open a PR!

---

> [!TIP]
> **What does *AsoRive* mean?**
> **Aso** (*遊び*, Japanese for *play*) + **Rive** (*rífa*, Old Norse for *to cleave / carve*) — *carving breathing room for play*.
> Click the **Amethyst Crystal** logo in the top-left corner of the app at any time to open the built-in FAQ, etymology card, crash-log folder, and one-click uninstall shortcuts.

---

## Installation[^1]

<div align="center">

[![Download AsoRive-Setup.exe](https://img.shields.io/badge/Download-AsoRive--Setup.exe-7c3aed?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/Chickener-waterloo/AsoRive/releases/latest)

</div>

1. Download **`AsoRive-Setup.exe`** from the [**Latest Release**](https://github.com/Chickener-waterloo/AsoRive/releases/latest) page.
2. Run **`AsoRive-Setup.exe`** and step through the quick wizard *(installs cleanly per-user — no admin UAC required unless you opt into system-level optimizer tweaks)*.
3. Launch **AsoRive** from the Start Menu or Desktop shortcut and enjoy.

<details>
<summary><strong>Verify Installer Integrity (SHA-256) &amp; How to Uninstall</strong></summary>

#### Verify `AsoRive-Setup.exe` against `SHA256SUMS.txt`
```powershell
Get-FileHash .\AsoRive-Setup.exe -Algorithm SHA256
```

#### How to Completely Uninstall AsoRive
1. Open **Windows Settings → Apps → Installed apps** *(or click the **Amethyst Crystal** logo inside AsoRive to launch the uninstall shortcut directly)*.
2. Select **AsoRive** and click **Uninstall**.
3. *(Optional)* To also delete settings, cached artwork, and local crash logs, remove `%LOCALAPPDATA%\AsoRive`. If you still have quarantined game files, restore them inside AsoRive before removing your quarantine directory.

</details>

---

## Features[^2]

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Game Library Cleaner &amp; Safe Quarantine</h3>
      <ul>
        <li><strong>Multi-Storefront Discovery</strong> — Automatically detects Steam libraries across every drive plus custom Epic, GOG, Xbox, and standalone installs.</li>
        <li><strong>Curated Profiles &amp; Smart Heuristics</strong> — Flags unused voiceover/language packs (always protecting your chosen languages), publisher intro clips, bonus footage, large reviewable videos, and <code>_CommonRedist</code> / crash-dump bloat.</li>
        <li><strong>Reversible Quarantine + 0-Byte Stubs</strong> — Move files to a quarantine folder (even on a secondary HDD), drop crash-safe 0-byte video stubs, restore any batch in 1 click, or clear space with confirmed <strong>Purge All</strong>.</li>
        <li><strong>Anti-Cheat Guard</strong> — Automatically flags games using Easy Anti-Cheat, BattlEye, Riot Vanguard, EA Anticheat, or RICOCHET.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Whole-PC Gaming Optimizer</h3>
      <ul>
        <li><strong>Quality ↔ Performance Slider</strong> — Interactive animated slider lets you dial Windows tuning from <em>Cinematic Visual Quality</em> to <em>Max Competitive FPS</em>.</li>
        <li><strong>Transparent, Reversible Tweaks</strong> — Manages Windows Game Mode, power plans, Hardware-Accelerated GPU Scheduling (HAGS), and shader/cache hygiene with full previews before applying.</li>
        <li><strong>One-Click Revert</strong> — Every tweak is tracked so you can return your PC to stock Windows settings anytime.</li>
        <li><strong>Crash-Resilient Design</strong> — Release panic unwinding, local crash logger (<code>%LOCALAPPDATA%\AsoRive\crash.log</code>), and built-in recovery boundaries.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Built-In Mod Manager</h3>
      <ul>
        <li><strong>Right Inside Every Game</strong> — Open any title in your library and switch cleanly between <code>Clean &amp; Trim</code>, <code>Optimize</code>, and <code>Mods</code>.</li>
        <li><strong>Thunderstore + Keyless Nexus Mods</strong> — Powered by Thunderstore's Cyberstorm API (389 communities) and Nexus Mods' public GraphQL v2 API (3,000+ games) — works out of the box with <strong>no API key required</strong>.</li>
        <li><strong>Smart Auto-Ranking</strong> — Strips edition/trademark suffixes, normalizes Roman ↔ Arabic numerals (e.g. <em>DARK SOULS™ III</em>), and opens whichever mod platform has more mods first.</li>
        <li><strong>3D Mod Tiles &amp; Safe Installs</strong> — Full-bleed interactive poster cards, infinite scroll, instant search, zip-slip-protected extraction, <code>BepInExPack</code> detection, and reversible Enable/Disable/Uninstall.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Controller Support &amp; Polish</h3>
      <ul>
        <li><strong>Full Gamepad Navigation</strong> — D-Pad / Left Stick spatial focus, Right Stick smooth scrolling, <code>LB</code>/<code>RB</code> tab cycling, slider adjustment, and an auto-hiding bottom controller HUD.</li>
        <li><strong>6 Gem Themes</strong> — Customize the faceted crystal accent palette across Amethyst, Sapphire, Emerald, Ruby, Topaz, and Cyan.</li>
        <li><strong>Custom Artwork</strong> — Automatic cover fetching plus optional SteamGridDB &amp; Nexus Mods personal API key settings.</li>
        <li><strong>Lightweight Native Runtime</strong> — Built on Rust + Tauri v2 with zero Electron bloat and minimal background footprint.</li>
      </ul>
    </td>
  </tr>
</table>

---

## Built-In Mod Manager

| Capability | Thunderstore | Nexus Mods |
| :--- | :---: | :---: |
| **Works without an API key** | Yes (Cyberstorm API) | Yes (Public GraphQL v2) |
| **Optional Personal API Key** | Not needed | Supported in **Settings** |
| **Live Full-Catalog Search & Infinite Scroll** | Yes (389 communities) | Yes (3,000+ games) |
| **3D Poster Tiles & List View Toggle** | Yes | Yes |
| **Safe Extraction (`enclosed_name` zip-slip guard)** | 1-Click Install | Direct Browser / Managed Archive |
| **Reversible Enable / Disable / Clean Uninstall** | Yes | Yes |

---

## Whole-PC Gaming Optimizer

Instead of burying settings in confusing per-game menus, AsoRive's **Optimize** tab tunes your PC as a whole around a single intuitive axis:

- **Visual Quality Side** — Prioritizes crisp rendering, balanced thermals, and quiet operation for story-driven and cinematic games.
- **Balanced Middle** — Recommended everyday gaming preset with Windows Game Mode and clean shader/cache maintenance.
- **Max Performance Side** — Squeezes out frame-time stability and competitive responsiveness via High-Performance power profiles, HAGS, and reduced background interference.

---

## Language Support[^3]

AsoRive ships with **100% key parity across 10 built-in languages** (772 / 772 localized strings verified in CI).

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/i18n-coverage-dark.svg">
  <img alt="AsoRive localization coverage across 10 languages" src=".github/assets/i18n-coverage-light.svg" width="880">
</picture>

</div>

---

## Building from Source[^4]

### Prerequisites
- Windows 10 or Windows 11 (`x64`)
- [Node.js 20+](https://nodejs.org/)
- [Rust (stable MSVC toolchain)](https://rustup.rs/) & Visual Studio C++ Build Tools
- Microsoft Edge WebView2 Runtime *(pre-installed on Windows 11 and modern Windows 10)*

### Local Development & Release Build

```powershell
# 1. Clone and install frontend dependencies
git clone https://github.com/Chickener-waterloo/AsoRive.git
cd AsoRive
npm ci

# 2. Launch hot-reloading desktop app in dev mode
npm run tauri dev
```

<details>
<summary><strong>Run Tests &amp; Build Standalone <code>AsoRive-Setup.exe</code></strong></summary>

```powershell
# TypeScript check + Rust unit tests
npx tsc --noEmit
Push-Location src-tauri; cargo test --locked; Pop-Location

# Build standalone asorive.exe
npx tauri build --no-bundle

# Build self-contained AsoRive-Setup.exe (embeds asorive.exe via gzip)
$env:CARGO_TARGET_DIR = "$PWD\src-tauri\target"
Push-Location installer
cargo test --locked
cargo build --release --locked
Pop-Location
```

The compiled setup executable will be located at `src-tauri\target\release\asorive-setup.exe`.

</details>

---

## Privacy Policy

AsoRive is designed to be **100% local and privacy-respecting**:

- **Zero telemetry, analytics, tracking, or ads** — AsoRive never phones home to any tracking server.
- **No account required** — Use cleaning, optimization, and mod browsing right after installing.
- **Local-only data** — Settings, quarantine manifests, optional SteamGridDB/Nexus API keys, and local crash logs (`%LOCALAPPDATA%\AsoRive\crash.log`) stay exclusively on your PC.
- **User-initiated API traffic only** — Outbound HTTPS requests go solely to Steam/SteamGridDB (cover artwork) and Thunderstore/Nexus Mods when you use those features.

---

## Code Signing & Sponsors[^5]

Free code signing on Windows provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

All official releases are compiled and packaged exclusively on GitHub-hosted `windows-latest` runners via [`.github/workflows/release.yml`](.github/workflows/release.yml). Read [SECURITY.md](SECURITY.md) for the full Code Signing Policy, team roles, privacy guarantees, and vulnerability reporting instructions.

---

<div align="center">

Licensed under the [**MIT License**](LICENSE) · Vibe coded with Rust, Tauri v2, and React

</div>

[^1]: Downloading, installing, verifying checksums, and uninstalling AsoRive on Windows.
[^2]: Overview of AsoRive's four core modules: Cleaner & Quarantine, Whole-PC Optimizer, Mod Manager, and Controller UX.
[^3]: Built-in localization coverage across all 10 supported languages (`src/utils/i18n.ts`).
[^4]: Compiling AsoRive and its self-contained Windows setup executable from source.
[^5]: Open-source Windows Authenticode signing policy and sponsorship disclosure.
