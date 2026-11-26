# Builds the offline bundle in .\offline (needs internet once):
#   offline\windows\node-v<version>-win-x64.zip   portable Node.js for the Windows installation
#   offline\docker\game-hub-image.tar             Docker image incl. the Node.js base image
#   offline\SHA256SUMS.txt                        checksums of all files
# Afterwards copy the whole project folder (incl. offline\) to the target machine.
#
# Options: -NodeMajor 24   Node.js major version for Windows (default: same as the Dockerfile)
#          -SkipNode       only the Docker image
#          -SkipDocker     only Node.js
# Docker is used from the Windows command line if available, otherwise Docker Engine inside WSL.
param([string]$NodeMajor = '24', [switch]$SkipNode, [switch]$SkipDocker)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'    # much faster downloads in Windows PowerShell
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$root = Split-Path $PSScriptRoot -Parent
$offline = Join-Path $root 'offline'
$winDir = Join-Path $offline 'windows'
$dockerDir = Join-Path $offline 'docker'
New-Item -ItemType Directory -Force -Path $winDir, $dockerDir | Out-Null

if (-not $SkipNode) {
  Write-Host "[1/2] Portable Node.js $NodeMajor for Windows ..."
  $index = Invoke-RestMethod 'https://nodejs.org/dist/index.json'
  $rel = $index | Where-Object { $_.version -like "v$NodeMajor.*" -and $_.files -contains 'win-x64-zip' } | Select-Object -First 1
  if (-not $rel) { throw "No Node.js $NodeMajor release for Windows x64 found" }
  $name = "node-$($rel.version)-win-x64.zip"
  $target = Join-Path $winDir $name
  if (Test-Path $target) {
    Write-Host "      already downloaded: $name"
  } else {
    Get-ChildItem $winDir -Filter 'node-v*-win-x64.zip' | Remove-Item -Force   # drop older versions
    $base = "https://nodejs.org/dist/$($rel.version)"
    Invoke-WebRequest "$base/$name" -OutFile $target -UseBasicParsing
    $sums = (Invoke-WebRequest "$base/SHASUMS256.txt" -UseBasicParsing).Content
    $expected = (($sums -split "\r?\n") | Where-Object { $_ -match "\s$([regex]::Escape($name))$" } | Select-Object -First 1) -replace '\s.*$', ''
    $actual = (Get-FileHash $target -Algorithm SHA256).Hash.ToLower()
    if (-not $expected -or $expected.Trim() -ne $actual) { Remove-Item $target -Force; throw "Checksum mismatch for $name" }
    Write-Host "      saved $name (checksum verified)"
  }
}

if (-not $SkipDocker) {
  Write-Host '[2/2] Docker image ...'
  $baseImage = "node:$NodeMajor-alpine"
  $tar = Join-Path $dockerDir 'game-hub-image.tar'
  if (Get-Command docker -ErrorAction SilentlyContinue) {
    Push-Location $root
    try {
      docker pull $baseImage;                                if ($LASTEXITCODE) { throw 'docker pull failed' }
      docker compose build;                                  if ($LASTEXITCODE) { throw 'docker compose build failed' }
      docker save -o $tar game-hub:latest $baseImage;        if ($LASTEXITCODE) { throw 'docker save failed' }
    } finally { Pop-Location }
  } elseif (Get-Command wsl.exe -ErrorAction SilentlyContinue) {
    Write-Host '      no docker command on Windows, using Docker Engine inside WSL'
    $wRoot = (wsl.exe -e wslpath -a ($root -replace '\\', '/')).Trim()
    $wTar = (wsl.exe -e wslpath -a ($tar -replace '\\', '/')).Trim()
    wsl.exe -e sh -c "cd '$wRoot' && docker pull $baseImage && docker compose build && docker save -o '$wTar' game-hub:latest $baseImage"
    if ($LASTEXITCODE) { throw 'docker build/save inside WSL failed' }
  } else {
    throw 'Docker was not found (neither on Windows nor in WSL). Use -SkipDocker to build only the Node.js part.'
  }
  Write-Host ("      saved docker\game-hub-image.tar ({0:N0} MB)" -f ((Get-Item $tar).Length / 1MB))
}

# checksums for everything in offline\
$files = Get-ChildItem $offline -Recurse -File | Where-Object { $_.Name -notin 'README.md', 'SHA256SUMS.txt' }
$lines = foreach ($f in $files) {
  '{0}  {1}' -f (Get-FileHash $f.FullName -Algorithm SHA256).Hash.ToLower(), ($f.FullName.Substring($offline.Length + 1) -replace '\\', '/')
}
Set-Content -Path (Join-Path $offline 'SHA256SUMS.txt') -Value $lines -Encoding ASCII
Write-Host ''
Write-Host 'Done. Offline bundle in .\offline'
