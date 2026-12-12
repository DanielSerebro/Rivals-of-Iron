@echo off
rem Builds Rivals of Iron into dist\ (web app, single-file HTML, dev file, Windows exe). Needs Node.js.
cd /d "%~dp0"
node tools\build.mjs %*
if errorlevel 1 (echo. & echo Build failed. & pause & exit /b 1)
echo.
echo Done. Output is in the dist folder.
pause
