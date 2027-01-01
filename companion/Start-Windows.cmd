@echo off
cd /d "%~dp0"
where npm >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22 or later from https://nodejs.org/ and reopen this file.
  pause
  exit /b 1
)
if not exist node_modules\@openai\codex\bin\codex.js (
  call npm ci
  if errorlevel 1 goto end
)
call npm start
:end
pause
