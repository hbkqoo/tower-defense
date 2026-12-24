@echo off
rem ASCII only: cmd misreads UTF-8 text in batch files.
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is required: https://nodejs.org & pause & exit /b 1)
if not exist node_modules call npm ci || (pause & exit /b 1)
call npm run build || (pause & exit /b 1)
call npm run preview -- --open
pause
