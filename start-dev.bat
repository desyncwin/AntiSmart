@echo off
chcp 65001 >nul
echo ========================================================
echo   Antismart — Режим разработки (Backend :8000 + Vite :5173)
echo ========================================================

set "PORTABLE_NODE=C:\Users\acheron\.gemini\antigravity\scratch\qalqan-video\project\qalqan-firetech\.tools\node-v22.11.0-win-x64"
if exist "%PORTABLE_NODE%\node.exe" (
    set "PATH=%PORTABLE_NODE%;%PATH%"
)

start "Antismart Backend API" cmd /k "cd /d %~dp0backend && python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000"
start "Antismart Frontend Vite" cmd /k "set PATH=%PORTABLE_NODE%;%PATH% && cd /d %~dp0frontend && npm.cmd run dev"
echo Серверы запущены! Откройте http://localhost:5173 в браузере.
