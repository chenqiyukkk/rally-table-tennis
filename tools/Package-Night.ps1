#requires -Version 7
# Packages only the browser game and portable development inputs.
# Run npm run build first. Existing archives are never overwritten.
[CmdletBinding()]
param(
    [string]$OutputDirectory = 'outputs',
    [ValidatePattern('^[0-9]{8}$')][string]$Stamp = '20261230'
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$output = [IO.Path]::GetFullPath($OutputDirectory, $root)
$relativeOutput = [IO.Path]::GetRelativePath($root, $output).Replace('\','/')
if ($relativeOutput -notmatch '^(outputs|\.deploy/overnight-20261230)(/[a-zA-Z0-9._-]+)*$') {
    throw 'Choose a new directory under outputs or the local QA directory.'
}

function Get-GameFiles([string]$Folder, [string]$Pattern) {
    foreach ($file in (Get-ChildItem -File -LiteralPath (Join-Path $root $Folder))) {
        if ($file.Name -cmatch $Pattern) { "$Folder/$($file.Name)" }
    }
}
$game = @(
    'index.html', 'compare.html', 'style.css', 'rally.js', 'THREE-LICENSE.txt'
    'assets/CREDITS.md', 'assets/Meshoptimizer-LICENSE.txt', 'assets/Rocketbox-LICENSE.txt', 'assets/night-match.js'
    'docs/夜场上手.html', 'docs/night/lineup.png', 'docs/night/team.png'
    'docs/night/placement.png', 'docs/night/return.png'
    Get-GameFiles 'assets' '^(?:[a-z0-9-]+\.webp|sukuna-title\.png|(?:voice-[a-z-]+|yoshi)\.mp3)$'
)
$development = @(
    '.gitignore', 'package.json', 'package-lock.json', 'README.md', 'docs/夜场验收.md'
    'Open-RALLY-Local.cmd', 'Open-RALLY-Mobile.cmd'
    'tools/preview-host.mjs', 'tools/preview-local.mjs', 'tools/preview-mobile.mjs'
    'tools/check-releases.mjs', 'tools/Package-Night.ps1'
    'art-review/xiaolan/guide.js'
    'assets/athlete.glb','assets/xiaolan-match.glb','assets/court-bank.json','assets/court-extra.json'
    'assets/cycles.json', 'assets/serves.json', 'assets/strokes.json','assets/training.json'
    Get-GameFiles 'src' '^[A-Za-z0-9-]+\.js$'
    Get-GameFiles 'server' '^(?:coop|hall|index|lobby-engine|lobby|match|players|ranked|scores|snapshots)\.js$'
    Get-GameFiles 'tests' '^(?!admin\.|anime-viewer\.|cel-viewer\.)[A-Za-z0-9-]+(?:\.test)?\.m?js$'
)
$plans = [ordered]@{
    "RALLY-Night-$Stamp.zip" = $game
    "RALLY-Night-Source-$Stamp.zip" = $game + $development
}
$hashes = @{}
foreach ($entry in $plans.GetEnumerator()) {
    if (Test-Path -LiteralPath (Join-Path $output $entry.Key)) {
        throw "Already exists: $($entry.Key). Choose a new output directory."
    }
    $seen = @{}
    foreach ($name in $entry.Value) {
        if ($seen.ContainsKey($name)) { throw "Duplicate archive entry: $name" }
        $seen[$name] = $true
        if (!$hashes.ContainsKey($name)) {
            $path = Join-Path $root $name
            $file = Get-Item -LiteralPath $path -Force
            if ($file.LinkType -or $file.Length -le 0) { throw "Unexpected file: $name" }
            $hashes[$name] = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash
        }
    }
}
[void][IO.Directory]::CreateDirectory($output)
foreach ($entry in $plans.GetEnumerator()) {
    $path = Join-Path $output $entry.Key
    $archive = [IO.Compression.ZipFile]::Open($path, [IO.Compression.ZipArchiveMode]::Create, [Text.Encoding]::UTF8)
    try {
        foreach ($name in ($entry.Value | Sort-Object)) {
            $source = Join-Path $root $name
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $archive, $source, $name, [IO.Compression.CompressionLevel]::Optimal
            )
        }
    } finally {
        $archive.Dispose()
    }
    $check = [IO.Compression.ZipFile]::OpenRead($path)
    try {
        if ($check.Entries.Count -ne $entry.Value.Count) { throw 'Entry count mismatch' }
        foreach ($name in $entry.Value) {
            $item = $check.GetEntry($name)
            $stream = $item.Open()
            try { $actual = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
            finally { $stream.Dispose() }
            if ($hashes[$name] -ne $actual) { throw "Content mismatch: $name" }
        }
    } finally {
        $check.Dispose()
    }
    [PSCustomObject]@{
        Archive = $entry.Key
        Entries = $entry.Value.Count
        Bytes = (Get-Item -LiteralPath $path).Length
        SHA256 = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash
    }
}
