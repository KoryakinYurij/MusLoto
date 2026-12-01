param(
  [string] $BunPath = 'bun',
  [string] $Destination = 'build/MusLoto'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$destinationPath = if ([IO.Path]::IsPathRooted($Destination)) {
  [IO.Path]::GetFullPath($Destination)
} else {
  [IO.Path]::GetFullPath((Join-Path $root $Destination))
}
if (Test-Path -LiteralPath $destinationPath) {
  throw "Destination already exists: $destinationPath. Choose an empty destination to preserve its game data."
}

$bun = (Get-Command $BunPath -CommandType Application | Select-Object -First 1).Source
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
New-Item -ItemType Directory -Path $destinationPath | Out-Null
foreach ($entry in @('package.json', 'bun.lock', 'tsconfig.json', 'vite.config.ts', 'index.html', 'server.ts',
    'src', 'public', 'theme', 'data', 'scripts', 'MusLoto.cmd')) {
  Copy-Item -LiteralPath (Join-Path $root $entry) -Destination $destinationPath -Recurse
}
if (Test-Path -LiteralPath (Join-Path $root 'media')) {
  Copy-Item -LiteralPath (Join-Path $root 'media') -Destination $destinationPath -Recurse
}

Push-Location -LiteralPath $destinationPath
try {
  & $bun install --frozen-lockfile
  if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed. This project needs Bun 1.4 or newer.' }
  npm.cmd run build
  if ($LASTEXITCODE -ne 0) { throw 'Production build failed.' }
  New-Item -ItemType Directory -Path 'runtime' | Out-Null
  Copy-Item -LiteralPath $node -Destination 'runtime/node.exe'
  $license = Join-Path (Split-Path -Parent $node) 'LICENSE'
  if (Test-Path -LiteralPath $license) { Copy-Item -LiteralPath $license -Destination 'runtime/LICENSE' }
  Write-Output "Open $destinationPath\MusLoto.cmd"
} finally {
  Pop-Location
}
