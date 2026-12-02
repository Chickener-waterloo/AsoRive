<#
.SYNOPSIS
    Authenticode-signs AsoRive binaries (asorive.exe and AsoRive-Setup.exe) using Windows SDK signtool.exe.

.DESCRIPTION
    To remove Windows SmartScreen's "Unknown publisher" warning on other users' PCs,
    sign both binaries with a publicly trusted Code Signing certificate issued by a
    Windows-trusted Certificate Authority:
      - Open-source projects (free): SignPath Foundation (https://signpath.org/)
      - Indie / commercial (~$9.99/mo): Microsoft Azure Trusted Signing
      - Commercial OV/EV certificate: DigiCert, Sectigo, SSL.com, GlobalSign

    NOTE: Self-signed certificates are NOT trusted on other people's PCs and will still
    trigger Windows SmartScreen warnings outside the machine where the cert was imported.

.EXAMPLE
    # Sign using a local .pfx certificate file:
    .\scripts\sign-release.ps1 -CertPfx "C:\certs\asorive-codesign.pfx" -CertPassword "YOUR_PASSWORD"

.EXAMPLE
    # Sign using a certificate installed in the Windows CurrentUser\My store (e.g. USB token / EV cert):
    .\scripts\sign-release.ps1 -CertThumbprint "0123456789ABCDEF..."

.EXAMPLE
    # Sign and verify only AsoRive-Setup.exe:
    .\scripts\sign-release.ps1 -CertPfx "C:\certs\asorive.pfx" -CertPassword "PASS" -Files @("dist-installer\AsoRive-Setup.exe")
#>

param(
    [string]$CertPfx = "",
    [string]$CertPassword = "",
    [string]$CertThumbprint = "",
    [string]$TimestampUrl = "http://timestamp.digicert.com",
    [string]$Description = "AsoRive",
    [string]$DescriptionUrl = "https://asorive.app",
    [string[]]$Files = @(
        "src-tauri\target\release\asorive.exe",
        "dist-installer\AsoRive-Setup.exe"
    )
)

$ErrorActionPreference = "Stop"

function Find-SignTool {
    $cmd = Get-Command signtool.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }

    $kitsRoot = "${env:ProgramFiles(x86)}\Windows Kits\10\bin"
    if (Test-Path $kitsRoot) {
        $found = Get-ChildItem -Path $kitsRoot -Filter "signtool.exe" -Recurse -ErrorAction SilentlyContinue |
            Where-Object { $_.FullName -match "\\x64\\signtool\.exe$" } |
            Sort-Object FullName -Descending |
            Select-Object -First 1
        if ($found) { return $found.FullName }
    }

    throw "signtool.exe was not found. Install the Windows 10/11 SDK Signing Tools."
}

if ([string]::IsNullOrWhiteSpace($CertPfx) -and [string]::IsNullOrWhiteSpace($CertThumbprint)) {
    Write-Host "ERROR: Provide either -CertPfx <path-to-pfx> or -CertThumbprint <sha1-thumbprint>." -ForegroundColor Red
    Write-Host ""
    Write-Host "Recommended trusted CA options so friends' PCs see 'Publisher: AsoRive' without SmartScreen warnings:" -ForegroundColor Cyan
    Write-Host "  1. SignPath Foundation (Free for open-source projects): https://signpath.org/"
    Write-Host "  2. Microsoft Azure Trusted Signing (~$9.99/mo, fast cloud signing): https://azure.microsoft.com/products/trusted-signing"
    Write-Host "  3. Standard OV/EV Code Signing Certificate (DigiCert / SSL.com / Sectigo)"
    exit 1
}

$signTool = Find-SignTool
Write-Host "Using signtool: $signTool" -ForegroundColor Cyan

$repoRoot = Split-Path -Parent $PSScriptRoot
$signedCount = 0

foreach ($relPath in $Files) {
    $fullPath = if ([System.IO.Path]::IsPathRooted($relPath)) { $relPath } else { Join-Path $repoRoot $relPath }
    if (-not (Test-Path $fullPath)) {
        Write-Host "Skipping missing file: $fullPath" -ForegroundColor Yellow
        continue
    }

    Write-Host "Signing $fullPath ..." -ForegroundColor Green
    $args = @("sign", "/fd", "SHA256", "/tr", $TimestampUrl, "/td", "SHA256", "/d", $Description, "/du", $DescriptionUrl)
    if (-not [string]::IsNullOrWhiteSpace($CertPfx)) {
        $args += @("/f", $CertPfx)
        if (-not [string]::IsNullOrWhiteSpace($CertPassword)) {
            $args += @("/p", $CertPassword)
        }
    } else {
        $args += @("/sha1", $CertThumbprint)
    }
    $args += $fullPath

    & $signTool @args
    if ($LASTEXITCODE -ne 0) {
        throw "signtool sign failed for $fullPath (exit code $LASTEXITCODE)"
    }

    Write-Host "Verifying signature for $fullPath ..." -ForegroundColor Cyan
    & $signTool verify /pa /v $fullPath
    if ($LASTEXITCODE -ne 0) {
        throw "signtool verify failed for $fullPath (exit code $LASTEXITCODE)"
    }
    $signedCount++
}

if ($signedCount -eq 0) {
    throw "No target executables were found to sign. Build AsoRive first."
}

Write-Host ""
Write-Host "Successfully signed and verified $signedCount file(s)." -ForegroundColor Green
