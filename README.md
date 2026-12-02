# AsoRive

**AsoRive** (*Aso* 遊び "play" + *Rive* *rífa* "cleave / carve" — *carving breathing room for play*) is a free, open-source native Windows desktop utility built with **Tauri v2 (Rust + React/TypeScript)**.

It brings together three tools PC gamers actually need in one fast, zero-telemetry desktop app:

1. **Game Library Cleaner & Safe Quarantine** — Reclaim gigabytes of SSD space by trimming unused language packs, publisher intro videos, optional bonus footage, and redundant redistributables with one-click restore.
2. **Whole-PC Gaming Optimizer** — Tune Windows for your preferred balance between **Visual Quality** and **Max Performance** using an interactive Quality ↔ Performance slider, with full one-click revert.
3. **Built-In Mod Manager** — Browse, search, and install mods directly inside each game's detail view from **Thunderstore** and **Nexus Mods** (works out of the box with no API key required).

---

## Key Features

### Game Library Cleaner & Quarantine
- **Automatic Library Discovery**: Automatically scans Steam libraries across all drives and lets you add custom folders (Epic Games, GOG, Xbox, standalone installs).
- **Curated Game Profiles + Smart Heuristics**: Detects unused language voiceovers/cutscenes (always protecting the languages you choose), bootup/intro logo videos, optional bonus videos, large unmatched videos for manual review, and `_CommonRedist` / crash dump junk.
- **Safe Quarantine & One-Click Restore**: Moves trimmed files into a structured quarantine folder (optionally on a secondary HDD to free SSD space immediately), supports **0-byte video stubs** so game engines never crash on missing intro clips, and includes individual **Restore** plus a confirmed **Purge All** action.
- **Anti-Cheat Guard**: Automatically flags games with Easy Anti-Cheat, BattlEye, Riot Vanguard, EA Anticheat, or RICOCHET so you never accidentally modify protected multiplayer files.

### Whole-PC Gaming Optimizer
- **Interactive Quality ↔ Performance Slider**: Dial in your preference from *Cinematic Quality* to *Max Competitive FPS* with clear previews of every Windows tweak before applying.
- **Reversible Windows Tweaks**: Safely manages power plans, Game Mode, Hardware-Accelerated GPU Scheduling, and background optimizations — every change is tracked and can be undone cleanly.

### Built-In Mod Manager (Thunderstore & Nexus Mods)
- **Lives Right Inside Each Game**: Open any game in your library and switch between **Clean & Trim**, **Optimize**, and **Mods**.
- **Smart Platform Auto-Discovery**: Automatically maps games to Thunderstore and Nexus Mods (including edition/trademark stripping and Roman ↔ Arabic numeral matching) and opens whichever platform has more mods for that game first.
- **No API Key Required**: Uses Thunderstore's Cyberstorm API and Nexus Mods' public GraphQL v2 API out of the box, with an optional personal Nexus Mods API key setting in **Settings**.
- **3D Mod Tiles & Infinite Scroll**: Full-bleed poster cards with instant search, Tiles/List toggle, zip-slip-protected extraction, `BepInExPack` detection, reversible Enable/Disable, and clean Uninstall.

### Accessibility, Design & Reliability
- **Full Controller Support**: Complete gamepad navigation (D-Pad / Left Stick spatial focus, Right Stick scrolling, LB/RB tab switching, and auto-hiding controller prompts).
- **10 Languages**: Full UI localization across 10 languages.
- **Built-In FAQ & Uninstall Guide**: Click the **Amethyst Crystal** logo in the top-left corner at any time for the FAQ, the story behind the name *AsoRive*, and one-click uninstall/crash-log shortcuts.

---

## Download & Install (Windows 10 / 11)

1. Go to the [**Releases**](https://github.com/Chickener-waterloo/AsoRive/releases) page and download `AsoRive-Setup.exe`.
2. Run `AsoRive-Setup.exe` and follow the quick setup wizard (installs per-user with no admin UAC required unless you opt into system-level optimizer tweaks).
3. Launch **AsoRive** from your Start Menu or Desktop shortcut.

### How to Uninstall AsoRive

1. Open **Windows Settings → Apps → Installed apps** (or click the **Amethyst Crystal** logo inside AsoRive to open the built-in uninstall shortcut).
2. Find **AsoRive** and select **Uninstall**.
3. *(Optional)* To also remove local settings, cached artwork, and crash logs, delete `%LOCALAPPDATA%\AsoRive`. If you still have quarantined game files, restore them inside AsoRive first before deleting your quarantine folder.

---

## Building from Source

### Prerequisites
- Windows 10 or Windows 11 (x64)
- [Node.js 20+](https://nodejs.org/)
- [Rust (stable MSVC toolchain)](https://rustup.rs/) + Visual Studio C++ Build Tools
- Microsoft Edge WebView2 Runtime (pre-installed on Windows 11 and modern Windows 10)

### Development & Production Build

```powershell
# 1. Install frontend dependencies
npm ci

# 2. Run in development mode (hot-reloading desktop window)
npm run tauri dev

# 3. Run typecheck and Rust unit tests
npx tsc --noEmit
Push-Location src-tauri; cargo test; Pop-Location
Push-Location installer; cargo test; Pop-Location

# 4. Build standalone asorive.exe and self-contained AsoRive-Setup.exe
npx tauri build --no-bundle
$env:CARGO_TARGET_DIR = "$PWD\src-tauri\target"
Push-Location installer; cargo build --release; Pop-Location
```

The compiled installer will be at `src-tauri\target\release\asorive-setup.exe` (with `asorive.exe` gzip-embedded inside it).

---

## Privacy Policy

AsoRive runs 100% locally on your PC:
- **No telemetry, analytics, tracking, or ads.**
- **No account required.**
- Optional personal API keys (SteamGridDB, Nexus Mods), settings, and crash logs (`%LOCALAPPDATA%\AsoRive\crash.log`) stay exclusively on your machine.
- Outbound HTTPS connections are made only to Steam/SteamGridDB (cover art) and Thunderstore/Nexus Mods (mod browsing & downloads) when you use those features.

---

## Code Signing Policy

Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

All official releases are built and signed directly from this public repository using GitHub Actions. See [SECURITY.md](SECURITY.md) for the full Code Signing Policy, team roles, privacy guarantees, and vulnerability reporting instructions.

---

## License

AsoRive is open-source software licensed under the [MIT License](LICENSE).
