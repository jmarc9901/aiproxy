# Arranque de desarrollo de AIProxy en Windows.
#
# Uso:
#   .\scripts\dev.ps1                 # compila y arranca el backend (toolchain adecuada)
#   .\scripts\dev.ps1 -- --help       # pasa argumentos a `aiproxy`
#
# Si no hay linker MSVC (link.exe) pero existe el MinGW portable instalado por
# el proyecto en %USERPROFILE%\.tools\w64devkit, usa el toolchain GNU y añade
# gcc/dlltool al PATH. Si tienes Visual Studio Build Tools, usa cargo normal.

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$mingw = Join-Path $env:USERPROFILE ".tools\w64devkit\bin"
$hasMsvcLink = $null -ne (Get-Command link.exe -ErrorAction SilentlyContinue)
$hasGcc = $null -ne (Get-Command gcc.exe -ErrorAction SilentlyContinue)

if (-not $hasMsvcLink -and -not $hasGcc -and (Test-Path (Join-Path $mingw "gcc.exe"))) {
    Write-Host "[dev] MSVC no encontrado; usando MinGW portable + toolchain GNU." -ForegroundColor Cyan
    $env:Path = "$mingw;$env:Path"
    cargo +stable-x86_64-pc-windows-gnu run -- @args
}
else {
    cargo run -- @args
}
