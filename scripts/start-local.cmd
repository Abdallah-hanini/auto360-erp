@echo off
rem Double-click to start the system on this PC (see scripts\start-local.mjs).
cd /d "%~dp0.."
call pnpm start:local %*
pause
