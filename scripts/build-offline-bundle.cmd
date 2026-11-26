@echo off
rem Builds the offline bundle (portable Node.js + Docker image), see build-offline-bundle.ps1.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-offline-bundle.ps1" %*
echo.
pause
