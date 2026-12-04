@echo off
chcp 65001 >nul
echo ========================================================
echo   Antismart — Умный город начинается с одного обращения
echo   Запуск серверной и клиентской частей (http://localhost:8000)
echo ========================================================

set "PORTABLE_NODE=C:\Users\acheron\.gemini\antigravity\scratch\qalqan-video\project\qalqan-firetech\.tools\node-v22.11.0-win-x64"
if exist "%PORTABLE_NODE%\node.exe" (
    set "PATH=%PORTABLE_NODE%;%PATH%"
)

if not exist "%~dp0frontend\dist\index.html" (
    echo [1/2] Сборка клиентского интерфейса React + TypeScript...
    pushd "%~dp0frontend"
    call npm.cmd run build
    popd
)

echo [2/2] Запуск FastAPI сервера и базы данных на http://127.0.0.1:8000 ...
pushd "%~dp0backend"
python -m uvicorn main:app --host 127.0.0.1 --port 8000
popd
