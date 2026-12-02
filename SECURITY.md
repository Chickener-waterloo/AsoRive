# Security & Code Signing Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| `0.0.x` | Yes       |

## Reporting a Vulnerability

If you discover a security vulnerability in **AsoRive**, please report it responsibly through **GitHub Security Advisories** ("Report a vulnerability" on the repository's **Security** tab) rather than opening a public issue.

Please include:
- A clear description of the vulnerability and potential impact
- Steps to reproduce or a minimal proof of concept
- Affected AsoRive version and Windows version

We aim to acknowledge reports within 72 hours and ship a fix as promptly as possible.

---

## Code Signing Policy

Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

### Build & Signing Integrity

- All officially signed Windows binaries (`asorive.exe` and `AsoRive-Setup.exe`) are compiled and packaged exclusively on **GitHub-hosted `windows-latest` runners** via [`.github/workflows/release.yml`](.github/workflows/release.yml) directly from commits in this public repository.
- Both the embedded application binary (`asorive.exe`) and the self-contained Windows setup executable (`AsoRive-Setup.exe`) are Authenticode-signed during the release pipeline before publication.
- Local developer builds are never signed with the SignPath Foundation certificate.
- Every GitHub Release includes `SHA256SUMS.txt` so users can independently verify downloaded installers.

### Team Roles

- **Committers**: Repository maintainers with write access to [`Chickener-waterloo/AsoRive`](https://github.com/Chickener-waterloo/AsoRive) (primary maintainer: [`@Chickener-waterloo`](https://github.com/Chickener-waterloo)).
- **Reviewers**: Repository maintainers ([`@Chickener-waterloo`](https://github.com/Chickener-waterloo)) who review code changes, dependency updates, and release tags prior to release.
- **Approvers**: Designated repository owners ([`@Chickener-waterloo`](https://github.com/Chickener-waterloo)) authorized in SignPath to approve release signing requests.

### Privacy Policy

AsoRive is a 100% local, open-source Windows desktop utility:

- **Zero Telemetry & Zero Tracking**: AsoRive does not collect analytics, usage telemetry, advertising identifiers, or personal information, and does not send data to any AsoRive-operated server.
- **Local-Only Storage**: Settings, quarantine manifests, installed mod metadata, optional personal API keys (SteamGridDB / Nexus Mods), and local crash logs (`crash.log`) are stored strictly on your PC inside `%LOCALAPPDATA%\AsoRive`.
- **User-Initiated Network Requests**: Outbound HTTPS requests occur solely to public third-party gaming APIs when you use those features:
  - Steam / SteamGridDB (optional cover art lookup)
  - Thunderstore (`thunderstore.io`) and Nexus Mods (`api.nexusmods.com`) for browsing, searching, and downloading mods you choose to install.
- **No Unsolicited Bundling**: AsoRive contains no adware, spyware, third-party offers, or hidden background services.
