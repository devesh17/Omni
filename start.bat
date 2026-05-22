@echo off
REM Omni — start agent and local app in two separate consoles.
REM This is for local-mode-only development on a single machine; for real remote nodes,
REM run agent\run.bat on the remote PC and local\run.bat on your office PC separately.

setlocal
cd /d "%~dp0"

echo [omni] Launching agent in a new window on port 8765...
start "Omni agent" /D "%~dp0agent" cmd /k run.bat

echo [omni] Launching local app in a new window...
start "Omni local" /D "%~dp0local" cmd /k run.bat

echo [omni] Both windows opened. Close them to stop.
endlocal
