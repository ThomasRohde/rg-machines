@echo off
setlocal DisableDelayedExpansion
rem Preserve caller-relative input/output paths and use only packaged runtimes.
set "NODE_OPTIONS="
set "NODE_PATH="
set "RG_NATIVE="
set "RG_MATERIALS="
set "RG_FFMPEG=%~dp0Runtime\bin\ffmpeg.exe"
set "RG_FFPROBE=%~dp0Runtime\bin\ffprobe.exe"
"%~dp0Runtime\.tools\node_modules\node\bin\node.exe" "%~dp0Runtime\renderer\cli.ts" %*
exit /b %errorlevel%
