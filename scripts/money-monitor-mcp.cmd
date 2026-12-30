@echo off
setlocal

for %%I in ("%~dp0..") do set "app_dir=%%~fI"

set "ELECTRON_RUN_AS_NODE=1"
set "MONEY_MONITOR_MCP_MODE=1"
if not defined MONEY_MONITOR_DATA_DIR set "MONEY_MONITOR_DATA_DIR=%APPDATA%\Money Monitor"

"%app_dir%\Money Monitor.exe" "%app_dir%\resources\app.asar\dist\mcp-server.js" %*
exit /b %ERRORLEVEL%
