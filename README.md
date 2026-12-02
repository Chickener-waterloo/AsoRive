<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.svg">
  <img alt="AsoRive — Carving Breathing Room for Play" src=".github/assets/banner-light.svg" width="100%">
</picture>

<br />
<br />

[Download](https://github.com/Chickener-waterloo/AsoRive/releases/latest) &nbsp;•&nbsp; [What It Does](#what-it-does) &nbsp;•&nbsp; [Languages](#languages) &nbsp;•&nbsp; [Build It Yourself](#build-it-yourself)

<br />

[![Latest Release](https://img.shields.io/github/v/release/Chickener-waterloo/AsoRive?style=for-the-badge&color=a855f7&labelColor=130d24&logo=github)](https://github.com/Chickener-waterloo/AsoRive/releases/latest)
[![Windows](https://img.shields.io/badge/Windows-10%20%2F%2011-38bdf8?style=for-the-badge&labelColor=130d24&logo=windows&logoColor=white)](https://github.com/Chickener-waterloo/AsoRive/releases/latest)
[![Vibe Coded](https://img.shields.io/badge/Vibe-Coded-e879f9?style=for-the-badge&labelColor=130d24)](#vibe-coded)
[![MIT License](https://img.shields.io/github/license/Chickener-waterloo/AsoRive?style=for-the-badge&color=34d399&labelColor=130d24)](LICENSE)

<br />

**AsoRive** *(遊び + rífa — carving breathing room for play)* is an open-source Windows companion that clears bloated game files, tunes your PC on a single Quality ↔ Performance slider, and puts **Thunderstore** & **Nexus Mods** right inside your game library.

`Windows` `Steam` `Epic` `GOG` `Xbox` `Thunderstore` `Nexus Mods` `Controller Ready`

<br />

<img src=".github/assets/preview-showcase.svg" alt="AsoRive Interface Preview" width="100%" />

<br />
<br />

[![Download AsoRive-Setup.exe](https://img.shields.io/badge/Download-AsoRive--Setup.exe-7c3aed?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/Chickener-waterloo/AsoRive/releases/latest)

</div>

<br />

<a id="vibe-coded"></a>

> [!NOTE]
> **Yep, this was vibe coded.** Built with AI assistance, open-sourced under MIT, and made because PC games are way too big and mod managers shouldn't feel like spreadsheets. Pull requests, bug reports, and ideas are always welcome.

---

## What It Does

<table>
  <tr>
    <td width="33%" valign="top" align="center">
      <h3>Reclaim Your SSD</h3>
      <p>Scans your games for extra language packs, intro videos, and leftover clutter — and moves them into a safe <strong>Quarantine</strong> you can restore anytime.</p>
    </td>
    <td width="33%" valign="top" align="center">
      <h3>Mod Without the Mess</h3>
      <p>Open any game in your library to browse <strong>Thunderstore</strong> &amp; <strong>Nexus Mods</strong> as smooth 3D poster tiles, search across thousands of mods, and toggle them cleanly.</p>
    </td>
    <td width="33%" valign="top" align="center">
      <h3>Tune Your Whole Rig</h3>
      <p>Skip digging through Windows menus. Slide left for gorgeous visuals, slide right for raw frames — with full <strong>controller support</strong> and 6 gem themes.</p>
    </td>
  </tr>
</table>

<br />

<div align="center">

| Inside Every Game | Built for Comfort |
| :--- | :--- |
| **Clean & Trim** — reclaim gigabytes with safe Quarantine & 0-byte video stubs | **Gamepad Ready** — navigate, scroll mod tiles, and tweak sliders from the couch |
| **Optimize** — whole-PC tuning that bends toward Quality or Max FPS | **6 Cut-Gem Themes** — Amethyst, Sapphire, Emerald, Ruby, Topaz & Cyan |
| **Mods** — auto-picks whichever platform has more mods for that game first | **Anti-Cheat Aware** — warns before touching protected multiplayer games |

</div>

---

## Languages

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/i18n-coverage-dark.svg">
  <img alt="AsoRive Supported Languages" src=".github/assets/i18n-coverage-light.svg" width="840">
</picture>

</div>

---

## Build It Yourself

Requires **Node.js 20+** and **Rust** on Windows.

```powershell
git clone https://github.com/Chickener-waterloo/AsoRive.git
cd AsoRive
npm ci
npm run tauri dev
```

<details>
<summary><strong>Build Release Installer &amp; Checksum</strong></summary>

```powershell
npx tauri build --no-bundle
$env:CARGO_TARGET_DIR = "$PWD\src-tauri\target"
cd installer
cargo build --release
```

**Latest `v0.0.1` SHA-256:**
```text
6d17e17deb5cfdd024f48ec0cb017ec37f57ccd9c1f4be233b5c042321d817c0  AsoRive-Setup.exe
```

</details>

---

<div align="center">

<sub>Licensed under the <a href="LICENSE">MIT License</a> &nbsp;·&nbsp; Vibe coded with Rust, Tauri &amp; React</sub>

</div>
