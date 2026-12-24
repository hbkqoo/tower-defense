@echo off
rem ASCII only: cmd misreads UTF-8 text in batch files.
set "HERE=%~dp0"
if not "%HERE:&=%"=="%HERE%" (echo The folder name must not contain an ampersand. Please move or rename the folder. & pause & exit /b 1)
cd /d "%HERE%"
where node >nul 2>nul || (echo Node.js is required: https://nodejs.org & pause & exit /b 1)
rem npm writes this file last, so it is missing after an interrupted installation.
if not exist node_modules\.package-lock.json call npm ci || (pause & exit /b 1)
call npm run build || (pause & exit /b 1)
set "CHROME="
for %%P in ("%ProgramFiles%" "%ProgramFiles(x86)%" "%LocalAppData%") do if exist "%%~P\Google\Chrome\Application\chrome.exe" set "CHROME=%%~P\Google\Chrome\Application\chrome.exe"
if not defined CHROME (
  call npm run preview -- --open
  pause
  exit /b
)
rem A separate profile, because the graphics card can only be chosen when Chrome starts.
set "PROFILE=%HERE%.chrome"
start "" cmd /v:on /c "timeout /t 2 /nobreak >nul & start "" "!CHROME!" --user-data-dir="!PROFILE!" --no-first-run --no-default-browser-check --force_high_performance_gpu --start-maximized --app=http://127.0.0.1:15289/"
call npm run preview
pause
