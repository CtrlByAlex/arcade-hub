@echo off
rem Starts the Game Hub on Windows without Docker. Needs Node.js 22 or newer.
rem Node.js is taken from, in this order:
rem   1. runtime\node.exe            portable Node.js inside the project folder
rem   2. offline\windows\node-*.zip  is extracted to runtime\ on first start
rem   3. node from PATH              installed Node.js
rem Optional: set PORT before starting, e.g.  set PORT=9000  then run this script.
setlocal
title Game Hub
cd /d "%~dp0.."
if not defined PORT set "PORT=8080"

set "NODE="
set "NODEZIP="
if exist "runtime\node.exe" set "NODE=%CD%\runtime\node.exe"
if defined NODE goto :node_found
for %%z in ("offline\windows\node-v*-win-x64.zip") do set "NODEZIP=%%~fz"
if not defined NODEZIP goto :use_path
echo Extracting portable Node.js from the offline bundle ...
powershell -NoProfile -Command "$ErrorActionPreference='Stop'; Expand-Archive -LiteralPath $env:NODEZIP -DestinationPath 'runtime.tmp' -Force; $d = Get-ChildItem 'runtime.tmp' -Directory | Select-Object -First 1; Move-Item $d.FullName 'runtime'; Remove-Item 'runtime.tmp' -Recurse -Force"
if exist "runtime\node.exe" set "NODE=%CD%\runtime\node.exe"
if defined NODE goto :node_found

:use_path
where node >nul 2>nul && set "NODE=node"
if defined NODE goto :node_found
echo.
echo Node.js was not found.
echo Install Node.js 22 or newer from https://nodejs.org, or put the offline bundle
echo into offline\windows - see README.md.
pause
exit /b 1

:node_found
rem node:sqlite needs Node.js 22 or newer
"%NODE%" -p "process.versions.node.split('.')[0]" > "%TEMP%\gamehub_node_major.txt"
set /p MAJOR=<"%TEMP%\gamehub_node_major.txt"
if %MAJOR% LSS 22 (
  echo Node.js %MAJOR% is too old. Version 22 or newer is required.
  pause
  exit /b 1
)

echo.
echo Game Hub runs on http://localhost:%PORT%
echo In the network: http://%COMPUTERNAME%:%PORT% - the firewall must allow the port, see README.md
echo Close this window to stop the server.
echo.
"%NODE%" --disable-warning=ExperimentalWarning server.js
pause
