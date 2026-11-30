@echo off
REM One-click demo: starts the agent server and opens the portal in your browser.
cd /d "%~dp0"
echo Starting Citizen Feedback Analysis Portal on http://localhost:8000 ...
start "Citizen Feedback Agent server" cmd /k python -m uvicorn api.main:app --host 127.0.0.1 --port 8000
timeout /t 12 /nobreak >nul
start "" http://localhost:8000
