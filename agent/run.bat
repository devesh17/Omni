@echo off
REM Omni agent launcher. First run sets up the venv + installs deps; later runs just start.
REM Usage:  run.bat                                  (defaults: 0.0.0.0:8765, no token)
REM         run.bat --port 8765 --token mysecret --node-id london-01

setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
  echo [omni-agent] Creating virtual environment...
  python -m venv .venv
  if errorlevel 1 (
    echo [omni-agent] Failed to create venv. Is Python 3.11+ installed and on PATH?
    exit /b 1
  )
)

call ".venv\Scripts\activate.bat"

REM Detect prior install by importing the module — more reliable than checking for
REM the .exe wrapper, which a half-failed pip uninstall can leave dangling.
python -c "import omni_agent" 2>nul
if errorlevel 1 (
  echo [omni-agent] Installing dependencies, one-time setup...
  python -m pip install --upgrade pip
  python -m pip install -e .
  if errorlevel 1 (
    echo [omni-agent] pip install failed.
    echo [omni-agent] If the error mentions a file lock on omni-agent.exe, run:
    echo                taskkill /F /IM omni-agent.exe
    echo               then run this script again.
    exit /b 1
  )
)

if not exist "vendor\scrcpy-server.jar" (
  echo.
  echo [omni-agent] WARNING: vendor\scrcpy-server.jar is missing.
  echo               Video streaming will fail until you place it there.
  echo               Get it from https://github.com/Genymobile/scrcpy/releases
  echo.
)

echo [omni-agent] Starting...
omni-agent %*

endlocal
