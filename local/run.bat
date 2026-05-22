@echo off
REM Omni local app launcher. First run installs npm deps; later runs just start in dev mode.
REM Usage:  run.bat            (dev mode: Vite + Electron)
REM         run.bat build      (production build)
REM         run.bat package    (build + Electron installer)

setlocal
cd /d "%~dp0"

if not exist "node_modules" (
  echo [omni-local] Installing npm dependencies, one-time setup...
  call npm install
  if errorlevel 1 (
    echo [omni-local] npm install failed.
    exit /b 1
  )
)

if "%~1"=="build" (
  call npm run build
  goto :end
)
if "%~1"=="package" (
  call npm run package
  goto :end
)

echo [omni-local] Starting Vite + Electron...
call npm run electron:dev

:end
endlocal
