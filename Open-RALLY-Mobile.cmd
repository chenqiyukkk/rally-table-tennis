@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
node tools\preview-mobile.mjs
if errorlevel 1 pause
