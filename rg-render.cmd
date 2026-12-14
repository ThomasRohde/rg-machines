@echo off
setlocal
set "RG_NODE=%~dp0.tools\node_modules\node\bin\node.exe"
if not exist "%RG_NODE%" set "RG_NODE=node"
"%RG_NODE%" "%~dp0renderer\cli.ts" %*
exit /b %errorlevel%
