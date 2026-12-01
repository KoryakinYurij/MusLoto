@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0" || exit /b 1
if not exist "runtime\node.exe" if exist "build\MusLoto\MusLoto.cmd" (
  call "build\MusLoto\MusLoto.cmd"
  exit /b
)
if exist "runtime\node.exe" (
  "runtime\node.exe" "scripts\launch.mjs"
) else (
  node "scripts\launch.mjs"
)
if errorlevel 1 pause
