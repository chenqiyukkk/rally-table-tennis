@echo off
setlocal
cd /d "%~dp0"
echo RALLY local preview: http://127.0.0.1:18764/
echo Keep this window open while playing. Press Ctrl+C to stop.
set "RALLY_OPEN_BROWSER=1"
if "%~1"=="--no-browser" set "RALLY_OPEN_BROWSER=0"
node tools\preview-local.mjs
if errorlevel 1 if not "%~1"=="--no-browser" pause
