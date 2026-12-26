@echo off
setlocal
title PIO Analyser - Local Server

set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"
set "RUNTIME_DIR=%APP_DIR%\runtime"

if not exist "%APP_DIR%\server.ts" goto :missing_app
if not exist "%APP_DIR%\package.json" goto :missing_app

if not exist "%RUNTIME_DIR%\node.exe" goto :check_global_node
if not exist "%RUNTIME_DIR%\npm.cmd" goto :check_global_node
if not exist "%RUNTIME_DIR%\node_modules\npm\bin\npm-cli.js" goto :check_global_node
if not exist "%RUNTIME_DIR%\node_modules\npm\bin\npm-prefix.js" goto :check_global_node
"%RUNTIME_DIR%\node.exe" -e "const [maj,min]=process.versions.node.split('.').map(Number); if(!(maj>22 || (maj===22 && min>=18))) process.exit(1); import('node:sqlite').then(()=>process.exit(0)).catch(()=>process.exit(1));" >nul 2>&1
if not errorlevel 1 goto :use_bundled_node

:check_global_node
set "NODE_EXE="
set "NPM_CMD="
for /f "delims=" %%I in ('where node.exe 2^>nul') do if not defined NODE_EXE set "NODE_EXE=%%~fI"
if not defined NODE_EXE for /f "delims=" %%I in ('where node 2^>nul') do if not defined NODE_EXE set "NODE_EXE=%%~fI"
if not defined NODE_EXE goto :download_node

for /f "delims=" %%I in ('where npm.cmd 2^>nul') do if not defined NPM_CMD set "NPM_CMD=%%~fI"
if not defined NPM_CMD goto :download_node

"%NODE_EXE%" -e "const [maj,min]=process.versions.node.split('.').map(Number); if(!(maj>22 || (maj===22 && min>=18))) process.exit(1); import('node:sqlite').then(()=>process.exit(0)).catch(()=>process.exit(1));" >nul 2>&1
if errorlevel 1 goto :download_node

call "%NPM_CMD%" --version >nul 2>&1
if errorlevel 1 goto :download_node
goto :check_deps

:use_bundled_node
set "PATH=%RUNTIME_DIR%;%PATH%"
set "NODE_EXE=%RUNTIME_DIR%\node.exe"
set "NPM_CMD=%RUNTIME_DIR%\npm.cmd"
goto :check_deps

:download_node
echo Bundled runtime and compatible Node.js (v22.18+ / v24) not found. Downloading portable Node.js v24...
if not exist "%RUNTIME_DIR%" mkdir "%RUNTIME_DIR%"
set "NODE_ARCH=win-x64"
if /I "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "NODE_ARCH=win-arm64"
if /I "%PROCESSOR_ARCHITEW6432%"=="ARM64" set "NODE_ARCH=win-arm64"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $arch=$env:NODE_ARCH; $idx=Invoke-RestMethod 'https://nodejs.org/dist/index.json'; $ver=($idx | Where-Object { $_.version -like 'v24.*' } | Select-Object -First 1).version; if(-not $ver){ throw 'Could not resolve Node v24 release' }; $url='https://nodejs.org/dist/'+$ver+'/node-'+$ver+'-'+$arch+'.zip'; $zip=Join-Path $env:TEMP 'node-portable.zip'; if(Test-Path $zip){ Remove-Item $zip -Force }; Invoke-WebRequest -Uri $url -OutFile $zip; Expand-Archive -Path $zip -DestinationPath $env:TEMP -Force; $dir=Get-ChildItem $env:TEMP -Directory -Filter ('node-'+$ver+'-'+$arch) | Select-Object -First 1; if(-not $dir){ throw 'Extracted Node.js directory not found' }; Copy-Item (Join-Path $dir.FullName '*') $env:RUNTIME_DIR -Recurse -Force; Remove-Item $zip -Force; Remove-Item $dir.FullName -Recurse -Force"
if not exist "%RUNTIME_DIR%\node.exe" goto :node_failed
if not exist "%RUNTIME_DIR%\npm.cmd" goto :node_failed
if not exist "%RUNTIME_DIR%\node_modules\npm\bin\npm-cli.js" goto :node_failed
goto :use_bundled_node

:check_deps
pushd "%APP_DIR%" >nul 2>&1
if errorlevel 1 cd /d "%APP_DIR%"
set "NODE_ENV="
echo Checking app dependencies...
"%NODE_EXE%" scripts\verify-deps.mjs
if not errorlevel 1 goto :check_dist

echo Installing or repairing app dependencies...
call "%NPM_CMD%" install --no-audit --no-fund
if errorlevel 1 goto :retry_legacy_deps
"%NODE_EXE%" scripts\verify-deps.mjs --full
if not errorlevel 1 goto :check_dist

:retry_legacy_deps
echo Retrying dependency install with --legacy-peer-deps...
call "%NPM_CMD%" install --legacy-peer-deps --no-audit --no-fund
if errorlevel 1 goto :clean_reinstall_deps
"%NODE_EXE%" scripts\verify-deps.mjs --full
if not errorlevel 1 goto :check_dist

:clean_reinstall_deps
if not exist "node_modules" goto :deps_failed
echo Corrupted node_modules detected. Performing clean reinstall...
rmdir /s /q "node_modules"
if exist "node_modules" goto :deps_failed
call "%NPM_CMD%" install --no-audit --no-fund
if not errorlevel 1 goto :verify_clean_deps
call "%NPM_CMD%" install --legacy-peer-deps --no-audit --no-fund
if errorlevel 1 goto :deps_failed

:verify_clean_deps
"%NODE_EXE%" scripts\verify-deps.mjs --full
if errorlevel 1 goto :deps_failed

:check_dist
echo Building latest frontend bundle...
call "%NPM_CMD%" run build
if errorlevel 1 goto :build_failed

:check_running
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference='SilentlyContinue'; try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:3000/api/health' -TimeoutSec 2; if ($r.ok -eq $true -and $null -ne $r.maxFileSizeBytes) { exit 0 } else { exit 1 } } catch { exit 1 }"
if errorlevel 1 goto :start_server

echo PIO Analyser is already running on http://localhost:3000
start "" "http://localhost:3000"
timeout /t 2 /nobreak >nul
exit /b 0

:start_server
set "NODE_ENV=production"
echo Starting PIO Analyser on http://localhost:3000 ...
echo Keep this window open while using the app. Press Ctrl+C or close this window to stop.
echo.

start "" /b powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference='SilentlyContinue'; for($i=0;$i -lt 40;$i++){ try { $null = Invoke-RestMethod -Uri 'http://127.0.0.1:3000/api/health' -TimeoutSec 1; Start-Process 'http://localhost:3000'; break } catch { Start-Sleep -Milliseconds 500 } }"
"%NODE_EXE%" server.ts
echo.
echo Server stopped.
pause
exit /b 0

:missing_app
echo [ERROR] Could not find "%APP_DIR%\server.ts" or "%APP_DIR%\package.json".
echo Keep "Start PIO Analyser.bat" inside the "Product-Sales-Analyzer-" folder.
pause
exit /b 1

:node_failed
echo [ERROR] Failed to set up Node.js automatically. Please install Node.js 24+ from https://nodejs.org/
pause
exit /b 1

:deps_failed
echo [ERROR] Failed to install or verify dependencies. Check your internet connection and retry.
pause
exit /b 1

:build_failed
echo [ERROR] Failed to build frontend bundle.
pause
exit /b 1
